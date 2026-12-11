/**
 * Number formats of skin attributes: reading weights as real numbers (Float64)
 * and writing them back in the attribute's own type with exact sums.
 *
 * Rules (WEIGHTS.md):
 * - Calculations are done in Float64.
 * - A weight array keeps its element type and `normalized` flag.
 * - Uint8 / Uint16 (normalized): largest-remainder rounding, so the four
 *   integers of a vertex add up to exactly 255 / 65535.
 * - Float32: the largest slot takes the remainder, so the Float32 values add
 *   up to 1 within half an ulp of the largest slot (|sum - 1| <= FLOAT32_SUM_TOL).
 */
import { INFLUENCES, type SkinArrayKind, type SkinLayout } from "./types";

/**
 * Largest |sum - 1| (summed in Float64) of a Float32 vertex written by
 * {@link writeWeights}: half an ulp of 1. A GPU summing in Float32 adds its
 * own rounding (up to 1 ulp, 1.19e-7) whatever the weights are.
 */
export const FLOAT32_SUM_TOL = 2 ** -25;

export type AnyTyped =
  | Float32Array
  | Float64Array
  | Uint8Array
  | Uint8ClampedArray
  | Uint16Array
  | Uint32Array
  | Int8Array
  | Int16Array
  | Int32Array;

/** The typed-array element kind, or null for anything else (plain arrays, Uint8Clamped…). */
export function arrayKind(a: unknown): SkinArrayKind | null {
  if (a instanceof Float32Array) return "f32";
  if (a instanceof Float64Array) return "f64";
  if (a instanceof Uint8Array && !(a instanceof Uint8ClampedArray)) return "u8";
  if (a instanceof Uint16Array) return "u16";
  if (a instanceof Uint32Array) return "u32";
  if (a instanceof Int8Array) return "i8";
  if (a instanceof Int16Array) return "i16";
  if (a instanceof Int32Array) return "i32";
  return null;
}

/** Layout of an attribute-like object, or null when its array is not a typed array. */
export function layoutOf(attr: { array: unknown; normalized: boolean; itemSize: number }): SkinLayout | null {
  const kind = arrayKind(attr.array);
  return kind ? { kind, normalized: !!attr.normalized, itemSize: attr.itemSize } : null;
}

/** Largest integer of an unsigned kind (the "1.0" of a normalized attribute), else 0. */
export function unsignedMax(kind: SkinArrayKind): number {
  return kind === "u8" ? 255 : kind === "u16" ? 65535 : kind === "u32" ? 4294967295 : 0;
}

const isFloat = (k: SkinArrayKind) => k === "f32" || k === "f64";

/**
 * Can this layout hold skin weights for three.js / WebGL?
 * Float32 (not normalized) or Uint8 / Uint16 normalized, itemSize 4.
 * Returns a reason when it can't.
 */
export function weightLayoutProblem(l: SkinLayout): string | null {
  if (l.itemSize !== INFLUENCES) return `itemSize ${l.itemSize} (must be ${INFLUENCES})`;
  if (l.kind === "f32") return l.normalized ? "Float32 marked normalized" : null;
  if (l.kind === "u8" || l.kind === "u16") return l.normalized ? null : `${l.kind === "u8" ? "Uint8" : "Uint16"} weights not marked normalized`;
  return `unsupported weight type ${l.kind}`;
}

/**
 * Can this layout hold bone indices? Unsigned integers or Float32, never
 * normalized (a normalized index would be read as 0..1, not a bone number).
 */
export function indexLayoutProblem(l: SkinLayout): string | null {
  if (l.itemSize !== INFLUENCES) return `itemSize ${l.itemSize} (must be ${INFLUENCES})`;
  if (l.normalized) return "skinIndex marked normalized";
  if (l.kind === "u8" || l.kind === "u16" || l.kind === "u32" || l.kind === "f32") return null;
  return `unsupported index type ${l.kind}`;
}

/** Highest bone index the layout can store exactly. */
export function maxIndexFor(kind: SkinArrayKind): number {
  return kind === "f32" ? 16777216 : unsignedMax(kind);
}

/**
 * Read vertex `v`'s four weights as real numbers into `out` (Float64).
 * Normalized integers are q / max, as three.js and WebGL read them.
 * Non-normalized integers are read raw (that layout is reported as invalid).
 */
export function readWeights(array: AnyTyped, layout: SkinLayout, v: number, out: Float64Array): Float64Array {
  return readWeightsAt(array, layout, v * layout.itemSize, out);
}

/** {@link readWeights} from element offset `o` (interleaved buffers: v * stride + offset). */
export function readWeightsAt(array: AnyTyped, layout: SkinLayout, o: number, out: Float64Array): Float64Array {
  const max = layout.normalized ? unsignedMax(layout.kind) : 0;
  for (let k = 0; k < INFLUENCES; k++) {
    const q = array[o + k];
    out[k] = max > 0 ? q / max : q;
  }
  return out;
}

/**
 * Scale four Float64 weights so they add up to 1. Returns false (and leaves
 * `w` unchanged) when any value is not finite or negative, or the sum is not
 * above `zeroEps` — those vertices need a repair decision, not a scale.
 */
export function normalize4(w: Float64Array, zeroEps = 1e-12): boolean {
  let s = 0;
  for (let k = 0; k < INFLUENCES; k++) {
    const x = w[k];
    if (!Number.isFinite(x) || x < 0) return false;
    s += x;
  }
  if (!(s > zeroEps)) return false;
  for (let k = 0; k < INFLUENCES; k++) w[k] /= s;
  return true;
}

/**
 * Largest-remainder rounding of four weights that add up to 1 into integers
 * 0..max that add up to exactly `max`. Ties go to the larger weight, then the
 * lower slot. A zero weight stays zero.
 */
export function quantize4(w: Float64Array, max: number, out: Int32Array | number[]): void {
  let floors = 0;
  const frac = [0, 0, 0, 0];
  for (let k = 0; k < INFLUENCES; k++) {
    const x = w[k] * max;
    const f = Math.floor(x);
    out[k] = f;
    frac[k] = x - f;
    floors += f;
  }
  let left = max - floors;
  // Floating error can make `left` a little off: clamp to what 4 slots can absorb.
  if (left < 0) {
    // Take back from the largest slots (only possible from rounding noise).
    while (left < 0) {
      let j = 0;
      for (let k = 1; k < INFLUENCES; k++) if (out[k] > out[j]) j = k;
      out[j]--;
      left++;
    }
    return;
  }
  while (left > 0) {
    let j = -1;
    for (let k = 0; k < INFLUENCES; k++) {
      if (frac[k] <= 0) continue;
      if (j < 0 || frac[k] > frac[j] || (frac[k] === frac[j] && w[k] > w[j])) j = k;
    }
    if (j < 0) {
      // No fractional parts left (only from noise): give the rest to the largest weight.
      j = 0;
      for (let k = 1; k < INFLUENCES; k++) if (w[k] > w[j]) j = k;
      out[j] += left;
      return;
    }
    out[j]++;
    frac[j] = 0;
    left--;
  }
}

const qScratch = new Int32Array(INFLUENCES);

/**
 * Write four weights (Float64, already adding up to 1, all >= 0) into vertex
 * `v` of `array`, in the attribute's own layout:
 * - Uint8 / Uint16 normalized: exact integer sum (largest remainder).
 * - Float32 / Float64: the largest slot is 1 - (sum of the others).
 * Throws for a layout that can't hold weights (never writes a guess).
 */
export function writeWeights(array: AnyTyped, layout: SkinLayout, v: number, w: Float64Array): void {
  const problem = weightLayoutProblem(layout);
  if (problem && layout.kind !== "f64") throw new Error(`Cannot write skin weights: ${problem}`);
  const o = v * layout.itemSize;
  if (isFloat(layout.kind)) {
    let big = 0;
    for (let k = 1; k < INFLUENCES; k++) if (w[k] > w[big]) big = k;
    let others = 0;
    for (let k = 0; k < INFLUENCES; k++) {
      if (k === big) continue;
      array[o + k] = w[k];
      others += array[o + k]; // the stored (rounded) value
    }
    array[o + big] = Math.max(0, 1 - others);
    return;
  }
  const max = unsignedMax(layout.kind);
  quantize4(w, max, qScratch);
  for (let k = 0; k < INFLUENCES; k++) array[o + k] = qScratch[k];
}

/** Sum of vertex `v`'s stored weights as three.js reads them (Float64). */
export function storedSum(array: AnyTyped, layout: SkinLayout, v: number): number {
  const w = readWeights(array, layout, v, new Float64Array(INFLUENCES));
  return w[0] + w[1] + w[2] + w[3];
}

/** A new empty array of the same element type and length (for a working copy). */
export function sameTypeArray<T extends AnyTyped>(a: T): T {
  return new (a.constructor as new (n: number) => T)(a.length);
}

// ---------- fast whole-array comparisons (large meshes) ----------

/** The array's bytes as 32-bit words, when it starts and ends on a 4-byte boundary; else null. */
export function wordsOf(a: AnyTyped): Uint32Array | null {
  if (a.byteOffset % 4 || a.byteLength % 4) return null;
  return new Uint32Array(a.buffer, a.byteOffset, a.byteLength / 4);
}

/**
 * Mark (set to 1 in `out`, one entry per group of `group` elements) every
 * group where `a` and `b` hold different values by Object.is — NaN equals NaN,
 * +0 and −0 differ, as element-by-element comparison would. Compares 32-bit
 * words first and checks only the words that differ. Same type and length.
 * Returns how many groups were marked.
 */
export function markDifferences(a: AnyTyped, b: AnyTyped, group: number, out: Uint8Array): number {
  let marked = 0;
  const mark = (e: number) => {
    const g = (e / group) | 0;
    if (!out[g]) {
      out[g] = 1;
      marked++;
    }
  };
  const wa = a.constructor === b.constructor && a.length === b.length ? wordsOf(a) : null;
  const wb = wa ? wordsOf(b) : null;
  if (!wa || !wb) {
    const n = Math.min(a.length, b.length);
    for (let e = 0; e < n; e++) if (!Object.is(a[e], b[e])) mark(e);
    return marked;
  }
  const per = 4 / a.BYTES_PER_ELEMENT; // elements per word (Float64: 0.5 → a word is half an element)
  for (let w = 0; w < wa.length; w++) {
    if (wa[w] === wb[w]) continue;
    if (per >= 1) {
      for (let e = w * per; e < (w + 1) * per; e++) if (!Object.is(a[e], b[e])) mark(e);
    } else {
      const e = (w * per) | 0;
      if (!Object.is(a[e], b[e])) mark(e);
    }
  }
  return marked;
}

/** First element index where `a` and `b` differ by Object.is, or −1 (same type and length; word pass first). */
export function firstDifference(a: AnyTyped, b: AnyTyped): number {
  const wa = a.constructor === b.constructor && a.length === b.length ? wordsOf(a) : null;
  const wb = wa ? wordsOf(b) : null;
  if (!wa || !wb) {
    for (let e = 0; e < Math.min(a.length, b.length); e++) if (!Object.is(a[e], b[e])) return e;
    return a.length === b.length ? -1 : Math.min(a.length, b.length);
  }
  const per = 4 / a.BYTES_PER_ELEMENT;
  for (let w = 0; w < wa.length; w++) {
    if (wa[w] === wb[w]) continue;
    const from = per >= 1 ? w * per : (w * per) | 0;
    const to = per >= 1 ? (w + 1) * per : from + 1;
    for (let e = from; e < to; e++) if (!Object.is(a[e], b[e])) return e;
  }
  return -1;
}

/**
 * Words per vertex (4 values) when both arrays can be read as 32-bit words
 * with the same element type; 0 when the element-by-element path is needed.
 */
function vertexWords(a: AnyTyped, b: AnyTyped): number {
  if (a.constructor !== b.constructor || a.BYTES_PER_ELEMENT > 4) return 0;
  return wordsOf(a) && wordsOf(b) ? a.BYTES_PER_ELEMENT : 0; // 4 values × B bytes / 4
}

/**
 * Copy `count` whole vertices (4 values each): dst vertex dstAt[i] ← src
 * vertex srcAt[i] (null = i). Copies 32-bit words when it can (one tight loop
 * for every array type), else value by value.
 */
export function copyVertices(dst: AnyTyped, dstAt: ArrayLike<number> | null, src: AnyTyped, srcAt: ArrayLike<number> | null, count: number) {
  const wpv = vertexWords(dst, src);
  if (wpv) {
    const d = wordsOf(dst)!, s = wordsOf(src)!;
    for (let i = 0; i < count; i++) {
      const dv = (dstAt ? dstAt[i] : i) * wpv, sv = (srcAt ? srcAt[i] : i) * wpv;
      for (let k = 0; k < wpv; k++) d[dv + k] = s[sv + k];
    }
    return;
  }
  for (let i = 0; i < count; i++) {
    const dv = (dstAt ? dstAt[i] : i) * 4, sv = (srcAt ? srcAt[i] : i) * 4;
    for (let k = 0; k < 4; k++) dst[dv + k] = src[sv + k];
  }
}

/** Do the listed vertices hold the same values (Object.is) in both? Same addressing as copyVertices. */
export function sameVertices(a: AnyTyped, aAt: ArrayLike<number> | null, b: AnyTyped, bAt: ArrayLike<number> | null, count: number): boolean {
  const wpv = vertexWords(a, b);
  const wa = wpv ? wordsOf(a)! : null, wb = wpv ? wordsOf(b)! : null;
  for (let i = 0; i < count; i++) {
    const av = aAt ? aAt[i] : i, bv = bAt ? bAt[i] : i;
    if (wa && wb) {
      let same = true;
      for (let k = 0; k < wpv; k++) if (wa[av * wpv + k] !== wb[bv * wpv + k]) same = false;
      if (same) continue; // identical bits: identical values
    }
    for (let k = 0; k < 4; k++) if (!Object.is(a[av * 4 + k], b[bv * 4 + k])) return false;
  }
  return true;
}
