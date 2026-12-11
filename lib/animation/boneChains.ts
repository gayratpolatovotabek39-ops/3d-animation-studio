import {
  Bone,
  BufferAttribute,
  Matrix4,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type Material,
  type Mesh,
  Object3D,
} from "three";
import { poseAt } from "@/lib/animation";
import type { BoneChain, ChainKind, SceneObject, Vec3 } from "@/types/scene";

/**
 * Extra bone chains (qanot, dum, quloq…): the user draws a chain of joints on
 * a model — along a wing, a tail, a cape — and the program adds those bones
 * to the model's skeleton and skins the nearby vertices to them.
 *
 * The chain then moves on its own on top of the body animation:
 * - wings flap, tails sway, "free" chains only swing;
 * - a damped spring makes it lag behind and swing when the character starts,
 *   stops or turns (simulated frame by frame, so renders match the viewport);
 * - "match motion" flaps harder and faster while the character moves and
 *   calms down while it stands.
 */

export const CHAIN_KIND_LABELS: Record<ChainKind, string> = {
  wing: "🪽 Qanot (qoqadi)",
  tail: "🐉 Dum (yonga tebranadi)",
  free: "🎗 Erkin (faqat silkinadi)",
  manual: "✋ Qo'lda (kadrlarda o'zingiz burasiz)",
};

/** Joints a chain has bones at (the last point only marks the tip, unless there are just two). */
export const chainBoneCount = (c: BoneChain) => (c.points.length > 2 ? c.points.length - 1 : c.points.length === 2 ? 1 : 0);

/** Chains that are built into bones (at least two joints, no longer being placed). */
export const builtChains = (chains: BoneChain[] | undefined) => (chains ?? []).filter((c) => c.points.length > 1 && !c.editing);

export function newChain(kind: ChainKind, n: number): BoneChain {
  return {
    id: crypto.randomUUID().slice(0, 6),
    name: `${kind === "wing" ? "Qanot" : kind === "tail" ? "Dum" : kind === "manual" ? "Suyak" : "Erkin"} ${n}`,
    points: [],
    parent: null,
    radius: 0,
    kind,
    amplitude: kind === "wing" ? 35 : kind === "tail" ? 18 : kind === "manual" ? 0 : 8,
    speed: kind === "wing" ? 2.2 : 1,
    inertia: 1,
    matchMotion: true,
  };
}

/** Bone name of joint i of a chain. */
export const chainBoneName = (chainId: string, i: number) => `chain_${chainId}_${i}`;
/** The chain's tip: an empty marker under its last bone (not skinned), so the tip can be shown posed. */
export const chainTipName = (chainId: string) => `chain_${chainId}_tip`;
/** Every joint of a built chain in order: its bones, then its tip. */
export const chainJointNames = (c: BoneChain) => [
  ...Array.from({ length: chainBoneCount(c) }, (_, i) => chainBoneName(c.id, i)),
  chainTipName(c.id),
];

/** Changes when the chains' shape changes (reload needed); motion settings don't count. */
export const chainsKey = (chains: BoneChain[] | undefined) =>
  builtChains(chains)
    .map((c) => `${c.id}:${c.parent}:${c.radius.toFixed(4)}:${c.points.map((p) => p.map((v) => v.toFixed(4)).join(",")).join(";")}`)
    .join("|");

/** Chain length in model units. */
export function chainLength(points: Vec3[]): number {
  let l = 0;
  for (let i = 1; i < points.length; i++)
    l += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]);
  return l;
}

/** Influence radius: the chain's own, or a fifth of its length. */
export const chainRadius = (c: BoneChain) => (c.radius > 0 ? c.radius : Math.max(chainLength(c.points) * 0.2, 1e-4));

// ---------- building the bones ----------

/** What the driver needs per chain: its bones and the axes to turn them around (in their own space). */
export interface ChainRig {
  chainId: string;
  bones: string[];
  rest: Quaternion[];
  /** Flap / sway axis in the bones' space. */
  swingAxis: Vector3;
  /** Along the chain, in the bones' space (for bending away from the lag). */
  along: Vector3;
  /** Model space → bones' space (rotation only). */
  toLocal: Quaternion;
}

const v = new Vector3();

/** The skeleton most of the model uses (the one with the most bones). */
function mainSkeleton(root: Object3D): Skeleton | null {
  let best: Skeleton | null = null;
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (m.isSkinnedMesh && m.skeleton && (!best || m.skeleton.bones.length > best.bones.length)) best = m.skeleton;
  });
  return best;
}

/**
 * A model without bones gets one root bone, and every plain mesh becomes a
 * skinned mesh (bound fully to the bone it hangs under, or the root), so the
 * chain bones can bend parts of it.
 */
function ensureSkinned(root: Object3D): Skeleton {
  root.updateMatrixWorld(true);
  let skeleton = mainSkeleton(root);
  if (!skeleton) {
    const rootBone = new Bone();
    rootBone.name = "chain_root";
    root.add(rootBone);
    root.updateMatrixWorld(true);
    skeleton = new Skeleton([rootBone]);
  }
  const sk = skeleton;
  const inv = new Matrix4().copy(root.matrixWorld).invert();
  const plain: Mesh[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && !(m as SkinnedMesh).isSkinnedMesh && !m.userData.editorOnly && m.geometry?.attributes.position) plain.push(m);
  });
  for (const mesh of plain) {
    // The bone it rides on (its nearest bone ancestor in the skeleton), else the first bone.
    let bi = 0;
    for (let p = mesh.parent; p; p = p.parent) {
      const i = sk.bones.indexOf(p as Bone);
      if (i >= 0) {
        bi = i;
        break;
      }
    }
    const geo = mesh.geometry.clone();
    geo.morphAttributes = {};
    geo.applyMatrix4(new Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
    const n = geo.attributes.position.count;
    const idx = new Uint16Array(n * 4), wts = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      idx[i * 4] = bi;
      wts[i * 4] = 1;
    }
    geo.setAttribute("skinIndex", new BufferAttribute(idx, 4));
    geo.setAttribute("skinWeight", new BufferAttribute(wts, 4));
    const skinned = new SkinnedMesh(geo, mesh.material as Material | Material[]);
    skinned.name = mesh.name;
    skinned.castShadow = mesh.castShadow;
    skinned.receiveShadow = mesh.receiveShadow;
    skinned.frustumCulled = false;
    // Program-made skin, like the auto-rig (the model still counts as having no own skeleton).
    skinned.userData.autoRig = true;
    root.add(skinned);
    skinned.updateMatrixWorld(true);
    skinned.bind(sk, skinned.matrixWorld);
    mesh.parent?.remove(mesh);
  }
  return sk;
}

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/**
 * Add the chains' bones to the model (fresh from the file, in its rest pose)
 * and skin the vertices around each chain to them. Returns what the driver
 * needs to move them.
 */
export function applyBoneChains(root: Object3D, chains: BoneChain[] | undefined): ChainRig[] {
  const list = builtChains(chains);
  if (!list.length) return [];
  const skeleton = ensureSkinned(root);
  root.updateMatrixWorld(true);
  const rootInv = new Matrix4().copy(root.matrixWorld).invert();
  const bodyBones = [...skeleton.bones];
  /** Bone position in model (root) space. */
  const bonePos = (b: Bone) => new Vector3().setFromMatrixPosition(new Matrix4().multiplyMatrices(rootInv, b.matrixWorld));

  const rigs: ChainRig[] = [];
  const added: Bone[] = [];
  /** Weighting segments; `bone` is the index among the added bones. */
  const segs: { bone: number; a: Vector3; b: Vector3; s0: number; s1: number; r: number }[] = [];

  list.forEach((chain) => {
    const pts = chain.points.map((p) => new Vector3(...p));
    // A chain may hang on a bone of an earlier chain (an arm on a hand-placed spine).
    const parent =
      (chain.parent && [...bodyBones, ...added].find((b) => b.name === chain.parent)) ||
      bodyBones.reduce((best, b) => (bonePos(b).distanceTo(pts[0]) < bonePos(best).distanceTo(pts[0]) ? b : best), bodyBones[0]);
    // Bones keep the parent's orientation; each sits at its joint.
    const parentModel = new Matrix4().multiplyMatrices(rootInv, parent.matrixWorld);
    const pq = new Quaternion();
    parentModel.decompose(new Vector3(), pq, new Vector3());
    const bones: Bone[] = [];
    let up: Object3D = parent;
    pts.forEach((p, i) => {
      if (i === pts.length - 1 && pts.length > 2) return; // the last point only marks the tip
      const b = new Bone();
      b.name = chainBoneName(chain.id, i);
      up.add(b);
      up.updateMatrixWorld(true);
      // Local position: the joint seen from the bone above (in world → that bone's space).
      b.position.copy(root.localToWorld(p.clone()));
      up.worldToLocal(b.position);
      b.updateMatrixWorld(true);
      bones.push(b);
      up = b;
    });
    added.push(...bones);
    const tip = new Object3D();
    tip.name = chainTipName(chain.id);
    up.add(tip);
    up.updateMatrixWorld(true);
    tip.position.copy(root.localToWorld(pts[pts.length - 1].clone()));
    up.worldToLocal(tip.position);

    const total = Math.max(chainLength(chain.points), 1e-6);
    const r = chainRadius(chain);
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = pts[i].distanceTo(pts[i + 1]);
      segs.push({ bone: added.indexOf(bones[Math.min(i, bones.length - 1)]), a: pts[i], b: pts[i + 1], s0: s / total, s1: (s + len) / total, r });
      s += len;
    }

    const toLocal = pq.clone().invert();
    const dir = pts[pts.length - 1].clone().sub(pts[0]).normalize();
    // Wings flap around the axis across them (up/down); tails sway around "up".
    let swing = chain.kind === "tail" ? new Vector3(0, 1, 0) : dir.clone().cross(new Vector3(0, 1, 0));
    if (swing.lengthSq() < 1e-6) swing = new Vector3(1, 0, 0);
    rigs.push({
      chainId: chain.id,
      bones: bones.map((b) => b.name),
      rest: bones.map((b) => b.quaternion.clone()),
      swingAxis: swing.normalize().applyQuaternion(toLocal),
      along: dir.clone().applyQuaternion(toLocal),
      toLocal,
    });
  });

  // One skeleton with the new bones; every skinned mesh of it is rebound.
  const first = skeleton.bones.length;
  const extended = new Skeleton(
    [...skeleton.bones, ...added],
    [...skeleton.boneInverses, ...added.map((b) => new Matrix4().copy(b.matrixWorld).invert())],
  );

  const ab = new Vector3(), ap = new Vector3();
  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh || mesh.skeleton !== skeleton) return;
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const oldI = g.attributes.skinIndex, oldW = g.attributes.skinWeight;
    const idx = new Uint16Array(pos.count * 4), wts = new Float32Array(pos.count * 4);
    const toModel = new Matrix4().multiplyMatrices(rootInv, mesh.bindMatrix);
    for (let i = 0; i < pos.count; i++) {
      const inf = new Map<number, number>();
      for (let k = 0; k < 4; k++) {
        const w = oldW.getComponent(i, k), b = oldI.getComponent(i, k);
        // Only bones of the skeleton before the new ones: an index past it (a broken file) would
        // otherwise land on a new bone. Left out here; Weight Repair (on the base model) fixes it.
        if (w > 0 && Number.isInteger(b) && b >= 0 && b < first) inf.set(b, (inf.get(b) ?? 0) + w);
      }
      v.fromBufferAttribute(pos, i).applyMatrix4(toModel);
      // Nearest chain segment: how close, and how far along the chain.
      let best = 0, bestBone = -1;
      for (const sg of segs) {
        ab.subVectors(sg.b, sg.a);
        const t = Math.min(1, Math.max(0, ap.subVectors(v, sg.a).dot(ab) / Math.max(ab.lengthSq(), 1e-12)));
        const d = sg.a.clone().addScaledVector(ab, t).distanceTo(v);
        const along = sg.s0 + (sg.s1 - sg.s0) * t;
        // Near the bones, and not at the very root (that stays sewn onto the body).
        const f = smooth(1 - d / sg.r) * smooth(along / 0.18);
        if (f > best) {
          best = f;
          bestBone = first + sg.bone;
        }
      }
      if (best > 0 && bestBone >= first) {
        for (const [bi, w] of inf) inf.set(bi, w * (1 - best));
        inf.set(bestBone, (inf.get(bestBone) ?? 0) + best);
      }
      const top = [...inf].sort((x, y) => y[1] - x[1]).slice(0, 4);
      const sum = top.reduce((t, x) => t + x[1], 0) || 1;
      top.forEach(([bi, w], k) => {
        idx[i * 4 + k] = bi;
        wts[i * 4 + k] = w / sum;
      });
    }
    g.setAttribute("skinIndex", new BufferAttribute(idx, 4));
    g.setAttribute("skinWeight", new BufferAttribute(wts, 4));
    mesh.bind(extended, mesh.bindMatrix);
  });
  return rigs;
}

// ---------- the motion ----------

interface Motion {
  /** Lag of the chain tips (world, metres-ish): opposite to where the body accelerates. */
  lag: Vec3[];
  /** Body speed (m/s) per frame. */
  speed: number[];
  /** Heading per frame (radians). */
  yaw: number[];
}

const sims = new Map<string, { key: unknown[]; m: Motion }>();

/** How the body moves over the timeline, as a spring the chains hang on. */
export function chainMotion(obj: SceneObject, fps: number, frames: number, inertia: number): Motion {
  const key = [obj.keyframes, obj.path, fps, inertia];
  const c = sims.get(obj.id);
  if (c && c.m.lag.length > frames && c.key.every((k, i) => k === key[i])) return c.m;
  const dt = 1 / fps;
  const k = 40, damp = 2 * Math.sqrt(k) * 0.25;
  const x = new Vector3(), vel = new Vector3(), target = new Vector3(), acc = new Vector3();
  const prev = new Vector3(), cur = new Vector3(), bodyV = new Vector3();
  const m: Motion = { lag: [], speed: [], yaw: [] };
  const at = (f: number, out: Vector3) => {
    const p = poseAt(obj, f)?.position ?? obj.position;
    return out.set(p[0], p[1], p[2]);
  };
  at(0, prev);
  for (let f = 0; f <= frames; f++) {
    at(f, cur);
    bodyV.subVectors(cur, prev).divideScalar(dt);
    prev.copy(cur);
    // Air pushes the chain back while moving; the spring lets it overshoot when stopping.
    target.copy(bodyV).multiplyScalar(-0.12 * inertia);
    acc.subVectors(target, x).multiplyScalar(k).addScaledVector(vel, -damp);
    vel.addScaledVector(acc, dt);
    x.addScaledVector(vel, dt);
    if (x.length() > 0.8) x.setLength(0.8);
    m.lag.push([x.x, x.y, x.z]);
    m.speed.push(Math.hypot(bodyV.x, bodyV.z));
    m.yaw.push(poseAt(obj, f)?.rotation[1] ?? obj.rotation[1]);
  }
  sims.set(obj.id, { key, m });
  return m;
}

const qa = new Quaternion(), qb = new Quaternion(), lagV = new Vector3(), bendAxis = new Vector3();
const DEG = Math.PI / 180;

/**
 * Turn the chain bones for this frame. `modelYaw` is the extra turn between
 * the object and the model file (forwardYaw), so world lag maps into the model.
 */
export function driveChains(
  root: Object3D,
  rigs: ChainRig[],
  chains: BoneChain[] | undefined,
  obj: SceneObject,
  frame: number,
  fps: number,
  frameEnd: number,
  modelYaw: number,
) {
  for (const rig of rigs) {
    const chain = chains?.find((c) => c.id === rig.chainId);
    if (!chain) continue;
    // Posed by hand only: the bone keys turn it (see boneKeys.ts).
    if (chain.kind === "manual") {
      rig.bones.forEach((name, i) => root.getObjectByName(name)?.quaternion.copy(rig.rest[i]));
      continue;
    }
    const m = chainMotion(obj, fps, Math.max(frame, frameEnd), chain.inertia);
    const f = Math.max(0, Math.min(m.lag.length - 1, frame));
    const t = frame / fps;
    // Calm while standing, livelier while moving.
    const move = chain.matchMotion ? Math.min(1, m.speed[f] / 2.5) : 1;
    const amp = chain.amplitude * DEG * (chain.matchMotion ? 0.35 + 0.65 * move : 1);
    const freq = chain.speed * (chain.matchMotion ? 0.55 + 0.45 * move : 1);
    // World lag → model space → the bones' space.
    const L = m.lag[f];
    lagV.set(L[0], L[1], L[2]).applyAxisAngle(new Vector3(0, 1, 0), -(m.yaw[f] + modelYaw)).applyQuaternion(rig.toLocal);
    const n = rig.bones.length;
    rig.bones.forEach((name, i) => {
      const bone = root.getObjectByName(name);
      if (!bone) return;
      const phase = 2 * Math.PI * freq * t - i * 0.55;
      const share = n > 1 ? 0.45 + 0.55 * (1 - i / n) : 1;
      let swing = 0;
      if (chain.kind === "wing") swing = amp * Math.sin(phase) * (i === 0 ? 1 : 0.5);
      else if (chain.kind === "tail") swing = amp * Math.sin(phase) * share;
      else swing = amp * 0.25 * Math.sin(phase * 0.7) * share;
      bone.quaternion.copy(rig.rest[i]).multiply(qa.setFromAxisAngle(rig.swingAxis, swing));
      // Bend away from the lag (wings trail behind a running character, tails swing out in turns).
      bendAxis.crossVectors(rig.along, lagV);
      const bend = Math.min(60 * DEG, bendAxis.length() * 1.4 * ((i + 1) / n));
      if (bend > 1e-4) bone.quaternion.multiply(qb.setFromAxisAngle(bendAxis.normalize(), bend));
    });
  }
}
