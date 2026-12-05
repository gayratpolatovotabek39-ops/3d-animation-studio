import {
  BoxGeometry,
  BufferGeometry,
  PlaneGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION, type CSGOperation } from "three-bvh-csg";
import { extrudeFace } from "./faceEdit";
import { buildEditGeometry } from "./editMesh";
import { createRampGeometry } from "./ramp";
import type { BooleanOp, CutAxis, MeshObject, PrimitiveType, SceneObject, ShapeCut } from "@/types/scene";

/**
 * Cutting and carving basic shapes (Constructive Solid Geometry, via
 * three-bvh-csg). Cuts are stored as data on the object and the final shape is
 * rebuilt from them, so they stay editable and undoable like Blender modifiers.
 * The faces where a shape was cut are filled in, so the result stays solid.
 */

/** Closed shapes CSG can work on (a plane has no inside; trees/grass aren't watertight). */
export const CUTTABLE_TYPES = ["box", "sphere", "cylinder", "cone", "torus", "ramp"] as const;

export function isCuttable(type: PrimitiveType): boolean {
  return (CUTTABLE_TYPES as readonly string[]).includes(type);
}

export const AXIS_INDEX: Record<CutAxis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };

/** Same sizes as the viewport's plain shapes (SceneObjects.tsx → Geometry). */
function basicGeometry(type: PrimitiveType): BufferGeometry | null {
  switch (type) {
    case "box":
      return new BoxGeometry(1, 1, 1);
    case "sphere":
      return new SphereGeometry(0.5, 48, 24);
    case "cylinder":
      return new CylinderGeometry(0.5, 0.5, 1, 48);
    case "cone":
      return new ConeGeometry(0.5, 1, 48);
    case "torus":
      return new TorusGeometry(0.4, 0.15, 24, 64);
    case "ramp":
      return createRampGeometry();
    default:
      return null;
  }
}

const shapeBases = new Map<PrimitiveType, BufferGeometry | null>();
/**
 * The plain shape as a shared geometry (never disposed), for the deform step
 * when the shape has no cuts. Null for environment assets.
 */
export function shapeBaseGeometry(type: PrimitiveType): BufferGeometry | null {
  if (!shapeBases.has(type)) shapeBases.set(type, type === "plane" ? new PlaneGeometry(1, 1, 1, 1) : basicGeometry(type));
  return shapeBases.get(type) ?? null;
}

/** The shape cuts start from: its Edit Mode mesh, or the plain shape (a fresh copy). */
function objectBaseGeometry(obj: MeshObject): BufferGeometry | null {
  return obj.editMesh ? buildEditGeometry(obj.editMesh) : basicGeometry(obj.geometry);
}

const OPS: Record<BooleanOp, CSGOperation> = {
  subtract: SUBTRACTION,
  union: ADDITION,
  intersect: INTERSECTION,
};

const evaluator = new Evaluator();
// One material for the whole result (the object's own material).
evaluator.useGroups = false;
evaluator.attributes = ["position", "uv", "normal"];

const toMatrix = (o: SceneObject) =>
  new Matrix4().compose(
    new Vector3(...o.position),
    new Quaternion().setFromEuler(new Euler(...o.rotation)),
    new Vector3(...o.scale),
  );

/** Large enough to cover any basic shape (they fit in a ~1.1 unit cube). */
const SLAB = 10;

/** A box that fills the side of the slice plane that gets removed. */
function sliceBrush(cut: Extract<ShapeCut, { kind: "slice" }>): Brush {
  const size: [number, number, number] = [SLAB, SLAB, SLAB];
  const b = new Brush(new BoxGeometry(...size));
  const i = AXIS_INDEX[cut.axis];
  const pos = [0, 0, 0];
  // Default keeps the − side, so the slab sits on the + side; flip keeps the + side.
  pos[i] = cut.offset + (cut.flip ? -SLAB / 2 : SLAB / 2);
  b.position.set(pos[0], pos[1], pos[2]);
  return b;
}

/** The cutter object as a brush, placed in the target object's own space. */
function cutterBrush(target: MeshObject, cutter: SceneObject): Brush | null {
  if (cutter.type !== "mesh") return null;
  const geo = basicGeometry(cutter.geometry);
  if (!geo) return null;
  const b = new Brush(geo);
  toMatrix(target).invert().multiply(toMatrix(cutter)).decompose(b.position, b.quaternion, b.scale);
  return b;
}

/**
 * Build the shape with all its cuts applied. `cutters` lines up with
 * `obj.cuts` (the cutter object of each boolean step, else null). Returns null
 * when there is nothing to do or the shape can't be cut.
 */
export function buildCutGeometry(
  obj: MeshObject,
  cutters: (SceneObject | null)[],
  /** Stop before this step (to find faces as they are when the step runs). */
  upTo?: number,
): BufferGeometry | null {
  const cuts = (obj.cuts ?? []).slice(0, upTo);
  const base = objectBaseGeometry(obj);
  if (!cuts.length || !base) {
    base?.dispose();
    return null;
  }
  let result = new Brush(base);
  result.updateMatrixWorld();
  try {
    cuts.forEach((cut, i) => {
      let tool: Brush | null;
      let op: CSGOperation;
      if (cut.kind === "face") {
        const next = extrudeFace(result.geometry, cut);
        if (!next) return; // face not found (an earlier step changed it): skip
        result.geometry.dispose();
        result = new Brush(next);
        result.updateMatrixWorld();
        return;
      }
      if (cut.kind === "slice") {
        tool = sliceBrush(cut);
        op = SUBTRACTION;
      } else {
        const cutter = cutters[i];
        // Missing or hidden cutter: skip the step (the shape stays as it was).
        tool = cutter && cutter.id !== obj.id ? cutterBrush(obj, cutter) : null;
        op = OPS[cut.op];
      }
      if (!tool) return;
      tool.updateMatrixWorld();
      const next = evaluator.evaluate(result, tool, op);
      tool.geometry.dispose();
      if (result.geometry !== next.geometry) result.geometry.dispose();
      result = next;
      result.updateMatrixWorld();
    });
  } catch (err) {
    console.warn("Cut failed", err);
    result.geometry.dispose();
    return null;
  }
  const geo = result.geometry;
  // three-bvh-csg caches data on the geometry; the viewport only needs the mesh data.
  delete (geo as { boundsTree?: unknown }).boundsTree;
  delete (geo as { halfEdges?: unknown }).halfEdges;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** The shape before step `index` (for picking faces), or the plain shape. */
export function geometryBefore(obj: MeshObject, cutters: (SceneObject | null)[], index: number): BufferGeometry | null {
  return index > 0 ? buildCutGeometry(obj, cutters, index) : objectBaseGeometry(obj);
}

/** Ids of every object used as a cutter by some other object (cached per scene state). */
const cutterCache = new WeakMap<Record<string, SceneObject>, Set<string>>();
export function cutterIds(objects: Record<string, SceneObject>): Set<string> {
  let set = cutterCache.get(objects);
  if (!set) {
    set = new Set();
    for (const o of Object.values(objects))
      if (o.type === "mesh") for (const c of o.cuts ?? []) if (c.kind === "boolean") set.add(c.targetId);
    cutterCache.set(objects, set);
  }
  return set;
}

export const newCutId = () => `cut-${crypto.randomUUID().slice(0, 8)}`;
