import { Quaternion, Vector3, type Object3D } from "three";
import { create } from "zustand";
import { boneKey } from "./retarget";

/**
 * 🧍 Posing a character's own skeleton (Blender: Pose Mode on the armature):
 * the body's main bones — head, neck, spine, arms, hands, legs, feet — found
 * by name on any humanoid rig (Mixamo, Blender .L/.R, Bip01…), with Uzbek
 * labels, and a two-bone IK that bends an arm / leg so the hand / foot
 * reaches a point (Blender: IK constraint, chain length 2).
 */

export interface BodyJoint {
  name: string;
  /** Body part key from retarget.boneKey ("hand.L", "head"…). */
  key: string;
  label: string;
  /** Nearest body joint above it (for drawing the skeleton). */
  parent: string | null;
}

const PART_LABELS: Record<string, string> = {
  hips: "Tos (bel)",
  spine: "Umurtqa",
  neck: "Bo'yin",
  head: "Bosh",
  shoulder: "yelka",
  upperarm: "yelka (qo'l)",
  forearm: "tirsak",
  hand: "kaft (qo'l)",
  upleg: "son",
  leg: "tizza",
  foot: "oyoq panjasi",
  toe: "oyoq barmoqlari",
};

export function bodyLabel(key: string): string {
  const [part, side] = key.split(".");
  const base = PART_LABELS[part] ?? part;
  return side ? `${side === "L" ? "Chap" : "O'ng"} ${base}` : base;
}

/** Hands and feet: dragging them bends the arm / leg (IK). */
export const isIkEnd = (key: string) => /^(hand|foot)\./.test(key);

const cache = new WeakMap<Object3D, BodyJoint[]>();

/** The body's main bones under a model root (cached per model copy). */
export function bodyJoints(root: Object3D): BodyJoint[] {
  const hit = cache.get(root);
  if (hit) return hit;
  const found: { o: Object3D; key: string }[] = [];
  const taken = new Set<string>();
  const spine: Object3D[] = [];
  root.traverse((o) => {
    if (!(o as { isBone?: boolean }).isBone || o.name.startsWith("chain_")) return;
    const key = boneKey(o.name);
    if (!key) return;
    if (key === "spine") return void spine.push(o);
    if (taken.has(key)) return;
    taken.add(key);
    found.push({ o, key });
  });
  // Spine: the lowest and the highest bone are enough to bend the body.
  const sp = spine.length > 2 ? [spine[0], spine[spine.length - 1]] : spine;
  sp.forEach((o, i) => found.push({ o, key: sp.length > 1 && i === 1 ? "spine.chest" : "spine" }));
  const set = new Map(found.map((f) => [f.o, f]));
  const joints = found.map(({ o, key }) => {
    let p = o.parent;
    while (p && p !== root && !set.has(p)) p = p.parent;
    const parent = p && set.has(p) ? p.name : null;
    const label = key === "spine.chest" ? "Ko'krak" : key === "spine" ? "Bel (umurtqa)" : bodyLabel(key);
    return { name: o.name, key, label, parent };
  });
  // Auto-rigged models get their bones a moment later: only a found skeleton is kept.
  if (joints.length) cache.set(root, joints);
  return joints;
}

/** Body joints per object id, for panels outside the 3D view. */
export const useBodyJointsStore = create<{ byObject: Record<string, BodyJoint[]> }>(() => ({ byObject: {} }));
export function publishBodyJoints(objectId: string, joints: BodyJoint[] | null) {
  useBodyJointsStore.setState((s) => {
    const byObject = { ...s.byObject };
    if (joints?.length) byObject[objectId] = joints;
    else delete byObject[objectId];
    return { byObject };
  });
}
const NONE: BodyJoint[] = [];
export const useBodyJoints = (objectId: string) => useBodyJointsStore((s) => s.byObject[objectId] ?? NONE);

const pa = new Vector3(), pe = new Vector3(), v1 = new Vector3(), v2 = new Vector3();
const q = new Quaternion(), wq = new Quaternion(), pq = new Quaternion();

/**
 * Two-bone IK (CCD): turn the end's parent and grandparent (forearm and upper
 * arm, or shin and thigh) so the end reaches `target` (world). Returns the
 * names of the bones it turned.
 */
export function solveTwoBoneIk(root: Object3D, endName: string, target: Vector3, lowerName?: string | null, upperName?: string | null): string[] {
  const end = root.getObjectByName(endName);
  // The body joints above it (skipping twist / helper bones), else the plain parents.
  const lower = (lowerName && root.getObjectByName(lowerName)) || end?.parent;
  const upper = (upperName && root.getObjectByName(upperName)) || lower?.parent;
  if (!end || !lower || !upper) return [];
  const chain = [lower, upper];
  for (let iter = 0; iter < 12; iter++) {
    for (const bone of chain) {
      bone.updateWorldMatrix(true, true);
      bone.getWorldPosition(pa);
      end.getWorldPosition(pe);
      v1.copy(pe).sub(pa);
      v2.copy(target).sub(pa);
      if (v1.lengthSq() < 1e-12 || v2.lengthSq() < 1e-12) continue;
      q.setFromUnitVectors(v1.normalize(), v2.normalize());
      // World turn → the bone's own space: local' = parent⁻¹ · q · world.
      bone.getWorldQuaternion(wq);
      (bone.parent ? bone.parent.getWorldQuaternion(pq) : pq.identity()).invert();
      bone.quaternion.copy(pq.multiply(q.multiply(wq)));
    }
    end.updateWorldMatrix(true, false);
    if (end.getWorldPosition(pe).distanceTo(target) < 1e-3) break;
  }
  root.updateMatrixWorld(true);
  return [lower.name, upper.name];
}
