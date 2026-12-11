import { createLightProps, LIGHT_LABELS, LIGHT_PRESETS, rotationAimingAt } from "@/lib/lights";
import { createDefaultMaterial } from "@/lib/materials/presets";
import { isEnvAsset, type EnvAssetType } from "@/lib/assets/environment";
import type {
  AnimTrack,
  CameraObject,
  ClipStrip,
  LightKind,
  LightObject,
  MeshObject,
  ModelObject,
  PrimitiveType,
  SceneObject,
  Vec3,
} from "@/types/scene";
import { withKeyframe } from "@/lib/animation";
import { detachChildrenOf } from "@/lib/attach/attachActions";
import { DEFAULT_FOV, lookRotation, newAimKey, pointAhead } from "@/lib/camera";
import { laneOf, newStrip } from "@/lib/models/strips";
import { clipDuration } from "@/lib/animation/motions";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";

/**
 * Editor commands that touch more than one store. UI (menus, shortcuts,
 * library) calls these instead of the stores directly, which gives the
 * undo/redo history a single place to hook into later.
 */

const PRIMITIVE_DEFAULTS: Record<PrimitiveType, { name: string; position: Vec3; rotation: Vec3 }> = {
  box: { name: "Cube", position: [0, 0.5, 0], rotation: [0, 0, 0] },
  sphere: { name: "Sphere", position: [0, 0.5, 0], rotation: [0, 0, 0] },
  cylinder: { name: "Cylinder", position: [0, 0.5, 0], rotation: [0, 0, 0] },
  cone: { name: "Cone", position: [0, 0.5, 0], rotation: [0, 0, 0] },
  // Torus lies flat on the ground.
  torus: { name: "Torus", position: [0, 0.15, 0], rotation: [-Math.PI / 2, 0, 0] },
  plane: { name: "Plane", position: [0, 0, 0], rotation: [-Math.PI / 2, 0, 0] },
  // A walkable slope: 2 m wide, 1 m high, 4 m long.
  ramp: { name: "Ramp", position: [0, 0.5, 0], rotation: [0, 0, 0] },
  // Environment assets have their origin on the ground.
  pine: { name: "Pine Tree", position: [0, 0, 0], rotation: [0, 0, 0] },
  oak: { name: "Oak Tree", position: [0, 0, 0], rotation: [0, 0, 0] },
  bush: { name: "Bush", position: [0, 0, 0], rotation: [0, 0, 0] },
  rock: { name: "Rock", position: [0, 0, 0], rotation: [0, 0, 0] },
  grass: { name: "Grass", position: [0, 0, 0], rotation: [0, 0, 0] },
  flowers: { name: "Flowers", position: [0, 0, 0], rotation: [0, 0, 0] },
};

/** Material for environment assets: white so the built-in vertex colors show unchanged. */
function envMaterial() {
  return { ...createDefaultMaterial(), color: "#ffffff", roughness: 0.9, metalness: 0 };
}

/**
 * Scatter several copies of an environment asset around a spot, with random
 * rotation and size so they don't look copy-pasted (Chizma Sahna's plant brush, simplified).
 */
export function scatterEnvAsset(type: EnvAssetType, count: number, radius: number) {
  const { addObject } = useSceneStore.getState();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius;
    const s = 0.75 + Math.random() * 0.5;
    addObject({
      id: newId(),
      name: uniqueName(PRIMITIVE_DEFAULTS[type].name),
      type: "mesh",
      geometry: type,
      position: [+(Math.cos(a) * d).toFixed(2), 0, +(Math.sin(a) * d).toFixed(2)],
      rotation: [0, Math.random() * Math.PI * 2, 0],
      scale: [s, s, s],
      material: envMaterial(),
      visible: true,
      castShadow: true,
      receiveShadow: type !== "grass" && type !== "flowers",
    });
  }
}

export function newId() {
  return `obj-${crypto.randomUUID().slice(0, 8)}`;
}

/** Blender-style unique names: "Cube", "Cube.001", "Cube.002"… */
export function uniqueName(base: string): string {
  const root = base.replace(/\.\d{3}$/, "");
  const taken = new Set(Object.values(useSceneStore.getState().objects).map((o) => o.name));
  if (!taken.has(root)) return root;
  for (let i = 1; ; i++) {
    const candidate = `${root}.${String(i).padStart(3, "0")}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function addPrimitive(geometry: PrimitiveType) {
  const d = PRIMITIVE_DEFAULTS[geometry];
  const obj: MeshObject = {
    id: newId(),
    name: uniqueName(d.name),
    type: "mesh",
    geometry,
    position: [...d.position],
    // Environment assets get a random heading so repeated adds look varied.
    rotation: isEnvAsset(geometry) ? [0, Math.random() * Math.PI * 2, 0] : [...d.rotation],
    // A ramp starts as a walkable slope (solid: characters on paths climb it).
    scale: geometry === "ramp" ? [2, 1, 4] : [1, 1, 1],
    material: isEnvAsset(geometry) ? envMaterial() : createDefaultMaterial(),
    visible: true,
    castShadow: true,
    receiveShadow: true,
    ...(geometry === "ramp" ? { solid: true } : {}),
  };
  useSceneStore.getState().addObject(obj);
  useSelectionStore.getState().select(obj.id);
}

const LIGHT_POSITIONS: Record<LightKind, Vec3> = {
  sun: [3, 8, 4],
  point: [1.5, 2.5, 1.5],
  spot: [2.5, 4, 2.5],
};

export function addLight(kind: LightKind) {
  const position = LIGHT_POSITIONS[kind];
  const obj: LightObject = {
    id: newId(),
    name: uniqueName(LIGHT_LABELS[kind]),
    type: "light",
    position: [...position],
    // Sun and spot aim at the origin; point lights have no direction.
    rotation: kind === "point" ? [0, 0, 0] : rotationAimingAt(position),
    scale: [1, 1, 1],
    visible: true,
    light: createLightProps(kind),
  };
  useSceneStore.getState().addObject(obj);
  useSelectionStore.getState().select(obj.id);
}

/** Add a ready-made light (bulb, candle, siren…). Spot presets point straight down. */
export function addLightPreset(presetId: string) {
  const preset = LIGHT_PRESETS.find((p) => p.id === presetId);
  if (!preset) return;
  const obj: LightObject = {
    id: newId(),
    name: uniqueName(preset.name),
    type: "light",
    position: [0, preset.height, 0],
    rotation: [0, 0, 0], // local -Y = down
    scale: [1, 1, 1],
    visible: true,
    light: { ...createLightProps(preset.props.kind), ...preset.props },
  };
  useSceneStore.getState().addObject(obj);
  useSelectionStore.getState().select(obj.id);
}

/** Add a camera looking at the origin; the first camera becomes the render camera. */
export function addCamera() {
  const position: Vec3 = [7, 3, 7];
  const obj: CameraObject = {
    id: newId(),
    name: uniqueName("Camera"),
    type: "camera",
    position,
    rotation: lookRotation(position, [0, 0.8, 0]),
    scale: [1, 1, 1],
    visible: true,
    fov: DEFAULT_FOV,
    aims: [],
  };
  const scene = useSceneStore.getState();
  scene.addObject(obj);
  if (!getSceneActiveCamera()) scene.updateWorld({ activeCamera: obj.id });
  useSelectionStore.getState().select(obj.id);
}

function getSceneActiveCamera() {
  const { world, objects } = useSceneStore.getState();
  return world.activeCamera && objects[world.activeCamera]?.type === "camera" ? world.activeCamera : null;
}

/** Add or replace the aim key at the current frame. */
export function addAimKey(cameraId: string, targetId: string | null) {
  const cam = useSceneStore.getState().objects[cameraId];
  if (cam?.type !== "camera") return;
  const frame = useEditorStore.getState().currentFrame;
  const aims = [...cam.aims.filter((a) => a.frame !== frame), newAimKey(frame, targetId, pointAhead(cam))];
  useSceneStore.getState().updateCamera(cameraId, { aims: aims.sort((a, b) => a.frame - b.frame) });
}

/** Place a new instance of an imported model at the origin and select it. */
export function addModelInstance(modelId: string): string | null {
  const asset = useAssetStore.getState().models[modelId];
  if (!asset) return null;
  const obj: ModelObject = {
    id: newId(),
    name: uniqueName(asset.name),
    type: "model",
    modelId,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    visible: true,
    castShadow: true,
    receiveShadow: true,
    strips: [],
  };
  useSceneStore.getState().addObject(obj);
  useSelectionStore.getState().select(obj.id);
  return obj.id;
}

/** Add an animation strip to a model at the current frame (one clip-length long). */
export function addStrip(objectId: string, clip: string, extra: Partial<ClipStrip> = {}) {
  const obj = useSceneStore.getState().objects[objectId];
  if (obj?.type !== "model") return;
  const ed = useEditorStore.getState();
  const { models, motions } = useAssetStore.getState();
  const duration = clipDuration(clip, models[obj.modelId], motions) || 1;
  const length = extra.length ?? Math.max(ed.fps, Math.round(duration * ed.fps));
  const strip = newStrip(clip, extra.startFrame ?? ed.currentFrame, length, extra);
  useSceneStore.getState().setStrips(objectId, [...obj.strips, strip]);
}

export function updateStrip(objectId: string, stripId: string, patch: Partial<ClipStrip>) {
  const obj = useSceneStore.getState().objects[objectId];
  if (obj?.type !== "model") return;
  useSceneStore.getState().setStrips(
    objectId,
    obj.strips.map((s) => (s.id === stripId ? { ...s, ...patch } : s)),
  );
}

// ---------- animation lanes (timeline tracks of a model) ----------

/** Lanes holding strips: one more than the highest lane used (at least 1). */
export function laneCount(obj: ModelObject): number {
  return Math.max(1, ...obj.strips.map((s) => laneOf(s) + 1));
}

/** Put a strip on another lane (one above the top lane opens a new lane). */
export function moveStripToLane(objectId: string, stripId: string, track: number) {
  const obj = useSceneStore.getState().objects[objectId];
  if (obj?.type !== "model") return;
  const t = Math.max(0, Math.min(laneCount(obj), Math.round(track)));
  useSceneStore.getState().setStrips(
    objectId,
    obj.strips.map((s) => (s.id === stripId ? { ...s, track: t } : s)),
  );
}

/** Close lanes left empty (after a drag), keeping each lane's settings with its strips. */
export function compactLanes(objectId: string) {
  const obj = useSceneStore.getState().objects[objectId];
  if (obj?.type !== "model") return;
  const used = [...new Set(obj.strips.map(laneOf))].sort((a, b) => a - b);
  if (used.every((t, i) => t === i)) return;
  const next = new Map(used.map((t, i) => [t, i]));
  const settings = obj.animTracks ?? [];
  useSceneStore.getState().setStripLanes(
    objectId,
    obj.strips.map((s) => ({ ...s, track: next.get(laneOf(s))! })),
    used.map((t) => settings[t] ?? {}),
  );
}

/** Swap two lanes (▲ / ▼): their strips and settings trade places. */
export function swapLanes(objectId: string, a: number, b: number) {
  const obj = useSceneStore.getState().objects[objectId];
  if (obj?.type !== "model" || a < 0 || b < 0 || a === b) return;
  const swap = (t: number) => (t === a ? b : t === b ? a : t);
  const settings = [...(obj.animTracks ?? [])];
  const n = Math.max(settings.length, a + 1, b + 1);
  const out = Array.from({ length: n }, (_, i) => settings[swap(i)] ?? {});
  useSceneStore.getState().setStripLanes(
    objectId,
    obj.strips.map((s) => ({ ...s, track: swap(laneOf(s)) })),
    out,
  );
}

/** Change one lane's settings (body part, on / off). */
export function setLane(objectId: string, track: number, patch: Partial<AnimTrack>) {
  const obj = useSceneStore.getState().objects[objectId];
  if (obj?.type !== "model") return;
  const settings = [...(obj.animTracks ?? [])];
  while (settings.length <= track) settings.push({});
  settings[track] = { ...settings[track], ...patch };
  useSceneStore.getState().setStripLanes(objectId, obj.strips, settings);
}

export function removeStrip(objectId: string, stripId: string) {
  const obj = useSceneStore.getState().objects[objectId];
  if (obj?.type !== "model") return;
  useSceneStore.getState().setStrips(objectId, obj.strips.filter((s) => s.id !== stripId));
}

/** Key the selected object's transform at the current frame (Blender: I). */
export function insertKeyframe(id = useSelectionStore.getState().selectedId) {
  const obj = id ? useSceneStore.getState().objects[id] : undefined;
  if (!obj) return;
  const frame = useEditorStore.getState().currentFrame;
  useSceneStore.getState().setKeyframes(obj.id, withKeyframe(obj, frame));
}

/** Key every selected object's transform at the current frame (Blender: I). */
export function insertKeyframeSelected() {
  for (const id of selectedObjectIds()) insertKeyframe(id);
}

/** Remove the selected objects' keys at the current frame (Blender: Alt+I). */
export function deleteKeyframe() {
  const frame = useEditorStore.getState().currentFrame;
  for (const id of selectedObjectIds()) {
    const obj = useSceneStore.getState().objects[id];
    if (!obj?.keyframes?.length) continue;
    useSceneStore.getState().setKeyframes(obj.id, obj.keyframes.filter((k) => k.frame !== frame));
  }
}

/** Called after an interactive transform: with auto-key on, record it. */
export function autoKeyIfEnabled(id: string) {
  if (useEditorStore.getState().autoKey) insertKeyframe(id);
}

/** Switch every light in the scene on or off. */
export function setAllLightsOn(on: boolean) {
  const { objects, updateLight } = useSceneStore.getState();
  for (const obj of Object.values(objects)) if (obj.type === "light") updateLight(obj.id, { on });
}

/** Ids of the selected objects that still exist, in selection order (active last). */
export function selectedObjectIds(): string[] {
  const { objects } = useSceneStore.getState();
  return useSelectionStore.getState().selectedIds.filter((id) => objects[id]);
}

/** Select every visible object (Blender: A; here Ctrl+A). The active object stays active. */
export function selectAll() {
  const { order, objects } = useSceneStore.getState();
  useSelectionStore.getState().selectMany(order.filter((id) => objects[id]?.visible));
}

export function deleteSelected() {
  const ids = selectedObjectIds();
  if (!ids.length) return;
  const scene = useSceneStore.getState();
  // Objects hanging on a deleted one stay where they are.
  detachChildrenOf(ids);
  for (const id of ids) scene.removeObject(id);
  // Don't leave the render camera or path editing pointing at a deleted object.
  const active = scene.world.activeCamera;
  if (active && ids.includes(active)) {
    const { objects, order } = useSceneStore.getState();
    scene.updateWorld({ activeCamera: order.find((id) => objects[id]?.type === "camera") ?? null });
  }
  const ed = useEditorStore.getState();
  if (ed.drawingPathFor && ids.includes(ed.drawingPathFor)) ed.setDrawingPathFor(null);
  useSelectionStore.getState().select(null);
}

/** Objects copied with Ctrl+C (kept in memory, like Blender's copy buffer). */
let clipboard: SceneObject[] = [];
let pasteCount = 0;

/**
 * The selected objects plus what belongs to them: things attached to them (a
 * sword in a character's hand goes along) and the cutter shapes their own
 * carve steps made.
 */
function withDependents(ids: string[]): string[] {
  const { objects, order } = useSceneStore.getState();
  const set = new Set(ids);
  for (let grew = true; grew; ) {
    grew = false;
    for (const id of order) {
      const o = objects[id];
      if (!o || set.has(id)) continue;
      const hangsOnCopied = !!o.attach && set.has(o.attach.parentId);
      const ownCutter = [...set].some((sid) => {
        const s = objects[sid];
        return s?.type === "mesh" && s.cuts?.some((c) => c.kind === "boolean" && c.own && c.targetId === id);
      });
      if (hangsOnCopied || ownCutter) {
        set.add(id);
        grew = true;
      }
    }
  }
  // Keep the outliner order (parents before the things that hang on them).
  return order.filter((id) => set.has(id));
}

/** Ctrl+C: copy the selected objects. Returns how many were copied. */
export function copySelected(): number {
  const { objects } = useSceneStore.getState();
  const ids = selectedObjectIds();
  if (!ids.length) return 0;
  clipboard = withDependents(ids).map((id) => structuredClone(objects[id]));
  pasteCount = 0;
  return ids.length;
}

export const hasClipboard = () => clipboard.length > 0;

/**
 * Ctrl+V: add copies of the copied objects and select them. Each paste is
 * shifted a little further so the copies don't hide inside each other.
 * Works after the originals were deleted, too.
 */
export function pasteClipboard() {
  const models = useAssetStore.getState().models;
  // A model whose asset is gone (another project was opened) can't be pasted.
  const items = clipboard.filter((o) => o.type !== "model" || models[o.modelId]);
  if (!items.length) return;
  pasteCount++;
  const shift = pasteCount;
  const idMap = new Map(items.map((o) => [o.id, newId()]));
  const scene = useSceneStore.getState();
  const moveX = (p: Vec3): Vec3 => [p[0] + shift, p[1], p[2]];
  for (const source of items) {
    const copy = structuredClone(source);
    copy.id = idMap.get(source.id)!;
    copy.name = uniqueName(source.name);
    if (copy.attach) {
      // Attached: its position is an offset in the hand, so it isn't shifted. A copied
      // character's sword hangs on the copy; otherwise it stays on the same character.
      copy.attach = { ...copy.attach, parentId: idMap.get(copy.attach.parentId) ?? copy.attach.parentId };
      if (copy.attach.before) copy.attach.before = { ...copy.attach.before, position: moveX(copy.attach.before.position) };
      if (copy.attach.dropped) copy.attach.dropped = { ...copy.attach.dropped, position: moveX(copy.attach.dropped.position) };
    } else {
      copy.position = moveX(source.position);
      // Keyframes and paths move along with the copy.
      copy.keyframes = copy.keyframes?.map((k) => ({ ...k, position: moveX(k.position) }));
      if (copy.path) copy.path = { ...copy.path, points: copy.path.points.map(moveX) };
    }
    // Carve steps cut with the copied cutter, not the original's.
    if (copy.type === "mesh" && copy.cuts)
      copy.cuts = copy.cuts.map((c) =>
        c.kind === "boolean" ? { ...c, id: `cut-${crypto.randomUUID().slice(0, 8)}`, targetId: idMap.get(c.targetId) ?? c.targetId } : c,
      );
    // A copied camera aiming at an object that was copied too aims at that copy.
    if (copy.type === "camera") {
      copy.aims = copy.aims.map((a) => ({
        ...a,
        id: `aim-${crypto.randomUUID().slice(0, 8)}`,
        targetId: a.targetId ? (idMap.get(a.targetId) ?? a.targetId) : null,
      }));
    }
    scene.addObject(copy);
  }
  useSelectionStore.getState().selectMany([...idMap.values()]);
}

/** Ctrl+X: copy, then delete. */
export function cutSelected() {
  if (copySelected()) deleteSelected();
}

export function duplicateSelected() {
  const ids = selectedObjectIds();
  if (!ids.length) return;
  const copies: string[] = [];
  for (const id of ids) {
    const source = useSceneStore.getState().objects[id];
    if (!source) continue;
    const copy: SceneObject = {
      ...structuredClone(source),
      id: newId(),
      name: uniqueName(source.name),
      // Offset so the copy is visible next to the original.
      position: [source.position[0] + 1, source.position[1], source.position[2]],
    };
    useSceneStore.getState().addObject(copy);
    copies.push(copy.id);
  }
  // The copies become the selection; the last one (copy of the active object) is active.
  useSelectionStore.getState().selectMany(copies);
}
