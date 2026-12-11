# Skin weight number formats

Rules used by the Weight Validator / Weight Repair code in this folder.
Checked against three.js **r187** (`numeric.test.ts`).

## What three.js and WebGL read

- `skinIndex` and `skinWeight` are both `attribute vec4` in the skinning
  shader (`WebGLProgram.js`): one vec4 per vertex, `itemSize` must be **4**.
- `skinWeight` may be stored as
  - `Float32Array`, `normalized: false` — read as is;
  - `Uint16Array` or `Uint8Array`, `normalized: true` — WebGL (and
    `BufferAttribute.getComponent`) read `q / 65535` or `q / 255`.
  Integer weights that are **not** normalized are read as raw integers
  (1, 2, 3…) and are reported as an invalid layout. A normalized Float32 is
  also invalid.
- `skinIndex` may be `Uint8`, `Uint16`, `Uint32` or `Float32`, and must **not**
  be normalized (a normalized index would be read as 0..1, not a bone number).
  An index must be a whole number below the skeleton's bone count and below
  what the type can store (255 / 65535 / …).

## Calculation

- Weights are read into **Float64** (`readWeights`): `q / max` for normalized
  integers, the value itself for floats.
- All repair math is done in Float64.
- `normalize4` scales four weights to sum 1. It refuses (returns false and
  changes nothing) when a value is NaN, ±Infinity or negative, or the sum is
  not above `zeroEps`. Those vertices need a repair decision (Stage 3), never
  an automatic guess.

## Writing back (`writeWeights`)

The attribute keeps its **element type, `normalized` flag, `itemSize` and its
array object**. Nothing is ever converted to another type.

- **Uint8 / Uint16 (normalized): largest remainder.**
  Each weight × max is split into an integer part and a remainder. The
  integers are summed; the missing units (always fewer than 4) go one each to
  the slots with the largest remainders (ties: larger weight, then lower
  slot). Result: the four integers add up to **exactly 255 / 65535**, every
  slot is within one step (1/255, 1/65535) of the true weight, and a zero
  weight stays zero.
  three.js's own `SkinnedMesh.normalizeSkinWeights()` rounds each slot on its
  own: four equal weights become 4 × 16384 = 65536 (tested).
- **Float32: largest slot takes the remainder.**
  The three smaller weights are stored (rounded to Float32), and the largest
  slot is set to `1 − (sum of the stored others)`. The Float32 sum is then 1
  within half an ulp: `|sum − 1| ≤ 2⁻²⁵ ≈ 2.98e-8` (`FLOAT32_SUM_TOL`),
  measured over 2,000,000 random vertices. Without this step the error reaches
  5.2e-8. A GPU summing the four values in Float32 adds its own rounding of
  up to 1 ulp (1.19e-7) whatever the weights are.
- A layout that can't hold weights (above) throws: the code never writes into
  it, and never changes its type to make it fit.

## Tolerances

| Name | Value | Meaning |
|---|---|---|
| `FLOAT32_SUM_TOL` | 2⁻²⁵ | Largest Float32 sum error after `writeWeights` |
| `Tolerances.sumEps` | 1e-3 (default) | Validator: \|sum − 1\| above this is "bad-sum" |
| `Tolerances.zeroEps` | 1e-6 (default) | Validator: a sum at or below this is "zero-sum" |
| `Tolerances.minInfluence` | 1e-6 (default) | An influence at or below this counts as none |

Float32 → Uint16 → Float32 changes each slot by less than 1/65535 (tested);
skinning the same mesh with Float32 and Uint16 weights moves vertices by less
than 1e-4 of the model's size (tested).
