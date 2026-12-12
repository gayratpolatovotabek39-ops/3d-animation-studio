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

/** "mixamorig:LeftForeArm", "UpperArmL", "thigh.L", "Bip01 L Thigh", "CC_Base_L_Thigh" → body part key. */
export function boneKey(name: string): string | null {
  // Character Creator / iClone rigs have no plain neck bone: the first neck twist is the neck.
  if (/neck_?twist_?0?1$/i.test(name)) return "neck";
  const tokens = name
    .replace(/^mixamorig\d*:?/i, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    // A side letter glued to the part: "LThigh", "RArmPalm" (Sketchfab / 3ds Max rigs).
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    // Rig prefixes ("Base_Human003…") and node numbers ("…_02") say nothing about the body part.
    .filter((t) => t && !/^\d+$/.test(t) && !/^(def|org|mch|bip\d*|armature|bone|jnt|j|base|human\d*|char(acter)?\d*|cc|rl)$/.test(t));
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
    if (/^(hips?|pelvis)$/.test(part)) return "hips"; // "Hip": Character Creator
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

// ---------- structural matching (names that say nothing: "Bone.003", "Joint12"…) ----------

type Keyed = ReturnType<typeof keyedBones>;

/**
 * Body parts found from the skeleton's shape, for rigs whose bone names don't
 * tell the body part. Hips: where two chains go down (legs) and one goes up
 * (spine). Arms: the chains that leave the spine sideways; the spine goes on
 * up to the neck and head. Left is +X for a model facing +Z (as Mixamo),
 * flipped when the toes point the other way. Null if it isn't a humanoid.
 */
function structuralBones(objs: Object3D[]): Keyed | null {
  const inRig = new Set(objs);
  const pos = new Map(objs.map((o) => [o, o.getWorldPosition(new Vector3())]));
  const P = (o: Object3D) => pos.get(o)!;
  const kids = (o: Object3D) => o.children.filter((c) => inRig.has(c));
  const subCache = new Map<Object3D, Object3D[]>();
  const sub = (o: Object3D): Object3D[] => {
    let s = subCache.get(o);
    if (!s) subCache.set(o, (s = [o, ...kids(o).flatMap(sub)]));
    return s;
  };
  const minY = (o: Object3D) => Math.min(...sub(o).map((n) => P(n).y));
  const maxY = (o: Object3D) => Math.max(...sub(o).map((n) => P(n).y));
  const ys = objs.map((o) => P(o).y);
  const H = Math.max(...ys) - Math.min(...ys);
  if (!(H > 1e-6)) return null;

  // Leg fork: a node with two chains reaching far down, on opposite sides.
  // (Relative to the node's height above the floor: chibi figures have short legs.)
  const floor = Math.min(...ys);
  const downKids = (o: Object3D) => {
    const above = P(o).y - floor;
    return above < 0.1 * H ? [] : kids(o).filter((c) => minY(c) < P(o).y - 0.6 * above);
  };
  const lowest = (o: Object3D) => sub(o).reduce((a, b) => (P(b).y < P(a).y ? b : a));
  let fork: Object3D | null = null;
  for (const o of objs) {
    const d = downKids(o);
    if (d.length < 2) continue;
    const xs = d.map((c) => P(lowest(c)).x - P(o).x);
    if (Math.min(...xs) < 0 && Math.max(...xs) > 0 && (!fork || sub(o).length > sub(fork).length)) fork = o;
  }
  if (!fork) return null;
  // The legs: the two chains from the fork that reach lowest. Other chains that
  // also hang down (coat tails, skirts, capes) don't hide the spine.
  const legKids = downKids(fork)
    .sort((a, b) => minY(a) - minY(b))
    .slice(0, 2);
  const notUp = (o: Object3D) => (o === fork ? legKids : downKids(o).filter((c) => !sub(c).includes(fork!)));
  // Hips: the fork, or the nearest node above it where the spine leaves upwards.
  const upKid = (o: Object3D) =>
    kids(o)
      .filter((c) => maxY(c) > P(o).y + 0.2 * H && !notUp(o).includes(c))
      .sort((a, b) => maxY(b) - maxY(a))[0];
  let hips: Object3D | null = fork;
  while (hips && !upKid(hips)) hips = hips.parent && inRig.has(hips.parent) ? hips.parent : null;
  if (!hips) return null;
  const hx = P(hips).x;

  /** Every node a chain walked through, zero-length duplicates included. */
  const walked = new Set<Object3D>();
  /** Follow the child chosen by `score` (highest wins) down to a leaf; skip zero-length duplicates. */
  const chain = (start: Object3D, score: (c: Object3D) => number) => {
    const path = [start];
    walked.add(start);
    for (let cur = start; ; ) {
      const ks = kids(cur);
      if (!ks.length) break;
      cur = ks.reduce((a, b) => (score(b) > score(a) ? b : a));
      walked.add(cur);
      if (P(cur).distanceToSquared(P(path[path.length - 1])) > 1e-10) path.push(cur);
      else path[path.length - 1] = cur; // same joint twice (helper bones): keep the deeper node
    }
    return path;
  };

  const byKey = new Map<string, Object3D>();
  const legs = legKids.map((c) => chain(c, (k) => -minY(k)));

  // Facing: toes point forward. Default +Z (left = +X).
  let facing = 1;
  const legParts = legs.map((p) => {
    const top = P(p[0]).y, ground = P(p[p.length - 1]).y, len = top - ground;
    let foot = p.findIndex((n, i) => i >= 2 && P(n).y < ground + 0.2 * len);
    if (foot < 0) foot = p.length - 1;
    let knee = -1;
    for (let i = 1; i < foot; i++) if (knee < 0 || Math.abs(P(p[i]).y - (top + ground) / 2) < Math.abs(P(p[knee]).y - (top + ground) / 2)) knee = i;
    const toe = foot + 1 < p.length ? p[foot + 1] : null;
    return { p, foot, knee, toe };
  });
  const toeDz = legParts.filter((l) => l.toe).map((l) => P(l.toe!).z - P(l.p[l.foot]).z);
  if (toeDz.length && toeDz.reduce((a, b) => a + b, 0) < 0) facing = -1;
  const sideOf = (x: number) => ((x - hx) * facing > 0 ? "L" : "R");

  for (const l of legParts) {
    if (l.knee < 1) return null; // no knee: not a leg
    const side = sideOf(P(lowest(l.p[0])).x);
    byKey.set(`upleg.${side}`, l.p[0]);
    byKey.set(`leg.${side}`, l.p[l.knee]);
    byKey.set(`foot.${side}`, l.p[l.foot]);
    if (l.toe) byKey.set(`toe.${side}`, l.toe);
  }
  if (!byKey.has("upleg.L") || !byKey.has("upleg.R")) return null;
  byKey.set("hips", hips);

  // Spine up to the head; arms leave it sideways.
  walked.clear();
  const up = chain(upKid(hips)!, (k) => maxY(k));
  const onSpine = new Set(walked);
  // How far a branch reaches from a point (arms may hang down, so not just sideways).
  const reachFrom = (from: Vector3) => (o: Object3D) => Math.max(...sub(o).map((n) => P(n).distanceTo(from)));
  const arms = new Map<string, { root: Object3D; at: number; reach: number }>();
  [hips, ...up].forEach((n, i) => {
    if (n === hips) return; // legs and tails leave the hips
    for (const c of kids(n)) {
      if (onSpine.has(c)) continue;
      const r = reachFrom(P(n))(c);
      const far = sub(c).reduce((a, b) => (P(b).distanceTo(P(n)) > P(a).distanceTo(P(n)) ? b : a));
      if (r < 0.2 * H || Math.abs(P(far).x - hx) < 0.05 * H || sub(c).length < 3) continue;
      // A branch hanging far below the hips is a coat tail, skirt or cape, not an arm.
      if (P(far).y < P(hips).y - 0.2 * H) continue;
      const side = sideOf(P(far).x);
      // The longest branch on each side is the arm (hair, capes, breasts are shorter).
      if (!arms.has(side) || r > arms.get(side)!.reach) arms.set(side, { root: c, at: i - 1, reach: r });
    }
  });
  const chestAt = Math.max(arms.get("L")?.at ?? -1, arms.get("R")?.at ?? -1);
  if (chestAt < 0) return null; // arms must leave the spine, not the hips
  const spine = up.slice(0, chestAt + 1);
  const headPath = up.slice(chestAt + 1);
  if (headPath.length >= 2) {
    byKey.set("neck", headPath[0]);
    byKey.set("head", headPath[1]);
  } else if (headPath.length === 1) byKey.set("head", headPath[0]);

  for (const [side, { root }] of arms) {
    const p = chain(root, reachFrom(P(root)));
    const seg = (i: number) => P(p[i]).distanceTo(P(p[i + 1]));
    let a = p;
    const armLen = p.slice(0, -1).reduce((n, _, i) => n + seg(i), 0);
    // A collar bone is short, or starts right next to the spine (long on chibi figures).
    const nearAxis = Math.abs(P(p[0]).x - hx) < 0.3 * Math.abs(P(p[1]).x - hx);
    if (p.length >= 4 && (seg(0) < 0.33 * armLen || nearAxis)) {
      byKey.set(`shoulder.${side}`, p[0]); // a short collar bone first
      a = p.slice(1);
    }
    if (a.length < 3) continue;
    const total = Math.max(...sub(a[0]).map((n) => P(n).distanceTo(P(a[0]))));
    const d = a.map((n) => P(n).distanceTo(P(a[0])) / total);
    const near = (target: number, from: number) => {
      let best = -1;
      for (let i = from; i < a.length; i++) if (best < 0 || Math.abs(d[i] - target) < Math.abs(d[best] - target)) best = i;
      return best;
    };
    const fore = near(0.4, 1);
    // The hand is where the fingers fork; without fingers, about three quarters along.
    let hand = a.findIndex((n, i) => i > fore && kids(n).length >= 2);
    if (hand < 0) hand = near(0.76, fore + 1);
    if (hand < 0) continue;
    byKey.set(`upperarm.${side}`, a[0]);
    byKey.set(`forearm.${side}`, a[fore]);
    byKey.set(`hand.${side}`, a[hand]);
  }

  // Sanity: legs start at the hips and go down, arms start well above them,
  // the head is on top. Anything else (a figure lying down, a creature) is
  // better reported than animated wrongly.
  const y = (k: string) => (byKey.has(k) ? P(byKey.get(k)!).y : NaN);
  const hy = P(hips).y;
  for (const s of ["L", "R"]) {
    if (!(Math.abs(y(`upleg.${s}`) - hy) < 0.25 * H && y(`foot.${s}`) < y(`leg.${s}`) && y(`leg.${s}`) < y(`upleg.${s}`))) return null;
    if (byKey.has(`upperarm.${s}`) && !(y(`upperarm.${s}`) > hy + 0.15 * H)) return null;
  }
  const top = byKey.get("head") ?? spine[spine.length - 1];
  if (!top || spine.some((n) => P(n).y > P(top).y + 1e-6) || !byKey.has("upperarm.L") || !byKey.has("upperarm.R")) return null;
  return { byKey, spine };
}

/** Body parts by bone name; by the skeleton's shape when the names don't tell. */
export function humanoidBones(objs: Object3D[]): Keyed {
  const named = keyedBones(objs);
  if (named.byKey.has("hips") && named.byKey.size >= 8) return named;
  try {
    const shaped = structuralBones(objs);
    if (shaped && shaped.byKey.size > named.byKey.size) return shaped;
  } catch (err) {
    console.warn("Skeleton shape check failed", err);
  }
  return named;
}

interface Pair {
  t: Object3D;
  s: Object3D;
  key: string;
}

function matchBones(src: Object3D[], tgt: Object3D[]): Pair[] {
  const S = humanoidBones(src);
  const T = humanoidBones(tgt);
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

