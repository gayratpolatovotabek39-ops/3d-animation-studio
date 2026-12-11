import {
  AmbientLight,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  GridHelper,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MOUSE,
  PerspectiveCamera,
  Plane,
  Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Bone,
  type Material,
  type Object3D,
  type SkinnedMesh,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  applyAutoRigAsync,
  estimateJoints,
  hasOwnSkeleton,
  JOINT_LABELS,
  JOINTS,
  mirrorJoints,
  mirrorOf,
  paintRigWeights,
  RIG_BONES,
  type JointId,
  type RigJoints,
  type RigPaintStroke,
} from "@/lib/animation/autoRig";
import { applyBoneChains, builtChains, chainBoneCount, chainBoneName, newChain, type ChainRig } from "@/lib/animation/boneChains";
import { applyBoneMoves, mirrorBoneName } from "@/lib/animation/boneMoves";
import type { BoneChain, Vec3 } from "@/types/scene";
import type { WeightOverrideRef } from "@/lib/animation/weights/types";
import { applyWeightOverride, overrideRecipe, type OverrideStatus } from "@/lib/animation/weights/override";
import { weightColor } from "@/lib/animation/weights/colors";
import { WeightRepairSession } from "@/lib/animation/weights/session";

/**
 * 🦴 Bone studio: a full-screen, Blender-like editor for a model's bones.
 *
 * - Edit (Tahrir): the body joints (auto-rig) and hand-placed bones (bone
 *   chains: wings, tails, ears, extra limbs). Drag joints, G / X Y Z, S…
 *   Shift+A adds a bone, E extrudes one from the selected end, Ctrl+click
 *   extrudes to the clicked spot, X deletes, mirror copies, 1 / 3 / 7 views.
 *   Joints drop into the middle of the limb's thickness.
 * - Weight (Og'irlik): Blender colours (blue → red) for any bone, and a brush
 *   for the body bones; the dabs are saved with the model.
 * - Pose (Poza): turn any bone with R or by dragging; walk / run / wave tests
 *   (hand-placed wings and tails move with them).
 *
 * It skins its own copy of the model with the program's auto-rig and bone
 * chains, so what is shown here is exactly what the scene gets after "Saqlash".
 * Models with their own skeleton keep it: only bones are added to them.
 */
export type StudioMode = "edit" | "weight" | "repair" | "pose";
export type WalkKind = "walk" | "run" | "wave" | null;
/**
 * A selected joint: a body joint of the auto-rig, point i of a bone chain, or
 * the joint (head) of a bone of the model's own skeleton.
 */
export type Sel = { kind: "joint"; id: JointId } | { kind: "cp"; chain: string; i: number } | { kind: "own"; name: string };

export interface StudioCallbacks {
  onChange: () => void;
  onMessage: (text: string, error?: boolean) => void;
  onBusy: (text: string | null) => void;
}

const UP = new Vector3(0, 1, 0);
const OCTA = (() => {
  const g = new BufferGeometry(), r = 0.1, y = 0.1;
  const P = [[0, 0, 0], [r, y, 0], [0, y, r], [-r, y, 0], [0, y, -r], [0, 1, 0]];
  const F = [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]];
  const a: number[] = [];
  for (const f of F) for (const i of f) a.push(...P[i]);
  g.setAttribute("position", new Float32BufferAttribute(a, 3));
  g.computeVertexNormals();
  return g;
})();
const SPHERE = new SphereGeometry(1, 12, 8);
const AXES: Record<"x" | "y" | "z", Vector3> = { x: new Vector3(1, 0, 0), y: new Vector3(0, 0, -1), z: new Vector3(0, 1, 0) };
const COL = { body: 0xb0b0b0, chain: 0x7bd88f, own: 0x8a8f99, sel: 0xffd27a, near: 0xf39c35, pose: 0x5a7fb0, poseSel: 0x8fe3ff };


/** Uzbek name of a body bone: the joints it runs between. */
export function bodyBoneLabel(i: number) {
  const [name, at, , to] = RIG_BONES[i];
  if (name.endsWith("Hand")) return JOINT_LABELS[at].replace("qo'l", "kaft");
  if (name.endsWith("ToeBase")) return JOINT_LABELS[at].replace("to'piq", "panja");
  return to ? `${JOINT_LABELS[at]} → ${JOINT_LABELS[to]}` : JOINT_LABELS[at];
}

const meshesOf = (root: Object3D) => {
  const out: Mesh[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && m.geometry?.attributes.position && !o.userData.editorOnly) out.push(m);
  });
  return out;
};
const swapSide = (name: string) =>
  name.includes("Left") ? name.replace("Left", "Right") : name.includes("Right") ? name.replace("Right", "Left") : name;

interface Seg {
  a: Vector3;
  b: Vector3;
  color: number;
  opacity: number;
  /** What a click on it selects. */
  pick: Sel | string | null;
}

export class RigStudio {
  mode: StudioMode = "edit";
  joints: RigJoints;
  chains: BoneChain[];
  strokes: RigPaintStroke[];
  /** Moved joints of the model's own skeleton (bone name → position in the model's space). */
  moves: Record<string, Vec3>;
  sel: Sel | null = null;
  /** Bone chosen for weight / pose (bone name), or null. */
  selBone: string | null = null;
  /** The model came with its own skeleton: no body joints, bones are only added. */
  own = false;
  symmetric = true;
  snapInside = true;
  xray = true;
  brush = { radius: 0.06, strength: 0.4, subtract: false };
  walk: WalkKind = null;
  busy = false;
  /** What happened to the saved weight repairs on the last rebuild. */
  overrideStatus: OverrideStatus = { state: "none" };

  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(35, 1, 0.01, 200);
  private controls: OrbitControls;
  private bareHolder = new Group();
  private bareRoot: Object3D | null = null;
  private bareMeshes: Mesh[] = [];
  private ownSegs: [Bone, Bone][] = [];
  /** The own skeleton's bones in the unrigged copy (their rest joints), by name. */
  private ownBones = new Map<string, Bone>();
  private rigHolder = new Group();
  private rigRoot: Object3D | null = null;
  private rigMeshes: SkinnedMesh[] = [];
  /** Each skinned mesh's own material, and its weight-colour material (swapped in Weight mode). */
  private mats = new Map<SkinnedMesh, { own: Material | Material[]; weight: Material }>();
  private rigFor = "";
  private bones = new Map<string, Bone>();
  private restQ = new Map<string, Quaternion>();
  private tailLocal = new Map<string, Vector3>();
  private chainRigs: ChainRig[] = [];
  /** Weight Repair tab: the base-stage model (no bone chains) and its session. */
  private repairHolder = new Group();
  repair: WeightRepairSession | null = null;
  private vis = new Group();
  private octas: Mesh[] = [];
  private dots: Mesh[] = [];
  private undoStack: string[] = [];
  private mouse = new Vector2();
  private grab: null | {
    kind: "g" | "s";
    sels: Sel[];
    start: Vector3[];
    pivot: Vector3;
    plane: Plane;
    hit0: Vector3;
    d0: number;
    axis: "x" | "y" | "z" | null;
    tweak: boolean;
  } = null;
  private turn: null | { bone: Bone; q0: Quaternion; cx: number; cy: number; a0: number; tweak: boolean } = null;
  private press: null | { x: number; y: number; kind: "point" | "bone" | "empty" } = null;
  private painting: Vector3 | null = null;
  private walkT = 0;
  private last = performance.now();
  private raf = 0;
  private height = 1;
  private midX = 0;
  private disposed = false;
  private offs: (() => void)[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private loadBare: () => Promise<Object3D>,
    joints: RigJoints | null,
    strokes: RigPaintStroke[] | undefined,
    chains: BoneChain[] | undefined,
    private cb: StudioCallbacks,
    private forwardYaw = 0,
    moves?: Record<string, Vec3>,
    /** Saved weight repairs of the asset, applied at the same point as the loader does. */
    private weightOverride?: WeightOverrideRef,
  ) {
    this.moves = moves ? (JSON.parse(JSON.stringify(moves)) as Record<string, Vec3>) : {};
    this.joints = joints ? (JSON.parse(JSON.stringify(joints)) as RigJoints) : ({} as RigJoints);
    this.strokes = strokes ? strokes.map((s) => ({ ...s, p: [...s.p] as Vec3 })) : [];
    this.chains = chains ? (JSON.parse(JSON.stringify(chains)) as BoneChain[]) : [];
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.scene.background = new Color(0x393939);
    this.scene.add(new HemisphereLight(0xffffff, 0x50505a, 1.6), new AmbientLight(0xffffff, 0.3));
    const sun = new DirectionalLight(0xffffff, 1.8);
    sun.position.set(3, 5, 4);
    this.scene.add(sun, new GridHelper(6, 24, 0x555555, 0x474747), this.bareHolder, this.rigHolder, this.repairHolder, this.vis);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.ROTATE, RIGHT: MOUSE.PAN };
    this.bind();
    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    loop();
  }

  /** Load the model; with no saved joints, place them automatically. */
  async init() {
    this.setBusy("Model yuklanmoqda…");
    try {
      const root = await this.loadBare();
      this.bareRoot = root;
      this.own = hasOwnSkeleton(root);
      this.placeHolder(this.bareHolder, root);
      this.bareMeshes = meshesOf(root);
      for (const m of this.bareMeshes) {
        const list = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => {
          const c = (x as Material).clone();
          c.side = DoubleSide;
          c.userData.op0 = c.opacity;
          c.userData.tr0 = c.transparent;
          return c;
        });
        m.material = Array.isArray(m.material) ? list : list[0];
      }
      root.traverse((o) => {
        const b = o as Bone;
        if (!b.isBone) return;
        if (b.name && !this.ownBones.has(b.name)) this.ownBones.set(b.name, b);
        const child = b.children.find((c) => (c as Bone).isBone) as Bone | undefined;
        if (child) this.ownSegs.push([b, child]);
      });
      const c = new Box3().setFromObject(root).getCenter(new Vector3());
      this.midX = this.toRoot(c)[0];
      if (!this.own && !this.joints.hips) this.joints = estimateJoints(root);
      this.setXray(true);
      this.view("1");
      this.cb.onMessage(
        this.own
          ? "Bu modelning o'z skeleti bor. Bo'g'imni bosib sudrang — suyak joyi o'zgaradi; Shift+A — tanlangan bo'g'imdan yangi suyak."
          : "Bo'g'imlarni sichqoncha bilan sudrang. Old (1) ko'rinishda tirsak va tizzaga qo'ying — chuqurligi o'zi to'g'rilanadi.",
      );
    } catch (e) {
      this.cb.onMessage("Modelni ochib bo'lmadi: " + (e instanceof Error ? e.message : String(e)), true);
    }
    this.setBusy(null);
    this.cb.onChange();
  }

  /** False once the window was closed. */
  get alive() {
    return !this.disposed;
  }

  dispose() {
    this.disposed = true;
    this.repair?.dispose();
    cancelAnimationFrame(this.raf);
    this.offs.forEach((f) => f());
    this.controls.dispose();
    this.renderer.dispose();
  }

  setOption(o: { symmetric?: boolean; snapInside?: boolean; radius?: number; strength?: number; subtract?: boolean }) {
    if (o.symmetric !== undefined) this.symmetric = o.symmetric;
    if (o.snapInside !== undefined) this.snapInside = o.snapInside;
    if (o.radius !== undefined) this.brush.radius = o.radius;
    if (o.strength !== undefined) this.brush.strength = o.strength;
    if (o.subtract !== undefined) this.brush.subtract = o.subtract;
    this.cb.onChange();
  }

  // ---------- model placement: the holder makes it 1.8 m tall and turns its front to +Z ----------
  private placeHolder(holder: Group, root: Object3D) {
    holder.clear();
    holder.add(root);
    holder.rotation.set(0, this.forwardYaw, 0);
    if (holder === this.bareHolder) {
      holder.scale.setScalar(1);
      holder.position.set(0, 0, 0);
      holder.updateMatrixWorld(true);
      const box = new Box3().setFromObject(root);
      const h = Math.max(1e-6, box.max.y - box.min.y);
      this.height = h;
      holder.scale.setScalar(1.8 / h);
      holder.updateMatrixWorld(true);
      const b2 = new Box3().setFromObject(root);
      holder.position.set(-(b2.min.x + b2.max.x) / 2, -b2.min.y, -(b2.min.z + b2.max.z) / 2);
    } else {
      holder.position.copy(this.bareHolder.position);
      holder.scale.copy(this.bareHolder.scale);
    }
    holder.updateMatrixWorld(true);
  }

  // ---------- coordinates ----------
  private rootToWorld(p: Vec3 | Vector3) {
    return (p instanceof Vector3 ? p.clone() : new Vector3(...p)).applyMatrix4(this.bareRoot!.matrixWorld);
  }
  private toRoot(p: Vector3): Vec3 {
    return p.clone().applyMatrix4(new Matrix4().copy(this.bareRoot!.matrixWorld).invert()).toArray() as Vec3;
  }
  private world(j: JointId) {
    return this.rootToWorld(this.joints[j]);
  }
  private screen(p: Vector3) {
    const r = this.canvas.getBoundingClientRect(), q = p.clone().project(this.camera);
    return { x: ((q.x + 1) / 2) * r.width, y: ((1 - q.y) / 2) * r.height, z: q.z };
  }
  private ray(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect(), rc = new Raycaster();
    rc.setFromCamera(new Vector2((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1), this.camera);
    return rc;
  }
  private chain(id: string) {
    return this.chains.find((c) => c.id === id);
  }
  /** A selected point in the model's own space. */
  pointOf(s: Sel | null): Vec3 | null {
    if (!s) return null;
    if (s.kind === "joint") return this.joints[s.id] ?? null;
    if (s.kind === "own") return this.moves[s.name] ?? this.ownRest(s.name);
    return this.chain(s.chain)?.points[s.i] ?? null;
  }
  /** Where an own bone's joint is in the model file (before any move). */
  private ownRest(name: string): Vec3 | null {
    const b = this.ownBones.get(name);
    return b ? this.toRoot(b.getWorldPosition(new Vector3())) : null;
  }
  /** Has this own bone's joint been moved? */
  isMoved(name: string) {
    return !!this.moves[name];
  }
  private setPoint(s: Sel, p: Vec3) {
    if (s.kind === "own") {
      this.moves[s.name] = p;
      const twin = this.symmetric ? mirrorBoneName(s.name) : null;
      if (twin && this.ownBones.has(twin)) this.moves[twin] = [2 * this.mirrorX() - p[0], p[1], p[2]];
      return;
    }
    if (s.kind === "joint") {
      this.joints[s.id] = p;
      const m = mirrorOf(s.id);
      if (this.symmetric && m !== s.id) this.joints[m] = [2 * this.mirrorX() - p[0], p[1], p[2]];
      return;
    }
    const c = this.chain(s.chain);
    if (!c) return;
    c.points[s.i] = p;
    const twin = this.symmetric && c.mirror ? this.chain(c.mirror) : undefined;
    if (twin && twin.points.length === c.points.length) twin.points[s.i] = [2 * this.mirrorX() - p[0], p[1], p[2]];
  }
  private mirrorX() {
    return !this.own && this.joints.hips ? this.joints.hips[0] : this.midX;
  }
  /** End point of a body bone (end bones get a length along the limb, like the auto-rig uses). */
  private bodyTail(i: number): Vector3 {
    const [, at, , to] = RIG_BONES[i];
    if (to) return this.world(to);
    const p = this.world(at), parent = RIG_BONES.find((b) => b[3] === at);
    if (!parent) return p.add(new Vector3(0, 0.05, 0));
    return p.clone().add(p.clone().sub(this.world(parent[1])).multiplyScalar(0.75));
  }
  private bodyBones() {
    return RIG_BONES.map((_, i) => i).filter((i) => RIG_BONES[i][3] || RIG_BONES[i][4] > 0);
  }

  /** Bones shown in the weight / pose list: [name, label, can the brush paint it]. */
  boneList(): { name: string; label: string; paint: boolean }[] {
    const out: { name: string; label: string; paint: boolean }[] = [];
    if (!this.own) for (const i of this.bodyBones()) if (RIG_BONES[i][4] > 0) out.push({ name: RIG_BONES[i][0], label: bodyBoneLabel(i), paint: true });
    for (const c of builtChains(this.chains))
      for (let k = 0; k < chainBoneCount(c); k++) out.push({ name: chainBoneName(c.id, k), label: `🦴 ${c.name} · ${k + 1}`, paint: false });
    if (this.own) for (const n of this.tailLocal.keys()) if (!n.startsWith("chain_")) out.push({ name: n, label: n.replace(/^mixamorig:?/, ""), paint: false });
    return out;
  }
  labelOf(name: string | null) {
    if (!name) return "—";
    return this.boneList().find((b) => b.name === name)?.label ?? name;
  }

  // ---------- drawing ----------
  private frame() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (w && h && (this.canvas.width !== Math.floor(w * this.renderer.getPixelRatio()) || this.canvas.height !== Math.floor(h * this.renderer.getPixelRatio()))) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.walk && this.mode === "pose") this.animateWalk(dt);
    this.controls.update();
    if (this.bareRoot) this.draw();
    this.renderer.render(this.scene, this.camera);
  }

  /** Bones to draw (and click) in the current mode. */
  private segments(): Seg[] {
    const segs: Seg[] = [];
    if (this.mode === "edit") {
      const near = (j: JointId | undefined) => this.sel?.kind === "joint" && this.sel.id === j;
      if (!this.own && this.joints.hips)
        for (const i of this.bodyBones()) {
          const [, at, , to] = RIG_BONES[i];
          segs.push({ a: this.world(at), b: this.bodyTail(i), color: near(at) || near(to ?? undefined) ? COL.near : COL.body, opacity: 0.9, pick: to ? { kind: "joint", id: to } : { kind: "joint", id: at } });
        }
      if (this.own)
        for (const [b, c] of this.ownSegs) {
          const s = this.sel, hot = s?.kind === "own" && (s.name === b.name || s.name === c.name);
          segs.push({
            a: this.rootToWorld(this.pointOf({ kind: "own", name: b.name })!),
            b: this.rootToWorld(this.pointOf({ kind: "own", name: c.name })!),
            color: hot ? COL.near : COL.own,
            opacity: 0.8,
            pick: { kind: "own", name: c.name },
          });
        }
      for (const c of this.chains)
        for (let i = 0; i + 1 < c.points.length; i++) {
          const s = this.sel, hot = s?.kind === "cp" && s.chain === c.id && (s.i === i || s.i === i + 1);
          segs.push({ a: this.rootToWorld(c.points[i]), b: this.rootToWorld(c.points[i + 1]), color: hot ? COL.near : COL.chain, opacity: 0.9, pick: { kind: "cp", chain: c.id, i: i + 1 } });
        }
      return segs;
    }
    for (const [name, off] of this.tailLocal) {
      const b = this.bones.get(name);
      if (!b) continue;
      b.updateWorldMatrix(true, false);
      const sel = name === this.selBone;
      segs.push({
        a: new Vector3().setFromMatrixPosition(b.matrixWorld),
        b: b.localToWorld(off.clone()),
        color: this.mode === "pose" ? (sel ? COL.poseSel : name.startsWith("chain_") ? 0x5fb07a : COL.pose) : sel ? COL.sel : 0x777777,
        opacity: this.mode === "weight" && !sel ? 0.4 : 0.9,
        pick: name,
      });
    }
    return segs;
  }

  private draw() {
    const segs = this.segments();
    while (this.octas.length < segs.length) {
      const m = new Mesh(OCTA, new MeshBasicMaterial({ transparent: true, depthTest: false }));
      const e = new LineSegments(new EdgesGeometry(OCTA), new LineBasicMaterial({ color: 0x111111, depthTest: false, transparent: true }));
      m.add(e);
      m.renderOrder = 20;
      e.renderOrder = 21;
      this.vis.add(m);
      this.octas.push(m);
    }
    this.octas.forEach((m, k) => {
      const s = segs[k];
      m.visible = !!s;
      if (!s) return;
      const d = s.b.clone().sub(s.a), L = Math.max(1e-5, d.length());
      m.position.copy(s.a);
      m.quaternion.setFromUnitVectors(UP, d.divideScalar(L));
      m.scale.setScalar(L);
      const mat = m.material as MeshBasicMaterial;
      mat.color.setHex(s.color);
      mat.opacity = s.opacity;
    });
    const pts = this.mode === "edit" ? this.points() : [];
    while (this.dots.length < pts.length) {
      const s = new Mesh(SPHERE, new MeshBasicMaterial({ depthTest: false, transparent: true }));
      s.renderOrder = 22;
      this.vis.add(s);
      this.dots.push(s);
    }
    this.dots.forEach((d, k) => {
      const p = pts[k];
      d.visible = !!p;
      if (!p) return;
      const sel = this.isSel(p);
      d.position.copy(this.rootToWorld(this.pointOf(p)!));
      d.scale.setScalar(sel ? 0.028 : 0.018);
      const side = p.kind === "own" ? (/Left|left|L$|\.l$|_l$/.test(p.name) ? "L" : /Right|right|R$|\.r$|_r$/.test(p.name) ? "R" : "") : p.kind === "joint" ? p.id.slice(-1) : "";
      const col = p.kind === "cp" ? 0x5fd36f : p.kind === "own" && this.moves[p.name] ? 0xf39c35 : side === "L" ? 0x7fd1ff : side === "R" ? 0xff8a7a : 0xf5d76e;
      (d.material as MeshBasicMaterial).color.setHex(sel ? 0xffb04a : col);
    });
  }
  /** Every editable point: body joints, then the chains' joints. */
  private points(): Sel[] {
    const out: Sel[] = [];
    if (!this.own && this.joints.hips) for (const j of JOINTS) out.push({ kind: "joint", id: j });
    if (this.own) for (const name of this.ownBones.keys()) out.push({ kind: "own", name });
    for (const c of this.chains) c.points.forEach((_, i) => out.push({ kind: "cp", chain: c.id, i }));
    return out;
  }
  private isSel(p: Sel) {
    const s = this.sel;
    if (!s || s.kind !== p.kind) return false;
    if (s.kind === "own") return s.name === (p as { name: string }).name;
    return s.kind === "joint" ? s.id === (p as { id: JointId }).id : s.chain === (p as { chain: string }).chain && s.i === (p as { i: number }).i;
  }

  setXray(on: boolean) {
    this.xray = on;
    for (const m of this.bareMeshes)
      for (const x of (Array.isArray(m.material) ? m.material : [m.material]) as Material[]) {
        x.transparent = on || !!x.userData.tr0;
        x.opacity = on ? 0.35 : (x.userData.op0 as number);
        x.depthWrite = !on;
        x.needsUpdate = true;
      }
    this.cb.onChange();
  }

  view(v: "1" | "3" | "7") {
    if (!this.bareRoot) return;
    const c = new Box3().setFromObject(this.bareRoot).getCenter(new Vector3()), d = 4.4;
    this.controls.target.copy(c);
    this.camera.position.copy(c).add(v === "1" ? new Vector3(0, 0, d) : v === "3" ? new Vector3(d, 0, 0) : new Vector3(0, d, 0.001));
    this.camera.lookAt(c);
    this.controls.update();
  }

  // ---------- modes ----------
  async setMode(m: StudioMode) {
    if (this.busy) return;
    this.endGrab(false);
    this.walk = null;
    if (m === "repair") {
      if (!(await this.openRepair())) return;
    } else if (m !== "edit" && !(await this.ensureRig())) return;
    this.mode = m;
    this.applyVisibility();
    if (m === "weight") this.recolor();
    if (m === "pose") this.resetPose();
    if (m !== "edit" && (!this.selBone || !this.bones.has(this.selBone))) this.selBone = this.boneList()[0]?.name ?? null;
    this.controls.enabled = true;
    this.cb.onChange();
  }
  private applyVisibility() {
    const m = this.mode;
    this.bareHolder.visible = m === "edit";
    this.rigHolder.visible = m === "weight" || m === "pose";
    this.repairHolder.visible = m === "repair";
    this.vis.visible = m !== "repair";
    // Weight colours are drawn on the skinned meshes themselves (right size and pose for any model).
    for (const sm of this.rigMeshes) {
      const M = this.mats.get(sm);
      if (M) sm.material = m === "weight" ? M.weight : M.own;
    }
  }

  /** The recipe of the base weights as they are set up now (see override.ts). */
  private recipeNow() {
    return overrideRecipe({ autoRigged: !this.own, joints: this.joints, paint: this.strokes, boneMoves: this.moves });
  }

  /**
   * Weight Repair: a base-stage copy (auto-rig + paint, or own skeleton + moved
   * joints; no chains) with the saved repairs, and its session. Rebuilt when the
   * joints / paint / moved joints changed since (unsaved repairs are dropped then).
   */
  private async openRepair(): Promise<boolean> {
    const recipe = this.recipeNow();
    if (this.repair && this.repair.recipe === recipe) return true;
    if (this.repair) {
      this.repair.dispose();
      this.repair = null;
      this.cb.onMessage("Suyaklar o'zgargani uchun tuzatish qaytadan boshlandi (saqlanmagan tuzatishlar tashlandi).");
    }
    this.setBusy("⏳ Tuzatish uchun model tayyorlanmoqda…");
    try {
      const root = await this.loadBare();
      if (!this.own && !(await applyAutoRigAsync(root, this.joints, this.strokes))) throw new Error("skeletni qo'yib bo'lmadi");
      if (this.own) applyBoneMoves(root, this.moves);
      const session = await WeightRepairSession.create(root, { recipe, weightOverride: this.weightOverride });
      if (this.disposed) {
        session.dispose();
        return false;
      }
      // three.js skins every vertex on the CPU for a skinned mesh's bounding sphere on its first frame
      // (frustum culling and depth sorting; about a second at 1 M vertices). Here: no culling (as the
      // auto-rig does for its skinned meshes) and the rest-pose sphere, used only for the sort order.
      root.traverse((o) => {
        const m = o as SkinnedMesh;
        if (!m.isSkinnedMesh) return;
        m.frustumCulled = false;
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        if (m.geometry.boundingSphere) m.boundingSphere = m.geometry.boundingSphere.clone();
      });
      this.placeHolder(this.repairHolder, root);
      this.repair = session;
      return true;
    } catch (e) {
      this.cb.onMessage("Tuzatishni boshlab bo'lmadi: " + (e instanceof Error ? e.message : String(e)), true);
      return false;
    } finally {
      this.setBusy(null);
    }
  }

  /** Start the Repair tab's session again (e.g. after the saved repairs were accepted on new base weights). */
  async reloadRepair() {
    this.repair?.dispose();
    this.repair = null;
    const ok = await this.openRepair();
    this.applyVisibility();
    this.cb.onChange();
    return ok;
  }

  /** The asset's saved repairs changed (saved from the Repair tab): the rig and the session use them from now on. */
  setWeightOverride(ref: WeightOverrideRef | undefined) {
    this.weightOverride = ref;
    this.rigFor = ""; // the Weight / Pose rig is rebuilt with them next time
  }

  /** Skin a fresh copy with the current joints, chains and brush dabs (the program's own code). */
  private async ensureRig(force = false): Promise<boolean> {
    const key = JSON.stringify([this.joints, this.moves, builtChains(this.chains).map((c) => [c.id, c.points, c.parent, c.radius])]);
    if (!force && this.rigRoot && this.rigFor === key) return true;
    this.setBusy("⏳ Og'irlik hisoblanmoqda (Blender «Automatic Weights» kabi)…");
    try {
      const t0 = performance.now();
      const root = await this.loadBare();
      if (!this.own && !(await applyAutoRigAsync(root, this.joints, this.strokes))) throw new Error("skeletni qo'yib bo'lmadi");
      if (this.own) applyBoneMoves(root, this.moves);
      // Saved weight repairs: after the base weights, before the chains (as in modelLoader).
      if (this.weightOverride) {
        const recipe = this.recipeNow();
        this.overrideStatus = await applyWeightOverride(root, this.weightOverride, recipe);
      }
      this.chainRigs = applyBoneChains(root, this.chains);
      this.rigRoot = root;
      this.placeHolder(this.rigHolder, root);
      this.rigMeshes = [];
      root.traverse((o) => {
        if ((o as SkinnedMesh).isSkinnedMesh) this.rigMeshes.push(o as SkinnedMesh);
      });
      this.bones.clear();
      root.traverse((o) => {
        if ((o as Bone).isBone) this.bones.set(o.name, o as Bone);
      });
      this.restQ.clear();
      this.bones.forEach((b, n) => this.restQ.set(n, b.quaternion.clone()));
      // Where each bone ends, in its own space (to draw it posed).
      root.updateMatrixWorld(true);
      this.tailLocal.clear();
      const rootW = (p: Vec3) => root.localToWorld(new Vector3(...p));
      if (!this.own)
        for (const i of this.bodyBones()) {
          const b = this.bones.get(RIG_BONES[i][0]);
          if (b && RIG_BONES[i][4] > 0) this.tailLocal.set(b.name, b.worldToLocal(this.bodyTail(i)));
        }
      else
        this.bones.forEach((b, n) => {
          if (n.startsWith("chain_")) return;
          const child = b.children.find((c) => (c as Bone).isBone);
          if (child) return void this.tailLocal.set(n, child.position.clone());
          // End bones (head, hands, feet): drawn on along the line from their parent.
          const parent = b.parent as Bone | null;
          if (!parent?.isBone) return;
          const at = b.getWorldPosition(new Vector3()), from = parent.getWorldPosition(new Vector3());
          const d = at.clone().sub(from);
          if (d.lengthSq() < 1e-12) return;
          this.tailLocal.set(n, b.worldToLocal(at.addScaledVector(d, 0.6)));
        });
      for (const c of builtChains(this.chains))
        for (let k = 0; k < chainBoneCount(c); k++) {
          const b = this.bones.get(chainBoneName(c.id, k));
          if (b) this.tailLocal.set(b.name, b.worldToLocal(rootW(c.points[k + 1])));
        }
      // Weight view: a vertex-colour material on each skinned mesh.
      this.mats.clear();
      for (const sm of this.rigMeshes) {
        const g = sm.geometry;
        if (!g.attributes.color) g.setAttribute("color", new BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
        this.mats.set(sm, { own: sm.material, weight: new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }) });
      }
      this.rigFor = key;
      this.cb.onMessage(`✔ Og'irlik hisoblandi (${((performance.now() - t0) / 1000).toFixed(1)} s).`);
      return true;
    } catch (e) {
      this.cb.onMessage("Og'irlikni hisoblab bo'lmadi: " + (e instanceof Error ? e.message : String(e)), true);
      return false;
    } finally {
      this.setBusy(null);
    }
  }

  private setBusy(t: string | null) {
    this.busy = !!t;
    this.cb.onBusy(t);
  }

  recolor() {
    for (const sm of this.rigMeshes) {
      const g = sm.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, col = g.attributes.color as BufferAttribute;
      if (!col || !si || !sw) continue;
      const b = this.selBone ? sm.skeleton.bones.findIndex((x) => x.name === this.selBone) : -1;
      for (let i = 0; i < si.count; i++) {
        let w = 0;
        if (b >= 0) for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === b) w += sw.getComponent(i, k);
        const c = weightColor(w);
        col.setXYZ(i, c[0], c[1], c[2]);
      }
      col.needsUpdate = true;
    }
  }

  /** Auto weights again: the brush dabs are dropped (as in Blender). */
  async recomputeWeights() {
    this.strokes = [];
    const ok = await this.ensureRig(true);
    if (ok) {
      this.applyVisibility();
      if (this.mode === "weight") this.recolor();
      if (this.mode === "pose") this.resetPose();
    }
    this.cb.onChange();
  }

  selectBone(name: string | null) {
    this.selBone = name;
    if (this.mode === "weight") this.recolor();
    this.cb.onChange();
  }
  select(s: Sel | null) {
    this.sel = s;
    this.cb.onChange();
  }

  // ---------- editing ----------
  private snapshot() {
    return JSON.stringify({ j: this.joints, c: this.chains, m: this.moves });
  }
  private pushUndo() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 100) this.undoStack.shift();
  }
  private restore(s: string) {
    const o = JSON.parse(s) as { j: RigJoints; c: BoneChain[]; m?: Record<string, Vec3> };
    this.joints = o.j;
    this.chains = o.c;
    this.moves = o.m ?? {};
    if (this.sel && !this.pointOf(this.sel)) this.sel = null;
  }
  undo() {
    const s = this.undoStack.pop();
    if (!s) return this.cb.onMessage("Qaytaradigan narsa yo'q.");
    this.restore(s);
    this.cb.onChange();
  }
  autoPlace() {
    if (!this.bareRoot || this.own) return;
    this.pushUndo();
    this.joints = estimateJoints(this.bareRoot);
    this.cb.onMessage("Bo'g'imlar qaytadan avtomatik joylandi.");
    this.cb.onChange();
  }
  mirrorLeftToRight() {
    if (this.own) return;
    this.pushUndo();
    this.joints = mirrorJoints(this.joints, "L");
    this.cb.onChange();
  }
  /** Set one coordinate of the selected point (the N panel's X / Y / Z fields). */
  setCoord(axis: 0 | 1 | 2, v: number) {
    const p = this.pointOf(this.sel);
    if (!p || !this.sel || !Number.isFinite(v)) return;
    this.pushUndo();
    const q = [...p] as Vec3;
    q[axis] = v;
    this.setPoint(this.sel, q);
    this.cb.onChange();
  }

  /** A point moved to the middle of the body's thickness along the view ray, or null. */
  private centred(p: Vector3): Vector3 | null {
    const from = this.camera.position.clone(), dir = p.clone().sub(from), dj = dir.length();
    if (dj < 1e-6) return null;
    dir.divideScalar(dj);
    const hits = new Raycaster(from, dir, 0, dj * 4).intersectObjects(this.bareMeshes, false).map((h) => h.distance);
    const d = hits.sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 1e-5);
    if (d.length < 2) return null;
    let best: number | null = null, bd = Infinity;
    for (let i = 0; i + 1 < d.length; i += 2) {
      const inside = dj >= d[i] && dj <= d[i + 1], score = inside ? -1 : Math.abs((d[i] + d[i + 1]) / 2 - dj);
      if (score < bd) {
        bd = score;
        best = (d[i] + d[i + 1]) / 2;
      }
      if (inside) break;
    }
    return best === null ? null : from.addScaledVector(dir, best);
  }
  /** The selected joint goes to the middle of the body's thickness. */
  centerSelected(s: Sel | null = this.sel) {
    const p = this.pointOf(s);
    if (!s || !p) return false;
    const c = this.centred(this.rootToWorld(p));
    if (!c) return false;
    this.setPoint(s, this.toRoot(c));
    return true;
  }

  /** Body bone that starts at a body joint (the parent for a bone grown from it). */
  private bodyBoneAt(j: JointId): string | null {
    return (RIG_BONES.find((b) => b[1] === j && b[4] > 0) ?? RIG_BONES.find((b) => b[3] === j))?.[0] ?? null;
  }
  /** Parent bone for a new bone starting at the selection. */
  private parentAt(s: Sel | null): string | null {
    if (!s) return null;
    if (s.kind === "own") return s.name;
    if (s.kind === "joint") return this.own ? null : this.bodyBoneAt(s.id);
    const c = this.chain(s.chain);
    if (!c || c.points.length < 2) return null;
    return chainBoneName(c.id, Math.min(s.i, chainBoneCount(c) - 1));
  }

  /**
   * Shift+A: a new bone (Blender: Add → Single Bone), starting at the selected
   * joint (it then hangs on that bone) or at the middle of the body, then
   * follows the mouse until you click. With X-mirror on, a twin is made on
   * the other side.
   */
  addBone(to?: Vec3) {
    if (this.mode !== "edit" || !this.bareRoot) return;
    this.pushUndo();
    const start = this.pointOf(this.sel) ?? this.toRoot(new Box3().setFromObject(this.bareRoot).getCenter(new Vector3()));
    const len = this.height * 0.12;
    const end: Vec3 = to ?? [start[0], start[1] + len, start[2]];
    const n = this.chains.filter((c) => c.kind === "manual").length + 1;
    const c = newChain("manual", n);
    c.points = [[...start] as Vec3, end];
    c.parent = this.parentAt(this.sel);
    this.chains.push(c);
    this.makeTwin(c);
    this.sel = { kind: "cp", chain: c.id, i: 1 };
    this.cb.onMessage(`➕ «${c.name}» qo'shildi — sichqoncha bilan uchini qo'ying, chap tugma bilan tasdiqlang.`);
    if (!to) this.startGrab("g", false, true);
    this.cb.onChange();
  }
  /** E: grow the selected bone's end (a new joint), or start a new bone from a joint in the middle. */
  extrude(to?: Vec3) {
    if (this.mode !== "edit") return;
    const s = this.sel;
    if (!s) return this.cb.onMessage("Avval bo'g'im yoki suyak uchini tanlang (E — o'sha uchdan yangi suyak chiqadi).", true);
    const c = s.kind === "cp" ? this.chain(s.chain) : undefined;
    if (!c || s.kind !== "cp" || s.i !== c.points.length - 1) return this.addBone(to);
    this.pushUndo();
    const p = c.points[s.i], prev = c.points[s.i - 1] ?? [p[0], p[1] - 1, p[2]];
    const dir = new Vector3(...p).sub(new Vector3(...prev));
    const next: Vec3 = to ?? (new Vector3(...p).add(dir.setLength(Math.max(dir.length() * 0.8, this.height * 0.04))).toArray() as Vec3);
    c.points.push(next);
    const twin = c.mirror ? this.chain(c.mirror) : undefined;
    if (twin && this.symmetric && twin.points.length === c.points.length - 1) twin.points.push([2 * this.mirrorX() - next[0], next[1], next[2]]);
    this.sel = { kind: "cp", chain: c.id, i: c.points.length - 1 };
    if (!to) this.startGrab("g", false, true);
    this.cb.onChange();
  }
  /** Ctrl+click on the model: extrude to that spot (inside the body). */
  private extrudeToClick() {
    const hit = this.ray(this.mouse.x, this.mouse.y).intersectObjects(this.bareMeshes, false)[0];
    if (!hit) return false;
    const p = this.toRoot(this.centred(hit.point) ?? hit.point);
    if (!this.sel) {
      this.addBone([p[0], p[1] + this.height * 0.1, p[2]]);
      const c = this.chains[this.chains.length - 1];
      c.points[0] = p;
    } else this.extrude(p);
    this.cb.onChange();
    return true;
  }
  /** A twin of a bone on the other side (with X-mirror on and the bone off the middle). */
  private makeTwin(c: BoneChain) {
    if (!this.symmetric) return;
    if (Math.abs(c.points[0][0] - this.mirrorX()) < this.height * 0.02) return;
    this.symmetrize(c.id, true);
  }
  /** "Simmetrik nusxa": the bone's mirror copy on the other side, kept in step. */
  symmetrize(id: string = this.sel?.kind === "cp" ? this.sel.chain : "", quiet = false) {
    const c = this.chain(id);
    if (!c) return this.cb.onMessage("Avval qo'shilgan suyakni tanlang.", true);
    if (c.mirror && this.chain(c.mirror)) return quiet ? undefined : this.cb.onMessage("Bu suyakning ko'zgu nusxasi allaqachon bor.");
    if (!quiet) this.pushUndo();
    const t = newChain(c.kind, 0);
    const mx = this.mirrorX();
    let parent = c.parent;
    if (parent?.startsWith("chain_")) {
      const [, pid, k] = parent.split("_");
      const pt = this.chain(pid)?.mirror;
      if (pt) parent = chainBoneName(pt, Number(k));
    } else if (parent) parent = swapSide(parent);
    Object.assign(t, { ...c, id: t.id, name: `${c.name} (ko'zgu)`, points: c.points.map((p) => [2 * mx - p[0], p[1], p[2]] as Vec3), parent, mirror: c.id });
    c.mirror = t.id;
    this.chains.splice(this.chains.indexOf(c) + 1, 0, t);
    if (!quiet) this.cb.onMessage(`↔ «${t.name}» qo'shildi.`);
    this.cb.onChange();
  }
  /** X / Delete: remove the selected joint of an added bone (or the whole bone when it has two joints). */
  deleteSelected() {
    const s = this.sel;
    if (!s) return;
    if (s.kind === "joint") return this.cb.onMessage("Tana bo'g'imlarini o'chirib bo'lmaydi — faqat qo'shilgan suyaklarni.", true);
    if (s.kind === "own") return this.resetJoint(s.name);
    const c = this.chain(s.chain);
    if (!c) return;
    this.pushUndo();
    const del = (ch: BoneChain, i: number) => {
      if (ch.points.length > 2) ch.points.splice(i, 1);
      else {
        this.chains = this.chains.filter((x) => x.id !== ch.id);
        for (const x of this.chains) if (x.mirror === ch.id) x.mirror = undefined;
      }
    };
    const twin = this.symmetric && c.mirror ? this.chain(c.mirror) : undefined;
    del(c, s.i);
    if (twin && twin.points.length > s.i) del(twin, s.i);
    this.sel = null;
    this.cb.onChange();
  }
  /**
   * An own bone's joint back to where the model file has it (X on an own
   * joint: the model's own bones can be moved but not deleted). With X-mirror
   * on, its twin goes back too.
   */
  resetJoint(name: string) {
    if (!this.moves[name]) return this.cb.onMessage("Bu bo'g'im joyida — o'z skeletining suyaklarini o'chirib bo'lmaydi, faqat suriladi.");
    this.pushUndo();
    delete this.moves[name];
    const twin = this.symmetric ? mirrorBoneName(name) : null;
    if (twin) delete this.moves[twin];
    this.cb.onMessage("↺ Bo'g'im asl joyiga qaytdi.");
    this.cb.onChange();
  }
  /** Every own joint back to the model file's places. */
  resetAllJoints() {
    if (!Object.keys(this.moves).length) return;
    this.pushUndo();
    this.moves = {};
    this.cb.onMessage("↺ Barcha bo'g'imlar asl joyiga qaytdi.");
    this.cb.onChange();
  }
  /** Own bones for the edit list: [name, moved]. */
  ownBoneList(): { name: string; moved: boolean }[] {
    return [...this.ownBones.keys()].map((name) => ({ name, moved: !!this.moves[name] }));
  }
  /** The edit-mode joint that belongs to a bone of the weight / pose list. */
  private selOfBone(name: string): Sel | null {
    if (this.own && this.ownBones.has(name)) return { kind: "own", name };
    const m = name.match(/^chain_(.+)_(\d+)$/);
    if (m && this.chain(m[1])) return { kind: "cp", chain: m[1], i: Number(m[2]) };
    const body = RIG_BONES.find((b) => b[0] === name);
    return body ? { kind: "joint", id: body[1] } : null;
  }
  /** End of a new bone started at `from`: on along the line from its parent joint, or straight up. */
  private defaultEnd(from: Sel | null): Vec3 | undefined {
    const p = this.pointOf(from);
    if (!p || !from) return undefined;
    let dir = new Vector3(0, 1, 0);
    if (from.kind === "own") {
      const parent = this.ownBones.get(from.name)?.parent as Bone | null;
      const q = parent?.isBone ? this.pointOf({ kind: "own", name: parent.name }) : null;
      if (q) dir = new Vector3(...p).sub(new Vector3(...q));
    } else if (from.kind === "cp" && from.i > 0) {
      const q = this.chain(from.chain)?.points[from.i - 1];
      if (q) dir = new Vector3(...p).sub(new Vector3(...q));
    }
    if (dir.lengthSq() < 1e-12) dir.set(0, 1, 0);
    return new Vector3(...p).add(dir.setLength(this.height * 0.12)).toArray() as Vec3;
  }
  /**
   * From the pose list: go to Tahrir with this bone's joint selected, to move
   * it ("o'zgartirish") or, with `add`, to grow a new bone from it (Shift+A).
   */
  async editBone(name: string | null, add = false) {
    const target = name ? this.selOfBone(name) : null;
    await this.setMode("edit");
    if (this.mode !== "edit") return;
    this.sel = target;
    // A new bone starts at the chosen bone's joint and hangs on that bone (see parentAt).
    // From a panel button the mouse is outside the view, so the bone gets a ready
    // length along its parent's direction instead of following the mouse.
    if (add) {
      this.addBone(this.defaultEnd(target));
      this.cb.onMessage("➕ Yangi suyak qo'shildi — uchini (yashil nuqta) sudrab joyiga qo'ying. Tab — pozada sinash.");
    } else if (target) this.cb.onMessage("Bo'g'imni sudrang yoki G bosing — suyak joyi o'zgaradi. Tayyor bo'lsa Tab — pozada sinab ko'ring.");
    this.cb.onChange();
  }

  /** Change an added bone's settings (name, kind, parent, motion). */
  updateChain(id: string, patch: Partial<BoneChain>) {
    const c = this.chain(id);
    if (!c) return;
    this.pushUndo();
    // A new kind brings its usual motion (a wing flaps 35°, a tail sways 18°…), unless set by hand already.
    if (patch.kind && patch.kind !== c.kind && patch.amplitude === undefined) {
      const d = newChain(patch.kind, 0), was = newChain(c.kind, 0);
      if (c.amplitude === was.amplitude) patch = { ...patch, amplitude: d.amplitude };
      if (c.speed === was.speed) patch = { ...patch, speed: d.speed };
    }
    Object.assign(c, patch);
    const twin = c.mirror ? this.chain(c.mirror) : undefined;
    if (twin) {
      // Motion settings go to the twin too; its name, joints and link stay its own.
      const shared: Partial<BoneChain> = { ...patch };
      delete shared.name;
      delete shared.points;
      delete shared.mirror;
      delete shared.id;
      delete shared.parent;
      Object.assign(twin, shared);
      if (patch.parent !== undefined) twin.parent = patch.parent ? swapSide(patch.parent) : null;
    }
    this.cb.onChange();
  }
  /** Bones an added bone can hang on: body bones, then the joints of the other added bones. */
  parentChoices(exclude: string): { name: string; label: string }[] {
    const out: { name: string; label: string }[] = [];
    if (!this.own) for (const i of this.bodyBones()) out.push({ name: RIG_BONES[i][0], label: bodyBoneLabel(i) });
    else for (const name of this.ownBones.keys()) out.push({ name, label: name.replace(/^mixamorig:?/, "") }); // end bones (head, hands) too
    for (const c of builtChains(this.chains))
      if (c.id !== exclude) for (let k = 0; k < chainBoneCount(c); k++) out.push({ name: chainBoneName(c.id, k), label: `🦴 ${c.name} · ${k + 1}` });
    return out;
  }

  // ---------- G / S ----------
  private selection(): Sel[] {
    return this.sel ? [this.sel] : [];
  }
  private startGrab(kind: "g" | "s", tweak: boolean, keepUndo = false) {
    // S on an added bone scales the whole bone around its first joint.
    const cs = this.sel?.kind === "cp" ? this.sel.chain : null;
    const sels: Sel[] = kind === "s" && cs ? (this.chain(cs)?.points ?? []).map((_, i): Sel => ({ kind: "cp", chain: cs, i })) : this.selection();
    if (this.mode !== "edit" || !sels.length) return;
    if (!keepUndo) this.pushUndo();
    const start = sels.map((s) => this.rootToWorld(this.pointOf(s)!));
    const pivot = kind === "s" ? start[0].clone() : start.reduce((a, p) => a.add(p), new Vector3()).multiplyScalar(1 / start.length);
    const n = this.camera.getWorldDirection(new Vector3());
    const plane = new Plane().setFromNormalAndCoplanarPoint(n, pivot);
    const hit0 = this.ray(this.mouse.x, this.mouse.y).ray.intersectPlane(plane, new Vector3()) ?? pivot.clone();
    const ps = this.screen(pivot);
    this.grab = { kind, sels, start, pivot, plane, hit0, d0: Math.max(4, Math.hypot(this.mouse.x - ps.x, this.mouse.y - ps.y)), axis: null, tweak };
    this.controls.enabled = false;
    this.cb.onMessage(
      (kind === "g" ? "Surish" : "O'lcham (butun suyak)") + " — chap tugma / Enter: tasdiqlash · o'ng tugma / Esc: bekor · X / Y / Z: o'q bo'ylab",
    );
  }
  private moveGrab() {
    const G = this.grab;
    if (!G) return;
    if (G.kind === "g") {
      const h = this.ray(this.mouse.x, this.mouse.y).ray.intersectPlane(G.plane, new Vector3());
      if (!h) return;
      let d = h.sub(G.hit0);
      if (G.axis) d = AXES[G.axis].clone().multiplyScalar(d.dot(AXES[G.axis]));
      G.sels.forEach((s, k) => this.setPoint(s, this.toRoot(G.start[k].clone().add(d))));
    } else {
      const ps = this.screen(G.pivot), f = Math.hypot(this.mouse.x - ps.x, this.mouse.y - ps.y) / G.d0;
      G.sels.forEach((s, k) => {
        const o = G.start[k].clone().sub(G.pivot);
        if (G.axis) o.addScaledVector(AXES[G.axis], o.dot(AXES[G.axis]) * (f - 1));
        else o.multiplyScalar(f);
        this.setPoint(s, this.toRoot(G.pivot.clone().add(o)));
      });
    }
  }
  private endGrab(ok: boolean) {
    const G = this.grab;
    if (!G) return;
    this.grab = null;
    this.controls.enabled = true;
    if (!ok) {
      const s = this.undoStack.pop();
      if (s) this.restore(s);
    } else if (this.snapInside && G.kind === "g" && !G.axis) G.sels.forEach((s) => this.centerSelected(s));
    this.cb.onMessage("");
    this.cb.onChange();
  }

  // ---------- picking ----------
  private pick(x: number, y: number): { point?: Sel; bone?: Sel | string } | null {
    if (this.mode === "edit") {
      let best: Sel | null = null, bd = 12;
      for (const p of this.points()) {
        const s = this.screen(this.rootToWorld(this.pointOf(p)!));
        if (s.z > 1) continue;
        const d = Math.hypot(s.x - x, s.y - y);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      if (best) return { point: best };
    }
    let pick: Sel | string | null = null, bd = 8;
    for (const s of this.segments()) {
      if (!s.pick) continue;
      const a = this.screen(s.a), c = this.screen(s.b);
      if (a.z > 1 || c.z > 1) continue;
      const dx = c.x - a.x, dy = c.y - a.y, L2 = dx * dx + dy * dy;
      const u = L2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2)) : 0;
      const d = Math.hypot(a.x + dx * u - x, a.y + dy * u - y);
      if (d < bd) {
        bd = d;
        pick = s.pick;
      }
    }
    return pick ? { bone: pick } : null;
  }

  // ---------- weight brush ----------
  private paintHit(): Vector3 | null {
    if (!this.rigMeshes.length) return null;
    const h = this.ray(this.mouse.x, this.mouse.y).intersectObjects(this.rigMeshes, false)[0];
    return h ? h.point : null;
  }
  canPaint() {
    return !this.own && !!this.selBone && RIG_BONES.some((b) => b[0] === this.selBone);
  }
  private dab(pWorld: Vector3, invert: boolean) {
    if (!this.rigRoot || !this.canPaint()) return;
    const p = pWorld.clone().applyMatrix4(new Matrix4().copy(this.rigRoot.matrixWorld).invert());
    const r = this.brush.radius * this.height;
    if (this.painting && this.painting.distanceTo(p) < r * 0.3) return;
    this.painting = p.clone();
    const sub = this.brush.subtract !== invert;
    const st: RigPaintStroke = { bone: this.selBone!, p: p.toArray() as Vec3, r, s: (sub ? -1 : 1) * this.brush.strength * 0.3 };
    this.strokes.push(st);
    for (const sm of this.rigMeshes) {
      const g = sm.geometry, si = g.attributes.skinIndex as BufferAttribute, sw = g.attributes.skinWeight as BufferAttribute;
      // Skinned geometry is in the root's space (auto-rig and chains bake it there).
      const changed = paintRigWeights(g.attributes.position, si.array as unknown as number[], sw.array as unknown as number[], [st], (n) =>
        sm.skeleton.bones.findIndex((b) => b.name === n),
      );
      if (changed.length) {
        si.needsUpdate = true;
        sw.needsUpdate = true;
      }
    }
    this.recolor();
  }
  clearPaint() {
    if (!this.strokes.length) return;
    void this.recomputeWeights();
  }

  // ---------- pose ----------
  resetPose() {
    this.bones.forEach((b, n) => b.quaternion.copy(this.restQ.get(n) ?? b.quaternion));
  }
  private startTurn(tweak: boolean) {
    if (this.mode !== "pose" || !this.selBone) return;
    const b = this.bones.get(this.selBone);
    if (!b) return;
    this.walk = null;
    b.updateWorldMatrix(true, false);
    const c = this.screen(new Vector3().setFromMatrixPosition(b.matrixWorld));
    this.turn = { bone: b, q0: b.quaternion.clone(), cx: c.x, cy: c.y, a0: Math.atan2(this.mouse.y - c.y, this.mouse.x - c.x), tweak };
    this.controls.enabled = false;
  }
  private moveTurn() {
    const T = this.turn;
    if (!T) return;
    const a = Math.atan2(this.mouse.y - T.cy, this.mouse.x - T.cx) - T.a0;
    const axis = this.camera.getWorldDirection(new Vector3()).negate();
    const qw = new Quaternion().setFromAxisAngle(axis, -a), pq = new Quaternion();
    T.bone.parent!.getWorldQuaternion(pq);
    T.bone.quaternion.copy(pq.clone().invert().multiply(qw).multiply(pq).multiply(T.q0));
  }
  private endTurn(ok: boolean) {
    if (!this.turn) return;
    if (!ok) this.turn.bone.quaternion.copy(this.turn.q0);
    this.turn = null;
    this.controls.enabled = true;
  }
  setWalk(kind: WalkKind) {
    this.resetPose();
    this.walk = kind;
    this.walkT = 0;
    this.cb.onChange();
  }
  /** A simple test cycle on the program's (Mixamo) bones; added wings and tails move too. */
  private animateWalk(dt: number) {
    this.walkT += dt;
    this.resetPose();
    if (!this.rigRoot) return;
    const t = this.walkT, run = this.walk === "run", f = run ? 1.6 : 0.95, ph = t * Math.PI * 2 * f;
    const amp = run ? 0.7 : 0.35;
    const inv = new Quaternion();
    this.rigRoot.getWorldQuaternion(inv);
    inv.invert();
    const side = new Vector3(1, 0, 0).applyQuaternion(inv), up = new Vector3(0, 1, 0).applyQuaternion(inv);
    const turn = (n: string, ax: Vector3, a: number) => {
      const b = this.bones.get(n) ?? this.bones.get(n.replace("mixamorig", "mixamorig:")) ?? this.bones.get(n.replace("mixamorig", ""));
      if (b) b.quaternion.premultiply(new Quaternion().setFromAxisAngle(ax, a));
    };
    if (this.walk === "wave") {
      turn("mixamorigRightArm", new Vector3(0, 0, 1).applyQuaternion(inv), -2.2);
      turn("mixamorigRightForeArm", new Vector3(0, 0, 1).applyQuaternion(inv), -0.4 + 0.5 * Math.sin(t * 7));
      turn("mixamorigHead", up, 0.25 * Math.sin(t * 2));
    } else {
      for (const [s, k] of [["Left", 0], ["Right", Math.PI]] as const) {
        const p = ph + k;
        turn(`mixamorig${s}UpLeg`, side, -amp * Math.sin(p));
        turn(`mixamorig${s}Leg`, side, (run ? 1.3 : 0.8) * Math.max(0, Math.sin(p + 1.2)));
        turn(`mixamorig${s}Arm`, side, amp * 0.8 * Math.sin(p));
        turn(`mixamorig${s}ForeArm`, side, -(run ? 0.8 : 0.15));
      }
      turn("mixamorigSpine", up, 0.08 * Math.sin(ph));
      turn("mixamorigSpine1", side, run ? 0.15 : 0.04);
    }
    // Added bones: wings flap, tails sway, free ones swing a little (manual ones stay).
    for (const r of this.chainRigs) {
      const c = this.chain(r.chainId);
      if (!c || c.kind === "manual") continue;
      const a = (((c.kind === "free" ? 0.4 : 1) * c.amplitude * Math.PI) / 180) * Math.sin(t * Math.PI * 2 * (c.speed || 1));
      r.bones.forEach((n, k) => {
        const b = this.bones.get(n);
        if (b) b.quaternion.copy(r.rest[k]).multiply(new Quaternion().setFromAxisAngle(r.swingAxis, a / Math.max(1, r.bones.length) * (k === 0 ? 1.4 : 0.8)));
      });
    }
  }

  // ---------- input ----------
  private bind() {
    const cv = this.canvas;
    const local = (e: PointerEvent | MouseEvent) => {
      const r = cv.getBoundingClientRect();
      this.mouse.set(e.clientX - r.left, e.clientY - r.top);
    };
    let painting = false, paintingCtrl = false;
    const down = (e: PointerEvent) => {
      if (this.busy) return;
      local(e);
      cv.focus();
      // Keep OrbitControls from turning the view while a joint, bone or brush is used.
      const block = () => e.stopImmediatePropagation();
      if (this.grab) {
        e.preventDefault();
        block();
        return this.endGrab(e.button === 0);
      }
      if (this.turn) {
        e.preventDefault();
        block();
        return this.endTurn(e.button === 0);
      }
      if (e.button !== 0 || e.altKey) return;
      const hit = this.pick(this.mouse.x, this.mouse.y);
      if (this.mode === "edit") {
        if (e.ctrlKey && !hit?.point && this.extrudeToClick()) return block();
        const target = hit?.point ?? (hit?.bone && typeof hit.bone !== "string" ? hit.bone : null);
        if (target) {
          block();
          this.select(target);
          this.press = { x: this.mouse.x, y: this.mouse.y, kind: "point" };
        } else this.press = { x: this.mouse.x, y: this.mouse.y, kind: "empty" };
      } else if (this.mode === "weight") {
        if (typeof hit?.bone === "string") {
          block();
          this.selectBone(hit.bone);
          return;
        }
        const p = this.paintHit();
        if (p && this.canPaint()) {
          block();
          this.painting = null;
          this.dab(p, e.ctrlKey);
          painting = true;
          paintingCtrl = e.ctrlKey;
        } else if (p && this.selBone) this.cb.onMessage("Cho'tka faqat tana suyaklari uchun; qo'shilgan suyakning ta'sirini «Radius» bilan o'zgartiring.");
      } else if (typeof hit?.bone === "string") {
        block();
        this.selectBone(hit.bone);
        this.press = { x: this.mouse.x, y: this.mouse.y, kind: "bone" };
      }
    };
    const move = (e: PointerEvent) => {
      local(e);
      if (this.grab) return this.moveGrab();
      if (this.turn) return this.moveTurn();
      if (painting) {
        const p = this.paintHit();
        if (p) this.dab(p, paintingCtrl);
        return;
      }
      const P = this.press;
      if (P && P.kind !== "empty" && Math.hypot(this.mouse.x - P.x, this.mouse.y - P.y) > 4) {
        this.press = null;
        if (P.kind === "point") this.startGrab("g", true);
        else this.startTurn(true);
      }
    };
    const up = () => {
      if (this.grab?.tweak) this.endGrab(true);
      if (this.turn?.tweak) this.endTurn(true);
      if (this.press?.kind === "empty" && this.mode === "edit" && this.sel) this.select(null);
      this.press = null;
      if (painting) {
        painting = false;
        this.painting = null;
        this.cb.onChange();
      }
    };
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && ((t.tagName === "INPUT" && !["checkbox", "range", "button"].includes((t as HTMLInputElement).type)) || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      // The studio owns the keyboard while open: the scene's shortcuts must not fire.
      e.stopImmediatePropagation();
      const k = e.code;
      const act = (f: () => void) => {
        e.preventDefault();
        f();
      };
      if (this.grab) {
        if (k === "Escape") act(() => this.endGrab(false));
        else if (k === "Enter" || k === "NumpadEnter") act(() => this.endGrab(true));
        else if (k === "KeyX" || k === "KeyY" || k === "KeyZ")
          act(() => {
            const ax = k.slice(3).toLowerCase() as "x" | "y" | "z";
            if (this.grab) this.grab.axis = this.grab.axis === ax ? null : ax;
            this.moveGrab();
          });
        return;
      }
      if (this.turn) {
        if (k === "Escape") act(() => this.endTurn(false));
        else if (k === "Enter") act(() => this.endTurn(true));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === "KeyZ") return act(() => this.undo());
      if ((e.ctrlKey || e.metaKey) && k === "KeyP") return act(() => void this.recomputeWeights());
      if (k === "Tab") return act(() => void this.setMode(this.mode === "pose" ? "edit" : "pose"));
      if (/^(Digit|Numpad)[137]$/.test(k)) return act(() => this.view(k.slice(-1) as "1" | "3" | "7"));
      if (this.mode === "edit") {
        if (k === "KeyA" && e.shiftKey) act(() => this.addBone());
        else if (k === "KeyE") act(() => this.extrude());
        else if (k === "KeyG") act(() => this.startGrab("g", false));
        else if (k === "KeyS") act(() => this.startGrab("s", false));
        else if (k === "KeyX" || k === "Delete") act(() => this.deleteSelected());
        else if (k === "KeyM" && e.shiftKey) act(() => this.symmetrize());
        else if (k === "KeyC")
          act(() => {
            this.pushUndo();
            this.centerSelected();
            this.cb.onChange();
          });
        else if (k === "Escape" && this.sel) act(() => this.select(null));
      } else if (this.mode === "pose") {
        if (k === "KeyR" && e.altKey) act(() => this.resetPose());
        else if (k === "KeyR") act(() => this.startTurn(false));
      }
    };
    const ctx = (e: MouseEvent) => e.preventDefault();
    cv.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key, true);
    cv.addEventListener("contextmenu", ctx);
    this.offs.push(
      () => cv.removeEventListener("pointerdown", down, true),
      () => window.removeEventListener("pointermove", move),
      () => window.removeEventListener("pointerup", up),
      () => window.removeEventListener("keydown", key, true),
      () => cv.removeEventListener("contextmenu", ctx),
    );
  }

  /** Brush ring on screen: centre and radius in pixels (or null when not over the model). */
  brushRing(): { x: number; y: number; r: number } | null {
    if (this.mode !== "weight" || !this.canPaint()) return null;
    const h = this.paintHit();
    if (!h) return null;
    const a = this.screen(h), side = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const b = this.screen(h.clone().addScaledVector(side, this.brush.radius * 1.8)); // shown 1.8 m tall
    return { x: a.x, y: a.y, r: Math.hypot(b.x - a.x, b.y - a.y) };
  }
}
