import { newId, uniqueName } from "@/lib/editorActions";
import { createDefaultMaterial } from "@/lib/materials/presets";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { BooleanOp, CutAxis, MeshObject, ShapeCut, Vec3 } from "@/types/scene";
import { geometryBefore, newCutId } from "./cuts";
import { sidePlane } from "./faceEdit";

/** Editor commands for cutting and carving shapes (see lib/modeling/cuts.ts). */

const getMesh = (id: string) => {
  const o = useSceneStore.getState().objects[id];
  return o?.type === "mesh" ? o : null;
};

function pushCut(id: string, cut: ShapeCut) {
  const obj = getMesh(id);
  if (obj) useSceneStore.getState().setCuts(id, [...(obj.cuts ?? []), cut]);
}

/** Cut the shape in half across an axis (keeps the − side; flip it in the list). */
export function addSlice(id: string, axis: CutAxis) {
  pushCut(id, { id: newCutId(), kind: "slice", axis, offset: 0, flip: false });
}

/** Carve / join / intersect with an object that is already in the scene. */
export function addBoolean(id: string, targetId: string, op: BooleanOp) {
  pushCut(id, { id: newCutId(), kind: "boolean", op, targetId });
}

export type CutterShape = "sphere" | "box" | "cylinder";

/**
 * Make a new cutter shape biting into the top of the object, carve with it
 * and select the cutter, so it can be moved / scaled with the gizmo right away.
 */
export function addCutter(id: string, shape: CutterShape) {
  const obj = getMesh(id);
  if (!obj) return;
  const s = obj.scale.map((v) => Math.abs(v) * 0.6) as MeshObject["scale"];
  const cutter: MeshObject = {
    id: newId(),
    name: uniqueName(`${obj.name} Cutter`),
    type: "mesh",
    geometry: shape,
    position: [obj.position[0], obj.position[1] + Math.abs(obj.scale[1]) * 0.45, obj.position[2]],
    rotation: [0, 0, 0],
    scale: s,
    material: createDefaultMaterial(),
    visible: true,
    castShadow: false,
    receiveShadow: false,
  };
  const scene = useSceneStore.getState();
  scene.addObject(cutter);
  pushCut(id, { id: newCutId(), kind: "boolean", op: "subtract", targetId: cutter.id, own: true });
  useSelectionStore.getState().select(cutter.id);
}

export function updateCut(id: string, cutId: string, patch: Partial<ShapeCut>) {
  const obj = getMesh(id);
  if (!obj) return;
  useSceneStore.getState().setCuts(
    id,
    (obj.cuts ?? []).map((c) => (c.id === cutId ? ({ ...c, ...patch } as ShapeCut) : c)),
  );
}

/** Remove a step; a cutter made for it goes too, unless something else still uses it. */
export function removeCut(id: string, cutId: string) {
  const obj = getMesh(id);
  if (!obj) return;
  const cut = obj.cuts?.find((c) => c.id === cutId);
  const scene = useSceneStore.getState();
  scene.setCuts(id, (obj.cuts ?? []).filter((c) => c.id !== cutId));
  if (cut?.kind === "boolean" && cut.own) {
    const stillUsed = Object.values(useSceneStore.getState().objects).some(
      (o) => o.type === "mesh" && o.cuts?.some((c) => c.kind === "boolean" && c.targetId === cut.targetId),
    );
    if (!stillUsed) scene.removeObject(cut.targetId);
  }
}

/** Remove every step (and the cutters made for them). */
export function clearCuts(id: string) {
  for (const c of getMesh(id)?.cuts ?? []) removeCut(id, c.id);
}

/** Cutters of the object's boolean steps, lined up with its cuts. */
function cuttersOf(obj: MeshObject) {
  const objects = useSceneStore.getState().objects;
  return (obj.cuts ?? []).map((c) => (c.kind === "boolean" ? (objects[c.targetId] ?? null) : null));
}

export const FACE_SIDES: { label: string; dir: Vec3 }[] = [
  { label: "Yuqori", dir: [0, 1, 0] },
  { label: "Past", dir: [0, -1, 0] },
  { label: "Old", dir: [0, 0, 1] },
  { label: "Orqa", dir: [0, 0, -1] },
  { label: "O'ng", dir: [1, 0, 0] },
  { label: "Chap", dir: [-1, 0, 0] },
];

/** Pull a side of the shape out (or push it in) — one face-editing step. */
export function addFaceSide(id: string, dir: Vec3, label: string, distance = 0.2) {
  const obj = getMesh(id);
  if (!obj) return;
  const geo = geometryBefore(obj, cuttersOf(obj), obj.cuts?.length ?? 0);
  if (!geo) return;
  const plane = sidePlane(geo, dir);
  geo.dispose();
  pushCut(id, { id: newCutId(), kind: "face", ...plane, distance, inset: 0, label });
}

/** A face picked in the viewport (normal and point in the shape's own space). */
export function addPickedFace(id: string, normal: Vec3, point: Vec3) {
  const r = (v: Vec3) => v.map((x) => Math.round(x * 1e4) / 1e4) as Vec3;
  pushCut(id, { id: newCutId(), kind: "face", normal: r(normal), point: r(point), distance: 0.2, inset: 0, label: "Tanlangan" });
}
