"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { Euler, Group, Matrix4, Quaternion, Vector3, type Object3D } from "three";
import { anchorMatrix, getObject3D, isWorldVisible } from "@/lib/attach/registry";
import { groundAlongPath } from "@/lib/physics/ground";
import { registerEffectTicker } from "@/lib/render/renderClock";
import { samplePath } from "@/lib/trajectory";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useIsSelected } from "@/store/selectionStore";
import type { DropPose, SceneObject, Vec3 } from "@/types/scene";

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

const tmpM = new Matrix4();
const tmpP = new Vector3();
const tmpQ = new Quaternion();
const tmpQ2 = new Quaternion();
const tmpS = new Vector3();
const tmpE = new Euler();
const GRAVITY = 9.81;

/** A world pose as a matrix. */
function poseMatrix(p: Vec3, r: Vec3, s: Vec3, out: Matrix4) {
  return out.compose(tmpP.set(p[0], p[1], p[2]), tmpQ.setFromEuler(tmpE.set(r[0], r[1], r[2], "XYZ")), tmpS.set(s[0], s[1], s[2]));
}

/**
 * Where a dropped object is `seconds` after it left the hand: it falls with
 * gravity and turns to lie flat, then rests on the ground (or a solid surface).
 */
function droppedMatrix(d: DropPose, seconds: number, out: Matrix4) {
  const height = Math.max(0, d.position[1] - d.restY);
  const fallTime = Math.max(0.05, Math.sqrt((2 * height) / GRAVITY));
  const k = Math.min(1, seconds / fallTime);
  const y = Math.max(d.restY, d.position[1] - 0.5 * GRAVITY * seconds * seconds);
  tmpQ.setFromEuler(tmpE.set(d.rotation[0], d.rotation[1], d.rotation[2], "XYZ"));
  tmpQ2.setFromEuler(tmpE.set(d.restRotation[0], d.restRotation[1], d.restRotation[2], "XYZ"));
  tmpQ.slerp(tmpQ2, k * k);
  return out.compose(tmpP.set(d.position[0], y, d.position[2]), tmpQ, tmpS.set(d.scale[0], d.scale[1], d.scale[2]));
}

/**
 * The anchor's matrix at this frame. While held: the hand. Before the grab /
 * after the drop: a fixed world pose, with the object's own transform (its
 * offset in the hand) taken back out, so it lies exactly there.
 */
function holdMatrix(a: AnchorEntry, frame: number, fps: number): boolean {
  const att = useSceneStore.getState().objects[a.childId]?.attach;
  const before = att?.from != null && frame < att.from && att.before;
  const after = att?.to != null && frame >= att.to && att.dropped;
  if (!before && !after) return anchorMatrix(a.parentId, a.bone, a.group.matrix, a.follow);
  if (before) poseMatrix(before.position, before.rotation, before.scale, a.group.matrix);
  else if (after) droppedMatrix(after, (frame - att!.to!) / fps, a.group.matrix);
  // The object's own transform is its offset in the hand: cancel it here.
  const own = getObject3D(a.childId);
  if (own) {
    own.updateMatrix();
    a.group.matrix.multiply(tmpM.copy(own.matrix).invert());
  }
  return true;
}

function updateAnchors() {
  const { currentFrame, fps } = useEditorStore.getState();
  for (const a of [...anchors].sort((x, y) => depth(x.childId) - depth(y.childId))) {
    const att = useSceneStore.getState().objects[a.childId]?.attach;
    const free = (att?.from != null && currentFrame < att.from) || (att?.to != null && currentFrame >= att.to);
    const ok = holdMatrix(a, currentFrame, fps);
    // Hidden parent (or its show range is over) → its attachments hide too (not once they were let go).
    a.group.visible = ok && (free || isWorldVisible(a.parentId));
    a.group.matrixWorldNeedsUpdate = true;
  }
}

/** Objects walking a path climb onto solid surfaces (see lib/physics/ground.ts). */
interface LiftEntry {
  group: Group;
  id: string;
}
const lifts = new Set<LiftEntry>();

function updateLifts() {
  const { objects } = useSceneStore.getState();
  const frame = useEditorStore.getState().currentFrame;
  for (const l of lifts) {
    const obj = objects[l.id];
    let y = 0;
    if (obj?.path && !obj.attach) {
      const s = samplePath(obj.path, frame);
      // Solid ground under the path, plus the path's own height (points raised along Y: flying, jumping).
      if (s) y = (obj.path.followGround !== false ? groundAlongPath(obj, objects, s.u) : 0) + s.y;
    }
    if (l.group.position.y !== y) {
      l.group.position.y = y;
      l.group.updateMatrixWorld(true);
    }
  }
}

function updateAll() {
  updateLifts();
  updateAnchors();
}

/** Keeps every anchor on its spot: live in the viewport and frame by frame in video renders. */
export function AttachmentDriver() {
  useEffect(() => registerEffectTicker(updateAll), []);
  // Before the scene renders (default priority runs first; this has to follow animation effects).
  useFrame(() => updateAll(), -1);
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
  const [group, setGroup] = useState<Group | null>(null);
  const walks = !!obj.path;
  // Path walkers get lifted onto solid surfaces under them.
  useEffect(() => {
    if (!group || !walks) return;
    const entry: LiftEntry = { group, id: obj.id };
    lifts.add(entry);
    return () => {
      lifts.delete(entry);
      group.position.y = 0;
      group.updateMatrixWorld(true);
    };
  }, [group, walks, obj.id]);
  const body = (
    <group ref={setGroup} visible={inRange || selected}>
      {children}
    </group>
  );
  return parentExists ? <AttachAnchor obj={obj}>{body}</AttachAnchor> : body;
}
