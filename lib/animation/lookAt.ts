import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from "three";
import { poseAt } from "@/lib/animation";
import { boneKey } from "@/lib/animation/retarget";
import type { LookKey, LookSettings, ModelObject, SceneObject, Vec3 } from "@/types/scene";

/**
 * 👀 Head and eye tracking on top of a character's animation.
 *
 * Each frame a desired look direction is worked out in the character's own
 * space (yaw left/right, pitch up/down) from: the target named on the look
 * timeline, the way ahead on its path while it moves, the nearest character
 * while it stands (talking), or a calm idle drift. The head follows that with
 * a critically damped spring, simulated frame by frame from a few seconds
 * earlier, so the result depends only on the timeline frame (scrubbing and
 * rendering give the same pose). The turn is spread over chest, neck and head;
 * the eyes cover what the head doesn't, with small saccades.
 */

/** Bones of a model's head chain (by name: each clone has its own copies). */
export interface LookRig {
  chest: string | null;
  neck: string | null;
  head: string;
  eyes: string[];
  /** Rest rotations, so bones no clip moves don't keep the last frame's turn. */
  rest: Map<string, Quaternion>;
  /** Head height above the model origin in its parent's space (before baseScale). */
  headY: number;
}

export const DEFAULT_LOOK: LookSettings = {
  enabled: true,
  keys: [],
  strength: 0.85,
  smoothing: 0.45,
  maxYaw: 75,
  maxPitch: 35,
  eyes: true,
  life: 0.5,
  autoNearby: true,
};

const EYE = /eye/i;
const NOT_EYE = /lid|brow|lash|socket|end|nub|top|tip|target/i;

/** Finds head, neck, upper chest and eye bones (Mixamo and most humanoid rigs). */
export function findLookRig(scene: Object3D): LookRig | null {
  let head: Object3D | null = null;
  let neck: Object3D | null = null;
  const eyes: Object3D[] = [];
  scene.traverse((o) => {
    if (!(o as { isBone?: boolean }).isBone) return;
    const k = boneKey(o.name);
    if (k === "head" && !head) head = o;
    else if (k === "neck" && !neck) neck = o;
    else if (EYE.test(o.name) && !NOT_EYE.test(o.name)) eyes.push(o);
  });
  // Rigs with prefixed names ("Base_HumanHead_06", "Bip01 Neck"): match by word.
  if (!head || !neck)
    scene.traverse((o) => {
      if (!(o as { isBone?: boolean }).isBone || NOT_EYE.test(o.name)) return;
      if (!head && /head(?![a-z]*(top|end|nub))/i.test(o.name) && !/hair|jaw|eye/i.test(o.name)) head = o;
      else if (!neck && /neck/i.test(o.name)) neck = o;
    });
  const h = head as Object3D | null;
  if (!h) return null;
  // A neck counts only when the head hangs from it.
  let n = neck as Object3D | null;
  if (n) {
    let p = h.parent;
    while (p && p !== n) p = p.parent;
    if (!p) n = null;
  }
  // The chest is the spine bone the neck (or head) hangs from.
  const under = (n ?? h).parent;
  const isBone = !!(under as { isBone?: boolean } | null)?.isBone;
  const chest = under && isBone && (boneKey(under.name) === "spine" || /spine|chest|ribcage|thorax/i.test(under.name)) ? under : null;
  // Only eyes that sit in the head (not some "Eye" prop elsewhere).
  const inHead = eyes.filter((e) => {
    for (let p = e.parent; p; p = p.parent) if (p === h) return true;
    return false;
  });
  const bones = [chest, n, h, ...inHead].filter((b): b is Object3D => !!b);
  const rest = new Map(bones.map((b) => [b.name, b.quaternion.clone()]));
  scene.updateMatrixWorld(true);
  const headY = h.getWorldPosition(new Vector3()).y;
  return { chest: chest?.name ?? null, neck: n?.name ?? null, head: h.name, eyes: inHead.map((e) => e.name), rest, headY };
}

/** Puts the head chain back in its rest pose (before the clips are applied). */
export function resetLook(root: Object3D, rig: LookRig | null) {
  if (!rig) return;
  for (const [name, q] of rig.rest) root.getObjectByName(name)?.quaternion.copy(q);
}

// ---------- head heights of characters (for looking someone in the face) ----------

const headHeights = new Map<string, number>();
/** Head height of a placed model in its object space (before the object's scale). */
export function setHeadHeight(objectId: string, h: number | null) {
  if (h == null) headHeights.delete(objectId);
  else headHeights.set(objectId, h);
}

// ---------- deterministic noise ----------

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth 1-D value noise in -1…1. */
const noise1 = (t: number, seed: number) => {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  return (hash(i + seed * 57) * (1 - u) + hash(i + 1 + seed * 57) * u) * 2 - 1;
};
const seedOf = (id: string) => {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973;
  return h;
};

// ---------- desired look direction per frame ----------

const DEG = Math.PI / 180;
const _q = new Quaternion();
const _e = new Euler();
const _v = new Vector3();

interface Body {
  pos: Vec3;
  rot: Vec3;
  sy: number;
}
const bodyAt = (o: SceneObject, f: number): Body => {
  const p = poseAt(o, f);
  return { pos: p?.position ?? o.position, rot: p?.rotation ?? o.rotation, sy: (p?.scale ?? o.scale)[1] };
};
/** Where a character's face (or another object's middle) is at frame f. */
const focusOf = (o: SceneObject, f: number): Vec3 => {
  const b = bodyAt(o, f);
  const h = o.type === "model" ? (headHeights.get(o.id) ?? 1.5) * 0.96 : 0;
  return [b.pos[0], b.pos[1] + h * b.sy, b.pos[2]];
};
/** World point → yaw / pitch (radians) seen from the head, in the body's own frame. */
function anglesTo(body: Body, eyeY: number, p: Vec3): [number, number] | null {
  _v.set(p[0] - body.pos[0], p[1] - (body.pos[1] + eyeY), p[2] - body.pos[2]);
  if (_v.lengthSq() < 1e-6) return null;
  _q.setFromEuler(_e.set(body.rot[0], body.rot[1], body.rot[2])).invert();
  _v.applyQuaternion(_q);
  return [Math.atan2(_v.x, _v.z), Math.atan2(_v.y, Math.hypot(_v.x, _v.z))];
}

interface Ctx {
  obj: ModelObject;
  look: LookSettings;
  byId: Map<string, SceneObject>;
  others: SceneObject[];
  fps: number;
  headH: number;
  seed: number;
}

/** Desired head direction at frame f (no smoothing yet). */
function desiredAt(c: Ctx, f: number): [number, number] {
  const { obj, look, fps } = c;
  const body = bodyAt(obj, f);
  const eyeY = c.headH * body.sy;
  const t = f / fps;
  // The look key in force: the last one at or before this frame.
  let key: LookKey | null = null;
  for (const k of look.keys) if (k.frame <= f && (!key || k.frame >= key.frame)) key = k;
  const target = key?.targetId ? c.byId.get(key.targetId) : undefined;
  if (target) {
    const a = anglesTo(body, eyeY, focusOf(target, f));
    if (a) return a;
  }
  // Moving: look where it will be in a moment (turns are seen before they're made).
  const prev = bodyAt(obj, f - 1).pos;
  const speed = Math.hypot(body.pos[0] - prev[0], body.pos[2] - prev[2]) * fps;
  if (speed > 0.25) {
    const ahead = bodyAt(obj, f + Math.round(fps * 0.9)).pos;
    const a = anglesTo(body, eyeY, [ahead[0], body.pos[1] + eyeY - 0.12 * Math.hypot(ahead[0] - body.pos[0], ahead[2] - body.pos[2]), ahead[2]]);
    const wander = look.life * 4 * DEG * noise1(t * 0.35, c.seed);
    if (a) return [a[0] + wander, a[1]];
  }
  // Standing near someone: look them in the face (a conversation).
  if (look.autoNearby && speed <= 0.25 && c.others.length) {
    let best: [number, number] | null = null;
    let bestD = 4.5;
    for (const o of c.others) {
      // Only characters with a face (a head bone), not effects or props.
      if (o.type !== "model" || o.visible === false || !headHeights.has(o.id)) continue;
      const p = focusOf(o, f);
      const d = Math.hypot(p[0] - body.pos[0], p[2] - body.pos[2]);
      if (d >= bestD || d < 0.4) continue;
      const a = anglesTo(body, eyeY, p);
      if (a && Math.abs(a[0]) < 110 * DEG) {
        best = a;
        bestD = d;
      }
    }
    if (best) return [best[0] + look.life * 3 * DEG * noise1(t * 0.3, c.seed + 3), best[1] + look.life * 2 * DEG * noise1(t * 0.4, c.seed + 4)];
  }
  // Idle: a calm drift, now and then a glance aside.
  const slot = Math.floor(t / 2.7);
  const glance = hash(slot + c.seed) > 0.72 ? (hash(slot * 3 + c.seed) * 2 - 1) * 35 * DEG : 0;
  return [
    look.life * (10 * DEG * noise1(t * 0.18, c.seed) + glance),
    look.life * (4 * DEG * noise1(t * 0.23, c.seed + 9) - 2 * DEG),
  ];
}

/** Unity-style SmoothDamp: a critically damped spring, stable at any step. */
function damp(cur: number, target: number, vel: { v: number }, smooth: number, dt: number) {
  const omega = 2 / Math.max(0.02, smooth);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - target;
  const temp = (vel.v + omega * change) * dt;
  vel.v = (vel.v - omega * temp) * exp;
  return target + (change + temp) * exp;
}

const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));

export interface LookPose {
  /** Head chain turn (radians, body frame). */
  yaw: number;
  pitch: number;
  /** What the eyes add on top. */
  eyeYaw: number;
  eyePitch: number;
}

const desiredCache = new Map<string, { sig: unknown[]; frames: Map<number, [number, number]> }>();

/**
 * The look at `frame`: simulated from a few seconds earlier so the springs
 * have settled, giving the same answer however the timeline got there.
 */
export function lookPoseAt(
  obj: ModelObject,
  targets: SceneObject[],
  frame: number,
  fps: number,
  headH: number,
): LookPose | null {
  const look = obj.look;
  if (!look?.enabled) return null;
  const sig = [obj, fps, headH, ...targets];
  let entry = desiredCache.get(obj.id);
  if (!entry || entry.sig.length !== sig.length || entry.sig.some((s, i) => s !== sig[i])) {
    entry = { sig, frames: new Map() };
    desiredCache.set(obj.id, entry);
  }
  if (entry.frames.size > 6000) entry.frames.clear();
  const ctx: Ctx = {
    obj,
    look,
    byId: new Map(targets.map((t) => [t.id, t])),
    others: targets,
    fps,
    headH,
    seed: seedOf(obj.id),
  };
  const desired = (f: number) => {
    let d = entry!.frames.get(f);
    if (!d) entry!.frames.set(f, (d = desiredAt(ctx, f)));
    return d;
  };

  const maxYaw = look.maxYaw * DEG;
  const maxPitch = look.maxPitch * DEG;
  const strength = Math.max(0, Math.min(1, look.strength));
  const smooth = Math.max(0.05, look.smoothing) * 0.45;
  const dt = 1 / fps;
  const start = Math.max(0, frame - Math.ceil(fps * Math.max(2.5, look.smoothing * 6)));
  const d0 = desired(start);
  let yaw = clamp(d0[0] * strength, maxYaw);
  let pitch = clamp(d0[1] * strength, maxPitch);
  const vy = { v: 0 };
  const vp = { v: 0 };
  for (let f = start + 1; f <= frame; f++) {
    const d = desired(f);
    let ty = d[0] * strength;
    // A target passing behind the back: keep turning the way the head already is.
    if (Math.abs(d[0]) > 150 * DEG && Math.sign(d[0]) !== Math.sign(yaw) && Math.abs(yaw) > 10 * DEG) ty = Math.sign(yaw) * maxYaw;
    yaw = damp(yaw, clamp(ty, maxYaw), vy, smooth, dt);
    pitch = damp(pitch, clamp(d[1] * strength, maxPitch), vp, smooth * 0.8, dt);
  }
  const d = desired(frame);
  // Eyes: the rest of the way (they lead the head), plus small saccades.
  const t = frame / fps;
  const slot = Math.floor(t / 0.9 + hash(ctx.seed) * 3);
  const sac = look.life * 3 * DEG;
  const eyeYaw = clamp(d[0] - yaw + (hash(slot + ctx.seed) * 2 - 1) * sac, 30 * DEG);
  const eyePitch = clamp(d[1] - pitch + (hash(slot * 7 + ctx.seed) * 2 - 1) * sac * 0.6, 20 * DEG);
  return look.eyes ? { yaw, pitch, eyeYaw, eyePitch } : { yaw, pitch, eyeYaw: 0, eyePitch: 0 };
}

/** Forget a deleted object's cached directions. */
export const dropLookCache = (id: string) => desiredCache.delete(id);

// ---------- applying the turn to the bones ----------

const _m = new Matrix4();
const _pw = new Quaternion();
const _add = new Quaternion();
const _qy = new Quaternion();
const _qx = new Quaternion();
const _s = new Vector3();
const _p = new Vector3();
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);

/** Adds a body-frame turn to one bone, keeping its parent where it is. */
function turnBone(b: Object3D, yaw: number, pitch: number) {
  if (!b.parent) return;
  b.parent.matrixWorld.decompose(_p, _pw, _s);
  // Body frame: +Z forward, +Y up. Pitch > 0 looks up.
  _add.multiplyQuaternions(_qy.setFromAxisAngle(UP, yaw), _qx.setFromAxisAngle(RIGHT, -pitch));
  // local' = parentWorld⁻¹ · add · parentWorld · local
  const inv = _pw.clone().invert();
  b.quaternion.premultiply(_pw).premultiply(_add).premultiply(inv);
  b.updateMatrixWorld(true);
}

/**
 * Turns chest, neck, head and eyes by `pose`. `root` must be inside the
 * model's forwardYaw group (whose frame is the body frame: +Z forward).
 */
export function applyLook(root: Object3D, rig: LookRig, pose: LookPose) {
  const frameGroup = root.parent;
  if (!frameGroup) return;
  // Work in the body's frame: the group above root becomes the identity for a moment.
  frameGroup.updateMatrix();
  const saved = frameGroup.matrixWorld.clone();
  frameGroup.matrixWorld.copy(_m.makeRotationFromQuaternion(frameGroup.quaternion));
  root.updateMatrixWorld(true);

  const chest = rig.chest ? root.getObjectByName(rig.chest) : undefined;
  const neck = rig.neck ? root.getObjectByName(rig.neck) : undefined;
  const head = root.getObjectByName(rig.head);
  const share: [Object3D | undefined, number][] =
    chest && neck ? [[chest, 0.2], [neck, 0.3], [head, 0.5]]
    : neck ? [[neck, 0.4], [head, 0.6]]
    : chest ? [[chest, 0.25], [head, 0.75]]
    : [[head, 1]];
  for (const [b, w] of share) if (b) turnBone(b, pose.yaw * w, pose.pitch * w);
  if (pose.eyeYaw || pose.eyePitch)
    for (const name of rig.eyes) {
      const e = root.getObjectByName(name);
      if (e) turnBone(e, pose.eyeYaw, pose.eyePitch);
    }

  // Back to the real world matrices for anything that reads them before the render.
  frameGroup.matrixWorld.copy(saved);
  root.updateMatrixWorld(true);
}

/** "Bosh, bo'yin, ko'krak, 2 ko'z" — what the model has, for the panel. */
export function describeLook(rig: LookRig | null): string {
  if (!rig) return "Bu modelda bosh suyagi topilmadi — qarash ishlamaydi.";
  const parts = ["bosh", rig.neck && "bo'yin", rig.chest && "ko'krak", rig.eyes.length && `${rig.eyes.length} ko'z`].filter(Boolean);
  return `Topildi: ${parts.join(", ")}${rig.eyes.length ? "" : " (ko'z suyagi yo'q — faqat bosh buriladi)"}.`;
}
