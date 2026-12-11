import { Box3, Matrix3, Quaternion, Vector3, type Bone, type Mesh, type Object3D } from "three";
import { CHANNEL_COUNT, FACE_CHANNELS, channelIndex, sidesOf } from "./channels";
import type { FaceFrame } from "./evaluate";

/**
 * 🙂 Face rig: what a model's face can do, and how face channels reach it.
 *
 * Detection runs once per loaded model (on the file's own scene) and never
 * changes the model. Each placed copy then gets a binding (bindFace) that
 * holds direct references to its meshes and bones, so applying a frame does
 * no traversal and no allocation.
 *
 * Supported:
 *  - Morph targets / blendshapes with ARKit, Character Creator, VRM-like or
 *    plain names ("Smile", "Blink"), on any number of meshes (head, teeth, lashes…).
 *  - Whole-expression morphs ("Angry", "Sad", "Surprised") driven by the expression weight.
 *  - Facial bones: jaw, upper eyelids, brows.
 * Ownership: while the face is on, it sets the morphs and facial bones it maps
 * (an imported clip's facial tracks are overridden there); everything else is untouched.
 */

export type FaceBoneKind = "jaw" | "lidL" | "lidR" | "browL" | "browR";

export interface FaceMorphSlot {
  /** Index of the mesh in scene traversal order (the same in every clone). */
  mesh: number;
  morph: number;
  morphName: string;
  channels: number[];
  expressions: string[];
}

export interface FaceBoneSlot {
  name: string;
  kind: FaceBoneKind;
  /** Rotation direction that closes a lid / opens the jaw (found by testing). */
  sign: 1 | -1;
  rest: Quaternion;
  restPos: Vector3;
}

export interface FaceRig {
  morphs: FaceMorphSlot[];
  bones: FaceBoneSlot[];
  /** Channels the model can show (by morph or bone). */
  supported: boolean[];
  /** Morph targets that matched nothing (reported, not used). */
  unmatched: string[];
  morphTotal: number;
  morphMeshes: number;
  skeletonBones: number;
  /** Rough face size in the scene's own units (for brow movement). */
  faceSize: number;
}

/** Words of a morph / bone name, lower-case, with its side pulled out. */
export function parseName(raw: string): { base: string; side: "l" | "r" | null } {
  const name = raw.replace(/^.*[.:|]/, ""); // "blendShape1.jawOpen", "Head:Smile"
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .map((w) => w.toLowerCase())
    .filter(Boolean);
  let side: "l" | "r" | null = null;
  const rest = words.filter((w) => {
    if (w === "l" || w === "left") return ((side = "l"), false);
    if (w === "r" || w === "right") return ((side = "r"), false);
    return true;
  });
  return { base: rest.join(""), side };
}

/** Channel base names ("mouthsmile") → channel base ("mouthSmile"). */
const CHANNEL_BASES = new Map<string, string>();
for (const c of FACE_CHANNELS) {
  const { base } = sidesOf(c);
  CHANNEL_BASES.set(base.toLowerCase(), base);
}

/** Other naming schemes → channel base. */
const ALIASES: Record<string, string> = {
  blink: "eyeBlink",
  eyeclose: "eyeBlink",
  eyesclosed: "eyeBlink",
  eyeclosed: "eyeBlink",
  fcleyeclose: "eyeBlink",
  eyesquint: "eyeSquint",
  eyewide: "eyeWide",
  eyewiden: "eyeWide",
  browraiseinner: "browInnerUp",
  browinnerraise: "browInnerUp",
  browraiseouter: "browOuterUp",
  browouterraise: "browOuterUp",
  browraise: "browOuterUp",
  browsup: "browOuterUp",
  browdrop: "browDown",
  browlower: "browDown",
  browsdown: "browDown",
  cheekraise: "cheekSquint",
  cheekpuff: "cheekPuff",
  nosesneer: "noseSneer",
  mouthopen: "jawOpen",
  jawdrop: "jawOpen",
  smile: "mouthSmile",
  mouthsmile: "mouthSmile",
  frown: "mouthFrown",
  mouthfrown: "mouthFrown",
  mouthpucker: "mouthPucker",
  pucker: "mouthPucker",
  mouthfunnel: "mouthFunnel",
  funnel: "mouthFunnel",
  mouthpress: "mouthPress",
  mouthstretch: "mouthStretch",
  mouthdimple: "mouthDimple",
  mouthupperup: "mouthUpperUp",
  mouthlowerdown: "mouthLowerDown",
  tongueout: "tongueOut",
};

/** Whole-expression morph names → expression preset id. */
const EXPRESSION_MORPHS: Record<string, string> = {
  happy: "happy",
  joy: "happy",
  fcl_all_joy: "happy",
  sad: "sad",
  sorrow: "sad",
  angry: "angry",
  anger: "angry",
  mad: "angry",
  fear: "fear",
  scared: "fear",
  afraid: "fear",
  surprise: "surprise",
  surprised: "surprise",
  disgust: "disgust",
  disgusted: "disgust",
  laugh: "laughing",
  laughing: "laughing",
  cry: "crying",
  crying: "crying",
};

/** Channels and expressions one morph name drives. */
export function matchMorph(raw: string): { channels: number[]; expressions: string[] } {
  const { base, side } = parseName(raw);
  const expr = EXPRESSION_MORPHS[base] ?? EXPRESSION_MORPHS[base.replace(/^fclall/, "")];
  if (expr && !side) return { channels: [], expressions: [expr] };
  const ch = CHANNEL_BASES.get(base) ?? ALIASES[base] ?? ALIASES[base.replace(/^(fcl|mth|eye)/, "")];
  if (!ch) return { channels: [], expressions: [] };
  const single = channelIndex(ch);
  if (single >= 0) return { channels: [single], expressions: [] };
  const l = channelIndex(`${ch}Left`), r = channelIndex(`${ch}Right`);
  if (side === "l") return { channels: [l], expressions: [] };
  if (side === "r") return { channels: [r], expressions: [] };
  return { channels: [l, r], expressions: [] }; // one morph for both sides
}

const isBone = (o: Object3D) => (o as Bone).isBone === true;
const END = /end|nub|tip|_end$|target/i;

function sideOfBone(name: string): "L" | "R" | null {
  const s = parseName(name).side;
  return s === "l" ? "L" : s === "r" ? "R" : null;
}

/** Which way a rotation about the bone's local X moves its tip down. */
function closingSign(bone: Object3D): 1 | -1 {
  const child = bone.children.find(isBone);
  const tip = new Vector3();
  const local = child ? child.position.clone() : new Vector3(0, 0, 1);
  if (local.lengthSq() < 1e-12) local.set(0, 0, 1);
  const before = bone.quaternion.clone();
  const yAt = (angle: number) => {
    bone.quaternion.copy(before).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), angle));
    bone.updateWorldMatrix(true, false);
    return tip.copy(local).applyMatrix4(bone.matrixWorld).y;
  };
  const down = yAt(0.3) < yAt(-0.3);
  bone.quaternion.copy(before);
  bone.updateWorldMatrix(true, false);
  return down ? 1 : -1;
}

/** Looks at a loaded model (the file's own scene) and finds its face controls. Read-only. */
export function findFaceRig(scene: Object3D): FaceRig {
  const morphs: FaceMorphSlot[] = [];
  const unmatched: string[] = [];
  const bones: FaceBoneSlot[] = [];
  const supported = new Array<boolean>(CHANNEL_COUNT).fill(false);
  let morphTotal = 0, morphMeshes = 0, skeletonBones = 0, index = 0;
  scene.updateWorldMatrix(true, true);
  const found: Partial<Record<FaceBoneKind, Object3D>> = {};
  scene.traverse((o) => {
    const i = index++;
    const dict = (o as Mesh).morphTargetDictionary;
    if ((o as Mesh).isMesh && dict && Object.keys(dict).length) {
      morphMeshes++;
      for (const [morphName, morph] of Object.entries(dict)) {
        morphTotal++;
        const m = matchMorph(morphName);
        if (!m.channels.length && !m.expressions.length) {
          if (unmatched.length < 200) unmatched.push(morphName);
          continue;
        }
        for (const c of m.channels) supported[c] = true;
        morphs.push({ mesh: i, morph, morphName, ...m });
      }
    }
    if (!isBone(o)) return;
    skeletonBones++;
    const n = o.name;
    if (END.test(n)) return;
    const side = sideOfBone(n);
    if (/jaw/i.test(n) && !found.jaw) found.jaw = o;
    else if (/lid/i.test(n) && !/lower|bot/i.test(n) && side && !found[`lid${side}`]) found[`lid${side}`] = o;
    else if (/brow/i.test(n) && side && !found[`brow${side}`]) found[`brow${side}`] = o;
  });
  for (const [kind, bone] of Object.entries(found) as [FaceBoneKind, Object3D][]) {
    const sign = kind === "jaw" || kind.startsWith("lid") ? closingSign(bone) : 1;
    bones.push({ name: bone.name, kind, sign, rest: bone.quaternion.clone(), restPos: bone.position.clone() });
    const chans =
      kind === "jaw" ? ["jawOpen"] :
      kind === "lidL" ? ["eyeBlinkLeft", "eyeSquintLeft", "eyeWideLeft"] :
      kind === "lidR" ? ["eyeBlinkRight", "eyeSquintRight", "eyeWideRight"] :
      kind === "browL" ? ["browDownLeft", "browOuterUpLeft", "browInnerUp"] :
      ["browDownRight", "browOuterUpRight", "browInnerUp"];
    for (const c of chans) supported[channelIndex(c)] = true;
  }
  const size = new Box3().setFromObject(scene).getSize(new Vector3());
  return { morphs, bones, supported, unmatched, morphTotal, morphMeshes, skeletonBones, faceSize: Math.max(size.y, 1e-6) * 0.12 };
}

export type FaceLevel = "full" | "partial" | "bones" | "expressions" | "none";

export interface FaceReport {
  level: FaceLevel;
  supportedCount: number;
  lines: string[];
}

/** Plain-language compatibility report (Uzbek, for the Face tab). */
export function describeFace(rig: FaceRig | null, clipCount = 0): FaceReport {
  if (!rig) return { level: "none", supportedCount: 0, lines: ["Model yuklanmadi."] };
  const supportedCount = rig.supported.filter(Boolean).length;
  const exprMorphs = [...new Set(rig.morphs.flatMap((m) => m.expressions))];
  const lines: string[] = [];
  lines.push(`Skelet: ${rig.skeletonBones} ta suyak · animatsiyalar: ${clipCount} ta`);
  lines.push(
    rig.morphTotal
      ? `Morph target (blendshape): ${rig.morphTotal} ta, ${rig.morphMeshes} ta meshda · ishlatiladi: ${rig.morphs.length} ta`
      : "Morph target (blendshape) yo'q",
  );
  if (exprMorphs.length) lines.push(`Tayyor ifoda morphlari: ${exprMorphs.join(", ")}`);
  lines.push(rig.bones.length ? `Yuz suyaklari: ${rig.bones.map((b) => `${b.name} (${b.kind})`).join(", ")}` : "Yuz suyaklari (jag', qovoq, qosh) yo'q");
  lines.push(`Boshqariladigan yuz kanallari: ${supportedCount} / ${CHANNEL_COUNT}`);
  let level: FaceLevel;
  if (supportedCount >= 25) level = "full";
  else if (rig.morphs.some((m) => m.channels.length)) level = "partial";
  else if (rig.bones.length) level = "bones";
  else if (exprMorphs.length) level = "expressions";
  else level = "none";
  if (level === "none")
    lines.push(
      "⚠ Bu personajda yuz rigi yo'q: ifodalar ko'rinmaydi. Avtomatik yaratish: jag' va qovoq suyaklarini qo'shish mumkin (keyingi bosqich); to'liq blendshape yaratish brauzerda real emas — Blender / Character Creator / ARKit bilan eksport qilingan model ishlating.",
    );
  return { level, supportedCount, lines };
}

/** One placed copy's face: direct references to its meshes and bones. */
export interface FaceBinding {
  rig: FaceRig;
  meshes: (Mesh | null)[];
  bones: (Object3D | null)[];
  /** Brow lift direction per bone in its parent's space, scaled to the face. */
  browDir: (Vector3 | null)[];
  dirty: boolean;
}

/** Binds a rig to a clone of the scene it was found on (same tree). */
export function bindFace(root: Object3D, rig: FaceRig): FaceBinding {
  const byIndex: Object3D[] = [];
  root.traverse((o) => void byIndex.push(o));
  const meshes = rig.morphs.map((m) => {
    const o = byIndex[m.mesh] as Mesh | undefined;
    return o?.morphTargetInfluences && m.morph < o.morphTargetInfluences.length ? o : null;
  });
  root.updateWorldMatrix(true, true);
  const bones = rig.bones.map((b) => root.getObjectByName(b.name) ?? null);
  const browDir = rig.bones.map((b, i) => {
    const bone = bones[i];
    if (!bone || !b.kind.startsWith("brow") || !bone.parent) return null;
    // World "up" in the parent's space; parent scale is undone by the inverse.
    const inv = new Matrix3().setFromMatrix4(bone.parent.matrixWorld).invert();
    const rootScale = new Vector3().setFromMatrixScale(root.matrixWorld).y || 1;
    return new Vector3(0, 1, 0).applyMatrix3(inv).multiplyScalar(rig.faceSize * rootScale * 0.08);
  });
  return { rig, meshes, bones, browDir, dirty: false };
}

const X = new Vector3(1, 0, 0);
const tmpQ = new Quaternion();
const ch = (name: string) => channelIndex(name);
const C = {
  jaw: ch("jawOpen"),
  blinkL: ch("eyeBlinkLeft"), blinkR: ch("eyeBlinkRight"),
  squintL: ch("eyeSquintLeft"), squintR: ch("eyeSquintRight"),
  wideL: ch("eyeWideLeft"), wideR: ch("eyeWideRight"),
  inner: ch("browInnerUp"),
  outerL: ch("browOuterUpLeft"), outerR: ch("browOuterUpRight"),
  downL: ch("browDownLeft"), downR: ch("browDownRight"),
};

/** Puts one evaluated face frame on the copy. */
export function applyFace(b: FaceBinding, f: FaceFrame): void {
  const v = f.channels;
  const { morphs, bones } = b.rig;
  for (let i = 0; i < morphs.length; i++) {
    const mesh = b.meshes[i];
    if (!mesh) continue;
    const slot = morphs[i];
    let value = 0;
    for (const c of slot.channels) if (v[c] > value) value = v[c];
    for (const e of slot.expressions) if ((f.expressions[e] ?? 0) > value) value = f.expressions[e];
    mesh.morphTargetInfluences![slot.morph] = value;
  }
  for (let i = 0; i < bones.length; i++) {
    const bone = b.bones[i];
    if (!bone) continue;
    const s = bones[i];
    bone.quaternion.copy(s.rest);
    bone.position.copy(s.restPos);
    let angle = 0;
    if (s.kind === "jaw") angle = 0.38 * v[C.jaw];
    else if (s.kind === "lidL") angle = 0.55 * v[C.blinkL] + 0.12 * v[C.squintL] - 0.15 * v[C.wideL];
    else if (s.kind === "lidR") angle = 0.55 * v[C.blinkR] + 0.12 * v[C.squintR] - 0.15 * v[C.wideR];
    if (angle) bone.quaternion.multiply(tmpQ.setFromAxisAngle(X, angle * s.sign));
    const dir = b.browDir[i];
    if (dir) {
      const lift = s.kind === "browL" ? 0.6 * v[C.inner] + v[C.outerL] - v[C.downL] : 0.6 * v[C.inner] + v[C.outerR] - v[C.downR];
      bone.position.addScaledVector(dir, lift);
    }
  }
  b.dirty = true;
}

/** Back to neutral once after the face was turned off (clips keep their own facial motion). */
export function resetFace(b: FaceBinding): void {
  if (!b.dirty) return;
  for (let i = 0; i < b.rig.morphs.length; i++) {
    const mesh = b.meshes[i];
    if (mesh) mesh.morphTargetInfluences![b.rig.morphs[i].morph] = 0;
  }
  for (let i = 0; i < b.rig.bones.length; i++) {
    const bone = b.bones[i];
    if (!bone) continue;
    bone.quaternion.copy(b.rig.bones[i].rest);
    bone.position.copy(b.rig.bones[i].restPos);
  }
  b.dirty = false;
}
