import { Bone, BufferAttribute, Matrix4, Quaternion, Skeleton, Vector3, type Object3D, type SkinnedMesh } from "three";
import { BODY_SPOTS } from "@/lib/attach/registry";
import type { FingerPose } from "@/types/scene";

/**
 * ✋ Finger bones (barmoq suyaklari).
 *
 * Many characters come with a single hand bone: the auto-rig makes one, and
 * plenty of game / Sketchfab rigs stop at the wrist. Then the hand is a solid
 * paddle that can't make a fist or hold anything.
 *
 * For each hand without fingers this adds five Mixamo-style finger chains
 * (thumb, index, middle, ring, pinky; three bones each) placed from the hand's
 * own vertices, and skins the finger vertices to them. Characters that already
 * have finger bones keep theirs. Either way the fingers are found and listed,
 * so the "Musht / Yoyish / Bosh barmoq" controls can bend them on any character.
 */

export const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"] as const;
export type FingerName = (typeof FINGERS)[number];

export const FINGER_LABELS: Record<FingerName, string> = {
  Thumb: "Bosh barmoq",
  Index: "Ko'rsatkich",
  Middle: "O'rta",
  Ring: "Nomsiz",
  Pinky: "Jimjiloq",
};

/** One finger bone and the axes the pose controls turn it around (in its own space). */
interface FingerBone {
  name: string;
  finger: FingerName;
  /** 0 = at the knuckle, 2 = the tip segment. */
  seg: number;
  rest: Quaternion;
  curlAxis: Vector3;
  spreadAxis: Vector3;
}

export interface HandRig {
  side: "L" | "R";
  /** Made by the program (true) or the model's own finger bones (false). */
  added: boolean;
  bones: FingerBone[];
}

export interface FingerRig {
  hands: HandRig[];
}

export const NO_FINGERS: FingerRig = { hands: [] };

/** A new finger bone as a segment for skinning (root space). */
interface FingerSeg {
  bone: Bone;
  /** Index of the hand bone in the skeleton. */
  hand: number;
  a: Vector3;
  b: Vector3;
  r: number;
  finger: number;
  /** Distance along the hand where the finger starts taking vertices, and the blend length. */
  region: number;
  soft: number;
}

const plain = (name: string) => name.replace(/([._]\d+)+$/, "").replace(/^.*:/, "");

function handBones(bones: Bone[]): { side: "L" | "R"; bone: Bone }[] {
  const out: { side: "L" | "R"; bone: Bone }[] = [];
  for (const side of ["L", "R"] as const) {
    const spot = BODY_SPOTS.find((s) => s.id === `hand${side}`)!;
    for (const p of spot.patterns) {
      const b = bones.find((x) => p.test(plain(x.name)) && !/thumb|index|middle|ring|pinky|finger/i.test(x.name));
      if (b) {
        out.push({ side, bone: b });
        break;
      }
    }
  }
  return out;
}

/** The skeleton most of the model uses (the one with the most bones). */
function mainSkeleton(root: Object3D): Skeleton | null {
  let best: Skeleton | null = null;
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (m.isSkinnedMesh && m.skeleton && (!best || m.skeleton.bones.length > best.bones.length)) best = m.skeleton;
  });
  return best;
}

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

const quantile = (a: number[], q: number) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
};

/** Main direction of a cloud of vectors (power iteration on their covariance). */
function principal(vs: Vector3[], fallback: Vector3): Vector3 {
  if (vs.length < 3) return fallback.clone();
  const c = [0, 0, 0, 0, 0, 0]; // xx xy xz yy yz zz
  for (const v of vs) {
    c[0] += v.x * v.x;
    c[1] += v.x * v.y;
    c[2] += v.x * v.z;
    c[3] += v.y * v.y;
    c[4] += v.y * v.z;
    c[5] += v.z * v.z;
  }
  const x = fallback.clone();
  for (let i = 0; i < 30; i++) {
    x.set(c[0] * x.x + c[1] * x.y + c[2] * x.z, c[1] * x.x + c[3] * x.y + c[4] * x.z, c[2] * x.x + c[4] * x.y + c[5] * x.z);
    if (x.lengthSq() < 1e-20) return fallback.clone();
    x.normalize();
  }
  return x;
}

/** Root-space rest position of a bone. */
const posIn = (b: Object3D, rootInv: Matrix4) => new Vector3().setFromMatrixPosition(new Matrix4().multiplyMatrices(rootInv, b.matrixWorld));
const quatIn = (b: Object3D, rootInv: Matrix4) => {
  const q = new Quaternion();
  new Matrix4().multiplyMatrices(rootInv, b.matrixWorld).decompose(new Vector3(), q, new Vector3());
  return q;
};

/**
 * Which way the palm faces: the side of the hand's plane that looks down and
 * towards the body (palms-down T-pose, palms-in A-pose). `n` is flipped to it.
 */
function palmSide(n: Vector3, hand: Vector3, bodyCentre: Vector3) {
  const toBody = new Vector3(bodyCentre.x - hand.x, 0, bodyCentre.z - hand.z).normalize();
  const want = new Vector3(0, -1, 0).add(toBody);
  if (n.dot(want) < 0) n.negate();
  return n;
}

interface HandFrame {
  /** Wrist → fingertips. */
  f: Vector3;
  /** Across the knuckles, pointing to the thumb side. */
  u: Vector3;
  /** Out of the palm. */
  n: Vector3;
}

/** Finger directions for the pose controls of one hand. */
function axesFor(bone: Bone, rootInv: Matrix4, frame: HandFrame, along: Vector3) {
  const qWorld = quatIn(bone, rootInv).invert();
  // Curl: turn "along" towards the palm. Spread: turn it towards the thumb side.
  const curl = new Vector3().crossVectors(along, frame.n).normalize();
  const spread = new Vector3().crossVectors(along, frame.u).normalize().negate();
  if (curl.lengthSq() < 0.5) curl.copy(frame.u);
  if (spread.lengthSq() < 0.5) spread.copy(frame.n);
  return { curlAxis: curl.applyQuaternion(qWorld), spreadAxis: spread.applyQuaternion(qWorld) };
}

/**
 * The model's own finger chains under a hand. Named ones (Mixamo
 * LeftHandIndex1 → 2 → 3, biped Finger0…Finger4) by name; otherwise any
 * chains of two or more bones: the one starting nearest the wrist is the
 * thumb, the rest go index → pinky from the thumb's side.
 */
function ownFingers(hand: Bone, rootInv: Matrix4): { finger: FingerName; chain: Bone[] }[] {
  const chains: Bone[][] = [];
  for (const child of hand.children) {
    if (!(child as Bone).isBone) continue;
    const chain: Bone[] = [];
    for (let b: Object3D | undefined = child; b && (b as Bone).isBone; b = b.children.find((c) => (c as Bone).isBone)) chain.push(b as Bone);
    if (chain.length >= 2) chains.push(chain);
  }
  if (chains.length < 3) return [];
  const named = (c: Bone[]): FingerName | null => {
    const n = c[0].name.toLowerCase();
    const byName = FINGERS.find((f) => n.includes(f.toLowerCase()));
    if (byName) return byName;
    // Biped: Finger0 (thumb) … Finger4 (pinky); the chain's first bone may be "Finger0" or "Finger01".
    const biped = /finger[\W_]?([0-4])/.exec(n);
    return biped ? FINGERS[Number(biped[1])] : null;
  };
  const out: { finger: FingerName; chain: Bone[] }[] = [];
  for (const c of chains) {
    const f = named(c);
    if (f && !out.some((o) => o.finger === f)) out.push({ finger: f, chain: c });
  }
  if (out.length >= 3) return out;
  // No usable names: by position.
  const H = posIn(hand, rootInv);
  const starts = chains.map((c) => posIn(c[0], rootInv));
  const thumbI = starts.reduce((best, p, i) => (p.distanceTo(H) < starts[best].distanceTo(H) ? i : best), 0);
  const rest = chains.map((c, i) => ({ c, p: starts[i] })).filter((_, i) => i !== thumbI);
  rest.sort((a, b) => a.p.distanceTo(starts[thumbI]) - b.p.distanceTo(starts[thumbI]));
  const res: { finger: FingerName; chain: Bone[] }[] = [{ finger: "Thumb", chain: chains[thumbI] }];
  rest.slice(0, 4).forEach((r, i) => res.push({ finger: FINGERS[i + 1], chain: r.c }));
  return res;
}

/**
 * Find the fingers of every hand, adding finger bones where the hand has none
 * (`add`). Call on the model fresh from the file (rest pose), after the
 * auto-rig. Vertices marked rigid (a held sword) are left on the hand.
 */
export function applyFingerBones(root: Object3D, add: boolean): FingerRig {
  const skeleton = mainSkeleton(root);
  if (!skeleton) return NO_FINGERS;
  root.updateMatrixWorld(true);
  const rootInv = new Matrix4().copy(root.matrixWorld).invert();
  const bones = skeleton.bones;
  const hands = handBones(bones);
  if (!hands.length) return NO_FINGERS;
  const hipsBone = bones.find((b) => /hips$|pelvis$/i.test(plain(b.name))) ?? bones[0];
  const bodyCentre = posIn(hipsBone, rootInv);

  const meshes: SkinnedMesh[] = [];
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (m.isSkinnedMesh && m.skeleton === skeleton) meshes.push(m);
  });

  const result: HandRig[] = [];
  const added: Bone[] = [];
  /** Per new finger bone: segment for skinning, in root space. */
  const segs: FingerSeg[] = [];

  for (const { side, bone: hand } of hands) {
    const H = posIn(hand, rootInv);
    const fore = hand.parent && (hand.parent as Bone).isBone ? hand.parent : null;
    const E = fore ? posIn(fore, rootInv) : H.clone().add(new Vector3(side === "L" ? -0.2 : 0.2, 0, 0));
    const foreLen = Math.max(H.distanceTo(E), 1e-6);
    const own = ownFingers(hand, rootInv);

    if (own.length >= 3) {
      // The model's own fingers: just list them for the pose controls.
      const tips = own.map((o) => posIn(o.chain[o.chain.length - 1], rootInv));
      const f = tips.reduce((s, t) => s.add(t.clone().sub(H)), new Vector3()).normalize();
      const index = own.find((o) => o.finger === "Index") ?? own[0];
      const pinky = own.find((o) => o.finger === "Pinky") ?? own[own.length - 1];
      const u = posIn(index.chain[0], rootInv).sub(posIn(pinky.chain[0], rootInv));
      u.addScaledVector(f, -u.dot(f)).normalize();
      const n = palmSide(new Vector3().crossVectors(f, u).normalize(), H, bodyCentre);
      const frame: HandFrame = { f, u, n };
      const list: FingerBone[] = [];
      for (const { finger, chain } of own)
        chain.slice(0, 3).forEach((b, seg) => {
          const next = chain[seg + 1];
          const along = next ? posIn(next, rootInv).sub(posIn(b, rootInv)).normalize() : f.clone();
          list.push({ name: b.name, finger, seg, rest: b.quaternion.clone(), ...axesFor(b, rootInv, frame, along) });
        });
      result.push({ side, added: false, bones: list });
      continue;
    }
    if (!add) continue;

    // Vertices of this hand (mostly moved by the hand bone), past the wrist.
    const hi = bones.indexOf(hand);
    const f = H.clone().sub(E).normalize();
    const pts: Vector3[] = [];
    const v = new Vector3();
    for (const mesh of meshes) {
      const g = mesh.geometry;
      const pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      if (!si || !sw) continue;
      const toModel = new Matrix4().multiplyMatrices(rootInv, mesh.bindMatrix);
      const step = Math.max(1, Math.floor(pos.count / 60000));
      for (let i = 0; i < pos.count; i += step) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === hi) w += sw.getComponent(i, k);
        if (w < 0.4) continue;
        v.fromBufferAttribute(pos, i).applyMatrix4(toModel);
        const t = v.clone().sub(H).dot(f);
        if (t > -0.05 * foreLen && t < 1.2 * foreLen) pts.push(v.clone());
      }
    }
    const ts = pts.map((p) => p.clone().sub(H).dot(f));
    let T = quantile(ts, 0.97);
    if (pts.length < 12 || T < 0.15 * foreLen) T = 0.7 * foreLen; // no hand mesh to measure: usual proportions
    // Across the hand: the main direction of the finger area, seen down the hand.
    const lateral = pts
      .filter((_, i) => ts[i] > 0.5 * T)
      .map((p) => {
        const w = p.clone().sub(H);
        return w.addScaledVector(f, -w.dot(f));
      });
    const guess = new Vector3(0, 0, 1).addScaledVector(f, -f.z).normalize();
    let u = principal(lateral, guess.lengthSq() > 0.1 ? guess : new Vector3(0, 1, 0));
    u.addScaledVector(f, -u.dot(f)).normalize();
    const us = lateral.map((w) => w.dot(u));
    let uMin = quantile(us, 0.08), uMax = quantile(us, 0.92);
    if (uMax - uMin < 0.15 * T) {
      const mid = (uMax + uMin) / 2;
      uMin = mid - 0.22 * T;
      uMax = mid + 0.22 * T;
    }
    let n = new Vector3().crossVectors(f, u).normalize();
    const nMid = lateral.length ? quantile(lateral.map((w) => w.dot(n)), 0.5) : 0;
    // The thumb is on the front side (model faces +Z) — or, with the palms
    // facing forward, on the side away from the body.
    let thumbSign = u.z;
    if (Math.abs(u.z) < 0.35) thumbSign = u.dot(new Vector3(H.x - bodyCentre.x, 0, H.z - bodyCentre.z));
    if (thumbSign < 0) {
      u = u.negate();
      [uMin, uMax] = [-uMax, -uMin];
      n.negate();
    }
    n = palmSide(n, H, bodyCentre);
    const frame: HandFrame = { f, u, n };
    const width = uMax - uMin;
    const centre = H.clone().addScaledVector(n, nMid);
    const knuckleT = 0.5 * T;
    const fingerLen = 0.5 * T;
    const r = Math.max((width / 4) * 0.7, 1e-5);

    const list: FingerBone[] = [];
    const addChain = (finger: FingerName, base: Vector3, dir: Vector3, len: number, rad: number) => {
      const joints = [0, 0.45, 0.75, 1].map((s) => base.clone().addScaledVector(dir, s * len));
      let up: Object3D = hand;
      const name0 = /hand$/i.test(hand.name) ? hand.name : `${hand.name}_`;
      for (let seg = 0; seg < 3; seg++) {
        const b = new Bone();
        b.name = `${name0}${finger}${seg + 1}`;
        up.add(b);
        up.updateMatrixWorld(true);
        b.position.copy(root.localToWorld(joints[seg].clone()));
        up.worldToLocal(b.position);
        b.updateMatrixWorld(true);
        added.push(b);
        segs.push({ bone: b, hand: hi, a: joints[seg], b: joints[seg + 1], r: rad, finger: FINGERS.indexOf(finger), region: finger === "Thumb" ? 0.1 * T : knuckleT - 0.12 * T, soft: 0.12 * T });
        list.push({ name: b.name, finger, seg, rest: b.quaternion.clone(), ...axesFor(b, rootInv, frame, dir) });
        up = b;
      }
    };
    // Four fingers side by side from the knuckles, index next to the thumb.
    const lens: Record<FingerName, number> = { Thumb: 0.62, Index: 0.92, Middle: 1, Ring: 0.94, Pinky: 0.76 };
    (["Index", "Middle", "Ring", "Pinky"] as const).forEach((finger, i) => {
      const across = uMax - (i + 0.5) * (width / 4);
      const base = centre.clone().addScaledVector(f, knuckleT).addScaledVector(u, across);
      addChain(finger, base, f, fingerLen * lens[finger], r);
    });
    // Thumb: from the base of the palm on the thumb side, out at an angle.
    const thumbBase = centre.clone().addScaledVector(f, 0.12 * T).addScaledVector(u, uMax - 0.1 * width).addScaledVector(n, 0.15 * r);
    const thumbDir = f.clone().multiplyScalar(0.75).addScaledVector(u, 0.6).addScaledVector(n, 0.25).normalize();
    addChain("Thumb", thumbBase, thumbDir, fingerLen * lens.Thumb, r * 1.25);
    result.push({ side, added: true, bones: list });
  }

  if (added.length) skinFingers(root, skeleton, meshes, added, segs);
  return { hands: result };
}

/** Move the finger vertices from the hand bone onto the new finger bones. */
function skinFingers(
  root: Object3D,
  skeleton: Skeleton,
  meshes: SkinnedMesh[],
  added: Bone[],
  segs: FingerSeg[],
) {
  root.updateMatrixWorld(true);
  const rootInv = new Matrix4().copy(root.matrixWorld).invert();
  const first = skeleton.bones.length;
  const extended = new Skeleton(
    [...skeleton.bones, ...added],
    [...skeleton.boneInverses, ...added.map((b) => new Matrix4().copy(b.matrixWorld).invert())],
  );
  const v = new Vector3(), ab = new Vector3(), ap = new Vector3();
  const handPos = new Map<number, { H: Vector3; f: Vector3 }>();
  for (const s of segs)
    if (!handPos.has(s.hand)) {
      const hb = skeleton.bones[s.hand];
      const H = posIn(hb, rootInv);
      const E = hb.parent ? posIn(hb.parent, rootInv) : H.clone().add(new Vector3(0, 1, 0));
      handPos.set(s.hand, { H, f: H.clone().sub(E).normalize() });
    }

  for (const mesh of meshes) {
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const oldI = g.attributes.skinIndex, oldW = g.attributes.skinWeight;
    if (!oldI || !oldW) continue;
    const rigid = g.userData.rigidVerts as Uint8Array | undefined;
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
      if (!rigid?.[i]) {
        v.fromBufferAttribute(pos, i).applyMatrix4(toModel);
        // Nearest segment of each finger.
        const best = new Map<number, { d: number; s: (typeof segs)[number] }>();
        for (const s of segs) {
          const wh = inf.get(s.hand);
          if (!wh) continue;
          ab.subVectors(s.b, s.a);
          const t = Math.min(1, Math.max(0, ap.subVectors(v, s.a).dot(ab) / Math.max(ab.lengthSq(), 1e-12)));
          const d = s.a.clone().addScaledVector(ab, t).distanceTo(v) / s.r;
          const key = s.hand * 8 + s.finger;
          const cur = best.get(key);
          if (!cur || d < cur.d) best.set(key, { d, s });
        }
        const ranked = [...best.values()].sort((x, y) => x.d - y.d).slice(0, 2);
        if (ranked.length && ranked[0].d < 2.2) {
          const s0 = ranked[0].s;
          const hp = handPos.get(s0.hand)!;
          const t = v.clone().sub(hp.H).dot(hp.f);
          // Past the knuckles (thumb: past its base), and near a finger.
          const region = smooth((t - s0.region) / (s0.soft + 1e-9));
          const near = smooth((2.2 - ranked[0].d) / 1.2);
          const share = region * near;
          if (share > 0.01) {
            const wh = inf.get(s0.hand)!;
            const moved = wh * share;
            inf.set(s0.hand, wh - moved);
            // Split between the two nearest fingers so fused fingers (mittens) bend softly.
            const w0 = 1 / (ranked[0].d * ranked[0].d + 0.05);
            const w1 = ranked[1] && ranked[1].d < 1.6 ? 1 / (ranked[1].d * ranked[1].d + 0.05) : 0;
            const tot = w0 + w1;
            const put = (s: (typeof segs)[number], w: number) => {
              const bi = first + added.indexOf(s.bone);
              inf.set(bi, (inf.get(bi) ?? 0) + w);
            };
            put(s0, (moved * w0) / tot);
            if (w1) put(ranked[1].s, (moved * w1) / tot);
          }
        }
      }
      const top = [...inf].filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]).slice(0, 4);
      const sum = top.reduce((t, x) => t + x[1], 0) || 1;
      top.forEach(([bi, w], k) => {
        idx[i * 4 + k] = bi;
        wts[i * 4 + k] = w / sum;
      });
      if (!top.length) wts[i * 4] = 1;
    }
    g.setAttribute("skinIndex", new BufferAttribute(idx, 4));
    g.setAttribute("skinWeight", new BufferAttribute(wts, 4));
    mesh.bind(extended, mesh.bindMatrix);
  }
}

// ---------- the pose controls ----------

const DEG = Math.PI / 180;
const qa = new Quaternion();
/** How much each segment bends for a full fist (degrees). */
const CURL: Record<FingerName, number[]> = {
  Thumb: [25, 35, 40],
  Index: [80, 95, 65],
  Middle: [85, 100, 65],
  Ring: [85, 100, 65],
  Pinky: [85, 100, 65],
};
/** Spread per finger (degrees at full spread); + = towards the thumb. */
const SPREAD: Record<FingerName, number> = { Thumb: 25, Index: 12, Middle: 2, Ring: -9, Pinky: -18 };

export const DEFAULT_FINGER_POSE: FingerPose = { curl: 0, spread: 0, thumb: 0 };

export const isNeutralPose = (p: FingerPose | null | undefined) => !p || (!p.curl && !p.spread && !p.thumb);

/** Put the finger bones back in their rest pose (before the clips play, so bends don't add up). */
export function resetFingers(root: Object3D, rig: FingerRig) {
  for (const hand of rig.hands) for (const b of hand.bones) root.getObjectByName(b.name)?.quaternion.copy(b.rest);
}

/** Bend the fingers on top of the current pose (after the animation is applied). */
export function poseFingers(root: Object3D, rig: FingerRig, pose: FingerPose | null | undefined) {
  if (isNeutralPose(pose)) return;
  const { curl, spread, thumb } = pose!;
  for (const hand of rig.hands)
    for (const b of hand.bones) {
      const bone = root.getObjectByName(b.name);
      if (!bone) continue;
      const amount = b.finger === "Thumb" ? thumb : curl;
      const bend = CURL[b.finger][b.seg] * amount * DEG;
      if (bend) bone.quaternion.multiply(qa.setFromAxisAngle(b.curlAxis, bend));
      if (b.seg === 0 && spread) bone.quaternion.multiply(qa.setFromAxisAngle(b.spreadAxis, SPREAD[b.finger] * spread * DEG));
    }
}

/** Short description for the UI: how many fingers each hand has and where they came from. */
export function describeFingers(rig: FingerRig): string {
  if (!rig.hands.length) return "Qo'l suyagi topilmadi";
  return rig.hands
    .map((h) => {
      const fingers = new Set(h.bones.map((b) => b.finger)).size;
      return `${h.side === "L" ? "Chap" : "O'ng"} qo'l: ${fingers} barmoq (${h.added ? "qo'shildi" : "modelda bor edi"})`;
    })
    .join(" · ");
}
