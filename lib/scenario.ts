import { addAimKey, addPrimitive, addStrip } from "@/lib/editorActions";
import { evaluateKeyframes } from "@/lib/animation";
import { bakePhysics, createPhysicsProps } from "@/lib/physics/bake";
import { PATH_SPEEDS } from "@/lib/trajectory";
import { useAssetStore } from "@/store/assetStore";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import { useSelectionStore } from "@/store/selectionStore";
import type { Keyframe, PrimitiveType, SceneObject, Vec3 } from "@/types/scene";

/**
 * Chizma Sahna style scenario: one Uzbek command per line, played one after another
 * from the current frame. Unlike Chizma (which runs commands live), every command is
 * written into the timeline as keyframes / strips / aim keys, so it can be scrubbed,
 * edited by hand and exported like any other animation.
 */

export const SCENARIO_HELP = [
  "Kub 0 3 ga yursin",
  "Kub 4 0 ga yugursin",
  "Kub sakrasin",
  "Kub 90 ga burilsin",
  "kut 1 soniya",
  "kamera Kub ga qarasin",
  "birga: Shar 2 2 ga yursin",
  "qo'sh kub Quti 0 4 0",
  "Quti tushsin",
  "Odam Walking o'ynasin",
  "fizika",
];

const SHAPES: Record<string, PrimitiveType> = {
  kub: "box", quti: "box", shar: "sphere", silindr: "cylinder", konus: "cone", halqa: "torus",
  tekislik: "plane", daraxt: "oak", archa: "pine", buta: "bush", tosh: "rock", "o't": "grass", gul: "flowers",
};

export interface ScenarioLog {
  line: string;
  ok: boolean;
  msg: string;
}

const norm = (s: string) => s.toLowerCase().replace(/[‘’ʻʼ`]/g, "'").replace(/\s+/g, " ").trim();
const nums = (s: string) => (s.match(/-?\d+(?:[.,]\d+)?/g) ?? []).map((n) => parseFloat(n.replace(",", ".")));

/** Longest object name the line starts with ("Cube.001 yursin" → Cube.001). */
function findObject(line: string): { obj: SceneObject; rest: string } | null {
  const { objects, order } = useSceneStore.getState();
  let best: SceneObject | null = null;
  for (const id of order) {
    const o = objects[id];
    const n = norm(o.name);
    if ((line === n || line.startsWith(n + " ")) && (!best || n.length > best.name.length)) best = o;
  }
  return best ? { obj: best, rest: line.slice(norm(best.name).length).trim() } : null;
}

/** Hand-made keys only: a scenario never edits a physics bake. */
const manualKeys = (o: SceneObject) => (o.keyframes ?? []).filter((k) => !k.fromPhysics);

function poseAtFrame(o: SceneObject, frame: number) {
  const k = evaluateKeyframes(manualKeys(o), frame);
  return {
    position: [...(k?.position ?? o.position)] as Vec3,
    rotation: [...(k?.rotation ?? o.rotation)] as Vec3,
    scale: [...(k?.scale ?? o.scale)] as Vec3,
  };
}

function putKeys(o: SceneObject, add: Keyframe[]) {
  const frames = new Set(add.map((k) => k.frame));
  const keys = [...manualKeys(o).filter((k) => !frames.has(k.frame)), ...add].sort((a, b) => a.frame - b.frame);
  useSceneStore.getState().setKeyframes(o.id, keys);
}

const key = (frame: number, p: ReturnType<typeof poseAtFrame>, easing: Keyframe["easing"] = "linear"): Keyframe => ({
  frame: Math.round(frame),
  position: p.position,
  rotation: p.rotation,
  scale: p.scale,
  easing,
});

/** Heading towards (dx, dz), turned the short way from `from`. */
function yawTowards(from: number, dx: number, dz: number) {
  const target = Math.atan2(dx, dz);
  let d = target - from;
  d = ((((d + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return from + d;
}

/** Play a model clip whose name matches, if the model has one. */
function playClip(o: SceneObject, pattern: RegExp, start: number, length: number) {
  if (o.type !== "model") return;
  const clip = useAssetStore.getState().models[o.modelId]?.clips.find((c) => pattern.test(c.name));
  if (clip) addStrip(o.id, clip.name, { startFrame: start, length, loop: true });
}

function moveTo(o: SceneObject, x: number, z: number, speed: number, start: number, fps: number, clip: RegExp) {
  const a = poseAtFrame(o, start);
  const dist = Math.hypot(x - a.position[0], z - a.position[2]);
  if (dist < 1e-3) return 0;
  const dur = Math.max(2, Math.round((dist / speed) * fps));
  const turn = Math.min(6, Math.floor(dur / 2));
  const yaw = yawTowards(a.rotation[1], x - a.position[0], z - a.position[2]);
  const t = turn / dur;
  const mid = { ...a, position: [a.position[0] + (x - a.position[0]) * t, a.position[1], a.position[2] + (z - a.position[2]) * t] as Vec3, rotation: [a.rotation[0], yaw, a.rotation[2]] as Vec3 };
  const end = { ...mid, position: [x, a.position[1], z] as Vec3 };
  putKeys(o, [key(start, a), ...(turn > 0 ? [key(start + turn, mid)] : []), key(start + dur, end)]);
  playClip(o, clip, start, dur);
  return dur;
}

/** Run a scenario. Returns a per-line log; the timeline grows if the scenario is longer. */
export function runScenario(text: string): ScenarioLog[] {
  const ed = useEditorStore.getState();
  const fps = ed.fps;
  let cursor = ed.currentFrame;
  let lastStart = cursor;
  let needBake = false;
  const log: ScenarioLog[] = [];

  for (const raw of text.split("\n")) {
    const original = raw.trim();
    if (!original || original.startsWith("#")) continue;
    let line = norm(original);
    const together = /^(birga|va)[:\s]/.test(line);
    if (together) line = line.replace(/^(birga|va):?\s*/, "");
    const start = together ? lastStart : cursor;
    const ok = (msg: string, dur = 0) => {
      log.push({ line: original, ok: true, msg });
      lastStart = start;
      cursor = Math.max(cursor, start + dur);
    };
    const fail = (msg: string) => log.push({ line: original, ok: false, msg });

    // ----- scene-wide commands -----
    if (/^kut/.test(line)) {
      const [n = 1] = nums(line);
      ok(`${n} s kutildi`, Math.round((/kadr/.test(line) ? n / fps : n) * fps));
      continue;
    }
    if (/^fizika/.test(line)) {
      needBake = true;
      ok("fizika oxirida pishiriladi");
      continue;
    }
    if (/^(qo'sh|qosh|yarat)/.test(line)) {
      const words = line.split(" ").slice(1);
      const shape = SHAPES[words[0] ?? ""];
      if (!shape) {
        fail(`Shakl noma'lum. Bor: ${Object.keys(SHAPES).join(", ")}`);
        continue;
      }
      addPrimitive(shape);
      const id = useSelectionStore.getState().selectedId;
      if (id) {
        const name = original.split(/\s+/)[2];
        if (name && !/^-?\d/.test(name)) useSceneStore.getState().renameObject(id, name);
        const [x, y, z] = nums(words.slice(1).join(" "));
        if (x !== undefined && z !== undefined)
          useSceneStore.getState().updateTransform(id, { position: [x, y ?? 0.5, z] });
        else if (x !== undefined && y !== undefined) useSceneStore.getState().updateTransform(id, { position: [x, 0.5, y] });
      }
      ok("qo'shildi");
      continue;
    }
    const cam = line.match(/^kamera (.+?) ga qara/);
    if (cam) {
      const camera = useSceneStore.getState().order.map((id) => useSceneStore.getState().objects[id]).find((o) => o.type === "camera");
      const target = findObject(cam[1]);
      if (!camera) fail("Sahnada kamera yo'q — kutubxonadan qo'shing.");
      else if (!target) fail(`"${cam[1]}" topilmadi`);
      else {
        const keep = useEditorStore.getState().currentFrame;
        useEditorStore.getState().setFrame(start);
        addAimKey(camera.id, target.obj.id);
        useEditorStore.getState().setFrame(keep);
        ok(`${camera.name} → ${target.obj.name}`);
      }
      continue;
    }

    // ----- "<Name> <verb>" -----
    const found = findObject(line);
    if (!found) {
      fail("Obyekt nomi topilmadi (satr obyekt nomi bilan boshlansin).");
      continue;
    }
    const { obj, rest } = found;
    const n = nums(rest);

    if (/(yursin|yugursin|borsin)$/.test(rest)) {
      if (n.length < 2) {
        fail("Qayerga? Masalan: «… 3 0 ga yursin» (X Z).");
        continue;
      }
      const run = /yugur/.test(rest);
      const dur = moveTo(obj, n[0], n[1], run ? PATH_SPEEDS.run : PATH_SPEEDS.walk, start, fps, run ? /run|yugur/i : /walk|yur/i);
      ok(`${(dur / fps).toFixed(1)} s`, dur);
    } else if (/sakra/.test(rest)) {
      const h = n[0] ?? 1;
      const dur = Math.round(0.7 * fps);
      const a = poseAtFrame(obj, start);
      const up = { ...a, position: [a.position[0], a.position[1] + h, a.position[2]] as Vec3 };
      putKeys(obj, [key(start, a, "ease"), key(start + dur / 2, up, "ease"), key(start + dur, a)]);
      playClip(obj, /jump|sakra/i, start, dur);
      ok(`${h} m sakradi`, dur);
    } else if (/burilsin|aylansin/.test(rest)) {
      const deg = n[0] ?? 180;
      const dur = Math.round(0.5 * fps);
      const a = poseAtFrame(obj, start);
      const b = { ...a, rotation: [a.rotation[0], a.rotation[1] + (deg * Math.PI) / 180, a.rotation[2]] as Vec3 };
      putKeys(obj, [key(start, a, "ease"), key(start + dur, b)]);
      ok(`${deg}° burildi`, dur);
    } else if (/(tushsin|qulasin|yiqilsin)/.test(rest)) {
      const props = { ...(obj.physics ?? createPhysicsProps()), body: "dynamic" as const };
      useSceneStore.getState().setPhysics(obj.id, props);
      needBake = true;
      ok("fizika: dinamik");
    } else if (/(to'siq|devor|qotsin)/.test(rest)) {
      // A moving obstacle (has its own keys) pushes things instead of standing still.
      const moving = manualKeys(obj).length > 1 || !!obj.path?.points.length;
      const body = moving ? "kinematic" : "static";
      useSceneStore.getState().setPhysics(obj.id, { ...(obj.physics ?? createPhysicsProps()), body });
      ok(moving ? "fizika: harakatlanuvchi to'siq (itaradi)" : "fizika: statik to'siq");
    } else if (/o'ynasin$/.test(rest)) {
      const clipName = original.split(/\s+/).slice(-2, -1)[0] ?? "";
      if (obj.type !== "model") {
        fail("Animatsiya faqat yuklangan modellarda bor.");
        continue;
      }
      const clip = useAssetStore.getState().models[obj.modelId]?.clips.find((c) => norm(c.name).includes(norm(clipName)));
      if (!clip) {
        fail(`"${clipName}" animatsiyasi yo'q`);
        continue;
      }
      const len = n[0] ? Math.round(n[0] * fps) : Math.max(fps, Math.round(clip.duration * fps));
      addStrip(obj.id, clip.name, { startFrame: start, length: len });
      ok(clip.name, len);
    } else {
      fail("Fe'l tushunilmadi: yursin, yugursin, sakrasin, burilsin, tushsin, to'siq, o'ynasin.");
    }
  }

  const { frameStart, frameEnd, setFrameRange } = useEditorStore.getState();
  if (cursor > frameEnd) setFrameRange(frameStart, cursor + fps);
  if (needBake) {
    const r = bakePhysics();
    log.push({ line: "fizika", ok: true, msg: `${r.baked} ta obyekt pishirildi` });
  }
  return log;
}
