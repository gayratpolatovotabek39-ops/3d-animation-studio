"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, BufferAttribute, BufferGeometry, type PointLight, type Points } from "three";
import { useEditorStore } from "@/store/editorStore";
import { useSceneStore } from "@/store/sceneStore";
import type { WeatherSettings } from "@/types/scene";

/** Particles live in a box this size that follows the camera, so weather is "everywhere" cheaply. */
const AREA = 40;
const HEIGHT = 20;

/** Deterministic random so renders are repeatable frame by frame. */
function rand(i: number) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Rain / snow / storm driven by the timeline time (not the wall clock), so the
 * offline video render shows exactly the same weather as the viewport.
 */
export function Weather() {
  const w = useSceneStore((s) => s.world.weather);
  if (!w || w.type === "clear") return null;
  return <Precipitation w={w} />;
}

function Precipitation({ w }: { w: WeatherSettings }) {
  const snow = w.type === "snow";
  const count = Math.round((snow ? 4000 : 6000) * Math.min(1, Math.max(0.05, w.intensity)));
  const ref = useRef<Points>(null);
  const flash = useRef<PointLight>(null);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);

  const { geometry, seeds } = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
    const s = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      s[i * 3] = rand(i) * AREA;
      s[i * 3 + 1] = rand(i + 9999) * HEIGHT;
      s[i * 3 + 2] = rand(i + 19999) * AREA;
    }
    return { geometry: g, seeds: s };
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => invalidate(), [w, invalidate]);

  useFrame(() => {
    const ed = useEditorStore.getState();
    const t = ed.currentFrame / ed.fps;
    const g = ref.current?.geometry;
    if (!g) return;
    const pos = g.attributes.position.array as Float32Array;
    const fall = snow ? 1.2 : 14; // m/s
    const dir = (w.windDirection * Math.PI) / 180;
    const wx = Math.sin(dir) * w.wind * (snow ? 1.5 : 3);
    const wz = Math.cos(dir) * w.wind * (snow ? 1.5 : 3);
    const cx = camera.position.x - AREA / 2, cz = camera.position.z - AREA / 2;
    const mod = (v: number, m: number) => ((v % m) + m) % m;
    for (let i = 0; i < count; i++) {
      const k = i * 3;
      const drop = mod(seeds[k + 1] - t * fall * (0.8 + rand(i) * 0.4), HEIGHT);
      const fallen = HEIGHT - drop;
      const sway = snow ? Math.sin(t * 1.3 + i) * 0.4 : 0;
      pos[k] = cx + mod(seeds[k] + wx * (fallen / fall) + sway - cx, AREA);
      pos[k + 1] = drop;
      pos[k + 2] = cz + mod(seeds[k + 2] + wz * (fallen / fall) - cz, AREA);
    }
    g.attributes.position.needsUpdate = true;

    // Storm lightning: short flashes at deterministic moments.
    if (flash.current) {
      const slot = Math.floor(t / 4);
      const at = slot * 4 + rand(slot) * 3;
      const dt = t - at;
      flash.current.intensity = w.type === "storm" && dt > 0 && dt < 0.25 && rand(slot + 5) > 0.35 ? 4000 * (1 - dt / 0.25) : 0;
    }
  });

  return (
    <>
      <points ref={ref} geometry={geometry} frustumCulled={false}>
        <pointsMaterial
          color={snow ? "#ffffff" : "#aac4dd"}
          size={snow ? 0.09 : 0.04}
          transparent
          opacity={snow ? 0.9 : 0.6}
          depthWrite={false}
          blending={snow ? undefined : AdditiveBlending}
          sizeAttenuation
        />
      </points>
      {w.type === "storm" && <pointLight ref={flash} position={[0, 30, 0]} color="#dfe8ff" distance={0} decay={0} intensity={0} />}
    </>
  );
}
