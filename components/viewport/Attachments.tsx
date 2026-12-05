"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { Group, type Object3D } from "three";
import { anchorMatrix, isWorldVisible } from "@/lib/attach/registry";
import { registerEffectTicker } from "@/lib/render/renderClock";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useIsSelected } from "@/store/selectionStore";
import type { SceneObject } from "@/types/scene";

/**
 * Attachments ("where") and show ranges ("when") in the viewport.
 *
 * An attached object is rendered inside an anchor group that follows the
 * parent's bone (or origin) every frame, so its own transform is an offset
 * from that spot and the gizmo / keyframes keep working as usual.
 */

interface AnchorEntry {
  group: Group;
  childId: string;
  parentId: string;
  bone: string | null;
  follow: "all" | "position";
}
const anchors = new Set<AnchorEntry>();

/** Parents before children, so chains (sword → hand → rider → horse) stay in step. */
function depth(id: string) {
  const { objects } = useSceneStore.getState();
  let n = 0;
  for (let o = objects[id]; o?.attach && n < 50; o = objects[o.attach.parentId]) n++;
  return n;
}

function updateAnchors() {
  for (const a of [...anchors].sort((x, y) => depth(x.childId) - depth(y.childId))) {
    const ok = anchorMatrix(a.parentId, a.bone, a.group.matrix, a.follow);
    // Hidden parent (or its show range is over) → its attachments hide too.
    a.group.visible = ok && isWorldVisible(a.parentId);
    a.group.matrixWorldNeedsUpdate = true;
  }
}

/** Keeps every anchor on its spot: live in the viewport and frame by frame in video renders. */
export function AttachmentDriver() {
  useEffect(() => registerEffectTicker(updateAnchors), []);
  // Before the scene renders (default priority runs first; this has to follow animation effects).
  useFrame(() => updateAnchors(), -1);
  return null;
}

function AttachAnchor({ obj, children }: { obj: SceneObject; children: ReactNode }) {
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const group = useMemo(() => {
    const g = new Group();
    g.matrixAutoUpdate = false;
    g.name = `attach:${obj.id}`;
    return g;
  }, [obj.id]);
  const parentId = obj.attach!.parentId;
  const bone = obj.attach!.bone;
  const follow = obj.attach!.follow ?? "all";

  useEffect(() => {
    scene.add(group);
    const entry: AnchorEntry = { group, childId: obj.id, parentId, bone, follow };
    anchors.add(entry);
    updateAnchors();
    invalidate();
    return () => {
      anchors.delete(entry);
      scene.remove(group);
      invalidate();
    };
  }, [scene, group, obj.id, parentId, bone, follow, invalidate]);

  // An animated parent (a walking character) moves its bones every frame.
  useFrame((state) => {
    if (useEditorStore.getState().playing) state.invalidate();
  });

  return createPortal(children, group as Object3D);
}

/**
 * Wraps one scene object: hides it outside its show range (the selected
 * object stays visible so it can still be placed) and renders it inside its
 * parent's anchor when attached.
 */
export function ObjectSlot({ obj, children }: { obj: SceneObject; children: ReactNode }) {
  const selected = useIsSelected(obj.id);
  const show = obj.show;
  const inRange = useEditorStore((s) => !show || (s.currentFrame >= show.start && s.currentFrame <= show.end));
  const parentExists = useSceneStore((s) => !!obj.attach && !!s.objects[obj.attach.parentId]);
  const body = <group visible={inRange || selected}>{children}</group>;
  return parentExists ? <AttachAnchor obj={obj}>{body}</AttachAnchor> : body;
}
