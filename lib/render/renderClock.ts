import type { PerspectiveCamera } from "three";

/**
 * Small registries shared by the viewport and the exporter.
 * - Effect tickers: animated light effects register here so an offline render
 *   can drive them by frame time instead of the wall clock.
 * - Cameras: scene camera objects register their THREE camera by object id.
 */

type Ticker = (timeSeconds: number) => void;
const tickers = new Set<Ticker>();

export function registerEffectTicker(fn: Ticker) {
  tickers.add(fn);
  return () => void tickers.delete(fn);
}

export function tickEffects(timeSeconds: number) {
  tickers.forEach((fn) => fn(timeSeconds));
}

/** While an offline render runs, effects must not follow the wall clock. */
export const renderState = { offline: false };

const cameras = new Map<string, PerspectiveCamera>();

export function registerCamera(id: string, cam: PerspectiveCamera) {
  cameras.set(id, cam);
  return () => {
    if (cameras.get(id) === cam) cameras.delete(id);
  };
}

export function getSceneCamera(id: string | null | undefined) {
  return id ? (cameras.get(id) ?? null) : null;
}
