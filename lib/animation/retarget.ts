import {
  AnimationClip,
  Object3D,
  PropertyBinding,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
  type Interpolant,
  type KeyframeTrack,
} from "three";

/**
 * Retargeting: play an animation made for one humanoid skeleton (e.g. a
 * Mixamo FBX) on another one with different bone names, proportions, units
 * and rest pose (the low-poly people, own characters…).
 *
 * How: bones are matched by body part (hips, spine, upper arm L…), not by
 * name. For every frame the source bone's rotation *relative to its rest pose*
 * is taken in world space and applied to the target bone. Limbs first get a
 * rest correction that points them like the source's (A-pose vs T-pose), so
 * arms don't end up inside the body. The hips' movement is scaled by the
 * ratio of hip heights.
 */

/** A skeleton's rest pose, small enough to store in a project. */
export interface RigData {
  nodes: { name: string; parent: number; p: number[]; q: number[]; s: number[] }[];
}

const round = (v: number) => Math.round(v * 1e5) / 1e5;
const isIdentity = (o: Object3D) =>
  o.position.lengthSq() < 1e-10 && Math.abs(o.quaternion.w) > 0.99999 && Math.abs(o.scale.x - 1) < 1e-6;

/** Bones and everything above them (units/axis fixes live in the parents). */
export function captureRig(root: Object3D): RigData {
  const keep = new Set<Object3D>();
  root.traverse((o) => {
    if (!(o as { isBone?: boolean }).isBone) return;
    for (let n: Object3D | null = o; n && !keep.has(n); n = n === root ? null : n.parent) keep.add(n);
  });
  keep.add(root);
  const index = new Map<Object3D, number>();
  const nodes: RigData["nodes"] = [];
  root.traverse((o) => {
    if (!keep.has(o)) return;
    const parent = o === root ? -1 : (index.get(o.parent!) ?? -1);
    // FBX files bound to several meshes repeat every bone as a child of
    // itself with no offset: fold those into the real bone.
    if (parent >= 0 && o.name && nodes[parent].name === o.name && isIdentity(o)) {
      index.set(o, parent);
      return;
    }
    index.set(o, nodes.length);
    nodes.push({
      name: o.name,
      parent,
      p: o.position.toArray().map(round),
      q: o.quaternion.toArray().map(round),
      s: o.scale.toArray().map(round),
    });
  });
  return { nodes };
}

function buildRig(data: RigData) {
  const objs = data.nodes.map((n) => {
    const o = new Object3D();
    o.name = n.name;
    o.position.fromArray(n.p);
    o.quaternion.fromArray(n.q);
    o.scale.fromArray(n.s);
    return o;
  });
  data.nodes.forEach((n, i) => n.parent >= 0 && objs[n.parent].add(objs[i]));
  const root = objs[0];
  root.updateMatrixWorld(true);
  return { root, objs };
}

// ---------- humanoid bone matching ----------

const LIMBS: [RegExp, string][] = [
  [/^(shoulder|clavicle|collar(bone)?)$/, "shoulder"],
  [/^(upperarm|arm|uparm)$/, "upperarm"],
  [/^(forearm|lowerarm|elbow)$/, "forearm"],
  [/^(hand|fist|wrist|palm)$/, "hand"],
  [/^(upleg|upperleg|thigh|hip)$/, "upleg"],
  [/^(leg|lowerleg|calf|shin|knee)$/, "leg"],
  [/^(foot|ankle)$/, "foot"],
  [/^(toe|toes|toebase|ball)$/, "toe"],
];
const SKIP = /^(end|top|nub|tip|target|pole|ik|twist|roll|thumb\d*|index\d*|middle\d*|ring\d*|pinky\d*|finger\d*)$/;

/** "mixamorig:LeftForeArm", "UpperArmL", "thigh.L", "Bip01 L Thigh" → body part key. */
export function boneKey(name: string): string | null {
  const tokens = name
    .replace(/^mixamorig\d*:?/i, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    // A side letter glued to the part: "LThigh", "RArmPalm" (Sketchfab / 3ds Max rigs).
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    // Rig prefixes ("Base_Human003…") and node numbers ("…_02") say nothing about the body part.
    .filter((t) => t && !/^\d+$/.test(t) && !/^(def|org|mch|bip\d*|armature|bone|jnt|j|base|human\d*|char(acter)?\d*)$/.test(t));
  if (!tokens.length || tokens.some((t) => SKIP.test(t))) return null;
  let side = "";
  const body = tokens.filter((t) => {
    if (t === "left" || t === "l") return !(side = "L");
    if (t === "right" || t === "r") return !(side = "R");
    return true;
  });
  const part = body.join("");
  if (!part) return null;
  if (!side) {
    if (/^(hips|pelvis)$/.test(part)) return "hips";
    if (/^(spine\d*|abdomen|chest|upperchest|torso|waist|ribcage)$/.test(part)) return "spine";
    if (/^neck\d*$/.test(part)) return "neck";
    if (part === "head") return "head";
    return null;
  }
  for (const [re, key] of LIMBS) if (re.test(part)) return `${key}.${side}`;
  // A limb group word in front ("RArmUpperarm", "LLegCalf"): try the part alone.
  if (body.length > 1 && /^(arm|leg)$/.test(body[0])) {
    const rest = body.slice(1).join("");
    for (const [re, key] of LIMBS) if (re.test(rest)) return `${key}.${side}`;
  }
  return null;
}

/** Body part → bone (first one wins); spine bones in order, hips → chest. */
function keyedBones(objs: Object3D[]) {
  const byKey = new Map<string, Object3D>();
  const spine: Object3D[] = [];
  for (const o of objs) {
    const k = boneKey(o.name);
    if (k === "spine") spine.push(o);
    else if (k && !byKey.has(k)) byKey.set(k, o);
  }
  return { byKey, spine };
}

interface Pair {
  t: Object3D;
  s: Object3D;
  key: string;
}

function matchBones(src: Object3D[], tgt: Object3D[]): Pair[] {
  const S = keyedBones(src);
  const T = keyedBones(tgt);
  const pairs: Pair[] = [];
  for (const [key, t] of T.byKey) {
    const s = S.byKey.get(key);
    if (s) pairs.push({ t, s, key });
  }
  // Spine chains differ in length (3 Mixamo bones vs 2 here): spread them.
  const ns = S.spine.length, nt = T.spine.length;
  T.spine.forEach((t, i) => {
    if (!ns) return;
    const j = nt === 1 ? Math.floor((ns - 1) / 2) : Math.round((i * (ns - 1)) / (nt - 1));
    pairs.push({ t, s: S.spine[j], key: "spine" });
  });
  // Parents before children, so each bone's parent pose is final when it's solved.
  const order = new Map(tgt.map((o, i) => [o, i]));
  return pairs.sort((a, b) => order.get(a.t)! - order.get(b.t)!);
}

/** Next matched bone down the target chain, for the limb's direction. */
const CHILD_OF: Record<string, string> = {
  shoulder: "upperarm",
  upperarm: "forearm",
  forearm: "hand",
  upleg: "leg",
  leg: "foot",
  foot: "toe",
};

const lowestBoneY = (objs: Object3D[]) => {
  let min = Infinity;
  const v = new Vector3();
  for (const o of objs) min = Math.min(min, o.getWorldPosition(v).y);
  return min;
};

// ---------- the retarget ----------

/**
 * Bake `clip` (made for the `source` rig) onto the `target` rig. Returns null
 * when the target isn't a humanoid skeleton the source can drive.
 */
export function retargetClip(clip: AnimationClip, source: RigData, target: RigData, fps = 30): AnimationClip | null {
  const src = buildRig(source);
  const tgt = buildRig(target);
  const pairs = matchBones(src.objs, tgt.objs);
  if (pairs.length < 5 || !pairs.some((p) => p.key === "hips")) return null;

  // Source tracks → node + interpolant.
  const srcByName = new Map<string, Object3D>();
  for (const o of src.objs) if (!srcByName.has(o.name)) srcByName.set(o.name, o);
  const drivers: { node: Object3D; prop: "position" | "quaternion" | "scale"; f: Interpolant }[] = [];
  for (const track of clip.tracks as KeyframeTrack[]) {
    const { nodeName, propertyName } = PropertyBinding.parseTrackName(track.name);
    const node = srcByName.get(nodeName);
    if (!node || !["position", "quaternion", "scale"].includes(propertyName)) continue;
    drivers.push({ node, prop: propertyName as "position", f: (track as unknown as { createInterpolant(): Interpolant }).createInterpolant() });
  }
  if (!drivers.length) return null;

  // Rest poses (world space) and limb direction corrections.
  const wq = (o: Object3D) => o.getWorldQuaternion(new Quaternion());
  const wp = (o: Object3D) => o.getWorldPosition(new Vector3());
  const tByKey = new Map(pairs.map((p) => [p.key, p]));
  const solved = pairs.map((p) => {
    const sRestInv = wq(p.s).invert();
    const tRest = wq(p.t);
    const [part, side] = p.key.split(".");
    const child = CHILD_OF[part] && tByKey.get(`${CHILD_OF[part]}.${side}`);
    if (child) {
      const dt = wp(child.t).sub(wp(p.t));
      const ds = wp(child.s).sub(wp(p.s));
      if (dt.lengthSq() > 1e-12 && ds.lengthSq() > 1e-12) {
        tRest.premultiply(new Quaternion().setFromUnitVectors(dt.normalize(), ds.normalize()));
      }
    }
    return { ...p, sRestInv, tRest, values: [] as number[] };
  });

  // Hips travel, scaled from source to target size.
  const hips = solved.find((p) => p.key === "hips")!;
  const movesHips = drivers.some((d) => d.node === hips.s && d.prop === "position");
  const sHipsRest = wp(hips.s);
  const tHipsRest = wp(hips.t);
  const sHeight = sHipsRest.y - lowestBoneY(src.objs);
  const tHeight = tHipsRest.y - lowestBoneY(tgt.objs);
  const ratio = sHeight > 1e-6 && tHeight > 1e-6 ? tHeight / sHeight : 1;
  const hipsPos: number[] = [];

  const frames = Math.max(2, Math.ceil(clip.duration * fps) + 1);
  const times = new Float32Array(frames);
  const q = new Quaternion();
  const parentQ = new Quaternion();
  const pos = new Vector3();

  for (let i = 0; i < frames; i++) {
    const time = Math.min(i / fps, clip.duration);
    times[i] = time;
    for (const d of drivers) {
      const v = d.f.evaluate(time);
      if (d.prop === "quaternion") d.node.quaternion.fromArray(v).normalize();
      else d.node[d.prop].fromArray(v);
    }
    src.root.updateMatrixWorld(true);

    for (const p of solved) {
      // world = (source now · source rest⁻¹) · corrected target rest
      q.copy(p.s.getWorldQuaternion(parentQ)).multiply(p.sRestInv).multiply(p.tRest);
      p.t.parent!.getWorldQuaternion(parentQ);
      p.t.quaternion.copy(parentQ.invert().multiply(q));
      p.t.updateMatrixWorld(true);
      const v = p.values;
      const n = v.length;
      const flip = n >= 4 && v[n - 4] * p.t.quaternion.x + v[n - 3] * p.t.quaternion.y + v[n - 2] * p.t.quaternion.z + v[n - 1] * p.t.quaternion.w < 0;
      const k = flip ? -1 : 1; // keep neighbouring keys on the same side for smooth blending
      v.push(p.t.quaternion.x * k, p.t.quaternion.y * k, p.t.quaternion.z * k, p.t.quaternion.w * k);
    }

    if (movesHips) {
      pos.copy(wp(hips.s)).sub(sHipsRest).multiplyScalar(ratio).add(tHipsRest);
      hips.t.parent!.worldToLocal(pos);
      hipsPos.push(pos.x, pos.y, pos.z);
    }
  }

  const tracks: KeyframeTrack[] = solved.map((p) => new QuaternionKeyframeTrack(`${p.t.name}.quaternion`, times, p.values));
  if (movesHips) tracks.push(new VectorKeyframeTrack(`${hips.t.name}.position`, times, hipsPos));
  return new AnimationClip(clip.name, clip.duration, tracks);
}

