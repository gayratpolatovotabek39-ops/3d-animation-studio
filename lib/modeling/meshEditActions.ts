import { useChainStore } from "@/store/chainStore";
import { useEditorStore } from "@/store/editorStore";
import { useMeshEditStore, type LastOp, type MeshOpName } from "@/store/meshEditStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import {
  EMPTY_SELECTION,
  isEditable,
  linkedVerts,
  normalizeSelection,
  primitiveEditMesh,
  selFromEdges,
  selFromFaces,
  selFromVerts,
  topology,
  vcount,
  type Edge,
  type MeshSelection,
  type SelectMode,
} from "./editMesh";
import {
  deleteElements,
  duplicateFaces,
  extrudeEdges,
  extrudeFaces,
  fillFace,
  flipFaces,
  insetFaces,
  loopCut,
  mergeAtCenter,
  mergeByDistance,
  smoothVerts,
  subdivide,
  type DeleteKind,
  type OpResult,
} from "./meshOps";
import type { EditMesh, MeshObject } from "@/types/scene";

/**
 * Edit Mode actions, shared by the keys, the viewport toolbar and the
 * Properties panel. The edited mesh lives on the object (`editMesh`), so every
 * change is undoable with Ctrl+Z and saved with the project.
 */

const editedObject = (): MeshObject | null => {
  const id = useMeshEditStore.getState().objectId;
  const o = id ? useSceneStore.getState().objects[id] : null;
  return o?.type === "mesh" ? o : null;
};

/** The edited object's mesh (created from its shape the first time). */
export function currentMesh(): EditMesh | null {
  return editedObject()?.editMesh ?? null;
}

/** Can this object go into Edit Mode? */
export function canEdit(id: string | null): boolean {
  const o = id ? useSceneStore.getState().objects[id] : null;
  return o?.type === "mesh" && (!!o.editMesh || isEditable(o.geometry));
}

/** Tab: into Edit Mode (vertices, edges, faces) for a basic shape. */
export function enterEditMode(id: string): boolean {
  const scene = useSceneStore.getState();
  const o = scene.objects[id];
  if (o?.type !== "mesh") return false;
  if (!o.editMesh) {
    const m = primitiveEditMesh(o.geometry);
    if (!m) return false;
    scene.setEditMesh(id, m);
  }
  useChainStore.getState().stop();
  useEditorStore.getState().setFacePickFor(null);
  useSelectionStore.getState().select(id);
  useMeshEditStore.getState().enter(id);
  return true;
}

export function exitEditMode() {
  useMeshEditStore.getState().exit();
}

/** Tab: toggle Edit Mode for the active object. */
export function toggleEditMode(): boolean {
  if (useMeshEditStore.getState().objectId) {
    exitEditMode();
    return true;
  }
  const id = useSelectionStore.getState().selectedId;
  return !!id && canEdit(id) && enterEditMode(id);
}

/** Put a new mesh on the edited object. */
function commit(mesh: EditMesh, sel: MeshSelection) {
  const o = editedObject();
  if (!o) return;
  useSceneStore.getState().setEditMesh(o.id, mesh);
  const st = useMeshEditStore.getState();
  st.setSel(normalizeSelection(mesh, st.selectMode, sel));
}

/** Write the mesh while dragging (no selection change). */
export function setMeshLive(mesh: EditMesh) {
  const o = editedObject();
  if (o) useSceneStore.getState().setEditMesh(o.id, mesh);
}

// ---------- selection ----------

export function setSelectMode(mode: SelectMode) {
  const st = useMeshEditStore.getState();
  const m = currentMesh();
  st.setSelectMode(mode);
  if (!m) return;
  // Switching keeps what is selected where it can (faces → their verts etc.).
  const s = st.sel;
  st.setSel(mode === "vert" ? selFromVerts(m, s.verts) : mode === "edge" ? selFromEdges(m, s.edges) : selFromFaces(m, s.faces));
}

export function selectAllElements() {
  const m = currentMesh();
  if (!m) return;
  const st = useMeshEditStore.getState();
  // A: select all; when everything is already selected, deselect (Blender 2.7 habit).
  const all = st.sel.verts.length === vcount(m);
  st.setSel(all ? EMPTY_SELECTION : selFromVerts(m, Array.from({ length: vcount(m) }, (_, i) => i)));
}

export function deselectAllElements() {
  useMeshEditStore.getState().setSel(EMPTY_SELECTION);
}

export function invertSelection() {
  const m = currentMesh();
  if (!m) return;
  const st = useMeshEditStore.getState();
  if (st.selectMode === "face") {
    const set = new Set(st.sel.faces);
    st.setSel(selFromFaces(m, m.f.map((_, i) => i).filter((i) => !set.has(i))));
  } else if (st.selectMode === "edge") {
    const set = new Set(st.sel.edges.map(([a, b]) => `${a}_${b}`));
    st.setSel(selFromEdges(m, topology(m).edges.filter(([a, b]) => !set.has(`${a}_${b}`))));
  } else {
    const set = new Set(st.sel.verts);
    st.setSel(selFromVerts(m, Array.from({ length: vcount(m) }, (_, i) => i).filter((i) => !set.has(i))));
  }
}

/** Ctrl+L: everything connected to the selection. */
export function selectLinked() {
  const m = currentMesh();
  if (!m) return;
  const st = useMeshEditStore.getState();
  const all = selFromVerts(m, linkedVerts(m, st.sel.verts));
  st.setSel(normalizeSelection(m, st.selectMode, all));
}

// ---------- operators ----------

/** The faces an operator works on (in vertex / edge mode: faces whose corners are all picked). */
const pickedFaces = (s: MeshSelection) => s.faces;

/** Size of the mesh, for default distances. */
function meshSize(m: EditMesh) {
  let r = 0;
  for (let i = 0; i < m.v.length; i++) r = Math.max(r, Math.abs(m.v[i]));
  return Math.max(0.05, r * 2);
}

/** Run an operator whose numbers stay adjustable afterwards. */
function runAdjustable(op: MeshOpName, params: LastOp["params"], edge?: Edge): string | null {
  const m = currentMesh();
  if (!m) return "Edit Mode yoqilmagan";
  const st = useMeshEditStore.getState();
  const last: LastOp = { op, params, before: m, beforeSel: st.sel, edge };
  const res = compute(last);
  if (typeof res === "string") return res;
  commit(res.mesh, res.sel);
  st.setLast(last);
  return null;
}

/** Run an operator from a saved state. Returns an error text when it can't run. */
function compute(last: LastOp): OpResult | string {
  const { before: m, beforeSel: s, params: p } = last;
  const n = (k: string) => Number(p[k] ?? 0);
  switch (last.op) {
    case "extrude": {
      if (s.faces.length) return extrudeFaces(m, pickedFaces(s), n("distance"), !!p.individual);
      if (s.edges.length) return extrudeEdges(m, s.edges, n("distance"));
      return "Avval yuz (face) yoki chekka qirrani tanlang";
    }
    case "inset":
      if (!s.faces.length) return "Avval yuzlarni tanlang (3 — Face rejimi)";
      return insetFaces(m, s.faces, n("thickness"), n("depth"));
    case "loopcut":
      if (!last.edge) return "Qirra tanlanmagan";
      return loopCut(m, last.edge, n("cuts"), n("factor"));
    case "subdivide":
      if (!s.faces.length) return "Avval yuzlarni tanlang";
      return subdivide(m, s.faces, n("smooth"));
    case "smooth":
      if (!s.verts.length) return "Avval nuqtalarni tanlang";
      return smoothVerts(m, s.verts, n("factor"), Math.max(1, Math.round(n("repeat"))));
    case "mergeDist":
      return mergeByDistance(m, s.verts, n("distance"));
  }
}

/** Change the last operation's numbers: it runs again from before (Adjust Last Operation). */
export function adjustLast(patch: LastOp["params"]) {
  const st = useMeshEditStore.getState();
  if (!st.last) return;
  const last = { ...st.last, params: { ...st.last.params, ...patch } };
  const res = compute(last);
  if (typeof res === "string") return;
  commit(res.mesh, res.sel);
  st.setLast(last);
}

export function extrude(individual = false) {
  const m = currentMesh();
  if (!m) return null;
  // Faces in face mode — or the faces whose corners are all picked in the other modes.
  return runAdjustable("extrude", { distance: +(meshSize(m) * 0.25).toFixed(3), individual });
}

export const inset = () => {
  const m = currentMesh();
  return m ? runAdjustable("inset", { thickness: 0.25, depth: 0 }) : null;
};

export const subdivideSelected = () => runAdjustable("subdivide", { smooth: 0 });

export const smoothSelected = () => runAdjustable("smooth", { factor: 0.5, repeat: 1 });

export const mergeDistance = () => runAdjustable("mergeDist", { distance: 0.001 });

/** Ctrl+R click: cut loops across the ring of this edge. */
export function loopCutAt(edge: Edge) {
  const st = useMeshEditStore.getState();
  st.setTool(null);
  // The new loop is shown as edges, like in Blender.
  if (st.selectMode === "face") setSelectMode("edge");
  return runAdjustable("loopcut", { cuts: st.cuts, factor: 0.5 }, edge);
}

/** Simple operators (no numbers to adjust). */
function runSimple(fn: (m: EditMesh, s: MeshSelection) => OpResult | string): string | null {
  const m = currentMesh();
  if (!m) return "Edit Mode yoqilmagan";
  const res = fn(m, useMeshEditStore.getState().sel);
  if (typeof res === "string") return res;
  commit(res.mesh, res.sel);
  useMeshEditStore.getState().setLast(null);
  return null;
}

export function deleteSelectedElements(kind?: DeleteKind) {
  const mode = useMeshEditStore.getState().selectMode;
  return runSimple((m, s) => {
    if (!s.verts.length) return "Hech narsa tanlanmagan";
    const k = kind ?? (mode === "face" ? "faces" : mode === "edge" ? "edges" : "verts");
    const res = deleteElements(m, s, k);
    if (!res.mesh.f.length) return "Hammasi o'chib ketadi — obyektni o'zini o'chiring (Object Mode'da X)";
    return res;
  });
}

export const mergeSelected = () =>
  runSimple((m, s) => (s.verts.length < 2 ? "Kamida 2 ta nuqta tanlang" : mergeAtCenter(m, s.verts)));

export const fillSelected = () =>
  runSimple((m, s) => (s.verts.length < 3 ? "Kamida 3 ta nuqta tanlang" : fillFace(m, s.verts)));

export const duplicateSelectedFaces = () =>
  runSimple((m, s) => (s.faces.length ? duplicateFaces(m, s.faces) : "Avval yuzlarni tanlang"));

export const flipSelected = () => runSimple((m, s) => (s.faces.length ? flipFaces(m, s.faces) : "Avval yuzlarni tanlang"));

/** Shading of the edited mesh (Shade Flat / Smooth / Auto Smooth). */
export function setShading(shade: NonNullable<EditMesh["shade"]>) {
  const m = currentMesh();
  if (m) setMeshLive({ ...m, shade });
}

/** Back to the plain shape (forgets the edits). */
export function resetEditMesh(id: string) {
  const o = useSceneStore.getState().objects[id];
  if (o?.type !== "mesh") return;
  const m = primitiveEditMesh(o.geometry);
  const editing = useMeshEditStore.getState().objectId === id;
  useSceneStore.getState().setEditMesh(id, editing ? m : null);
  if (editing) {
    useMeshEditStore.getState().setSel(EMPTY_SELECTION);
    useMeshEditStore.getState().setLast(null);
  }
}

// ---------- box select (Q / B + drag) ----------

export type RectSelectHow = "set" | "add" | "remove";
type RectSelect = (r: { x0: number; y0: number; x1: number; y1: number }, how: RectSelectHow) => void;
let rectSelect: RectSelect | null = null;

/** The Edit Mode overlay picks elements inside a box instead of objects. */
export function registerRectSelect(fn: RectSelect) {
  rectSelect = fn;
  return () => {
    if (rectSelect === fn) rectSelect = null;
  };
}

/** Box select in Edit Mode; false when no mesh is being edited. */
export function meshRectSelect(r: Parameters<RectSelect>[0], how: RectSelectHow): boolean {
  if (!rectSelect || !useMeshEditStore.getState().objectId) return false;
  rectSelect(r, how);
  return true;
}
