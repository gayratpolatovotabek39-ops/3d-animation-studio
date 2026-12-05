import { newId, uniqueName } from "@/lib/editorActions";
import { createDefaultMaterial } from "@/lib/materials/presets";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { BooleanOp, CutAxis, MeshObject, ShapeCut } from "@/types/scene";
import { newCutId } from "./cuts";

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
