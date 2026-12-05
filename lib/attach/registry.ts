import { Euler, Matrix4, Quaternion, Vector3, type Bone, type Object3D } from "three";
import type { Vec3 } from "@/types/scene";

/**
 * Three.js objects of the scene by object id, so code outside the canvas
 * (node editor, attach / detach) can read bones and world positions.
 */
const objects = new Map<string, Object3D>();

export function registerObject3D(id: string, o: Object3D) {
  objects.set(id, o);
  return () => {
    if (objects.get(id) === o) objects.delete(id);
  };
}

export const getObject3D = (id: string) => objects.get(id) ?? null;

/** Every bone name inside an object (empty for meshes, lights, static models). */
export function boneNames(id: string): string[] {
  const root = objects.get(id);
  if (!root) return [];
  const names: string[] = [];
  root.traverse((o) => {
    if ((o as Bone).isBone && o.name) names.push(o.name);
  });
  return names;
}

/** Friendly attach points; each maps to the first bone matching a pattern. */
export const BODY_SPOTS: { id: string; label: string; patterns: RegExp[] }[] = [
  { id: "handR", label: "O'ng qo'l", patterns: [/r(ight)?[\W_]?(arm)?[\W_]?(hand|palm|wrist)$/i, /(hand|palm|wrist)[\W_]?r$/i] },
  { id: "handL", label: "Chap qo'l", patterns: [/l(eft)?[\W_]?(arm)?[\W_]?(hand|palm|wrist)$/i, /(hand|palm|wrist)[\W_]?l$/i] },
  { id: "head", label: "Bosh", patterns: [/head$/i] },
  { id: "chest", label: "Ko'krak", patterns: [/spine2$/i, /chest$/i, /ribcage$/i, /spine1$/i, /spine$/i] },
  { id: "hips", label: "Bel", patterns: [/hips$/i, /pelvis$/i, /root$/i] },
  { id: "footR", label: "O'ng oyoq", patterns: [/r(ight)?[\W_]?(foot|ankle)$/i, /(foot|ankle)[\W_]?r$/i] },
  { id: "footL", label: "Chap oyoq", patterns: [/l(eft)?[\W_]?(foot|ankle)$/i, /(foot|ankle)[\W_]?l$/i] },
];

/** Bone name without exporter suffixes ("Head_035", "Hand.001", "mixamorig:Hand"). */
const plain = (name: string) => name.replace(/([._]\d+)+$/, "").replace(/^.*:/, "");

/** Friendly spots this object has, with the bone each one uses. */
export function bodySpots(id: string): { id: string; label: string; bone: string }[] {
  const names = boneNames(id);
  return BODY_SPOTS.flatMap((s) => {
    for (const p of s.patterns) {
      const bone = names.find((n) => p.test(plain(n)));
      if (bone) return [{ id: s.id, label: s.label, bone }];
    }
    return [];
  });
}

/** Friendly label for a bone ("O'ng qo'l") or the bone's own name. */
export function boneLabel(parentId: string, bone: string | null): string {
  if (!bone) return "Markaz";
  return bodySpots(parentId).find((s) => s.bone === bone)?.label ?? bone;
}

/** Current world transform of a scene object, as plain values. */
export function worldTransform(id: string): { position: Vec3; rotation: Vec3; scale: Vec3 } | null {
  const o = objects.get(id);
  if (!o) return null;
  o.updateWorldMatrix(true, false);
  const p = new Vector3(), q = new Quaternion(), s = new Vector3();
  o.matrixWorld.decompose(p, q, s);
  const e = new Euler().setFromQuaternion(q, "XYZ");
  return { position: p.toArray() as Vec3, rotation: [e.x, e.y, e.z], scale: s.toArray() as Vec3 };
}

/**
 * Where an attachment sits in the world: the parent's bone (or origin)
 * position and rotation, with the parent object's own scale. Bones of
 * imported models are often scaled (cm → m), so their scale is left out.
 */
export function anchorMatrix(
  parentId: string,
  bone: string | null,
  out: Matrix4,
  follow: "all" | "position" = "all",
): boolean {
  const root = objects.get(parentId);
  if (!root) return false;
  const spot = (bone && root.getObjectByName(bone)) || root;
  spot.updateWorldMatrix(true, false);
  const p = new Vector3(), q = new Quaternion(), s = new Vector3();
  spot.matrixWorld.decompose(p, q, s);
  root.updateWorldMatrix(true, false);
  root.matrixWorld.decompose(new Vector3(), new Quaternion(), s);
  if (follow === "position") q.identity();
  out.compose(p, q, s);
  return true;
}

/** Visible all the way up to the scene root? */
export function isWorldVisible(id: string): boolean {
  for (let o: Object3D | null = objects.get(id) ?? null; o; o = o.parent) if (!o.visible) return false;
  return true;
}
