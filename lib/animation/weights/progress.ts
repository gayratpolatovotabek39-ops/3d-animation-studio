/**
 * Progress and pausing for long weight computations.
 *
 * The algorithms are generators (like autoRigSteps in autoRig.ts): they yield
 * a Tick every CHUNK vertices. `drain` runs one to the end synchronously (the
 * plain functions and tests); `drive` runs one asynchronously, giving the
 * event loop a turn every few milliseconds — so a worker can receive a
 * "cancel" message mid-mesh, and the in-thread fallback keeps the page
 * responsive — and stops at the next tick once cancelled.
 */

/** Vertices between two ticks. */
export const CHUNK = 8192;

export interface Tick {
  /** What is running, e.g. "normalize", "smooth 2/3", "topology". */
  phase: string;
  /** Vertices done / total in this phase. */
  done: number;
  total: number;
  /** 0–1 over the whole computation (all phases of this generator). */
  frac: number;
}

export type Steps<T> = Generator<Tick, T, void>;

export class Cancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "Cancelled";
  }
}

/** Run a computation to the end, synchronously. */
export function drain<T>(g: Steps<T>): T {
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

/** Let the event loop run (MessageChannel: no 4 ms timer clamp), falling back to a timer. */
export function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === "undefined") return void setTimeout(resolve, 0);
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      resolve();
    };
    ch.port2.postMessage(0);
  });
}

/**
 * Run a computation asynchronously: every tick goes to `onTick`; every
 * `sliceMs` the event loop gets a turn; `isCancelled` is checked after each
 * turn and at every tick — then the generator is closed and Cancelled thrown.
 */
export async function drive<T>(g: Steps<T>, o: { onTick?: (t: Tick) => void; isCancelled: () => boolean; sliceMs?: number }): Promise<T> {
  const slice = o.sliceMs ?? 8;
  let last = performance.now();
  try {
    for (;;) {
      if (o.isCancelled()) throw new Cancelled();
      const r = g.next();
      if (r.done) return r.value;
      o.onTick?.(r.value);
      if (performance.now() - last >= slice) {
        await yieldToEventLoop();
        last = performance.now();
      }
    }
  } finally {
    g.return(undefined as T);
  }
}

/** A tick for phase `index` of `count`, `done` of `total` vertices. */
export const tick = (phase: string, index: number, count: number, done: number, total: number): Tick => ({
  phase,
  done,
  total,
  frac: count > 0 ? Math.min(1, (index + (total > 0 ? done / total : 1)) / count) : 1,
});
