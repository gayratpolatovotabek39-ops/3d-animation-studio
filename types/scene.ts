import type { EnvAssetType } from "@/lib/assets/environment";

export type Vec3 = [number, number, number];

export type BasicPrimitive = "box" | "sphere" | "cylinder" | "cone" | "torus" | "plane" | "ramp";
/** Basic shapes plus procedural environment assets (see lib/assets/environment.ts). */
export type PrimitiveType = BasicPrimitive | EnvAssetType;

/** Reference from a material to a texture asset, with per-material tiling. */
export interface TextureRef {
  textureId: string;
  repeat: [number, number];
}

/** PBR material settings (maps onto THREE.MeshStandardMaterial). */
export interface MaterialProps {
  color: string;
  roughness: number;
  metalness: number;
  emissive: string;
  emissiveIntensity: number;
  /** 1 = opaque. Values below 1 make the material transparent. */
  opacity: number;
  wireframe: boolean;
  map: TextureRef | null;
  /** Optional PBR detail maps (texture ids); they reuse `map`'s tiling. */
  normalMap?: string | null;
  roughnessMap?: string | null;
}

/** builtin = procedural canvas, image = user upload (data URL), url = file shipped in /public. */
export type TextureKind = "builtin" | "image" | "url";

/** A texture the project can use. Image textures store a data URL so projects stay self-contained. */
export interface TextureAsset {
  id: string;
  name: string;
  kind: TextureKind;
  /** Data URL for image textures; unused for built-in (procedural) ones. */
  src?: string;
  /** Data map (normal / roughness): no sRGB decoding, hidden from the color texture list. */
  data?: boolean;
}

export type LightKind = "sun" | "point" | "spot";

/**
 * Light settings. Sun and spot lights shine along the object's local -Y axis
 * (rotate the object to aim them), like Blender's lights.
 */
export interface LightProps {
  kind: LightKind;
  color: string;
  /** Sun: lux-like units (~1–5). Point/spot: candela (~10–200). */
  intensity: number;
  castShadow: boolean;
  /** Point/spot range in metres; 0 = infinite. */
  distance: number;
  /** Spot cone half-angle in radians. */
  angle: number;
  /** Spot edge softness, 0–1. */
  penumbra: number;
  /** Switched on? Off lights keep their settings but emit nothing. */
  on: boolean;
  /** Animated effect (blink, flicker, siren…), played live in the viewport. */
  effect: LightEffect;
  /** Effect speed multiplier. */
  speed: number;
  /** Second color, used by the siren effect. */
  color2: string;
}

export type LightEffect = "none" | "blink" | "flicker" | "pulse" | "siren" | "broken" | "rainbow";

/** A path an object follows over the timeline (Chizma Sahna "traektoriya"). */
export interface Trajectory {
  /** Control points on the ground; the object moves along a smooth curve through them. */
  points: Vec3[];
  startFrame: number;
  endFrame: number;
  /** Turn the object to face its direction of travel. */
  faceDirection: boolean;
  /** Speed up at the start and slow down at the end instead of a constant speed. */
  ease?: boolean;
  /** Keep timeline keyframes in sync with the path (default on). */
  autoKeys?: boolean;
  /**
   * Extra turn (radians) added to the travel heading, for objects whose front
   * isn't their +Z side (the model then drives sideways or backwards).
   */
  headingOffset?: number;
  /**
   * Which way it goes along the path: "forward" start → end (default),
   * "backward" end → start, "pingpong" there and back again.
   */
  direction?: PathDirection;
  /** Walk backwards: faces the opposite way of travel (backing up, moonwalk). */
  backwards?: boolean;
  /** Climb onto solid objects under the path (ramps, boxes, stairs). Default on. */
  followGround?: boolean;
}

export type PathDirection = "forward" | "backward" | "pingpong";

/**
 * How an object takes part in the physics simulation (Chizma Sahna's cannon physics).
 * - dynamic: falls, collides, tumbles; its motion is baked into keyframes.
 * - static: a fixed obstacle others hit (walls, ramps, rocks).
 * - kinematic: keeps its own animation (keys / path) and pushes dynamic objects out of the way,
 *   e.g. a walking character or a driving car knocking boxes over.
 */
export type PhysicsBodyType = "dynamic" | "static" | "kinematic";

export interface PhysicsProps {
  body: PhysicsBodyType;
  /** kg (dynamic only). */
  mass: number;
  /** 0–1 surface grip. */
  friction: number;
  /** 0–1 restitution: 0 = dead stop, 1 = bounces back fully. */
  bounciness: number;
  /** Start velocity in m/s (dynamic only), e.g. to throw something. */
  velocity: Vec3;
}

/**
 * Character effects (from Chizma Sahna): the body turns into a dark silhouette with glowing eyes.
 * - ink:   👻 shadow ink, dark drops float up from the body
 * - cyan:  💠 blue flame from the arms, a glowing mark on the chest, sparks
 * - white: 🤍 white flame on the head, arms and feet, body fades to white light at the feet
 */
export type CharacterEffect = "ink" | "cyan" | "white";

/**
 * "Where": the object is attached to another object (a character, a car…),
 * optionally to one of its bones (a hand, the head). While attached, the
 * object's position / rotation / scale are relative to that spot, so it moves
 * with it — like parenting in Blender (Ctrl+P → Bone).
 */
export interface Attachment {
  parentId: string;
  /** Bone name inside the parent model; null = the parent's origin. */
  bone: string | null;
  /**
   * How it moves with the spot: "all" (default) follows its position and
   * turning (a sword in a hand); "position" only goes along and keeps its own
   * direction (smoke rising straight up behind a running character).
   */
  follow?: "all" | "position";
  /**
   * Picked up at this frame (grab). Before it the object stays at `before`.
   * Absent = held for the whole timeline.
   */
  from?: number | null;
  /** Dropped at this frame: from here on it falls from the hand and lies on the ground. */
  to?: number | null;
  /** Where the object lies before it is picked up (world). */
  before?: HoldPose | null;
  /** Where it left the hand (world), and how it comes to rest. */
  dropped?: DropPose | null;
}

/** A world transform captured for grab / drop. */
export interface HoldPose {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

export interface DropPose extends HoldPose {
  /** Height of the object's origin once it lies on the ground / a solid surface. */
  restY: number;
  /** Its rotation once it lies there (long side flat on the ground). */
  restRotation: Vec3;
}

/** "When": the object is only shown between these frames (inclusive). */
export interface ShowRange {
  start: number;
  end: number;
}

interface BaseObject {
  id: string;
  name: string;
  position: Vec3;
  rotation: Vec3; // radians, XYZ order
  scale: Vec3;
  visible: boolean;
  /** Optional path the object follows on the timeline. */
  path?: Trajectory | null;
  /** Transform keyframes, sorted by frame. */
  keyframes?: Keyframe[];
  /** Physics settings; absent/null = not simulated. */
  physics?: PhysicsProps | null;
  /** Character effect (meshes and models); absent/null = none. One effect per object. */
  effect?: CharacterEffect | null;
  /** Attached to another object (absent/null = free in the scene). */
  attach?: Attachment | null;
  /** Only visible in this frame range (absent/null = always). */
  show?: ShowRange | null;
  /**
   * Solid surface: characters following a path walk on top of it (ramps,
   * boxes, bridges) instead of through it. Static physics bodies count too.
   */
  solid?: boolean;
  /** Outliner folder it sits in (id from WorldSettings.folders); absent/null = top level. */
  folder?: string | null;
  /**
   * 🦴 Bones placed by hand on a basic shape (models keep theirs in the
   * model asset, shared by every copy). Joints in the shape's own space.
   */
  boneChains?: BoneChain[];
  /** Bone poses on the timeline: bone name → its turns, sorted by frame. */
  boneKeys?: Record<string, BoneKey[]>;
  /** Bone animations saved under a name, to load again later. */
  boneAnims?: SavedBoneAnim[];
}

/** A bone's turn at a frame, on top of its rest pose (radians, XYZ, in the bone's own space). */
export interface BoneKey {
  frame: number;
  rotation: Vec3;
}

/** A named copy of an object's bone keys. */
export interface SavedBoneAnim {
  id: string;
  name: string;
  keys: Record<string, BoneKey[]>;
}

export type Easing = "linear" | "ease" | "constant";

/** Full transform snapshot at a frame (like Blender's LocRotScale key). */
export interface Keyframe {
  frame: number;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  /** How to move from this key to the next one. */
  easing: Easing;
  /** Generated from the trajectory (replaced whenever the path changes). */
  fromPath?: boolean;
  /** Baked by the physics simulation (replaced on every re-bake, removed by "Clear bake"). */
  fromPhysics?: boolean;
}

export type CutAxis = "x" | "y" | "z";
export type BooleanOp = "subtract" | "union" | "intersect";

/**
 * A non-destructive modelling step on a basic shape, like a Blender modifier.
 * Steps run in order; the cut faces are filled, so the shape stays solid.
 * - slice:   cut the shape with a flat plane across an axis and drop one side
 *            (in the shape's own space: offset 0 = through the middle).
 * - boolean: carve with another mesh object (the "cutter"), join it, or keep only
 *            the overlap. The cutter is shown as a wireframe and not rendered.
 */
export type ShapeCut =
  | { id: string; kind: "slice"; axis: CutAxis; offset: number; /** Keep the + side instead of the − side. */ flip: boolean }
  | {
      id: string;
      kind: "boolean";
      op: BooleanOp;
      targetId: string;
      /** The cutter was made for this step, so removing the step deletes it too. */
      own?: boolean;
    }
  | {
      id: string;
      /** Face editing: pull a flat face out (distance > 0) or push it in (< 0). */
      kind: "face";
      /** The face's plane in the shape's own space. */
      normal: Vec3;
      point: Vec3;
      distance: number;
      /** 0–0.95: shrink the face toward its centre first, leaving a rim. */
      inset: number;
      /** Readable side name ("Yuqori", "Old"…) or "Tanlangan". */
      label: string;
    };

export interface MeshObject extends BaseObject {
  type: "mesh";
  geometry: PrimitiveType;
  material: MaterialProps;
  castShadow: boolean;
  receiveShadow: boolean;
  /** Cuts and carves, applied in order (absent = the plain shape). */
  cuts?: ShapeCut[];
  /** Shape deform (taper, tilt, twist, bend, inflate, bumpy surface, sculpt dabs), after the cuts. */
  deform?: ShapeDeform | null;
  /**
   * ✏️ Edit Mode mesh (Blender: the object's mesh data): once the shape is
   * edited vertex by vertex, this replaces the plain shape. Cuts, deform and
   * bones still work on top of it.
   */
  editMesh?: EditMesh | null;
}

/**
 * A polygon mesh for Edit Mode, in the shape's own space: vertex positions
 * (x, y, z after each other) and faces (vertex indices, counter-clockwise seen
 * from outside; quads where possible so loop cuts work).
 */
export interface EditMesh {
  v: number[];
  f: number[][];
  /** auto = smooth below 30° (Blender: Shade Auto Smooth), flat, or smooth everywhere. */
  shade?: "auto" | "flat" | "smooth";
}

/**
 * Non-destructive shape changes (like Blender's Simple Deform / Cast /
 * Displace modifiers and sculpt brushes), in the shape's own space with Y up.
 * Every value 0 = unchanged.
 */
export interface ShapeDeform {
  /** Detail: the shape is split into about this many pieces per side before bending (1–48). */
  segments: number;
  /** −1…1: the top gets narrower (+) or wider (−); 1 = a point. */
  taper: number;
  /** −1…1: the middle bulges out (+) like a barrel, or pinches in (−) like an hourglass. */
  bulge: number;
  /** Degrees the top leans over towards +X / +Z (Blender: shear). */
  tiltX: number;
  tiltZ: number;
  /** Degrees the top is twisted around the up axis. */
  twist: number;
  /** Degrees the whole shape bends over towards +X. */
  bend: number;
  /** −1…1: puffs the shape towards a ball (+), or pulls the corners out (−). */
  inflate: number;
  /** Bumpy surface: height of the bumps (shape units), how small they are, and their pattern. */
  noise: number;
  noiseScale: number;
  seed: number;
  /** Smooth shading (soft surface) instead of flat faces. */
  smooth: boolean;
  /** Sculpt brush dabs, in order. */
  stamps: SculptStamp[];
}

/**
 * One sculpt brush dab, in the shape's own space:
 * - up / down: push the surface out / in along the dab's normal
 * - flat: pull it onto the dab's plane (flattens bumps)
 */
export interface SculptStamp {
  p: Vec3;
  n: Vec3;
  r: number;
  /** Strength (shape units for up / down, 0–1 for flat). */
  a: number;
  mode: "up" | "down" | "flat";
}

/** ✋ Finger pose on a character, 0 = rest. */
export interface FingerPose {
  /** 0–1: open hand → fist. */
  curl: number;
  /** −1…1: fingers together (−) or spread wide (+). */
  spread: number;
  /** 0–1: thumb folds over the palm. */
  thumb: number;
}

export interface LightObject extends BaseObject {
  type: "light";
  light: LightProps;
}

export type ModelFormat = "gltf" | "fbx";

/** A file the user imported: a model, or an animation-only file added to a model. */
export interface ModelSource {
  name: string;
  format: ModelFormat;
  /** Data URL, so projects stay self-contained for save/load. */
  src: string;
}

/** Info about one animation clip available on a model asset. */
export interface ClipInfo {
  name: string;
  /** Seconds. */
  duration: number;
  /** Index into ModelAsset.sources the clip comes from. */
  source: number;
}

/** An imported 3D model (and the animations added to it). */
export interface ModelAsset {
  id: string;
  name: string;
  /** sources[0] is the model itself; the rest are extra animation files. */
  sources: ModelSource[];
  clips: ClipInfo[];
  /** Uniform scale that makes the model a sensible size (e.g. cm → m). */
  baseScale: number;
  /** Lift so the model's feet sit on the ground (applied after baseScale). */
  groundOffset: number;
  /**
   * Bones added by the program (auto-rig) for a model without its own
   * skeleton: joint positions by JointId (lib/animation/autoRig.ts), in the
   * model file's own space. Lets Motion library clips move static models.
   */
  autoRig?: Record<string, Vec3>;
  /** Weight-paint dabs from the bone studio (🦴 Suyak muharriri), repeated by the auto-rig. */
  autoRigPaint?: { bone: string; p: Vec3; r: number; s: number }[];
  /**
   * Saved weight repairs (Weight Repair tab): changed vertices only, in a
   * separate binary file, applied on top of the base weights while loading
   * when the mesh, skeleton and recipe still match. See lib/animation/weights/override.ts.
   */
  weightOverride?: import("@/lib/animation/weights/types").WeightOverrideRef;
  /** Turn (radians, around Y) that makes the model's front face +Z, so paths drive it nose first. */
  forwardYaw?: number;
  /** Clip whose first frame is the model's pose when no animation plays (its bind pose is broken). */
  restClip?: string;
  /** Wheeled vehicle: wheels spin with the distance driven and the front ones steer into turns. */
  vehicle?: "car" | "bike";
  /** Extra bone chains drawn by the user (wings, tail, ears…), with their secondary motion. */
  boneChains?: BoneChain[];
  /**
   * Moved joints of the model's own skeleton (bone studio → Tahrir): bone name →
   * new joint position in the model file's own space. See lib/animation/boneMoves.ts.
   */
  boneMoves?: Record<string, Vec3>;
  /** Add finger bones to hands that have none (default on; false = leave the hands as they are). */
  fingerBones?: boolean;
}

/**
 * How an extra bone chain moves on its own:
 * - wing: flaps up and down
 * - tail: sways from side to side
 * - free: only swings with the character's movement (hair, antenna, ears)
 * - manual: moves only as posed by hand on the timeline (bone keys)
 */
export type ChainKind = "wing" | "tail" | "free" | "manual";

/** A chain of bones drawn on a model (Blender: extrude bones), skinned to nearby vertices. */
export interface BoneChain {
  id: string;
  name: string;
  /** Joints in the model file's own space (like autoRig); at least two. */
  points: Vec3[];
  /** Body bone it hangs on (wings → chest); null = the nearest bone. */
  parent: string | null;
  /** How far from the bones vertices follow them, in model units. */
  radius: number;
  kind: ChainKind;
  /** Flap / sway size, degrees. */
  amplitude: number;
  /** Flaps per second. */
  speed: number;
  /** 0–2: how much it lags behind and swings when the character moves. */
  inertia: number;
  /** Stronger, faster movement while the character moves; calm when it stands. */
  matchMotion: boolean;
  /** Still being placed (saved after every joint, built into bones once finished). */
  editing?: boolean;
  /** Its mirror twin (bone studio "Simmetrik nusxa"): moving a joint moves the twin's too. */
  mirror?: string;
}

/**
 * A motion in the shared Motion library (walk, jump, fall… usually a Mixamo
 * FBX). Stored without the mesh: just the clip and the skeleton it was made
 * for, so it can be retargeted onto any humanoid character.
 */
export interface MotionAsset {
  id: string;
  name: string;
  /** Seconds. */
  duration: number;
  /** AnimationClip.toJSON() of the original clip. */
  clip: object;
  /** Rest pose of the skeleton the clip was made for (see lib/animation/retarget.ts). */
  rig: import("@/lib/animation/retarget").RigData;
}

/**
 * When a character plays which animation (an NLA-style strip on the timeline).
 * Strips don't overlap visually; when they do, the later one wins with a short blend.
 */
export interface ClipStrip {
  id: string;
  /** A clip of the model asset, or "motion:<id>" for a Motion library entry. */
  clip: string;
  startFrame: number;
  /** Length in frames. */
  length: number;
  loop: boolean;
  speed: number;
  /** Remove the root bone's horizontal motion (use with trajectories). */
  inPlace: boolean;
  /** Seconds into the clip where the strip starts (grows when the strip's left edge is trimmed). */
  offset?: number;
  /** Timeline lane (0 = bottom, absent = 0). Where strips overlap, the higher lane plays. */
  track?: number;
}

/** Which bones an animation lane drives: the whole body, or only above / below the waist. */
export type BodyPart = "full" | "upper" | "lower";

/** Settings of one animation lane of a model (ModelObject.animTracks[track]). */
export interface AnimTrack {
  /** Absent = "full". */
  part?: BodyPart;
  /** Switched off: its strips don't play (they stay on the timeline). */
  muted?: boolean;
}

/** Cloth on a model's parts: sways in the wind and swings when it moves (lib/effects/cloth.ts). */
export interface ClothSettings {
  /** Mesh names of the model that are cloth (cape, skirt, coat…). */
  parts: string[];
  /** 0–2: how far the cloth moves. */
  strength: number;
  /** 0–1: soft silk (0) … stiff leather (1). */
  stiffness: number;
  /** 0–0.9: top share of each part that stays sewn on. */
  pin: number;
  /** Split faces into four for smooth bending. */
  subdivide: boolean;
}

export interface ModelObject extends BaseObject {
  type: "model";
  modelId: string;
  castShadow: boolean;
  receiveShadow: boolean;
  strips: ClipStrip[];
  /** Animation lane settings by lane number (absent = every lane plays the whole body). */
  animTracks?: AnimTrack[];
  /** Cloth physics for some of its parts (absent = none). */
  cloth?: ClothSettings | null;
  /** Finger pose (fist, spread, thumb); absent = rest. */
  fingers?: FingerPose | null;
  /** 👀 Head, neck and eyes turn towards where the character looks (absent = off). */
  look?: LookSettings | null;
  /** 🙂 Facial animation: expressions on the timeline + blinking (absent = off). */
  face?: FaceSettings | null;
}

/**
 * "From this frame, look at …" — camera aim key. Between two aim keys the
 * camera turns smoothly from one look-at point to the next.
 */
export interface AimKey {
  id: string;
  frame: number;
  /** Object to look at (follows it while it moves); null = the fixed point below. */
  targetId: string | null;
  point: Vec3;
  /** Smooth start/stop of the turn towards the next aim key. */
  ease: boolean;
}

export interface CameraObject extends BaseObject {
  type: "camera";
  /** Vertical field of view in degrees. */
  fov: number;
  aims: AimKey[];
}

/**
 * Plain, serializable description of an object in the scene.
 * The viewport renders from this data — Three.js objects are never stored,
 * which keeps save/load and undo/redo simple.
 */
export type SceneObject = MeshObject | LightObject | ModelObject | CameraObject;

export interface FogSettings {
  enabled: boolean;
  color: string;
  /** Distance where fog starts / becomes fully opaque (metres). */
  near: number;
  far: number;
}

export type WeatherType = "clear" | "rain" | "snow" | "storm";

export interface WeatherSettings {
  type: WeatherType;
  /** 0–1: how many drops / flakes. */
  intensity: number;
  /** Wind strength 0–3 (slants rain, drifts snow). */
  wind: number;
  /** Degrees, 0 = towards +Z. */
  windDirection: number;
  /** Leaves blown through the air. */
  leaves?: boolean;
}

/** Scene-wide physics settings. */
export interface PhysicsWorldSettings {
  /** m/s² downwards (Earth 9.82, Moon 1.62). */
  gravity: number;
  /** Solid ground at y = 0. */
  ground: boolean;
}

/** Glow around bright pixels (neon, emissive, lamps). */
export interface BloomSettings {
  enabled: boolean;
  /** How strong the glow is. */
  strength: number;
  /** How far the glow spreads (0..1). */
  radius: number;
  /** Brightness a pixel needs before it glows (lower = more things glow). */
  threshold: number;
}

/**
 * 🏞 Stylized landscape (painterly indie-game look): a gradient sky with a
 * cloud band, rolling hills around a flat stage, and wind-blown GPU grass.
 */
export interface LandscapeSettings {
  enabled: boolean;
  /** Look it was made from (LANDSCAPE_LOOKS id), for the UI. */
  look: string;
  skyTop: string;
  skyHorizon: string;
  /** Soft cloud band above the horizon. */
  cloudColor: string;
  /** 0–1. */
  clouds: number;
  /** Height of the hills (metres). */
  hills: number;
  /** Flat stage around the centre where characters stand (metres). */
  flatRadius: number;
  /** Changes the shape of the hills. */
  seed: number;
  grass: boolean;
  /** Blades per square metre near the centre. */
  grassDensity: number;
  /** Blade height (metres). */
  grassHeight: number;
  /** How far from the centre the grass grows (metres). */
  grassRadius: number;
  grassBase: string;
  grassTip: string;
}

/** 🎨 Final picture grading (after bloom): vignette, film grain, colour. */
export interface GradeSettings {
  enabled: boolean;
  /** 0–1: darker corners. */
  vignette: number;
  /** 0–1: film / paint grain. */
  grain: number;
  /** 0–2 (1 = unchanged). */
  saturation: number;
  /** 0.5–1.5 (1 = unchanged). */
  contrast: number;
  /** −1 cold … +1 warm. */
  warmth: number;
}

/** Scene-wide environment: background, ambient light, reflections and fog. */
export interface WorldSettings {
  landscape?: LandscapeSettings;
  grade?: GradeSettings;
  backgroundColor: string;
  ambientSkyColor: string;
  ambientGroundColor: string;
  ambientIntensity: number;
  /** Strength of the studio reflections on materials. */
  environmentIntensity: number;
  fog: FogSettings;
  /** Camera object used for rendering (null = render the viewport view). */
  activeCamera?: string | null;
  weather?: WeatherSettings;
  physics?: PhysicsWorldSettings;
  bloom?: BloomSettings;
  /** Node editor: where each object's node sits (pixels), by object id. */
  nodeLayout?: Record<string, [number, number]>;
  /** Outliner folders (Blender: collections), in display order. */
  folders?: OutlinerFolder[];
}

/** An Outliner folder (Blender: collection). Objects point to it with `folder`. */
export interface OutlinerFolder {
  id: string;
  name: string;
  /** Expanded in the Outliner. */
  open: boolean;
}

/**
 * "From this frame, look at …" for a character's head and eyes.
 * targetId null = look where it is going (ahead on its path, or straight ahead).
 */
export interface LookKey {
  id: string;
  frame: number;
  targetId: string | null;
}

/** 👀 Procedural head / eye tracking on top of the character's animation. */
export interface LookSettings {
  enabled: boolean;
  keys: LookKey[];
  /** 0–1: how much of the turn the head makes (the eyes do the rest). */
  strength: number;
  /** Seconds the head needs to settle on a new direction (0.1 quick … 1 slow). */
  smoothing: number;
  /** Most the head turns left / right and up / down (degrees); beyond that only the eyes follow. */
  maxYaw: number;
  maxPitch: number;
  /** Move the eye bones too (models with LeftEye / RightEye). */
  eyes: boolean;
  /** 0–1: small natural glances and head drift while nothing else is looked at. */
  life: number;
  /** While standing still, look at the nearest character in front (talking). */
  autoNearby: boolean;
}

/**
 * 🙂 Facial animation (plain JSON). Expressions are mixes of named face
 * channels (ARKit-style: jawOpen, mouthSmileLeft…); each character's face rig
 * maps the channels onto its own morph targets and/or facial bones.
 */
export interface FaceExpression {
  /** Built-in id ("happy"…) to override a preset, or a new id for a custom one. */
  id: string;
  name: string;
  /** Channel name → 0–1. Missing channels are 0. */
  values: Record<string, number>;
}

/** From this frame on the face shows this mix of expressions (0–1 each). Between keys it blends smoothly. */
export interface FaceKey {
  id: string;
  frame: number;
  mix: Record<string, number>;
}

export interface BlinkSettings {
  enabled: boolean;
  /** Blinks per minute (people: ~10–20). */
  perMinute: number;
  /** Seconds one blink takes. */
  duration: number;
}

export interface FaceSettings {
  enabled: boolean;
  /** 0–1: overall strength of the expressions. */
  strength: number;
  keys: FaceKey[];
  blink: BlinkSettings;
  /** Edited presets and the user's own expressions (saved with the project). */
  library: FaceExpression[];
}
