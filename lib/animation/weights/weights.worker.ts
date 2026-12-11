/**
 * Web Worker entry for weight repairs. Started by runner.ts with
 * `new Worker(new URL("./weights.worker.ts", import.meta.url), { type: "module" })`.
 * All logic lives in jobs.ts (also used on the main thread as a fallback).
 */
import { attachWeightWorker, type PortLike } from "./jobs";

attachWeightWorker(globalThis as unknown as PortLike);
