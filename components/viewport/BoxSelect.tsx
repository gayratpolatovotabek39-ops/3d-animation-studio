"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { RootState } from "@react-three/fiber";
import { Box3, Vector3, type Object3D } from "three";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import { useMeshEditStore } from "@/store/meshEditStore";
import { meshRectSelect } from "@/lib/modeling/meshEditActions";

type Rect = { x0: number; y0: number; x1: number; y1: number };

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

const box = new Box3();
const corner = new Vector3();

/** Screen-space rectangle (canvas pixels) of an object's bounds, or null when it is behind the camera. */
function screenBounds(o: Object3D, state: RootState): Rect | null {
  const { camera, size } = state;
  box.setFromObject(o);
  if (box.isEmpty()) box.setFromCenterAndSize(o.getWorldPosition(corner), new Vector3());
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    corner.project(camera);
    if (corner.z < -1 || corner.z > 1) continue; // behind the camera / past the far plane
    const sx = ((corner.x + 1) / 2) * size.width, sy = ((1 - corner.y) / 2) * size.height;
    x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

/** Ids of every visible scene object whose on-screen bounds touch the rectangle (Blender behaviour). */
function objectsInRect(state: RootState, r: Rect): string[] {
  const { objects, order } = useSceneStore.getState();
  const hits = new Set<string>();
  state.scene.traverse((o) => {
    const id = o.userData?.objectId as string | undefined;
    if (!id || !objects[id]?.visible) return;
    const b = screenBounds(o, state);
    if (b && b.x0 <= r.x1 && b.x1 >= r.x0 && b.y0 <= r.y1 && b.y1 >= r.y0) hits.add(id);
  });
  return order.filter((id) => hits.has(id)); // outliner order
}

/**
 * Box select: hold Q and drag with the left mouse button over the viewport.
 * Shift+Q adds to the selection, Ctrl+Q removes from it. While Q is held the
 * left button draws the box instead of orbiting.
 * Rendered next to the <Canvas>, inside the same wrapper element.
 */
export function BoxSelect({ three }: { three: RefObject<(() => RootState) | null> }) {
  const overlay = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    const wrap = overlay.current?.parentElement;
    if (!wrap) return;
    let qHeld = false;
    let drag: { x: number; y: number; origin: DOMRect } | null = null;
    let swallowClick = false;

    const setQ = (v: boolean) => {
      qHeld = v;
      setArmed(v);
      wrap.style.cursor = v ? "crosshair" : ""; // the overlay takes no events, so style the wrapper
    };
    const onKeyDown = (e: KeyboardEvent) => {
      // B works too while editing a mesh (Blender's box select key in Edit Mode).
      const b = e.code === "KeyB" && !!useMeshEditStore.getState().objectId;
      if ((e.code === "KeyQ" || b) && !isTypingTarget(e.target) && !e.altKey && !e.ctrlKey) setQ(true);
    };
    const onKeyUp = (e: KeyboardEvent) => (e.code === "KeyQ" || e.code === "KeyB") && setQ(false);
    const onBlur = () => setQ(false); // avoid a "stuck" key after alt-tab

    const current = (e: PointerEvent): Rect => {
      const o = drag!.origin;
      const x = Math.min(Math.max(e.clientX - o.left, 0), o.width);
      const y = Math.min(Math.max(e.clientY - o.top, 0), o.height);
      return { x0: Math.min(drag!.x, x), y0: Math.min(drag!.y, y), x1: Math.max(drag!.x, x), y1: Math.max(drag!.y, y) };
    };

    // Capture phase on the wrapper: OrbitControls and R3F (both on the canvas) never see the press.
    const onPointerDown = (e: PointerEvent) => {
      if (!qHeld || e.button !== 0 || !three.current) return;
      e.stopPropagation();
      e.preventDefault();
      const origin = wrap.getBoundingClientRect();
      drag = { x: e.clientX - origin.left, y: e.clientY - origin.top, origin };
      setRect({ x0: drag.x, y0: drag.y, x1: drag.x, y1: drag.y });
    };
    const onPointerMove = (e: PointerEvent) => {
      if (drag) setRect(current(e));
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!drag) return;
      const r = current(e);
      drag = null;
      swallowClick = true; // the browser still sends a click after this press
      setTimeout(() => (swallowClick = false), 0);
      setRect(null);
      const get = three.current;
      if (!get) return;
      // Edit Mode: vertices / edges / faces inside the box.
      if (meshRectSelect(r, e.ctrlKey || e.metaKey ? "remove" : e.shiftKey ? "add" : "set")) return get().invalidate();
      const sel = useSelectionStore.getState();
      const tiny = r.x1 - r.x0 < 3 && r.y1 - r.y0 < 3;
      const ids = tiny ? [] : objectsInRect(get(), r);
      if (e.ctrlKey || e.metaKey) {
        sel.selectMany(sel.selectedIds.filter((id) => !ids.includes(id)));
      } else if (e.shiftKey) {
        sel.selectMany(ids, true);
      } else {
        sel.selectMany(ids);
      }
      get().invalidate();
    };
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return;
      e.stopPropagation(); // don't let R3F treat it as a click (select / deselect)
      swallowClick = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    wrap.addEventListener("pointerdown", onPointerDown, true);
    wrap.addEventListener("click", onClick, true);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      wrap.removeEventListener("pointerdown", onPointerDown, true);
      wrap.removeEventListener("click", onClick, true);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [three]);

  return (
    <div ref={overlay} className="pointer-events-none absolute inset-0">
      {armed && !rect && (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded bg-black/60 px-2 py-0.5 text-[11px] text-ed-text">
          Box select: drag with the left button · Shift adds · Ctrl removes
        </div>
      )}
      {rect && (
        <div
          className="absolute border border-dashed border-white/90 bg-white/10"
          style={{ left: rect.x0, top: rect.y0, width: rect.x1 - rect.x0, height: rect.y1 - rect.y0 }}
        />
      )}
    </div>
  );
}
