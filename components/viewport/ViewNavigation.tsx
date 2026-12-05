"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { Box3, Sphere, Vector3, type Object3D } from "three";
import { selectedObjectIds } from "@/lib/editorActions";
import { useEditorStore } from "@/store/editorStore";
import { useMeshEditStore } from "@/store/meshEditStore";
import { useSceneStore } from "@/store/sceneStore";

type Controls = { target: Vector3; update: () => void } | null;

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * Blender's view keys, simplified:
 * - Numpad 1 / 3 / 7: front / right / top view (Ctrl: back / left / bottom)
 * - Numpad . : frame the selected objects;  Home: frame everything
 * - H: hide selected · Alt+H: show all hidden · Shift+H: hide all others
 */
export function ViewNavigation() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as Controls;
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const bounds = (ids: string[] | null) => {
      const box = new Box3();
      const part = new Box3();
      const wanted = ids ? new Set(ids) : null;
      const roots: Object3D[] = [];
      scene.traverse((o: Object3D) => {
        const id = o.userData?.objectId as string | undefined;
        if (id && (!wanted || wanted.has(id)) && o.visible) roots.push(o);
      });
      for (const root of roots)
        root.traverseVisible((o) => {
          const m = o as Object3D & { geometry?: { boundingBox: Box3 | null; computeBoundingBox(): void }; isSkinnedMesh?: boolean; boundingBox?: Box3 | null; computeBoundingBox?: () => void };
          if (!m.geometry || o.userData?.editorOnly) return;
          o.updateWorldMatrix(true, false);
          // A skinned body's box follows its bones (the cached one may be from the bind pose).
          if (m.isSkinnedMesh && m.computeBoundingBox) {
            m.computeBoundingBox();
            part.copy(m.boundingBox!);
          } else {
            if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
            part.copy(m.geometry.boundingBox!);
          }
          box.union(part.applyMatrix4(o.matrixWorld));
        });
      return box.isEmpty() ? null : box.getBoundingSphere(new Sphere());
    };
    const frame = (s: Sphere) => {
      if (!controls) return;
      const dir = camera.position.clone().sub(controls.target).normalize();
      const fov = ("fov" in camera ? (camera as { fov: number }).fov : 40) * (Math.PI / 180);
      const dist = Math.max(s.radius, 0.1) / Math.sin(fov / 2) * 1.1;
      controls.target.copy(s.center);
      camera.position.copy(s.center).addScaledVector(dir, dist);
      controls.update();
      invalidate();
    };
    const view = (dir: Vector3) => {
      if (!controls) return;
      const dist = camera.position.distanceTo(controls.target);
      camera.position.copy(controls.target).addScaledVector(dir, dist);
      // Looking straight down needs a small tilt so "up" stays defined.
      if (Math.abs(dir.y) > 0.99) camera.position.z += dist * 1e-3 * (dir.y > 0 ? 1 : -1);
      controls.update();
      invalidate();
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || isTyping(e.target) || useEditorStore.getState().lookThrough) return;
      const editing = !!useMeshEditStore.getState().objectId;
      const back = e.ctrlKey || e.metaKey ? -1 : 1;
      switch (e.code) {
        case "Numpad1":
          view(new Vector3(0, 0, back));
          break;
        case "Numpad3":
          view(new Vector3(back, 0, 0));
          break;
        case "Numpad7":
          view(new Vector3(0, back, 0));
          break;
        case "NumpadDecimal": {
          const s = bounds(selectedObjectIds());
          if (s) frame(s);
          break;
        }
        case "Home": {
          const s = bounds(null);
          if (s) frame(s);
          break;
        }
        case "KeyH": {
          if (editing || e.ctrlKey || e.metaKey) return;
          const st = useSceneStore.getState();
          const sel = new Set(selectedObjectIds());
          const hide = (id: string, on: boolean) => {
            if (st.objects[id] && st.objects[id].visible !== !on) st.toggleVisibility(id);
          };
          if (e.altKey) for (const id of st.order) hide(id, false);
          else if (e.shiftKey) for (const id of st.order) if (!sel.has(id)) hide(id, true);
          else for (const id of sel) hide(id, true);
          break;
        }
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [camera, controls, scene, invalidate]);

  return null;
}
