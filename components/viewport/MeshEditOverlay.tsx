"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, useThree } from "@react-three/fiber";
import { TransformControls } from "@react-three/drei";
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Vector2,
  Vector3,
  type Group,
} from "three";
import { useShallow } from "zustand/react/shallow";
import { useKeyHeld } from "@/hooks/useKeyHeld";
import {
  buildEditGeometry,
  edgeKey,
  edgeLoop,
  edgeRing,
  faceEdgeKeys,
  median,
  selFromEdges,
  selFromFaces,
  selFromVerts,
  topology,
  triangulateFace,
  vcount,
  vget,
  type Edge,
  type MeshSelection,
} from "@/lib/modeling/editMesh";
import {
  adjustLast,
  deleteSelectedElements,
  deselectAllElements,
  duplicateSelectedFaces,
  extrude,
  fillSelected,
  flipSelected,
  inset,
  invertSelection,
  loopCutAt,
  mergeSelected,
  registerRectSelect,
  selectAllElements,
  selectLinked,
  setMeshLive,
  setSelectMode,
  subdivideSelected,
} from "@/lib/modeling/meshEditActions";
import { loopCutPreview } from "@/lib/modeling/meshOps";
import { useMeshEditStore } from "@/store/meshEditStore";
import { useSelectionStore } from "@/store/selectionStore";
import { rootState } from "./TransformGizmo";
import type { MeshObject } from "@/types/scene";

const SELECTED = "#ff9a1f";
const ACTIVE_FACE = "#ffb347";
const WIRE = "#111111";
const POINT = "#0b0b0b";
const LOOP = "#ffe14d";
/** Screen pixels around a vertex / edge that still count as clicking it. */
const PICK_PX = 14;

const raycaster = new Raycaster();
const ndc = new Vector2();
const tmp = new Vector3(), tmp2 = new Vector3(), camPos = new Vector3();
const cageMaterial = new MeshBasicMaterial({ side: DoubleSide });

function isTypingTarget(t: EventTarget | null) {
  return t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

const toggle = <T,>(list: T[], item: T, same: (a: T, b: T) => boolean) =>
  list.some((x) => same(x, item)) ? list.filter((x) => !same(x, item)) : [...list, item];
const sameEdge = (a: Edge, b: Edge) => edgeKey(...a) === edgeKey(...b);

/** Show a message from an operator for a few seconds. */
export function useMeshMessage() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2500);
    return () => clearTimeout(t);
  }, [msg]);
  return [msg, setMsg] as const;
}
let report: (m: string | null) => void = () => {};
export const reportMeshMessage = (fn: (m: string | null) => void) => (report = fn);

/**
 * ✏️ Edit Mode in the viewport (Blender: Tab): the mesh's vertices, edges and
 * selected faces drawn over the shape; clicks pick elements (Shift adds,
 * Alt picks a whole loop), the gizmo moves / turns / scales the selection
 * (G / R / S), Ctrl+R shows and makes loop cuts, and the Blender keys run the
 * tools (E, I, X, M, F, A, Ctrl+I, Ctrl+L, 1/2/3, O, Alt+Z…).
 */
export function MeshEditOverlay({ obj, mesh }: { obj: MeshObject; mesh: Mesh }) {
  const m = obj.editMesh!;
  const { sel, mode, tool, cuts, xray, proportional, radius } = useMeshEditStore(
    useShallow((s) => ({
      sel: s.sel,
      mode: s.selectMode,
      tool: s.tool,
      cuts: s.cuts,
      xray: s.xray,
      proportional: s.proportional,
      radius: s.radius,
    })),
  );
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const scene = useThree((s) => rootState(s).scene);
  const controls = useThree((s) => rootState(s).controls);
  const transformMode = useSelectionStore((s) => s.transformMode);
  const snap = useKeyHeld("Control");

  // Undo can bring back a smaller mesh: drop picks that no longer exist.
  const safe = useMemo<MeshSelection>(() => {
    const n = vcount(m);
    if (sel.verts.every((i) => i < n) && sel.faces.every((i) => i < m.f.length)) return sel;
    return { verts: sel.verts.filter((i) => i < n), edges: sel.edges.filter(([a, b]) => a < n && b < n), faces: sel.faces.filter((i) => i < m.f.length) };
  }, [m, sel]);

  // ----- drawing -----
  const topo = topology(m);
  const cage = useMemo(() => buildEditGeometry({ ...m, shade: "flat" }), [m]);
  useEffect(() => () => cage.dispose(), [cage]);
  const cageMesh = useMemo(() => new Mesh(cage, cageMaterial), [cage]);

  const points = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(m.v), 3));
    const col = new Float32Array(vcount(m) * 3);
    const on = new Set(safe.verts);
    const a = new Vector3().set(...hex(POINT)), b = new Vector3().set(...hex(SELECTED));
    for (let i = 0; i < vcount(m); i++) (on.has(i) ? b : a).toArray(col, i * 3);
    g.setAttribute("color", new BufferAttribute(col, 3));
    return g;
  }, [m, safe]);
  const lines = useMemo(() => {
    const g = new BufferGeometry();
    const pos = new Float32Array(topo.edges.length * 6);
    const col = new Float32Array(topo.edges.length * 6);
    const on = new Set(safe.edges.map((e) => edgeKey(...e)));
    const a = hex(WIRE), b = hex(SELECTED);
    topo.edges.forEach(([x, y], i) => {
      pos.set(m.v.slice(x * 3, x * 3 + 3), i * 6);
      pos.set(m.v.slice(y * 3, y * 3 + 3), i * 6 + 3);
      const c = on.has(edgeKey(x, y)) ? b : a;
      col.set(c, i * 6);
      col.set(c, i * 6 + 3);
    });
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("color", new BufferAttribute(col, 3));
    return g;
  }, [m, safe, topo]);
  const faces = useMemo(() => {
    const pos: number[] = [];
    for (const fi of safe.faces) for (const t of triangulateFace(m, m.f[fi])) for (const i of t) pos.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    return g;
  }, [m, safe]);
  useEffect(() => () => void [points, lines, faces].forEach((g) => g.dispose()), [points, lines, faces]);

  // ----- picking -----
  const [hoverEdge, setHoverEdge] = useState<Edge | null>(null);
  const preview = useMemo(() => {
    if (tool !== "loopcut" || !hoverEdge) return null;
    const segs = loopCutPreview(m, hoverEdge, cuts);
    if (!segs.length) return null;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(segs.flatMap(([a, b]) => [a.x, a.y, a.z, b.x, b.y, b.z])), 3));
    return g;
  }, [tool, hoverEdge, m, cuts]);
  useEffect(() => () => preview?.dispose(), [preview]);

  // Latest values for the DOM handlers below.
  const live = useRef({ m, safe, mode, tool, xray, cuts });
  useLayoutEffect(() => {
    live.current = { m, safe, mode, tool, xray, cuts };
  });

  useEffect(() => {
    const el = gl.domElement;
    const world = (i: number, out: Vector3) => vget(live.current.m, i, out).applyMatrix4(mesh.matrixWorld);
    const toScreen = (p: Vector3, rect: DOMRect) => {
      const q = tmp2.copy(p).project(camera);
      return { x: ((q.x + 1) / 2) * rect.width, y: ((1 - q.y) / 2) * rect.height, z: q.z };
    };
    const rayAt = (e: { clientX: number; clientY: number }) => {
      const rect = el.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      mesh.updateMatrixWorld();
      cageMesh.matrixWorld.copy(mesh.matrixWorld);
      return { rect, px: e.clientX - rect.left, py: e.clientY - rect.top };
    };
    /** Can the camera see this world point (nothing of the mesh in front of it)? */
    const visible = (p: Vector3) => {
      if (live.current.xray) return true;
      camera.getWorldPosition(camPos);
      const dist = camPos.distanceTo(p);
      raycaster.set(camPos, tmp.copy(p).sub(camPos).normalize());
      const hit = raycaster.intersectObject(cageMesh, false)[0];
      return !hit || hit.distance >= dist - Math.max(1e-3, dist * 0.004);
    };
    const nearestVert = (e: PointerEvent) => {
      const { rect, px, py } = rayAt(e);
      const cands: [number, number][] = [];
      const p = new Vector3();
      for (let i = 0; i < vcount(live.current.m); i++) {
        const s = toScreen(world(i, p), rect);
        const d = Math.hypot(s.x - px, s.y - py);
        if (s.z < 1 && d < PICK_PX) cands.push([d, i]);
      }
      cands.sort((a, b) => a[0] - b[0]);
      for (const [, i] of cands.slice(0, 12)) if (visible(world(i, p))) return i;
      return null;
    };
    const nearestEdge = (e: { clientX: number; clientY: number }, quadOnly = false) => {
      const { rect, px, py } = rayAt(e);
      const t = topology(live.current.m);
      const cands: [number, Edge, number][] = [];
      const a = new Vector3(), b = new Vector3();
      for (const edge of t.edges) {
        if (quadOnly && !(t.edgeFaces.get(edgeKey(...edge)) ?? []).some((fi) => live.current.m.f[fi].length === 4)) continue;
        const sa = toScreen(world(edge[0], a), rect), sb = toScreen(world(edge[1], b), rect);
        if (sa.z > 1 || sb.z > 1) continue;
        const dx = sb.x - sa.x, dy = sb.y - sa.y;
        const k = Math.max(0, Math.min(1, ((px - sa.x) * dx + (py - sa.y) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
        const d = Math.hypot(sa.x + dx * k - px, sa.y + dy * k - py);
        if (d < PICK_PX) cands.push([d, edge, k]);
      }
      cands.sort((x, y) => x[0] - y[0]);
      for (const [, edge, k] of cands.slice(0, 12)) if (visible(world(edge[0], a).lerp(world(edge[1], b), k))) return edge;
      return null;
    };
    const faceUnder = (e: PointerEvent) => {
      rayAt(e);
      const hit = raycaster.intersectObject(cageMesh, false)[0];
      const triFace = cage.userData.triFace as number[] | undefined;
      return hit?.faceIndex != null && triFace ? (triFace[hit.faceIndex] ?? null) : null;
    };

    const pick = (e: PointerEvent) => {
      const st = useMeshEditStore.getState();
      const { m: mm, safe: s, mode: md, tool: tl } = live.current;
      if (tl === "loopcut") {
        const edge = nearestEdge(e, true);
        if (edge) report(loopCutAt(edge));
        return;
      }
      const add = e.shiftKey;
      let next: MeshSelection | null = null;
      if (md === "vert") {
        const i = nearestVert(e);
        if (i === null) next = add ? s : selFromVerts(mm, []);
        else if (e.altKey) {
          // Alt+click near a vertex: the loop of the edge closest to the pointer.
          const edge = nearestEdge(e);
          const loop = edge ? edgeLoop(mm, edge).flat() : [i];
          next = selFromVerts(mm, add ? [...s.verts, ...loop] : loop);
        } else next = selFromVerts(mm, add ? toggle(s.verts, i, (x, y) => x === y) : [i]);
      } else if (md === "edge") {
        const edge = nearestEdge(e);
        if (!edge) next = add ? s : selFromEdges(mm, []);
        else if (e.altKey) {
          const loop = edgeLoop(mm, edge);
          next = selFromEdges(mm, add ? [...s.edges, ...loop] : loop);
        } else next = selFromEdges(mm, add ? toggle(s.edges, edge, sameEdge) : [edge]);
      } else {
        const fi = faceUnder(e);
        if (fi === null) next = add ? s : selFromFaces(mm, []);
        else if (e.altKey) {
          // Alt+click: the ring of faces across the face's edge nearest to the pointer.
          const edge = nearestEdge(e, true);
          const ringFaces = edge && faceEdgeKeys(mm.f[fi]).includes(edgeKey(...edge)) ? edgeRing(mm, edge).steps.map((x) => x.face) : [fi];
          next = selFromFaces(mm, add ? [...s.faces, ...ringFaces] : ringFaces);
        } else next = selFromFaces(mm, add ? toggle(s.faces, fi, (x, y) => x === y) : [fi]);
      }
      st.setSel(next);
      invalidate();
    };

    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      if (!d || e.button !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
      if (useSelectionStore.getState().isTransforming) return; // the gizmo was used
      pick(e);
    };
    const onMove = (e: PointerEvent) => {
      if (live.current.tool !== "loopcut") return;
      const edge = nearestEdge(e, true);
      setHoverEdge((old) => (old && edge && sameEdge(old, edge) ? old : edge));
      invalidate();
    };
    // The wheel sets the number of cuts while the loop cut tool is on (not zoom).
    const onWheel = (e: WheelEvent) => {
      if (live.current.tool !== "loopcut" || e.target !== el) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      useMeshEditStore.getState().setCuts(live.current.cuts + (e.deltaY < 0 ? 1 : -1));
    };
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    el.addEventListener("pointermove", onMove);
    window.addEventListener("wheel", onWheel, { capture: true, passive: false });

    // Box select (Q or B + drag) picks elements while editing.
    const unregister = registerRectSelect((r, how) => {
      const mm = live.current.m, md = live.current.mode, s = live.current.safe;
      const rect = el.getBoundingClientRect();
      mesh.updateMatrixWorld();
      cageMesh.matrixWorld.copy(mesh.matrixWorld);
      const inside = new Set<number>();
      const p = new Vector3();
      for (let i = 0; i < vcount(mm); i++) {
        const q = toScreen(world(i, p), rect);
        if (q.z < 1 && q.x >= r.x0 && q.x <= r.x1 && q.y >= r.y0 && q.y <= r.y1 && visible(world(i, p))) inside.add(i);
      }
      const verts = how === "add" ? [...new Set([...s.verts, ...inside])] : how === "remove" ? s.verts.filter((i) => !inside.has(i)) : [...inside];
      const all = selFromVerts(mm, verts);
      useMeshEditStore.getState().setSel(md === "vert" ? all : md === "edge" ? selFromEdges(mm, all.edges) : selFromFaces(mm, all.faces));
      invalidate();
    });

    return () => {
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointermove", onMove);
      window.removeEventListener("wheel", onWheel, { capture: true });
      unregister();
    };
  }, [gl, camera, mesh, cage, cageMesh, invalidate]);

  useMeshEditKeys();

  // ----- moving the selection (G / R / S gizmo) -----
  const [pivot, setPivot] = useState<Group | null>(null);
  const drag = useRef<{ p0: Vector3; v0: number[]; moved: number[]; w: Float32Array } | null>(null);
  const center = useMemo(() => median(m, safe.verts), [m, safe.verts]);
  useEffect(() => {
    if (!pivot || drag.current) return;
    pivot.position.copy(center);
    pivot.quaternion.identity();
    pivot.scale.set(1, 1, 1);
    pivot.updateMatrixWorld();
    invalidate();
  }, [pivot, center, invalidate]);

  const beginDrag = () => {
    if (!pivot) return;
    useSelectionStore.getState().setTransforming(true);
    useMeshEditStore.getState().setLast(null);
    const v0 = [...m.v];
    const picked = new Set(safe.verts);
    const n = vcount(m);
    const w = new Float32Array(n);
    const moved: number[] = [];
    const a = new Vector3(), b = new Vector3();
    for (let i = 0; i < n; i++) {
      if (picked.has(i)) w[i] = 1;
      else if (proportional) {
        // Soft falloff by the distance to the nearest picked vertex.
        vget(m, i, a);
        let d = Infinity;
        for (const j of safe.verts) d = Math.min(d, a.distanceTo(vget(m, j, b)));
        if (d < radius) w[i] = MathUtils.smoothstep(1 - d / radius, 0, 1);
      }
      if (w[i] > 0) moved.push(i);
    }
    drag.current = { p0: pivot.position.clone(), v0, moved, w };
  };
  const onChange = () => {
    const d = drag.current;
    if (!d || !pivot) return;
    const v = [...d.v0];
    const p = new Vector3(), q = new Vector3();
    for (const i of d.moved) {
      p.set(d.v0[i * 3], d.v0[i * 3 + 1], d.v0[i * 3 + 2]);
      q.copy(p).sub(d.p0).multiply(pivot.scale).applyQuaternion(pivot.quaternion).add(pivot.position);
      p.lerp(q, d.w[i]);
      v[i * 3] = p.x;
      v[i * 3 + 1] = p.y;
      v[i * 3 + 2] = p.z;
    }
    setMeshLive({ ...m, v });
  };
  const endDrag = () => {
    drag.current = null;
    if (pivot) {
      pivot.quaternion.identity();
      pivot.scale.set(1, 1, 1);
    }
    setTimeout(() => useSelectionStore.getState().setTransforming(false), 50);
  };

  const depthTest = !xray;
  return (
    <>
      {createPortal(
        <group userData={{ editorOnly: true }}>
          <lineSegments geometry={lines} renderOrder={996} raycast={() => null} frustumCulled={false}>
            <lineBasicMaterial vertexColors depthTest={depthTest} transparent opacity={0.95} />
          </lineSegments>
          {mode !== "face" && (
            <points geometry={points} renderOrder={997} raycast={() => null} frustumCulled={false}>
              <pointsMaterial vertexColors size={mode === "vert" ? 7 : 4} sizeAttenuation={false} depthTest={depthTest} transparent />
            </points>
          )}
          {safe.faces.length > 0 && (
            <mesh geometry={faces} renderOrder={995} raycast={() => null}>
              <meshBasicMaterial
                color={ACTIVE_FACE}
                transparent
                opacity={0.28}
                side={DoubleSide}
                depthTest={depthTest}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
              />
            </mesh>
          )}
          {preview && (
            <lineSegments geometry={preview} renderOrder={999} raycast={() => null} frustumCulled={false}>
              <lineBasicMaterial color={LOOP} depthTest={false} />
            </lineSegments>
          )}
          <group ref={setPivot} />
        </group>,
        mesh,
      )}
      {pivot && safe.verts.length > 0 && !tool &&
        createPortal(
          <TransformControls
            object={pivot}
            mode={transformMode}
            size={0.8}
            translationSnap={snap ? 0.1 : null}
            rotationSnap={snap ? MathUtils.degToRad(15) : null}
            scaleSnap={snap ? 0.1 : null}
            onMouseDown={beginDrag}
            onMouseUp={endDrag}
            onObjectChange={onChange}
          />,
          scene,
          { controls },
        )}
    </>
  );
}

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Blender's Edit Mode keys (they win over the Object Mode keys while editing). */
function useMeshEditKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || e.repeat) return;
      const code = e.code || e.key;
      const ctrl = e.ctrlKey || e.metaKey;
      const st = useMeshEditStore.getState();
      let msg: string | null = null;
      let handled = true;
      if (ctrl) {
        if (code === "KeyR") st.setTool(st.tool === "loopcut" ? null : "loopcut");
        else if (code === "KeyI") invertSelection();
        else if (code === "KeyL") selectLinked();
        else handled = false; // Ctrl+Z, Ctrl+S…: the usual keys
      } else if (e.altKey) {
        if (code === "KeyA") deselectAllElements();
        else if (code === "KeyZ") st.setXray(!st.xray);
        else if (code === "KeyE") msg = extrude(true);
        else if (code === "KeyN") msg = flipSelected();
        else handled = false;
      } else if (e.shiftKey) {
        if (code === "KeyD") {
          msg = duplicateSelectedFaces();
          if (!msg) useSelectionStore.getState().setTransformMode("translate");
        } else handled = false;
      } else {
        switch (code) {
          case "Digit1":
          case "Numpad1":
            setSelectMode("vert");
            break;
          case "Digit2":
          case "Numpad2":
            setSelectMode("edge");
            break;
          case "Digit3":
          case "Numpad3":
            setSelectMode("face");
            break;
          case "KeyA":
            selectAllElements();
            break;
          case "KeyE":
            msg = extrude();
            if (!msg) useSelectionStore.getState().setTransformMode("translate");
            break;
          case "KeyI":
            msg = inset();
            break;
          case "KeyX":
          case "Delete":
            msg = deleteSelectedElements();
            break;
          case "KeyM":
            msg = mergeSelected();
            break;
          case "KeyF":
            msg = fillSelected();
            break;
          case "KeyO":
            st.setProportional(!st.proportional);
            break;
          case "KeyW":
            msg = subdivideSelected();
            break;
          case "Equal":
          case "NumpadAdd":
            if (st.tool === "loopcut") st.setCuts(st.cuts + 1);
            else if (st.last?.op === "loopcut") adjustLast({ cuts: Number(st.last.params.cuts) + 1 });
            else handled = false;
            break;
          case "Minus":
          case "NumpadSubtract":
            if (st.tool === "loopcut") st.setCuts(st.cuts - 1);
            else if (st.last?.op === "loopcut") adjustLast({ cuts: Math.max(1, Number(st.last.params.cuts) - 1) });
            else handled = false;
            break;
          case "Escape":
            // Esc stops the tool; it never deselects the object while editing.
            st.setTool(null);
            break;
          default:
            handled = false;
        }
      }
      if (!handled) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (msg) report(msg);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}

