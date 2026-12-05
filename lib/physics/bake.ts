import {
  Body,
  Box,
  ConvexPolyhedron,
  Cylinder,
  Material,
  Plane,
  Quaternion as CQuat,
  SAPBroadphase,
  Sphere,
  Vec3 as CVec3,
  World,
  type Shape,
} from "cannon-es";
import { Box3, Euler, Quaternion, Vector3 } from "three";
import { activeKeys, isPhysicsBaked, poseAt } from "@/lib/animation";
import { getEnvGeometry, isEnvAsset } from "@/lib/assets/environment";
import { RAMP_FACES, RAMP_VERTS } from "@/lib/modeling/ramp";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { Keyframe, PhysicsProps, PhysicsWorldSettings, SceneObject, Vec3 } from "@/types/scene";

/**
 * Physics in the Studio works like Blender's "Bake to keyframes":
 * the whole frame range is simulated once with cannon (the engine Chizma Sahna uses),
 * and every dynamic object's motion is written as keyframes marked `fromPhysics`.
 * The timeline, scrubbing and video export then play it exactly, frame by frame,
 * without running physics live.
 */

export const DEFAULT_PHYSICS_WORLD: PhysicsWorldSettings = { gravity: 9.82, ground: true };

export function createPhysicsProps(body: PhysicsProps["body"] = "dynamic"): PhysicsProps {
  return { body, mass: 1, friction: 0.5, bounciness: 0.2, velocity: [0, 0, 0] };
}

/** Simulation sub-steps per timeline frame (more = stabler fast collisions). */
const SUBSTEPS = 6;

interface Pose {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

/** Pose at the start of the simulation, ignoring any earlier bake. */
function startPose(obj: SceneObject, frame: number): Pose {
  const manual = (obj.keyframes ?? []).filter((k) => !k.fromPhysics);
  const baked = (obj.keyframes ?? []).filter((k) => k.fromPhysics);
  if (!manual.length && baked.length) {
    // Without hand-made keys the first baked key is where the object started.
    const k = baked[0];
    return { position: [...k.position], rotation: [...k.rotation], scale: [...k.scale] };
  }
  const p = poseAt({ ...obj, keyframes: manual }, frame);
  return {
    position: p ? p.position : [...obj.position],
    rotation: p ? p.rotation : [...obj.rotation],
    scale: p?.scale ?? [...obj.scale],
  };
}

const boundsCache = new Map<string, Box3>();
function envBounds(type: string): Box3 {
  let b = boundsCache.get(type);
  if (!b && isEnvAsset(type)) {
    const g = getEnvGeometry(type);
    if (!g.boundingBox) g.computeBoundingBox();
    b = g.boundingBox!.clone();
    boundsCache.set(type, b);
  }
  return b ?? new Box3(new Vector3(-0.5, 0, -0.5), new Vector3(0.5, 1, 0.5));
}

/** A box shape from local bounds, scaled, with its offset from the object's origin. */
function boxFromBounds(min: Vector3, max: Vector3, s: Vec3): { shape: Shape; offset: CVec3 } {
  const half = new CVec3(
    Math.max(0.01, ((max.x - min.x) / 2) * Math.abs(s[0])),
    Math.max(0.01, ((max.y - min.y) / 2) * Math.abs(s[1])),
    Math.max(0.01, ((max.z - min.z) / 2) * Math.abs(s[2])),
  );
  const offset = new CVec3(((max.x + min.x) / 2) * s[0], ((max.y + min.y) / 2) * s[1], ((max.z + min.z) / 2) * s[2]);
  return { shape: new Box(half), offset };
}

/** Collision shape that matches what the viewport draws (scaled). */
function shapeFor(obj: SceneObject, s: Vec3): { shape: Shape; offset: CVec3 } {
  const zero = new CVec3(0, 0, 0);
  if (obj.type === "model") {
    // Imported characters are normalised to ~1.8 m with feet at y = 0.
    return boxFromBounds(new Vector3(-0.3, 0, -0.2), new Vector3(0.3, 1.8, 0.2), s);
  }
  if (obj.type !== "mesh") return boxFromBounds(new Vector3(-0.2, -0.2, -0.2), new Vector3(0.2, 0.2, 0.2), s);
  const r = 0.5 * Math.max(Math.abs(s[0]), Math.abs(s[2]));
  switch (obj.geometry) {
    case "box":
      return boxFromBounds(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5), s);
    case "sphere":
      return { shape: new Sphere(0.5 * Math.max(...s.map(Math.abs))), offset: zero };
    case "cylinder":
      return { shape: new Cylinder(r, r, Math.abs(s[1]), 16), offset: zero };
    case "cone":
      return { shape: new Cylinder(0.01, r, Math.abs(s[1]), 16), offset: zero };
    case "torus":
      return boxFromBounds(new Vector3(-0.55, -0.55, -0.15), new Vector3(0.55, 0.55, 0.15), s);
    case "plane":
      return boxFromBounds(new Vector3(-0.5, -0.5, -0.01), new Vector3(0.5, 0.5, 0.01), s);
    case "ramp":
      return {
        shape: new ConvexPolyhedron({
          vertices: RAMP_VERTS.map(([x, y, z]) => new CVec3(x * s[0], y * s[1], z * s[2])),
          faces: RAMP_FACES,
        }),
        offset: zero,
      };
    default: {
      const b = envBounds(obj.geometry);
      return boxFromBounds(b.min, b.max, s);
    }
  }
}

const tmpEuler = new Euler();
const tmpQuat = new Quaternion();
function setBodyPose(body: Body, p: Vec3, r: Vec3) {
  body.position.set(p[0], p[1], p[2]);
  tmpQuat.setFromEuler(tmpEuler.set(r[0], r[1], r[2], "XYZ"));
  body.quaternion.set(tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w);
}
function bodyRotation(q: CQuat): Vec3 {
  tmpEuler.setFromQuaternion(tmpQuat.set(q.x, q.y, q.z, q.w), "XYZ");
  return [tmpEuler.x, tmpEuler.y, tmpEuler.z];
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;
const samePose = (a: Keyframe, b: Keyframe) =>
  a.position.every((v, i) => Math.abs(v - b.position[i]) < 1e-4) &&
  a.rotation.every((v, i) => Math.abs(v - b.rotation[i]) < 1e-4);

/** Soft ground cover never blocks anything. */
const PASS_THROUGH = new Set(["grass", "flowers"]);

/**
 * How an object takes part in the bake. Objects without physics settings still
 * count as obstacles (like Chizma Sahna, where everything in the scene is solid):
 * still ones are static, animated ones (keys / path) push dynamic objects.
 */
function effectivePhysics(obj: SceneObject): PhysicsProps | null {
  if (obj.physics) return obj.physics;
  if (obj.type !== "mesh" && obj.type !== "model") return null;
  if (obj.type === "mesh" && PASS_THROUGH.has(obj.geometry)) return null;
  const animated = !!obj.path?.points.length || (obj.keyframes ?? []).some((k) => !k.fromPhysics);
  return createPhysicsProps(animated ? "kinematic" : "static");
}

export interface BakeResult {
  /** Dynamic objects whose motion was baked. */
  baked: number;
  frames: number;
}

/** Simulate the timeline range and write the motion of every dynamic object as keyframes. */
export function bakePhysics(): BakeResult {
  const ed = useEditorStore.getState();
  const scene = useSceneStore.getState();
  const settings = { ...DEFAULT_PHYSICS_WORLD, ...scene.world.physics };
  const { frameStart, frameEnd, fps } = ed;
  const dt = 1 / fps;
  const h = dt / SUBSTEPS;

  const world = new World({ gravity: new CVec3(0, -settings.gravity, 0) });
  world.broadphase = new SAPBroadphase(world);
  world.allowSleep = true;
  // Pairwise friction / bounce are the product of both materials (cannon's rule),
  // so the ground uses 1 and an object's own values decide how it lands.
  if (settings.ground) {
    const ground = new Body({ type: Body.STATIC, material: new Material({ friction: 1, restitution: 1 }) });
    ground.addShape(new Plane());
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(ground);
  }

  interface Sim {
    obj: SceneObject;
    body: Body;
    pose: Pose;
    keys: Keyframe[];
  }
  const sims: Sim[] = [];

  for (const id of scene.order) {
    const obj = scene.objects[id];
    if (!obj?.visible) continue;
    const ph = effectivePhysics(obj);
    if (!ph) continue;
    const pose = startPose(obj, frameStart);
    const { shape, offset } = shapeFor(obj, pose.scale);
    const body = new Body({
      type: ph.body === "dynamic" ? Body.DYNAMIC : ph.body === "kinematic" ? Body.KINEMATIC : Body.STATIC,
      mass: ph.body === "dynamic" ? Math.max(0.01, ph.mass) : 0,
      material: new Material({ friction: ph.friction, restitution: ph.bounciness }),
      linearDamping: 0.05,
      angularDamping: 0.08,
      sleepSpeedLimit: 0.08,
      sleepTimeLimit: 0.6,
    });
    body.addShape(shape, offset);
    setBodyPose(body, pose.position, pose.rotation);
    if (ph.body === "dynamic") body.velocity.set(...ph.velocity);
    world.addBody(body);
    sims.push({ obj, body, pose, keys: [] });
  }

  const dynamic = sims.filter((s) => s.body.type === Body.DYNAMIC);
  const kinematic = sims.filter((s) => s.body.type === Body.KINEMATIC);
  const record = (frame: number) => {
    for (const s of dynamic) {
      s.keys.push({
        frame,
        position: [round(s.body.position.x), round(s.body.position.y), round(s.body.position.z)],
        rotation: bodyRotation(s.body.quaternion).map(round) as Vec3,
        scale: [...s.pose.scale],
        easing: "linear",
        fromPhysics: true,
      });
    }
  };

  record(frameStart);
  for (let f = frameStart; f < frameEnd; f++) {
    for (let i = 1; i <= SUBSTEPS; i++) {
      // Kinematic bodies follow their own animation; their velocity lets them push others.
      for (const s of kinematic) {
        const t = f + i / SUBSTEPS;
        const prev = poseAt(s.obj, t - 1 / SUBSTEPS) ?? s.pose;
        const next = poseAt(s.obj, t) ?? s.pose;
        setBodyPose(s.body, next.position, next.rotation);
        s.body.velocity.set(
          (next.position[0] - prev.position[0]) / h,
          (next.position[1] - prev.position[1]) / h,
          (next.position[2] - prev.position[2]) / h,
        );
        s.body.wakeUp();
      }
      world.step(h);
    }
    record(f + 1);
  }

  // Write keys: drop the middle of still runs (an object at rest needs only its ends).
  for (const s of dynamic) {
    const k = s.keys.filter((key, i, all) => i === 0 || i === all.length - 1 || !(samePose(all[i - 1], key) && samePose(key, all[i + 1])));
    const manual = (s.obj.keyframes ?? []).filter((key) => !key.fromPhysics);
    useSceneStore.getState().setKeyframes(s.obj.id, [...manual, ...k].sort((a, b) => a.frame - b.frame));
  }
  return { baked: dynamic.length, frames: frameEnd - frameStart };
}

/** Remove baked physics keys; objects go back to where the simulation started. */
export function clearPhysicsBake(ids?: string[]) {
  const scene = useSceneStore.getState();
  for (const id of ids ?? scene.order) {
    const obj = scene.objects[id];
    if (!obj || !isPhysicsBaked(obj)) continue;
    const first = activeKeys(obj)[0];
    const manual = (obj.keyframes ?? []).filter((k) => !k.fromPhysics);
    scene.setKeyframes(id, manual);
    if (!manual.length && first) scene.updateTransform(id, { position: [...first.position], rotation: [...first.rotation] });
  }
}

export const hasPhysics = (obj: SceneObject) => !!obj.physics;
