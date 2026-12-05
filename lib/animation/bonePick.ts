import { DoubleSide, Raycaster, Vector3, type Material, type Mesh, type Object3D, type Side } from "three";
import type { ThreeEvent } from "@react-three/fiber";

/**
 * Clicking for hand-placed bones: where a new joint goes (inside the
 * object, not on its skin) and which joint a click on the object meant.
 */

const raycaster = new Raycaster();

const isEditorOnly = (o: Object3D | null) => {
  for (let x = o; x; x = x.parent) if (x.userData.editorOnly) return true;
  return false;
};

/**
 * The point halfway through the object along the click ray: between where
 * the ray enters it and where it leaves (world space). Joints then sit in the
 * middle of an arm or a trunk, like Blender bones. Falls back to the hit point.
 */
export function insidePoint(e: ThreeEvent<MouseEvent>, target: Object3D): Vector3 {
  const enter = e.point.clone();
  raycaster.set(e.ray.origin, e.ray.direction);
  raycaster.camera = e.camera;
  // Only the object's own surfaces (not the bone markers or gizmo lines), back faces too.
  const meshes: Mesh[] = [];
  target.traverse((o) => {
    if ((o as Mesh).isMesh && (o as Mesh).material && !isEditorOnly(o) && o.type !== "Line2" && o.type !== "LineSegments2") meshes.push(o as Mesh);
  });
  const sides: [Material, Side][] = [];
  for (const mesh of meshes) {
    const m = mesh.material;
    for (const mat of Array.isArray(m) ? m : [m]) {
      sides.push([mat, mat.side]);
      mat.side = DoubleSide;
    }
  }
  let exit: Vector3 | null = null;
  try {
    const near = e.ray.origin.distanceTo(enter);
    const thick = Math.max(near * 1e-3, 1e-5);
    for (const hit of raycaster.intersectObjects(meshes, false)) {
      if (hit.distance > near + thick) {
        exit = hit.point;
        break;
      }
    }
  } finally {
    for (const [mat, side] of sides) mat.side = side;
  }
  return exit ? enter.add(exit).multiplyScalar(0.5) : enter;
}

/** Joint pickers of the objects whose bones are shown: a click on the object tries them first. */
type Picker = (e: ThreeEvent<MouseEvent>) => boolean;
const pickers = new Map<string, Picker>();

export function registerBonePicker(objectId: string, pick: Picker) {
  pickers.set(objectId, pick);
  return () => {
    if (pickers.get(objectId) === pick) pickers.delete(objectId);
  };
}

/** Did this click pick one of the object's joints? (Then it is not a selection click.) */
export function tryPickBone(objectId: string, e: ThreeEvent<MouseEvent>): boolean {
  const pick = pickers.get(objectId);
  return !!pick && e.delta <= 3 && pick(e);
}
