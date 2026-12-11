import { create } from "zustand";
import { createDefaultWorld, createLightProps, rotationAimingAt } from "@/lib/lights";
import { createDefaultMaterial } from "@/lib/materials/presets";
import { bakePathKeys } from "@/lib/trajectory";
import type {
  Attachment,
  CharacterEffect,
  CameraObject,
  AnimTrack,
  ClipStrip,
  Keyframe,
  ModelObject,
  LightObject,
  LightProps,
  MaterialProps,
  MeshObject,
  PhysicsProps,
  SceneObject,
  ShapeCut,
  ShowRange,
  Trajectory,
  Vec3,
  WorldSettings,
  ClothSettings,
  FingerPose,
  LookSettings,
  FaceSettings,
  OutlinerFolder,
  ShapeDeform,
  EditMesh,
} from "@/types/scene";

export interface TransformPatch {
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
}

export interface ShadowFlags {
  castShadow?: boolean;
  receiveShadow?: boolean;
}

interface SceneState {
  /** Objects keyed by id for O(1) lookup. */
  objects: Record<string, SceneObject>;
  /** Display / outliner order. */
  order: string[];
  world: WorldSettings;

  addObject: (obj: SceneObject) => void;
  removeObject: (id: string) => void;
  /** Swap an object for a different one with the same id (keeps its place in the outliner). */
  replaceObject: (obj: SceneObject) => void;
  updateTransform: (id: string, patch: TransformPatch) => void;
  /**
   * Move many objects in one store update (animation playback). Objects whose
   * values didn't change keep their reference, so nothing re-renders for them.
   */
  updateTransforms: (patches: Record<string, TransformPatch>) => void;
  renameObject: (id: string, name: string) => void;
  toggleVisibility: (id: string) => void;

  // Mesh-only
  updateMaterial: (id: string, patch: Partial<MaterialProps>) => void;
  /** Replace the whole material (used when applying presets). */
  setMaterial: (id: string, material: MaterialProps) => void;
  setShadowFlags: (id: string, flags: ShadowFlags) => void;
  /** Replace the cut/carve steps (empty list = plain shape). */
  setCuts: (id: string, cuts: ShapeCut[]) => void;

  // Light-only
  updateLight: (id: string, patch: Partial<LightProps>) => void;

  setKeyframes: (id: string, keyframes: Keyframe[]) => void;
  /** Model-only: replace the animation strips. */
  setStrips: (id: string, strips: ClipStrip[]) => void;
  /** Model-only: strips and lane settings together (moving lanes changes both). */
  setStripLanes: (id: string, strips: ClipStrip[], animTracks: AnimTrack[]) => void;
  setModelShadows: (id: string, flags: ShadowFlags) => void;
  setCloth: (id: string, cloth: ClothSettings | null) => void;
  /** Model-only: finger pose (null = rest). */
  setFingers: (id: string, fingers: FingerPose | null) => void;
  /** Model-only: head / eye tracking (null = off). */
  setLook: (id: string, look: LookSettings | null) => void;
  /** Model-only: facial animation (null = off). */
  setFace: (id: string, face: FaceSettings | null) => void;
  /** Hand-placed bones, their keys and saved bone animations (any object). */
  setBones: (id: string, patch: Partial<Pick<SceneObject, "boneChains" | "boneKeys" | "boneAnims">>) => void;
  /** Mesh-only: Edit Mode mesh (null = back to the plain shape). */
  setEditMesh: (id: string, editMesh: EditMesh | null) => void;
  /** Mesh-only: shape deform (null = none). */
  setDeform: (id: string, deform: ShapeDeform | null) => void;
  /** Outliner folders (the list itself; objects point to them with `folder`). */
  setFolders: (folders: OutlinerFolder[]) => void;
  /** Put objects into a folder (null = top level). */
  moveToFolder: (ids: string[], folder: string | null) => void;
  /** Remove a folder; its objects go to the top level. */
  removeFolder: (folderId: string) => void;
  /** Camera-only: lens (fov) and aim keys. */
  updateCamera: (id: string, patch: Partial<Pick<CameraObject, "fov" | "aims">>) => void;
  /** Set or clear an object's trajectory. */
  setPath: (id: string, path: Trajectory | null) => void;
  /** Set or clear an object's physics settings. */
  setPhysics: (id: string, physics: PhysicsProps | null) => void;
  /** Attach a character effect (or null to remove it). */
  setEffect: (id: string, effect: CharacterEffect | null) => void;
  /** Attach to another object (or null to detach). Use lib/attachActions to keep it in place. */
  setAttach: (id: string, attach: Attachment | null) => void;
  /** Frames the object is visible in (null = always). */
  setShow: (id: string, show: ShowRange | null) => void;
  /** Solid surface that path walkers climb onto. */
  setSolid: (id: string, solid: boolean) => void;

  updateWorld: (patch: Partial<WorldSettings>) => void;

  /** Replace the whole scene (project open / new). */
  loadScene: (data: SceneData) => void;
}

export interface SceneData {
  objects: Record<string, SceneObject>;
  order: string[];
  world: WorldSettings;
}

/** The starting scene: a cube and a sun. */
export function createDefaultScene(): SceneData {
  return {
    objects: { [defaultCube.id]: structuredClone(defaultCube), [defaultSun.id]: structuredClone(defaultSun) },
    order: [defaultCube.id, defaultSun.id],
    world: createDefaultWorld(),
  };
}

// Fixed ids so server and client render identically (no hydration mismatch).
const defaultCube: MeshObject = {
  id: "obj-cube",
  name: "Cube",
  type: "mesh",
  geometry: "box",
  position: [0, 0.5, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  material: createDefaultMaterial(),
  visible: true,
  castShadow: true,
  receiveShadow: true,
};

const sunPosition: Vec3 = [-3, 8, 5];
const defaultSun: LightObject = {
  id: "obj-sun",
  name: "Sun",
  type: "light",
  position: sunPosition,
  rotation: rotationAimingAt(sunPosition),
  scale: [1, 1, 1],
  visible: true,
  light: createLightProps("sun"),
};

type Patchable = Pick<SceneState, "objects">;

/** Replace a single object immutably; returns unchanged state if id is unknown or fn returns null. */
const sameVec = (a: readonly number[] | undefined, b: readonly number[] | undefined) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-7));

/** Would this patch change the object's position, rotation, scale or visibility? */
function transformChanged(obj: SceneObject, patch: TransformPatch) {
  for (const [k, v] of Object.entries(patch)) {
    const cur = (obj as unknown as Record<string, unknown>)[k];
    if (Array.isArray(v) ? !sameVec(cur as number[], v) : cur !== v) return true;
  }
  return false;
}

function patchObject(state: Patchable, id: string, fn: (obj: SceneObject) => SceneObject | null) {
  const obj = state.objects[id];
  const next = obj ? fn(obj) : null;
  if (!next) return state;
  return { objects: { ...state.objects, [id]: next } };
}

const onlyMesh = (fn: (obj: MeshObject) => MeshObject) => (obj: SceneObject) =>
  obj.type === "mesh" ? fn(obj) : null;
const onlyLight = (fn: (obj: LightObject) => LightObject) => (obj: SceneObject) =>
  obj.type === "light" ? fn(obj) : null;
const onlyCamera = (fn: (obj: CameraObject) => CameraObject) => (obj: SceneObject) =>
  obj.type === "camera" ? fn(obj) : null;
const onlyModel =(fn: (obj: ModelObject) => ModelObject) => (obj: SceneObject) =>
  obj.type === "model" ? fn(obj) : null;

export const useSceneStore = create<SceneState>()((set) => ({
  ...createDefaultScene(),

  loadScene: (data) => set({ objects: data.objects, order: data.order, world: data.world }),

  addObject: (obj) =>
    set((s) => ({ objects: { ...s.objects, [obj.id]: obj }, order: [...s.order, obj.id] })),

  replaceObject: (obj) =>
    set((s) => (s.objects[obj.id] ? { objects: { ...s.objects, [obj.id]: obj } } : s)),

  removeObject: (id) =>
    set((s) => {
      if (!s.objects[id]) return s;
      const objects = { ...s.objects };
      delete objects[id];
      return { objects, order: s.order.filter((o) => o !== id) };
    }),

  updateTransform: (id, patch) => set((s) => patchObject(s, id, (obj) => ({ ...obj, ...patch }))),

  updateTransforms: (patches) =>
    set((s) => {
      let objects: Record<string, SceneObject> | null = null;
      for (const [id, patch] of Object.entries(patches)) {
        const obj = s.objects[id];
        if (!obj || !transformChanged(obj, patch)) continue;
        objects ??= { ...s.objects };
        objects[id] = { ...obj, ...patch };
      }
      return objects ? { objects } : s;
    }),

  renameObject: (id, name) => set((s) => patchObject(s, id, (obj) => ({ ...obj, name }))),

  toggleVisibility: (id) => set((s) => patchObject(s, id, (obj) => ({ ...obj, visible: !obj.visible }))),

  updateMaterial: (id, patch) =>
    set((s) => patchObject(s, id, onlyMesh((obj) => ({ ...obj, material: { ...obj.material, ...patch } })))),

  setMaterial: (id, material) => set((s) => patchObject(s, id, onlyMesh((obj) => ({ ...obj, material })))),

  setShadowFlags: (id, flags) => set((s) => patchObject(s, id, onlyMesh((obj) => ({ ...obj, ...flags })))),

  setCuts: (id, cuts) => set((s) => patchObject(s, id, onlyMesh((obj) => ({ ...obj, cuts })))),

  updateLight: (id, patch) =>
    set((s) => patchObject(s, id, onlyLight((obj) => ({ ...obj, light: { ...obj.light, ...patch } })))),

  updateCamera: (id, patch) => set((s) => patchObject(s, id, onlyCamera((obj) => ({ ...obj, ...patch })))),

  setStrips: (id, strips) => set((s) => patchObject(s, id, onlyModel((obj) => ({ ...obj, strips })))),
  setStripLanes: (id, strips, animTracks) => set((s) => patchObject(s, id, onlyModel((obj) => ({ ...obj, strips, animTracks })))),

  setModelShadows: (id, flags) => set((s) => patchObject(s, id, onlyModel((obj) => ({ ...obj, ...flags })))),
  setCloth: (id, cloth) => set((s) => patchObject(s, id, onlyModel((obj) => ({ ...obj, cloth })))),
  setFingers: (id, fingers) => set((s) => patchObject(s, id, onlyModel((obj) => ({ ...obj, fingers })))),
  setLook: (id, look) => set((s) => patchObject(s, id, onlyModel((obj) => ({ ...obj, look })))),
  setFace: (id, face) => set((s) => patchObject(s, id, onlyModel((obj) => ({ ...obj, face })))),
  setBones: (id, patch) => set((s) => patchObject(s, id, (obj) => ({ ...obj, ...patch }) as SceneObject)),
  setEditMesh: (id, editMesh) => set((s) => patchObject(s, id, onlyMesh((obj) => ({ ...obj, editMesh })))),
  setDeform: (id, deform) => set((s) => patchObject(s, id, onlyMesh((obj) => ({ ...obj, deform })))),

  setFolders: (folders) => set((s) => ({ world: { ...s.world, folders } })),
  moveToFolder: (ids, folder) =>
    set((s) => {
      const objects = { ...s.objects };
      for (const id of ids) if (objects[id] && (objects[id].folder ?? null) !== folder) objects[id] = { ...objects[id], folder };
      return { objects };
    }),
  removeFolder: (folderId) =>
    set((s) => {
      const objects = { ...s.objects };
      for (const [id, o] of Object.entries(objects)) if (o.folder === folderId) objects[id] = { ...o, folder: null };
      return { objects, world: { ...s.world, folders: (s.world.folders ?? []).filter((f) => f.id !== folderId) } };
    }),

  setKeyframes: (id, keyframes) => set((s) => patchObject(s, id, (obj) => ({ ...obj, keyframes }))),

  // Path keys on the timeline are regenerated with every path change.
  setPath: (id, path) =>
    set((s) => patchObject(s, id, (obj) => ({ ...obj, path, keyframes: bakePathKeys(obj, path) }))),

  setPhysics: (id, physics) => set((s) => patchObject(s, id, (obj) => ({ ...obj, physics }))),

  setEffect: (id, effect) => set((s) => patchObject(s, id, (obj) => ({ ...obj, effect }))),

  setAttach: (id, attach) => set((s) => patchObject(s, id, (obj) => ({ ...obj, attach }))),

  setShow: (id, show) => set((s) => patchObject(s, id, (obj) => ({ ...obj, show }))),

  setSolid: (id, solid) => set((s) => patchObject(s, id, (obj) => ({ ...obj, solid }))),

  updateWorld: (patch) => set((s) => ({ world: { ...s.world, ...patch } })),
}));
