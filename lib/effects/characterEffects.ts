import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Points,
  Quaternion,
  Raycaster,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Material,
  type Mesh,
  type Object3D,
  type Texture,
} from "three";
import type { CharacterEffect } from "@/types/scene";

/**
 * Character effects, ported from Chizma Sahna's ✨ Effektlar section.
 *
 *   👻 ink   — the body becomes a dark shadow with glowing eyes; ink drops float up from it.
 *   💠 cyan  — pitch-black body, cyan burning eyes, blue flame rising from the forearms,
 *              a glowing slash on the chest and sparks drifting around.
 *   🤍 white — the head burns with white fire (flowing up and back like hair), white eyes,
 *              the body fades from black to white light towards the feet, flames on wrists and feet.
 *
 * An EffectRig is plain three.js: it swaps the target's materials for a dark one (restored on
 * dispose) and owns a world-space group with the particles/sprites. Rigged models use their bones
 * (Mixamo or Quaternius names); anything else (a cube, a tree) gets points from its bounding box.
 * tick(dt) is driven by the live clock in the viewport, or by frame time during a video export.
 */

export const EFFECT_INFO: Record<CharacterEffect, { name: string; icon: string; desc: string }> = {
  ink: {
    name: "Soya-siyoh",
    icon: "👻",
    desc: "Qora tana, nurli ko'zlar, tanadan uchib chiqadigan siyoh tomchilari.",
  },
  cyan: {
    name: "Ko'k olov",
    icon: "💠",
    desc: "Qop-qora tana, ko'k yonuvchi ko'zlar, qo'llardan ko'k alanga, ko'krakda ko'k iz, uchqunlar.",
  },
  white: {
    name: "Oq alanga",
    icon: "🤍",
    desc: "Boshi oq olov, oq ko'zlar, tana pastga qarab oq nurga aylanadi, bilak va oyoqlardan alanga.",
  },
};

type RGB = [number, number, number];
interface FlameLook {
  body: number;
  /** Body color at the feet (white flame only). */
  grad?: number;
  eye: RGB;
  eyeGlow: RGB;
  /** Flame colors: core → main → fading. */
  c0: RGB;
  c1: RGB;
  c2: RGB;
}
const FLAME: Record<"cyan" | "white", FlameLook> = {
  cyan: { body: 0x03060a, eye: [0.55, 1, 1], eyeGlow: [0.1, 0.85, 1], c0: [0.85, 1, 1], c1: [0.15, 0.85, 1], c2: [0, 0.3, 0.55] },
  white: {
    body: 0x07070a,
    grad: 0xf4f6ff,
    eye: [1, 1, 1],
    eyeGlow: [0.85, 0.9, 1],
    c0: [1, 1, 1],
    c1: [0.9, 0.93, 1],
    c2: [0.5, 0.55, 0.68],
  },
};
const INK_COLOR = 0x0b0918;
const MAX_PARTICLES = 900;
const MAX_DROPS = 48;

// ---------- shared resources ----------
let glowTex: Texture | null = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const x = cv.getContext("2d")!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.3, "rgba(255,255,255,.6)");
  g.addColorStop(0.65, "rgba(255,255,255,.15)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  glowTex = new CanvasTexture(cv);
  return glowTex;
}
let dropGeo: SphereGeometry | null = null;

// uBias pulls each point towards the camera, so flames born inside a thick arm still show.
const POINTS_VS = /* glsl */ `attribute float aSize; attribute float aAlpha; attribute vec3 aCol; uniform float uVH; uniform float uBias;
varying vec3 vC; varying float vA;
void main(){ vC = aCol; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0);
  mv.xyz += normalize(-mv.xyz) * min(uBias, -mv.z * 0.5); gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * projectionMatrix[1][1] * uVH * 0.5 / max(0.05, -mv.z); }`;
const POINTS_FS = /* glsl */ `varying vec3 vC; varying float vA;
void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0 || vA < 0.003) discard; float a = pow(1.0 - d, 1.5);
  vec3 c = mix(vC, vec3(1.0), pow(1.0 - d, 5.0) * 0.55); gl_FragColor = vec4(c, a * vA); }`;

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ---------- body anchors ----------
type Anchor = "head" | "top" | "chest" | "elL" | "wrL" | "elR" | "wrR" | "ftL" | "ftR";
const BONE_PATTERNS: Record<Anchor, RegExp[]> = {
  head: [/head$/i],
  top: [/headtop/i, /head_?end$/i],
  chest: [/spine2$/i, /chest$/i, /spine1$/i, /spine$/i],
  elL: [/left.?fore.?arm$/i, /(lower.?arm|forearm)[._]?l$/i],
  wrL: [/left.?hand$/i, /hand[._]?l$/i, /wrist[._]?l$/i],
  elR: [/right.?fore.?arm$/i, /(lower.?arm|forearm)[._]?r$/i],
  wrR: [/right.?hand$/i, /hand[._]?r$/i, /wrist[._]?r$/i],
  ftL: [/left.?foot$/i, /foot[._]?l$/i],
  ftR: [/right.?foot$/i, /foot[._]?r$/i],
};
/** Bones ink drops can start from. */
const BODY_BONE = /spine|neck|head|shoulder|arm|leg|hips|chest/i;
const BODY_BONE_SKIP = /end|toe|hand|finger|thumb|index|pinky|ring|middle/i;

/** Meshes the effect must leave alone: selection outlines, editor helpers. */
function skipMesh(o: Object3D): boolean {
  const m = (o as Mesh).material as Material | Material[];
  if ((Array.isArray(m) ? m[0] : m)?.type === "ShaderMaterial") return true; // drei <Outlines>
  for (let p: Object3D | null = o; p; p = p.parent) if (p.userData?.editorOnly) return true;
  return false;
}

const _v = new Vector3();
const _w = new Vector3();
const _q = new Quaternion();
const _m = new Matrix4();
const _s = new Vector3();
const ZERO = new Matrix4().makeScale(0, 0, 0);

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  t: number; life: number; s: number; kind: 0 | 1; w: number;
}
interface Drop { p: Vector3; v: Vector3; r: number; t: number; life: number; w: number }

export class EffectRig {
  readonly group = new Group();
  private swapped = new Map<Mesh, { original: Material | Material[]; mine: Material | Material[] }>();
  private bones: Partial<Record<Anchor, Object3D>> = {};
  private bodyBones: Object3D[] = [];
  /** Bounding box in the target's local space (fallback anchors). */
  private localBox = new Box3();
  private meshCount = -1;
  private time = 0;
  private acc: Record<string, number> = {};
  // frame state
  private feet = new Vector3();
  private height = 1.7;
  private fwd = new Vector3(0, 0, 1);
  private side = new Vector3(1, 0, 0);
  private headPos = new Vector3();
  // ink
  private drops: (Drop | null)[] = [];
  private inst?: InstancedMesh;
  private eyes: Sprite[] = [];
  private eyeGlow: Sprite[] = [];
  private aura?: Sprite;
  // flames
  private parts: Particle[] = [];
  private pts?: Points;
  private pos?: Float32Array;
  private col?: Float32Array;
  private siz?: Float32Array;
  private alp?: Float32Array;
  private uVH = { value: 800 };
  private uBias = { value: 0.15 };
  // Eyes sit on the face surface (found by a ray), refreshed a few times a second.
  private ray = new Raycaster();
  private face = { depth: -1, at: -1 };
  private uFeet = { value: 0 };
  private uH = { value: 1.7 };

  constructor(
    readonly kind: CharacterEffect,
    private target: Object3D,
  ) {
    this.group.name = `effect:${kind}`;
    if (kind === "ink") this.buildInk();
    else this.buildFlame();
  }

  // ---------- setup ----------
  private sprite(color: number, opacity: number, order: number) {
    const s = new Sprite(
      new SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, fog: false, toneMapped: false }),
    );
    s.renderOrder = order;
    s.raycast = () => {};
    this.group.add(s);
    return s;
  }

  private buildInk() {
    dropGeo ??= new SphereGeometry(1, 10, 8);
    this.inst = new InstancedMesh(dropGeo, new MeshBasicMaterial({ color: INK_COLOR, fog: false, toneMapped: false }), MAX_DROPS);
    this.inst.instanceMatrix.setUsage(DynamicDrawUsage);
    this.inst.frustumCulled = false;
    this.inst.raycast = () => {};
    this.group.add(this.inst);
    this.aura = this.sprite(0x241c3a, 0.22, 4);
    this.eyeGlow = [this.sprite(0xf0a050, 0.55, 5), this.sprite(0xf0a050, 0.55, 5)];
    this.eyes = [this.sprite(0xffffff, 1, 6), this.sprite(0xffffff, 1, 6)];
  }

  private buildFlame() {
    const geo = new BufferGeometry();
    this.pos = new Float32Array(MAX_PARTICLES * 3);
    this.col = new Float32Array(MAX_PARTICLES * 3);
    this.siz = new Float32Array(MAX_PARTICLES);
    this.alp = new Float32Array(MAX_PARTICLES);
    geo.setAttribute("position", new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute("aCol", new BufferAttribute(this.col, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute("aSize", new BufferAttribute(this.siz, 1).setUsage(DynamicDrawUsage));
    geo.setAttribute("aAlpha", new BufferAttribute(this.alp, 1).setUsage(DynamicDrawUsage));
    this.pts = new Points(
      geo,
      new ShaderMaterial({
        vertexShader: POINTS_VS,
        fragmentShader: POINTS_FS,
        uniforms: { uVH: this.uVH, uBias: this.uBias },
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    );
    this.pts.frustumCulled = false;
    this.pts.renderOrder = 7;
    this.pts.raycast = () => {};
    this.group.add(this.pts);
    if (this.kind === "white") this.aura = this.sprite(0xe8eeff, 0.28, 3);
  }

  private bodyMaterial(m: Material): Material {
    const src = m as MeshBasicMaterial;
    const color = this.kind === "ink" ? INK_COLOR : FLAME[this.kind].body;
    const mat = new MeshBasicMaterial({
      color,
      fog: false,
      toneMapped: false,
      transparent: !!src.transparent,
      opacity: src.opacity ?? 1,
      alphaTest: src.alphaTest || 0,
      side: src.side,
    });
    const grad = this.kind === "white" ? FLAME.white.grad : undefined;
    if (grad != null) {
      // Black at the top → white light at the feet.
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uFeet = this.uFeet;
        sh.uniforms.uH = this.uH;
        sh.uniforms.uGC = { value: new Color(grad) };
        sh.vertexShader =
          "varying float vWY;\n" +
          sh.vertexShader.replace(
            "#include <project_vertex>",
            "#include <project_vertex>\n  vWY = (modelMatrix * vec4(transformed, 1.0)).y;",
          );
        sh.fragmentShader =
          "varying float vWY; uniform float uFeet; uniform float uH; uniform vec3 uGC;\n" +
          sh.fragmentShader.replace(
            "vec4 diffuseColor = vec4( diffuse, opacity );",
            "float gk = 1.0 - smoothstep(uFeet + uH * 0.03, uFeet + uH * 0.52, vWY);\n" +
              "vec4 diffuseColor = vec4( mix(diffuse, uGC, gk * gk * (3.0 - 2.0 * gk)), opacity );",
          );
      };
      mat.customProgramCacheKey = () => "studio-white-flame";
    }
    return mat;
  }

  /**
   * Swap materials of any (new) meshes. Runs every tick: models finish loading later,
   * and React may attach a fresh material when the object's material settings change.
   */
  private sync() {
    let count = 0;
    this.target.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || skipMesh(mesh)) return;
      count++;
      const rec = this.swapped.get(mesh);
      if (rec && mesh.material === rec.mine) return;
      // New mesh, or someone replaced our material: remember theirs and put ours back on.
      if (rec) disposeMat(rec.mine);
      const original = mesh.material;
      const mine = Array.isArray(original) ? original.map((m) => this.bodyMaterial(m)) : this.bodyMaterial(original);
      this.swapped.set(mesh, { original, mine });
      mesh.material = mine;
    });
    if (count !== this.meshCount) {
      this.meshCount = count;
      this.findAnchors();
    }
  }

  private findAnchors() {
    const bones: Object3D[] = [];
    this.target.traverse((o) => {
      if ((o as { isBone?: boolean }).isBone) bones.push(o);
    });
    this.bones = {};
    for (const key of Object.keys(BONE_PATTERNS) as Anchor[]) {
      for (const re of BONE_PATTERNS[key]) {
        const b = bones.find((x) => re.test(x.name));
        if (b) {
          this.bones[key] = b;
          break;
        }
      }
    }
    this.bodyBones = bones.filter((b) => BODY_BONE.test(b.name) && !BODY_BONE_SKIP.test(b.name));
    // Local-space bounds for the fallback anchors (ignore the effect's own objects).
    this.target.updateWorldMatrix(true, true);
    const inv = new Matrix4().copy(this.target.matrixWorld).invert();
    this.localBox.makeEmpty();
    const b = new Box3();
    this.target.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || skipMesh(mesh) || !mesh.geometry) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      b.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);
      this.localBox.union(b);
    });
    if (this.localBox.isEmpty()) this.localBox.set(new Vector3(-0.3, 0, -0.2), new Vector3(0.3, 1.7, 0.2));
  }

  /** A point given in fractions of the local bounding box (0..1 per axis), in world space. */
  private boxPoint(fx: number, fy: number, fz: number, out: Vector3) {
    const { min, max } = this.localBox;
    out.set(min.x + (max.x - min.x) * fx, min.y + (max.y - min.y) * fy, min.z + (max.z - min.z) * fz);
    return out.applyMatrix4(this.target.matrixWorld);
  }

  /** World position of an anchor: its bone, or a point on the bounding box. */
  private anchor(key: Anchor, out: Vector3): Vector3 {
    const bone = this.bones[key];
    if (bone) return bone.getWorldPosition(out);
    switch (key) {
      case "head":
        return this.boxPoint(0.5, 0.88, 0.5, out);
      case "top":
        return this.boxPoint(0.5, 1, 0.5, out);
      case "chest":
        return this.boxPoint(0.5, 0.7, 0.5, out);
      case "elL":
        return this.boxPoint(1, 0.66, 0.5, out);
      case "wrL":
        return this.boxPoint(1, 0.46, 0.55, out);
      case "elR":
        return this.boxPoint(0, 0.66, 0.5, out);
      case "wrR":
        return this.boxPoint(0, 0.46, 0.55, out);
      case "ftL":
        return this.boxPoint(0.7, 0.02, 0.5, out);
      case "ftR":
        return this.boxPoint(0.3, 0.02, 0.5, out);
    }
  }

  /** Per-frame body frame: feet, height, facing. */
  private measure() {
    this.target.updateWorldMatrix(true, false);
    this.boxPoint(0.5, 0, 0.5, this.feet);
    this.boxPoint(0.5, 1, 0.5, _w);
    this.height = Math.max(0.2, _w.distanceTo(this.feet));
    this.target.getWorldQuaternion(_q);
    this.fwd.set(0, 0, 1).applyQuaternion(_q).setY(0);
    if (this.fwd.lengthSq() < 1e-6) this.fwd.set(0, 0, 1);
    this.fwd.normalize();
    this.side.set(this.fwd.z, 0, -this.fwd.x);
    // Head for the eyes: head bone nudged towards the top, else near the top of the box.
    this.anchor("head", this.headPos);
    if (this.bones.head && this.bones.top) this.headPos.lerp(this.bones.top.getWorldPosition(_w), 0.35);
  }

  /** Meshes of the target the effect applies to (for rays). */
  private meshes(): Mesh[] {
    return [...this.swapped.keys()];
  }

  /**
   * Distance from the head centre to the face surface, so the eyes are never buried
   * inside a big (chibi / voxel) head. Measured with a ray from the front.
   */
  private faceDepth(s: number) {
    if (this.time - this.face.at > 0.25 || this.face.at < 0) {
      this.face.at = this.time;
      const far = this.height * 2;
      _v.copy(this.headPos).addScaledVector(this.fwd, far);
      this.ray.set(_v, _w.copy(this.fwd).negate());
      this.ray.far = far * 1.5;
      const hit = this.ray.intersectObjects(this.meshes(), false)[0];
      this.face.depth = hit ? far - hit.distance : -1;
    }
    if (this.face.depth > 0) return this.face.depth + 0.012 * s;
    if (this.bones.head) return 0.105 * s;
    const d = (this.localBox.max.z - this.localBox.min.z) / 2;
    this.target.getWorldScale(_s);
    return d * Math.abs(_s.z) + 0.01;
  }

  /** Eye size/spacing factor: 1 for a normal head, larger for big (chibi) heads. */
  private eyeScale(s: number) {
    return this.face.depth > 0 ? Math.min(2.5, Math.max(1, Math.sqrt(this.face.depth / (0.105 * s)))) : 1;
  }

  /**
   * A point on the body surface: a ray from outside, aimed at `inside` along `dir`.
   * Falls back to `inside` itself.
   */
  private surfacePoint(inside: Vector3, dir: Vector3, out: Vector3) {
    const far = this.height * 2;
    this.ray.set(_v.copy(inside).addScaledVector(dir, far), _w.copy(dir).negate());
    this.ray.far = far;
    const hit = this.ray.intersectObjects(this.meshes(), false)[0];
    return hit ? out.copy(hit.point).addScaledVector(dir, 0.015) : out.copy(inside);
  }

  // ---------- update ----------
  /** Advance the effect by dt seconds. vh = drawing-buffer height (flame point size). */
  tick(dt: number, vh: number) {
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.time += dt;
    this.sync();
    this.measure();
    this.group.visible = this.isTargetVisible();
    if (this.kind === "ink") this.tickInk(dt);
    else this.tickFlame(dt, vh);
  }

  private isTargetVisible() {
    for (let p: Object3D | null = this.target; p; p = p.parent) if (!p.visible) return false;
    return true;
  }

  private tickInk(dt: number) {
    const h = this.height, s = h / 1.7, tm = this.time;
    const fl = 0.9 + Math.sin(tm * 6.1) * 0.06 + Math.sin(tm * 11.7) * 0.04;
    const depth = this.faceDepth(s), ek = this.eyeScale(s);
    for (let i = 0; i < 2; i++) {
      const k = i ? 1 : -1;
      _v.copy(this.headPos).addScaledVector(this.fwd, depth).addScaledVector(this.side, k * 0.048 * s * ek);
      _v.y += 0.012 * s;
      // Sprites are flat: keep them in front of the face so it doesn't cut them in half.
      this.eyes[i].position.copy(_v).addScaledVector(this.fwd, 0.04 * s * ek);
      this.eyes[i].scale.setScalar(0.075 * s * ek * fl * (i ? 0.85 : 1));
      this.eyeGlow[i].position.copy(_v).addScaledVector(this.fwd, 0.13 * s * ek);
      this.eyeGlow[i].scale.setScalar(0.26 * s * ek * fl);
    }
    this.aura!.position.copy(this.feet).y += h * 0.55;
    this.aura!.scale.set(h * 0.9, h * 1.25, 1);

    // Drops leave the body ~9 times a second.
    this.acc.drop = (this.acc.drop ?? 0) + dt * 9;
    while (this.acc.drop >= 1) {
      this.acc.drop -= 1;
      this.emitDrop(s);
    }
    const inst = this.inst!;
    let n = 0;
    for (let i = 0; i < MAX_DROPS; i++) {
      const d = this.drops[i];
      if (!d || d.t >= d.life) {
        inst.setMatrixAt(n++, ZERO);
        continue;
      }
      d.t += dt;
      const u = d.t / d.life;
      d.v.y += dt * 0.55;
      d.p.addScaledVector(d.v, dt);
      d.p.x += Math.sin(tm * 2.3 + d.w) * dt * 0.06;
      const r = d.r * (1 - u * 0.7) * Math.min(1, d.t / 0.15);
      _s.set(r * 0.9, r * (1.2 + d.v.y * 0.6), r * 0.9);
      _m.compose(d.p, _q.identity(), _s);
      inst.setMatrixAt(n++, _m);
    }
    inst.count = n;
    inst.instanceMatrix.needsUpdate = true;
  }

  private emitDrop(s: number) {
    const p = new Vector3();
    if (this.bodyBones.length) this.bodyBones[(Math.random() * this.bodyBones.length) | 0].getWorldPosition(p);
    else this.boxPoint(rnd(0.3, 0.7), rnd(0.15, 0.85), rnd(0.3, 0.7), p);
    const a = Math.random() * Math.PI * 2;
    const dir = new Vector3(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize();
    const r = (0.02 + Math.random() * 0.03) * s;
    // Start on the skin (not inside the body), so drops show on thick models too.
    this.surfacePoint(p, new Vector3(dir.x, 0, dir.z).normalize(), p);
    p.y += 0.02 * s;
    const free = () => {
      const k = this.drops.findIndex((d) => !d || d.t >= d.life);
      return k >= 0 ? k : this.drops.length < MAX_DROPS ? this.drops.length : (Math.random() * MAX_DROPS) | 0;
    };
    this.drops[free()] = {
      p,
      v: new Vector3(dir.x * 0.18, 0.55 + Math.random() * 0.45, dir.z * 0.18),
      r: r * (1.1 + Math.random() * 0.5),
      t: 0,
      life: 1.4 + Math.random() * 1.2,
      w: Math.random() * 6,
    };
    if (Math.random() < 0.5) {
      const q = this.drops.findIndex((d) => !d || d.t >= d.life);
      const k = q >= 0 ? q : this.drops.length < MAX_DROPS ? this.drops.length : -1;
      if (k >= 0)
        this.drops[k] = {
          p: p.clone().add(new Vector3((Math.random() - 0.5) * 0.06, 0.05, (Math.random() - 0.5) * 0.06)),
          v: new Vector3(0, 0.7 + Math.random() * 0.4, 0),
          r: r * 0.45,
          t: 0,
          life: 1.2,
          w: Math.random() * 6,
        };
    }
  }

  private emit(p: Vector3, vx: number, vy: number, vz: number, life: number, size: number, kind: 0 | 1) {
    if (this.parts.length >= MAX_PARTICLES - 24) return;
    this.parts.push({ x: p.x, y: p.y, z: p.z, vx, vy, vz, t: 0, life, s: size, kind, w: Math.random() * 6.28 });
  }

  /** Flame along the forearm: elbow → wrist → a bit past the hand. */
  private arm(el: Anchor, wr: Anchor, rate: number, dt: number, s: number, c: { u0: number; v0: number; v1: number; l0: number; l1: number; s0: number; s1: number }) {
    const a = this.anchor(el, new Vector3()), b = this.anchor(wr, new Vector3());
    this.acc[el] = (this.acc[el] ?? 0) + dt * rate;
    while (this.acc[el] >= 1) {
      this.acc[el] -= 1;
      _v.copy(a).lerp(b, rnd(c.u0, 1.35));
      _v.x += rnd(-1, 1) * 0.035 * s;
      _v.y += rnd(-1, 1) * 0.03 * s;
      _v.z += rnd(-1, 1) * 0.035 * s;
      this.emit(_v, rnd(-0.12, 0.12) * s, rnd(c.v0, c.v1) * s, rnd(-0.12, 0.12) * s, rnd(c.l0, c.l1), rnd(c.s0, c.s1) * s, 0);
    }
  }

  /** Sparks drifting around the body. */
  private sparks(rate: number, dt: number, s: number, r0: number, r1: number, l0: number, l1: number, s0: number, s1: number) {
    const h = this.height;
    this.acc.sp = (this.acc.sp ?? 0) + dt * rate;
    while (this.acc.sp >= 1) {
      this.acc.sp -= 1;
      const a = Math.random() * Math.PI * 2, r = rnd(r0, r1) * s;
      _v.set(this.feet.x + Math.cos(a) * r, this.feet.y + rnd(0.08, 1.15) * h, this.feet.z + Math.sin(a) * r);
      this.emit(_v, rnd(-0.08, 0.08), rnd(0.08, 0.3), rnd(-0.08, 0.08), rnd(l0, l1), rnd(s0, s1) * s, 1);
    }
  }

  private tickFlame(dt: number, vh: number) {
    const look = FLAME[this.kind as "cyan" | "white"];
    const h = this.height, s = h / 1.7, tm = this.time;
    this.uVH.value = vh || 800;
    this.uBias.value = 0.15 * s;
    this.uFeet.value = this.feet.y;
    this.uH.value = h;

    if (this.kind === "cyan") {
      const c = { u0: 0.15, v0: 0.55, v1: 1.15, l0: 0.32, l1: 0.7, s0: 0.07, s1: 0.15 };
      this.arm("elL", "wrL", 85, dt, s, c);
      this.arm("elR", "wrR", 85, dt, s, c);
      this.sparks(9, dt, s, 0.15, 0.6, 1.6, 3, 0.022, 0.04);
    } else {
      // Head fire flows up and back like hair.
      const head = this.headPos, top = new Vector3();
      if (this.bones.top) this.bones.top.getWorldPosition(top);
      else this.anchor("top", top);
      this.acc.hd = (this.acc.hd ?? 0) + dt * 150;
      while (this.acc.hd >= 1) {
        this.acc.hd -= 1;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.1 * s;
        _v.copy(head).lerp(top, rnd(0.2, 1.1));
        _v.x += Math.cos(a) * r - this.fwd.x * 0.03 * s;
        _v.y += rnd(-0.02, 0.05) * s;
        _v.z += Math.sin(a) * r - this.fwd.z * 0.03 * s;
        const back = rnd(0.12, 0.38) * s;
        this.emit(
          _v,
          -this.fwd.x * back + rnd(-0.08, 0.08) * s,
          rnd(0.65, 1.25) * s,
          -this.fwd.z * back + rnd(-0.08, 0.08) * s,
          rnd(0.35, 0.75),
          rnd(0.1, 0.2) * s,
          0,
        );
      }
      const c = { u0: 0.3, v0: 0.4, v1: 0.85, l0: 0.25, l1: 0.55, s0: 0.05, s1: 0.1 };
      this.arm("elL", "wrL", 38, dt, s, c);
      this.arm("elR", "wrR", 38, dt, s, c);
      for (const ft of ["ftL", "ftR"] as const) {
        const p = this.anchor(ft, new Vector3());
        this.acc[ft] = (this.acc[ft] ?? 0) + dt * 26;
        while (this.acc[ft] >= 1) {
          this.acc[ft] -= 1;
          _v.set(p.x + rnd(-0.07, 0.07) * s, p.y + rnd(-0.04, 0.12) * s, p.z + rnd(-0.07, 0.07) * s);
          this.emit(_v, rnd(-0.06, 0.06) * s, rnd(0.3, 0.65) * s, rnd(-0.06, 0.06) * s, rnd(0.25, 0.5), rnd(0.05, 0.1) * s, 0);
        }
      }
      this.sparks(5, dt, s, 0.12, 0.5, 1.2, 2.4, 0.02, 0.035);
      this.aura!.position.copy(this.feet).y += h * 0.5;
      this.aura!.scale.set(h * 0.95, h * 1.3, 1);
    }

    // Write points: fixed ones first (eyes, chest mark), then particles.
    const pos = this.pos!, col = this.col!, siz = this.siz!, alp = this.alp!;
    let n = 0;
    const put = (x: number, y: number, z: number, c: RGB, size: number, a: number) => {
      const i = n++;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      siz[i] = size; alp[i] = a;
    };
    const fl = 0.9 + Math.sin(tm * 6.1) * 0.06 + Math.sin(tm * 11.7) * 0.04;
    const depth = this.faceDepth(s), ek = this.eyeScale(s), es = s * ek;
    for (let i = 0; i < 2; i++) {
      const q = i ? 1 : -1;
      _v.copy(this.headPos).addScaledVector(this.fwd, depth).addScaledVector(this.side, q * 0.05 * es);
      _v.y += 0.012 * s;
      put(_v.x, _v.y, _v.z, look.eyeGlow, 0.2 * es * fl, 0.55);
      for (const d of [-1, 0, 1])
        put(_v.x + this.side.x * d * 0.014 * es, _v.y - Math.abs(d) * 0.003 * es, _v.z + this.side.z * d * 0.014 * es, look.eye, (d ? 0.035 : 0.05) * es, 1);
    }
    if (this.kind === "cyan") {
      // Slanted glowing mark on the chest.
      const c = this.anchor("chest", new Vector3()).addScaledVector(this.fwd, this.bones.chest ? 0.13 * s : depth);
      c.y -= 0.02 * s;
      put(c.x, c.y, c.z, look.c1, 0.22 * s, 0.35);
      for (let i = 0; i < 9; i++) {
        const u = i / 8 - 0.5, w = 1 - Math.abs(u) * 1.6;
        put(c.x + this.side.x * u * 0.2 * s, c.y + u * 0.16 * s, c.z + this.side.z * u * 0.2 * s, look.c0, (0.018 + w * 0.03) * s, 0.95);
      }
    }
    const P = this.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.t += dt;
      if (p.t >= p.life) {
        P[i] = P[P.length - 1];
        P.pop();
        continue;
      }
      if (p.kind === 0) {
        p.vy += dt * 0.6 * s;
        p.vx *= 1 - dt * 1.5;
        p.vz *= 1 - dt * 1.5;
        p.x += Math.sin(tm * 9 + p.w) * dt * 0.08 * s;
      } else {
        p.x += Math.sin(tm * 1.7 + p.w) * dt * 0.05;
        p.z += Math.cos(tm * 1.3 + p.w) * dt * 0.05;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    const mix: RGB = [0, 0, 0];
    for (const p of P) {
      if (n >= MAX_PARTICLES) break;
      const u = p.t / p.life;
      if (p.kind === 0) {
        // Flame: white core → main color → dark, shrinking as it fades.
        const a = u < 0.35 ? u / 0.35 : (u - 0.35) / 0.65, A = u < 0.35 ? look.c0 : look.c1, B = u < 0.35 ? look.c1 : look.c2;
        for (let j = 0; j < 3; j++) mix[j] = A[j] + (B[j] - A[j]) * a;
        put(p.x, p.y, p.z, mix, p.s * (1 - u * 0.75) * Math.min(1, p.t / 0.06), Math.min(1, (1 - u) * 1.6) * 0.95);
      } else {
        put(p.x, p.y, p.z, look.c0, p.s, (0.55 + 0.45 * Math.sin(tm * 8 + p.w * 3)) * Math.min(1, (1 - u) * 3, p.t * 4));
      }
    }
    const g = this.pts!.geometry;
    g.setDrawRange(0, n);
    for (const a of ["position", "aCol", "aSize", "aAlpha"]) g.attributes[a].needsUpdate = true;
  }

  // ---------- cleanup ----------
  /** Put the original materials back and free everything the rig created. */
  dispose() {
    for (const [mesh, rec] of this.swapped) {
      if (mesh.material === rec.mine) mesh.material = rec.original;
      disposeMat(rec.mine);
    }
    this.swapped.clear();
    this.group.removeFromParent();
    this.group.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if (m) m.dispose();
      if (o === this.pts) this.pts.geometry.dispose();
    });
    this.inst?.dispose();
  }
}

function disposeMat(m: Material | Material[]) {
  (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
}
