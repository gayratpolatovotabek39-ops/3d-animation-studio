/**
 * Procedural, seamlessly tiling textures drawn on a <canvas>. Generated on
 * the client so the editor ships no image files. Browser-only.
 */

const SIZE = 512;

/** Small deterministic PRNG so textures look the same every load. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Periodic value noise in [0,1]; `period` lattice cells span the texture so it tiles. */
function makePeriodicNoise(period: number, seed: number) {
  const rand = mulberry32(seed);
  const lattice = Array.from({ length: period * period }, rand);
  const at = (x: number, y: number) => lattice[((y % period) + period) % period * period + (((x % period) + period) % period)];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (u: number, v: number) => {
    // u, v in [0,1)
    const x = u * period;
    const y = v * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
  };
}

/** Fractal (multi-octave) periodic noise in roughly [0,1]. */
function makeFbm(basePeriod: number, octaves: number, seed: number) {
  const layers = Array.from({ length: octaves }, (_, i) => makePeriodicNoise(basePeriod * 2 ** i, seed + i * 101));
  return (u: number, v: number) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (const layer of layers) {
      sum += layer(u, v) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

function createCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas not supported");
  return { canvas, ctx };
}

function drawPixels(fn: (u: number, v: number) => [number, number, number]) {
  const { canvas, ctx } = createCanvas();
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = fn(x / SIZE, y / SIZE);
      const i = (y * SIZE + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function checker() {
  const { canvas, ctx } = createCanvas();
  const cells = 8;
  const s = SIZE / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? "#e6e6e6" : "#4a4a4a";
      ctx.fillRect(x * s, y * s, s, s);
    }
  }
  return canvas;
}

function uvGrid() {
  const { canvas, ctx } = createCanvas();
  const cells = 8;
  const s = SIZE / cells;
  ctx.font = `bold ${Math.round(s * 0.28)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      const hue = (x / cells) * 360;
      const light = 35 + (y / cells) * 30;
      ctx.fillStyle = `hsl(${hue} 55% ${light}%)`;
      ctx.fillRect(x * s, y * s, s, s);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillText(`${String.fromCharCode(65 + x)}${cells - y}`, x * s + s / 2, y * s + s / 2);
    }
  }
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= cells; i++) {
    ctx.beginPath();
    ctx.moveTo(i * s, 0);
    ctx.lineTo(i * s, SIZE);
    ctx.moveTo(0, i * s);
    ctx.lineTo(SIZE, i * s);
    ctx.stroke();
  }
  return canvas;
}

function bricks() {
  const { canvas, ctx } = createCanvas();
  const rand = mulberry32(7);
  const rows = 8;
  const cols = 4;
  const bh = SIZE / rows;
  const bw = SIZE / cols;
  const mortar = 6;
  ctx.fillStyle = "#c4bbb0";
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw / 2;
    // One extra brick per row so the offset rows wrap seamlessly.
    for (let c = -1; c < cols; c++) {
      const x = c * bw + offset;
      const shade = 0.8 + rand() * 0.35;
      ctx.fillStyle = `rgb(${Math.round(156 * shade)} ${Math.round(74 * shade)} ${Math.round(53 * shade)})`;
      ctx.fillRect(x + mortar / 2, r * bh + mortar / 2, bw - mortar, bh - mortar);
    }
  }
  // Subtle grain over everything
  const grain = makeFbm(32, 3, 3);
  const img = ctx.getImageData(0, 0, SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const k = 0.85 + grain(x / SIZE, y / SIZE) * 0.3;
      const i = (y * SIZE + x) * 4;
      img.data[i] *= k;
      img.data[i + 1] *= k;
      img.data[i + 2] *= k;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function wood() {
  const warp = makeFbm(4, 4, 11);
  const fine = makeFbm(64, 2, 23);
  const rings = 9; // integer → tiles horizontally
  return drawPixels((u, v) => {
    const t = u * rings + warp(u, v) * 1.6;
    const ring = 0.5 + 0.5 * Math.sin(t * Math.PI * 2);
    const k = 0.62 + ring * 0.28 + fine(u, v) * 0.1;
    return [Math.round(178 * k), Math.round(116 * k), Math.round(66 * k)];
  });
}

function noise() {
  const fbm = makeFbm(8, 5, 5);
  return drawPixels((u, v) => {
    const n = Math.round(150 + fbm(u, v) * 105);
    return [n, n, n];
  });
}

/** 2×2 twill carbon-fibre weave: dark tows with a soft sheen across each one. */
function carbon() {
  const tows = 16; // tows across the texture (even → tiles)
  return drawPixels((u, v) => {
    const x = u * tows;
    const y = v * tows;
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    // Twill: the weave direction flips in a diagonal 2-step pattern.
    const horizontal = (((cx + cy) % 4) + 4) % 4 < 2;
    const along = horizontal ? y - cy : x - cx; // across the tow
    const sheen = Math.sin(along * Math.PI); // bright in the middle of a tow
    const base = horizontal ? 46 : 30;
    const k = base + sheen * (horizontal ? 60 : 36);
    return [Math.round(k), Math.round(k * 1.02), Math.round(k * 1.08)];
  });
}

/** Sci-fi hull plating: grey panels of different sizes, dark seams, rivets. */
function techPanel() {
  const { canvas, ctx } = createCanvas();
  const rand = mulberry32(42);
  ctx.fillStyle = "#1c1f24";
  ctx.fillRect(0, 0, SIZE, SIZE);
  const cell = SIZE / 8;
  const seam = 3;
  const used = new Set<string>();
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if (used.has(`${x},${y}`)) continue;
      // Merge into bigger panels where there is room (stay inside the tile so it wraps).
      let w = rand() < 0.4 && x < 7 && !used.has(`${x + 1},${y}`) ? 2 : 1;
      const h = rand() < 0.3 && y < 7 ? 2 : 1;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (used.has(`${x + i},${y + j}`)) w = 1;
      }
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) used.add(`${x + i},${y + j}`);
      const shade = 0.75 + rand() * 0.3;
      const g = Math.round(150 * shade);
      ctx.fillStyle = `rgb(${g} ${g + 4} ${g + 10})`;
      const px = x * cell + seam / 2;
      const py = y * cell + seam / 2;
      const pw = w * cell - seam;
      const ph = h * cell - seam;
      ctx.fillRect(px, py, pw, ph);
      // Bevel: light top-left edge, dark bottom-right edge.
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(px, py, pw, 2);
      ctx.fillRect(px, py, 2, ph);
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fillRect(px, py + ph - 2, pw, 2);
      ctx.fillRect(px + pw - 2, py, 2, ph);
      // Rivets in the corners.
      ctx.fillStyle = "rgba(40,44,50,0.9)";
      for (const [rx, ry] of [[6, 6], [pw - 6, 6], [6, ph - 6], [pw - 6, ph - 6]]) {
        ctx.beginPath();
        ctx.arc(px + rx, py + ry, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  return canvas;
}

const GENERATORS: Record<string, () => HTMLCanvasElement> = {
  "builtin:carbon": carbon,
  "builtin:techpanel": techPanel,
  "builtin:checker": checker,
  "builtin:uvgrid": uvGrid,
  "builtin:bricks": bricks,
  "builtin:wood": wood,
  "builtin:noise": noise,
};

export function generateBuiltinTexture(id: string): HTMLCanvasElement | null {
  return GENERATORS[id]?.() ?? null;
}
