/* ================= ⛏ Katta kubik olam: one big Minecraft-style world (golden avenue, stone tunnel, mushroom village,
   treehouse forest, greenhouse hall, green tower), built from 1 m blocks with soft ambient occlusion and a time-of-day mood ================= */
const MC = { on: false, time: "oltin", tex: null, mats: null, group: null, pool: [], lan: [], ff: null, fall: null, rays: [], dome: null, stars: null, clouds: null, t: 0, poolT: 0, built: null };
const MCT = {};
const MCB = { AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, BRICK: 5, MOSSBRICK: 6, PLANKS: 7, DPLANKS: 8, LOG: 9, DLOG: 10, YLEAF: 11, YLEAF2: 12, GLEAF: 13, DLEAF: 14,
  ASPHALT: 15, LINE: 16, CURB: 17, GLASS: 18, QUARTZ: 19, RED: 20, SPOT: 21, STEM: 22, GILL: 23, LANTERN: 24, WINLIT: 25, MOSS: 26, PATH: 27, BLACK: 28, SHELF: 29, WATER: 30, SAND: 31, BIRCH: 32, MLEAF: 33, SNOW: 34, SPRUCE: 35, SPLEAF: 36, SNOWLEAF: 37, ICE: 38, CLIFF: 39, GRAVEL: 40, GRASS2: 41, RLEAF: 42, OLEAF: 43, ALEAF: 44, TERRA: 45, CREAM: 46, RPLANK: 47 };
const MW = { X0: -176, Z0: -312, Y0: -4, NX: 352, NZ: 676, NY: 118, d: null };   // janubga kengaytirildi: z −312…363
function mcHash(i, j, s){ const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }
function mcNoise(x, z, s){ const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = mcHash(i, j, s), b = mcHash(i + 1, j, s), c = mcHash(i, j + 1, s), d = mcHash(i + 1, j + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
const mcFbm = (x, z, s) => mcNoise(x, z, s) * 0.55 + mcNoise(x * 2.1, z * 2.1, s + 3) * 0.3 + mcNoise(x * 4.3, z * 4.3, s + 7) * 0.15;

/* ---- 16×16 pixel-art tiles painted in code, packed into one atlas with edge gutters (so mipmaps don't bleed) ---- */
function mcAtlas(){
  if (MC.tex) return MC.tex;
  const CELL = 32, N = 16, cv = document.createElement("canvas"); cv.width = cv.height = CELL * N; const g = cv.getContext("2d"); g.imageSmoothingEnabled = false;
  const R = seeded(1234); let idx = 0;
  const pick = (pal) => pal[Math.floor(R() * pal.length)];
  const fillN = (c, pal) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++){ c.fillStyle = pick(pal); c.fillRect(x, y, 1, 1); } };
  const dots = (c, col, p) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (R() < p){ c.fillStyle = col; c.fillRect(x, y, 1, 1); } };
  const tile = (name, paint) => {
    const t = document.createElement("canvas"); t.width = t.height = 16; const c = t.getContext("2d"); paint(c); (MC.tileCv = MC.tileCv || {})[name] = t;
    const i = idx++, x0 = (i % N) * CELL, y0 = Math.floor(i / N) * CELL; MCT[name] = i;
    g.drawImage(t, x0 + 8, y0 + 8);
    g.drawImage(t, 0, 0, 1, 16, x0, y0 + 8, 8, 16); g.drawImage(t, 15, 0, 1, 16, x0 + 24, y0 + 8, 8, 16);
    g.drawImage(t, 0, 0, 16, 1, x0 + 8, y0, 16, 8); g.drawImage(t, 0, 15, 16, 1, x0 + 8, y0 + 24, 16, 8);
    g.drawImage(t, 0, 0, 1, 1, x0, y0, 8, 8); g.drawImage(t, 15, 0, 1, 1, x0 + 24, y0, 8, 8); g.drawImage(t, 0, 15, 1, 1, x0, y0 + 24, 8, 8); g.drawImage(t, 15, 15, 1, 1, x0 + 24, y0 + 24, 8, 8);
  };
  const GR = ["#5c9a37", "#67a83d", "#548d32", "#71b445", "#5f9f39"], DI = ["#79553a", "#866040", "#6b4b31", "#916a45", "#7e5a3c"];
  tile("grass", c => fillN(c, GR));
  tile("grassSide", c => { fillN(c, DI); for (let x = 0; x < 16; x++){ const h = 3 + (R() < 0.5 ? 1 : 0) + (R() < 0.25 ? 1 : 0); for (let y = 0; y < h; y++){ c.fillStyle = pick(GR); c.fillRect(x, y, 1, 1); } } });
  tile("dirt", c => fillN(c, DI));
  tile("stone", c => { fillN(c, ["#7d7d7d", "#868686", "#747474", "#8f8f8f"]); dots(c, "#626262", 0.06); });
  tile("cobble", c => { c.fillStyle = "#4f4f4f"; c.fillRect(0, 0, 16, 16);
    for (const [x, y, w, h] of [[0, 0, 6, 5], [7, 0, 5, 4], [13, 0, 3, 6], [0, 6, 4, 5], [5, 5, 6, 6], [12, 7, 4, 4], [0, 12, 7, 4], [8, 12, 4, 4], [13, 12, 3, 4]]){
      for (let yy = y; yy < y + h - 1; yy++) for (let xx = x; xx < x + w - 1; xx++){ c.fillStyle = pick(["#8a8a8a", "#7c7c7c", "#959595", "#848484"]); c.fillRect(xx, yy, 1, 1); }
      c.fillStyle = "#a3a3a3"; c.fillRect(x, y, w - 1, 1); } });
  const bricks = (c, moss) => { c.fillStyle = "#5b5b5b"; c.fillRect(0, 0, 16, 16);
    for (let r = 0; r < 4; r++) for (let k = -1; k < 2; k++){ const x = k * 8 + (r % 2 ? 4 : 0), y = r * 4;
      for (let yy = y; yy < y + 3; yy++) for (let xx = Math.max(0, x); xx < Math.min(16, x + 7); xx++){ c.fillStyle = pick(["#8b8b8b", "#828282", "#939393", "#7a7a7a"]); c.fillRect(xx, yy, 1, 1); } }
    if (moss){ for (let i = 0; i < 70; i++){ const x = Math.floor(R() * 16), y = Math.floor(Math.pow(R(), 1.6) * 16); c.fillStyle = pick(["#4f7a2c", "#5d8c32", "#3e6623"]); c.fillRect(x, y, 1 + (R() < 0.3 ? 1 : 0), 1); } } };
  tile("brick", c => bricks(c, false)); tile("mossbrick", c => bricks(c, true));
  const planks = (c, pal, seam) => { fillN(c, pal); c.fillStyle = seam; for (let y = 3; y < 16; y += 4) c.fillRect(0, y, 16, 1); for (let r = 0; r < 4; r++){ c.fillRect(r % 2 ? 4 : 11, r * 4, 1, 3); } };
  tile("planks", c => planks(c, ["#a8814c", "#9d7745", "#b38b54", "#a37c48"], "#6e5230"));
  tile("dplanks", c => planks(c, ["#4b3421", "#553b26", "#43301e", "#5a3f29"], "#2b1e13"));
  tile("log", c => { for (let x = 0; x < 16; x++){ const b = pick(["#5e432a", "#6b4d31", "#523a24", "#73553a"]); for (let y = 0; y < 16; y++){ c.fillStyle = R() < 0.8 ? b : pick(["#4a3420", "#7b5c3e"]); c.fillRect(x, y, 1, 1); } } });
  tile("logTop", c => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++){ const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); c.fillStyle = d > 6.5 ? "#5a4029" : (Math.floor(d) % 2 ? "#b89262" : "#a37e52"); c.fillRect(x, y, 1, 1); } });
  tile("dlog", c => { for (let x = 0; x < 16; x++){ const b = pick(["#3c2b1c", "#33251a", "#45321f", "#2d2016"]); for (let y = 0; y < 16; y++){ c.fillStyle = R() < 0.82 ? b : "#24190f"; c.fillRect(x, y, 1, 1); } } });
  const leaves = (c, pal, dark, p) => { fillN(c, pal); dots(c, dark, p); };
  tile("yleaf", c => leaves(c, ["#e2b21c", "#efc22f", "#d4a114", "#f5d243", "#e8b925"], "#8a6510", 0.12));
  tile("yleaf2", c => leaves(c, ["#f0c437", "#f7d955", "#e5b524", "#fbe36b"], "#9b7614", 0.1));
  tile("gleaf", c => leaves(c, ["#3f8d2a", "#4ba035", "#37792a", "#58b041", "#448f2f"], "#1f4a17", 0.13));
  tile("dleaf", c => leaves(c, ["#2c5e22", "#336a26", "#27521d", "#3b7429"], "#16330f", 0.14));
  tile("mleaf", c => leaves(c, ["#5aa83c", "#6cbb47", "#4f9a35", "#79c552"], "#2d5c1e", 0.1));
  tile("asphalt", c => { fillN(c, ["#3a3d42", "#35383c", "#41444a", "#303236"]); });
  tile("line", c => { fillN(c, ["#3a3d42", "#35383c", "#41444a", "#303236"]); for (let y = 0; y < 16; y++) for (let x = 5; x < 11; x++){ c.fillStyle = pick(["#e9c02b", "#f2cc3a", "#dcb223"]); c.fillRect(x, y, 1, 1); } });
  tile("curb", c => fillN(c, ["#b3b2aa", "#a9a8a0", "#bcbbb3"]));
  tile("glass", c => { c.clearRect(0, 0, 16, 16); c.fillStyle = "rgba(190,225,245,0.16)"; c.fillRect(0, 0, 16, 16); c.fillStyle = "rgba(235,245,250,0.95)"; c.fillRect(0, 0, 16, 1); c.fillRect(0, 0, 1, 16);
    c.fillStyle = "rgba(255,255,255,0.45)"; for (let i = 3; i < 8; i++) c.fillRect(i, 10 - i, 1, 1); for (let i = 5; i < 9; i++) c.fillRect(i + 2, 12 - i, 1, 1); });
  tile("quartz", c => fillN(c, ["#efede6", "#e8e5dc", "#f5f3ee", "#e2dfd5"]));
  tile("red", c => { fillN(c, ["#c4232a", "#b31d23", "#d32f35", "#bd2027"]); dots(c, "#8e1418", 0.05); });
  tile("spot", c => { fillN(c, ["#c4232a", "#b31d23"]); c.fillStyle = "#f4efe4"; c.fillRect(3, 3, 9, 9); c.fillStyle = "#e3ddd0"; c.fillRect(4, 10, 8, 2); });
  tile("stem", c => { for (let x = 0; x < 16; x++){ const b = pick(["#e3d8c4", "#d8ccb4", "#ebe2d1"]); for (let y = 0; y < 16; y++){ c.fillStyle = R() < 0.9 ? b : "#c6b89c"; c.fillRect(x, y, 1, 1); } } });
  tile("gill", c => { fillN(c, ["#dcc8a2", "#d2bc93", "#e6d4b0"]); c.fillStyle = "#b99f73"; for (let x = 1; x < 16; x += 3) c.fillRect(x, 0, 1, 16); });
  tile("lantern", c => { c.fillStyle = "#2a1e14"; c.fillRect(0, 0, 16, 16); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++){ c.fillStyle = pick(["#ffd27a", "#ffc65c", "#ffe09a", "#ffb847"]); c.fillRect(x, y, 1, 1); }
    c.fillStyle = "#3a2a1a"; c.fillRect(7, 0, 2, 16); c.fillRect(0, 7, 16, 2); });
  tile("winlit", c => { c.fillStyle = "#6e5230"; c.fillRect(0, 0, 16, 16); for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++){ c.fillStyle = pick(["#ffcf73", "#ffc35a", "#ffdb8e"]); c.fillRect(x, y, 1, 1); }
    c.fillStyle = "#4b3421"; c.fillRect(7, 2, 2, 12); c.fillRect(2, 7, 12, 2); });
  tile("moss", c => { fillN(c, ["#4f7a2a", "#5c8a30", "#456c25", "#649438"]); dots(c, "#33531c", 0.08); });
  tile("path", c => fillN(c, ["#8b7a62", "#9a876c", "#7c6c56", "#a08f75", "#857560"]));
  tile("black", c => fillN(c, ["#2a2522", "#231f1c", "#302a26"]));
  tile("shelf", c => { planks(c, ["#a8814c", "#9d7745"], "#6e5230"); for (const yy of [1, 9]) for (let x = 1; x < 15; x++){ c.fillStyle = pick(["#8c2a2a", "#2a5a8c", "#3d7a34", "#c59a2d", "#6a3d8c", "#ddd3c0"]); c.fillRect(x, yy, 1, 6); } });
  tile("water", c => { c.clearRect(0, 0, 16, 16); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++){ c.fillStyle = pick(["rgba(52,112,196,0.78)", "rgba(62,126,208,0.78)", "rgba(80,146,222,0.75)"]); c.fillRect(x, y, 1, 1); } });
  tile("sand", c => fillN(c, ["#dbcf9c", "#d2c590", "#e3d8a8"]));
  tile("birch", c => { fillN(c, ["#e8e4da", "#dedad0", "#f0ede5"]); for (let i = 0; i < 6; i++){ c.fillStyle = "#2c2a27"; c.fillRect(Math.floor(R() * 13), Math.floor(R() * 16), 2 + Math.floor(R() * 2), 1); } });
  tile("chain", c => { c.fillStyle = "#3d4046"; c.fillRect(0, 0, 16, 16); c.fillStyle = "#5b5f66"; for (let y = 0; y < 16; y += 4) c.fillRect(6, y, 4, 2); });
  tile("cloud", c => { c.fillStyle = "#ffffff"; c.fillRect(0, 0, 16, 16); });
  tile("snow", c => { fillN(c, ["#f4f7fb", "#eef2f8", "#fbfcfe", "#e6ecf4"]); dots(c, "#dbe3ee", 0.05); });
  tile("snowSide", c => { fillN(c, DI); for (let x = 0; x < 16; x++){ const h = 4 + (R() < 0.5 ? 1 : 0) + (R() < 0.3 ? 2 : 0); for (let y = 0; y < h; y++){ c.fillStyle = pick(["#f4f7fb", "#e6ecf4"]); c.fillRect(x, y, 1, 1); } } });
  tile("spruceLog", c => { for (let x = 0; x < 16; x++){ const b = pick(["#4a3320", "#3f2b1a", "#553b25", "#3a2717"]); for (let y = 0; y < 16; y++){ c.fillStyle = R() < 0.85 ? b : "#2e1f12"; c.fillRect(x, y, 1, 1); } } });
  tile("spleaf", c => leaves(c, ["#2f5a2a", "#36652f", "#294f24", "#3d6e33", "#2b5527"], "#173016", 0.16));
  tile("snowleafSide", c => { leaves(c, ["#2f5a2a", "#36652f", "#294f24"], "#173016", 0.16); for (let x = 0; x < 16; x++){ const h = 3 + (R() < 0.5 ? 1 : 0); for (let y = 0; y < h; y++){ c.fillStyle = pick(["#f2f6fb", "#e3eaf3"]); c.fillRect(x, y, 1, 1); } } });
  tile("ice", c => { fillN(c, ["#a9c8ee", "#b4d0f2", "#9fc0e8", "#bdd6f4"]); c.fillStyle = "rgba(255,255,255,0.75)"; for (let i = 0; i < 3; i++){ let x = Math.floor(R() * 16), y = Math.floor(R() * 16); for (let k = 0; k < 7; k++){ c.fillRect(x, y, 1, 1); x = (x + (R() < 0.5 ? 1 : 0) + 16) % 16; y = (y + 1) % 16; } } });
  tile("cliff", c => { for (let x = 0; x < 16; x++){ const b = pick(["#7a5a3f", "#86664a", "#6d5038", "#93714f", "#5f4532"]); for (let y = 0; y < 16; y++){ c.fillStyle = R() < 0.82 ? b : pick(["#4f3a2a", "#a07d58"]); c.fillRect(x, y, 1, 1); } } });
  tile("gravel", c => fillN(c, ["#8a8680", "#7a7670", "#99958e", "#6e6a65", "#a29e97"]));
  tile("wool", c => fillN(c, ["#8e3b2e", "#a3463a", "#7e3226"]));
  tile("rug", c => { fillN(c, ["#4d5c3a", "#56653f"]); c.fillStyle = "#c9a96e"; c.fillRect(0, 0, 16, 1); c.fillRect(0, 15, 16, 1); c.fillRect(0, 0, 1, 16); c.fillRect(15, 0, 1, 16); });
  // see-through plant tiles
  const plant = (name, draw) => tile(name, c => { c.clearRect(0, 0, 16, 16); draw(c); });
  const stalk = (c, col, x, y0, y1) => { c.fillStyle = col; for (let y = y0; y < y1; y++) c.fillRect(x + (y % 5 === 0 ? (R() < 0.5 ? -1 : 1) : 0), y, 1, 1); };
  plant("tallgrass", c => { for (let k = 0; k < 9; k++){ const x = 1 + Math.floor(R() * 14), top = 2 + Math.floor(R() * 8); stalk(c, pick(["#5f9f39", "#6cae42", "#4f8a30"]), x, top, 16); } });
  plant("fern", c => { c.fillStyle = "#3f7d2a"; for (let k = 0; k < 7; k++){ const x = 1 + k * 2, top = 2 + Math.abs(k - 3) * 2; for (let y = top; y < 16; y++){ c.fillRect(x, y, 1, 1); if (y % 2) { c.fillStyle = "#4f9a35"; c.fillRect(x + 1, y, 1, 1); c.fillStyle = "#3f7d2a"; } } } });
  const flower = (name, petal, mid) => plant(name, c => { for (let k = 0; k < 3; k++){ const x = 3 + k * 5, top = 3 + Math.floor(R() * 5); stalk(c, "#3f7f2a", x, top + 2, 16); c.fillStyle = petal; c.fillRect(x - 1, top, 3, 3); c.fillStyle = mid; c.fillRect(x, top + 1, 1, 1); } });
  flower("fpurple", "#8d5ad6", "#f2d14e"); flower("fred", "#d8323b", "#3a1b12"); flower("fyellow", "#f2cf33", "#b9821c"); flower("fwhite", "#f3f1ea", "#e6b93a"); flower("fblue", "#4f86e0", "#f6f0c8"); flower("fpink", "#ef86b8", "#ffe7a0");
  plant("vine", c => { for (let k = 0; k < 5; k++){ const x = 1 + k * 3; for (let y = 0; y < 14 - (k % 3) * 3; y++){ c.fillStyle = pick(["#3f7d2a", "#4f9a35", "#2f6420"]); c.fillRect(x + (y % 4 < 2 ? 0 : 1), y, 2, 1); } } });
  plant("fallen", c => { for (let k = 0; k < 14; k++){ c.fillStyle = pick(["#e8b922", "#f3cc3a", "#d9a515", "#f8dc5a"]); c.fillRect(Math.floor(R() * 14), Math.floor(R() * 14), 2, 1 + (R() < 0.5 ? 1 : 0)); } });
  plant("minimush", c => { stalk(c, "#e7dcc6", 7, 8, 16); stalk(c, "#e7dcc6", 8, 8, 16); c.fillStyle = "#c62b2f"; c.fillRect(4, 5, 8, 3); c.fillRect(5, 4, 6, 1); c.fillStyle = "#fff"; c.fillRect(6, 5, 1, 1); c.fillRect(9, 6, 1, 1); });
  plant("reed", c => { for (let k = 0; k < 6; k++){ const x = 2 + k * 2 + (R() < 0.5 ? 1 : 0), top = Math.floor(R() * 4); stalk(c, pick(["#5e8f3a", "#6ea044", "#4e7c30"]), x, top, 16); if (k % 2){ c.fillStyle = "#6b4a2a"; c.fillRect(x, top, 1, 3); } } });
  plant("steps", c => { c.fillStyle = "rgba(160,175,195,0.85)"; for (const [x, y] of [[3, 2], [10, 6], [4, 10], [11, 13]]){ c.fillRect(x, y, 3, 2); c.fillRect(x + 1, y + 2, 1, 1); } });
  plant("deadbush", c => { c.fillStyle = "#6b5236"; for (let k = 0; k < 5; k++){ let x = 7, y = 15; for (let i = 0; i < 9; i++){ c.fillRect(x, y, 1, 1); y--; x += (k - 2) * (i % 3 === 0 ? 1 : 0); } } });
  plant("bush", c => { for (let y = 3; y < 16; y++) for (let x = 0; x < 16; x++){ const dx = x - 7.5, dy = y - 10; if (dx * dx / 64 + dy * dy / 49 < 1 && R() < 0.9){ c.fillStyle = pick(["#3f8d2a", "#4ba035", "#2f6e22"]); c.fillRect(x, y, 1, 1); } } });
  // ---- kuzgi o'rmon, lola dalasi, fonarli xiyobon, gulli kamar uchun ----
  tile("rleaf", c => leaves(c, ["#c8321e", "#d8432a", "#b52a18", "#e0532f", "#a8231a"], "#6e1410", 0.12));
  tile("oleaf", c => leaves(c, ["#e8782a", "#f08a32", "#d9651f", "#f59a3e", "#e27024"], "#8a3d12", 0.12));
  tile("aleaf", c => leaves(c, ["#f0a22c", "#f6b440", "#e48f22", "#fbc552", "#eaa030"], "#97590f", 0.1));
  tile("terra", c => { fillN(c, ["#b5562f", "#a84d2a", "#c15f35", "#9e4626"]); dots(c, "#8a3a1f", 0.05); });
  tile("cream", c => { fillN(c, ["#e8d3a8", "#e2cb9c", "#eedab2", "#dcc493"]); dots(c, "#cbb27f", 0.05); });
  tile("rplank", c => planks(c, ["#8a4528", "#7d3d22", "#96502f", "#843f25"], "#4e2414"));
  tile("fairy", c => fillN(c, ["#fff4c2", "#ffe9a0", "#fff8d8", "#ffe08a"]));
  const tulip = (name, pal) => plant(name, c => { for (let k = 0; k < 4; k++){ const x = 2 + k * 4 - (k % 2), top = 2 + Math.floor(R() * 5);
      c.fillStyle = "#3d7f2a"; for (let y = top + 3; y < 16; y++) c.fillRect(x, y, 1, 1); c.fillStyle = "#4f9a35"; c.fillRect(x - 1, 12 - (k % 2), 1, 3); c.fillRect(x + 1, 13, 1, 2);
      c.fillStyle = pal[0]; c.fillRect(x - 1, top + 1, 3, 2); c.fillRect(x - 1, top, 1, 1); c.fillRect(x + 1, top, 1, 1); c.fillStyle = pal[1]; c.fillRect(x, top + 1, 1, 1); c.fillStyle = pal[2]; c.fillRect(x - 1, top + 2, 3, 1); } });
  tulip("tyellow", ["#f6cf2e", "#fde56a", "#d8a915"]); tulip("torange", ["#f2862a", "#ffb04f", "#c95f14"]); tulip("tred", ["#e0362c", "#ff6a52", "#a82219"]); tulip("tpeach", ["#f9a84a", "#ffd08a", "#e07a24"]);
  flower("forange", "#f07a22", "#7a2e0c");
  plant("lily", c => { for (const [x, y] of [[4, 5], [11, 3]]){ stalk(c, "#3f7f2a", x, y + 3, 16); c.fillStyle = "#f6f3ec"; c.fillRect(x - 2, y, 5, 1); c.fillRect(x, y - 2, 1, 5); c.fillRect(x - 1, y - 1, 3, 3); c.fillStyle = "#f2c94c"; c.fillRect(x, y, 1, 1); } });
  plant("fallred", c => { for (let k = 0; k < 14; k++){ c.fillStyle = pick(["#c8321e", "#e0532f", "#f08a32", "#a8231a", "#f6b440"]); c.fillRect(Math.floor(R() * 14), Math.floor(R() * 14), 2, 1 + (R() < 0.5 ? 1 : 0)); } });
  const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapLinearFilter; tex.anisotropy = 4;
  const tp = new THREE.CanvasTexture(cv); tp.encoding = THREE.sRGBEncoding; tp.magFilter = THREE.NearestFilter; tp.minFilter = THREE.NearestFilter; tp.generateMipmaps = false; MC.texP = tp;   // see-through tiles: no mipmaps, so edges don't go dark
  MC.tex = tex; return tex;
}
function mcUV(i){ const x0 = (i % 16) * 32 + 8, y0 = Math.floor(i / 16) * 32 + 8; return [x0 / 512, 1 - (y0 + 16) / 512, (x0 + 16) / 512, 1 - y0 / 512]; }
let MBT = null;
function mcTypes(){
  if (MBT) return MBT; const T = MCT, b = (top, side, bot, o) => Object.assign({ top: T[top], side: T[side ?? top], bot: T[bot ?? top], opaque: true }, o || {});
  MBT = [];
  MBT[MCB.GRASS] = b("grass", "grassSide", "dirt"); MBT[MCB.DIRT] = b("dirt"); MBT[MCB.STONE] = b("stone"); MBT[MCB.COBBLE] = b("cobble");
  MBT[MCB.BRICK] = b("brick"); MBT[MCB.MOSSBRICK] = b("mossbrick"); MBT[MCB.PLANKS] = b("planks"); MBT[MCB.DPLANKS] = b("dplanks");
  MBT[MCB.LOG] = b("logTop", "log", "logTop"); MBT[MCB.DLOG] = b("logTop", "dlog", "logTop"); MBT[MCB.BIRCH] = b("logTop", "birch", "logTop");
  MBT[MCB.YLEAF] = b("yleaf", null, null, { leaf: true }); MBT[MCB.YLEAF2] = b("yleaf2", null, null, { leaf: true }); MBT[MCB.GLEAF] = b("gleaf", null, null, { leaf: true }); MBT[MCB.DLEAF] = b("dleaf", null, null, { leaf: true }); MBT[MCB.MLEAF] = b("mleaf", null, null, { leaf: true });
  MBT[MCB.ASPHALT] = b("asphalt"); MBT[MCB.LINE] = b("line", "asphalt", "asphalt"); MBT[MCB.CURB] = b("curb"); MBT[MCB.QUARTZ] = b("quartz");
  MBT[MCB.GLASS] = b("glass", null, null, { opaque: false, glass: true });
  MBT[MCB.RED] = b("red"); MBT[MCB.SPOT] = b("spot", "red", "red"); MBT[MCB.STEM] = b("stem"); MBT[MCB.GILL] = b("gill");
  MBT[MCB.LANTERN] = b("lantern", null, null, { emit: true }); MBT[MCB.WINLIT] = b("planks", "winlit", "planks", { emitSide: true });
  MBT[MCB.MOSS] = b("moss"); MBT[MCB.PATH] = b("path"); MBT[MCB.BLACK] = b("black"); MBT[MCB.SHELF] = b("planks", "shelf", "planks"); MBT[MCB.SAND] = b("sand");
  MBT[MCB.WATER] = b("water", null, null, { opaque: false, water: true });
  MBT[MCB.SNOW] = b("snow", "snowSide", "dirt"); MBT[MCB.SPRUCE] = b("logTop", "spruceLog", "logTop"); MBT[MCB.SPLEAF] = b("spleaf", null, null, { leaf: true });
  MBT[MCB.SNOWLEAF] = b("snow", "snowleafSide", "spleaf", { leaf: true }); MBT[MCB.ICE] = b("ice"); MBT[MCB.CLIFF] = b("cliff"); MBT[MCB.GRAVEL] = b("gravel"); MBT[MCB.GRASS2] = b("grass", "moss", "dirt");
  MBT[MCB.RLEAF] = b("rleaf", null, null, { leaf: true }); MBT[MCB.OLEAF] = b("oleaf", null, null, { leaf: true }); MBT[MCB.ALEAF] = b("aleaf", null, null, { leaf: true });
  MBT[MCB.TERRA] = b("terra"); MBT[MCB.CREAM] = b("cream"); MBT[MCB.RPLANK] = b("rplank");
  return MBT;
}

/* ---- the block grid ---- */
const mcI = (x, y, z) => ((x - MW.X0) * MW.NZ + (z - MW.Z0)) * MW.NY + (y - MW.Y0);
const mcIn = (x, y, z) => x >= MW.X0 && x < MW.X0 + MW.NX && z >= MW.Z0 && z < MW.Z0 + MW.NZ && y >= MW.Y0 && y < MW.Y0 + MW.NY;
const mcGet = (x, y, z) => mcIn(x, y, z) ? MW.d[mcI(x, y, z)] : 0;
const mcSet = (x, y, z, t) => { if (mcIn(x, y, z)) MW.d[mcI(x, y, z)] = t; };
const mcFill = (x0, y0, z0, x1, y1, z1, t) => { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) mcSet(x, y, z, t); };
const mcSetIfAir = (x, y, z, t) => { if (mcIn(x, y, z) && !MW.d[mcI(x, y, z)]) MW.d[mcI(x, y, z)] = t; };

function mcGenerate(){
  const R = seeded(2024), B = MCB;
  MW.d = new Uint8Array(MW.NX * MW.NY * MW.NZ);
  const P = [], BX = [], EB = [], LAN = [], RAYS = [], FF = [], XC = [];   // plants, decor boxes, glowing boxes, lantern lights, light shafts, firefly zones, extra walkable boxes
  const T = MCT, rnd = (a, b) => a + R() * (b - a), ri = (a, b) => Math.floor(rnd(a, b + 1)), chance = p => R() < p;
  const plant = (x, y, z, tile, s, flat) => P.push([x, y, z, T[tile], s || 1, flat ? 1 : 0, R() * Math.PI]);
  const box = (cx, cy, cz, sx, sy, sz, tile, yaw, pitch, emit) => (emit ? EB : BX).push([cx, cy, cz, sx, sy, sz, T[tile], yaw || 0, pitch || 0]);
  const lantern = (x, y, z, hangTo) => { // x,y,z = lantern centre
    box(x, y, z, 0.36, 0.44, 0.36, "lantern", 0, 0, true); box(x, y + 0.26, z, 0.44, 0.08, 0.44, "black"); box(x, y - 0.25, z, 0.4, 0.06, 0.4, "black");
    if (hangTo != null && hangTo > y + 0.3) box(x, (y + 0.3 + hangTo) / 2, z, 0.05, hangTo - y - 0.3, 0.05, "chain");
    LAN.push([x, y, z]); };
  const post = (x, z, h, y0) => { box(x, (y0 || 0) + h / 2, z, 0.16, h, 0.16, "dplanks"); lantern(x, (y0 || 0) + h + 0.3, z); };
  const rail = (ax, az, bx, bz, y0, tile) => { const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len)), yaw = Math.atan2(bx - ax, bz - az);
    for (let i = 0; i <= n; i++){ const t = i / n; box(ax + (bx - ax) * t, y0 + 0.5, az + (bz - az) * t, 0.14, 1, 0.14, tile || "dplanks"); }
    for (const h of [0.45, 0.88]) box((ax + bx) / 2, y0 + h, (az + bz) / 2, 0.08, 0.1, len, tile || "dplanks", yaw); };
  const occupied = []; const reserve = (x0, z0, x1, z1) => occupied.push([x0, z0, x1, z1]);
  const isFree = (x, z, m) => occupied.every(([a, b, c, d]) => x < a - (m || 0) || x > c + (m || 0) || z < b - (m || 0) || z > d + (m || 0));

  // terrain: the old middle stays flat; around it hills, a mountain valley (NE), a lake basin (N) and a snowy wood (NW)
  const IN = { x0: -112, x1: 111, z0: -184, z1: 71 }, XE = MW.X0 + MW.NX - 1, ZE = MW.Z0 + MW.NZ - 1;
  const LAKE = { x: 0, z: -250, rx: 36, rz: 23 }, lakeD = (x, z) => Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  const valleyX = z => 122 + Math.sin(z * 0.045) * 6, inSnow = (x, z) => x < -60 && z < -184, inValley = (x, z) => x > 70 && z < -176;
  const SZ = 71, avX = z => Math.round(Math.sin((z - 74) * 0.03) * 5), avoX = avX(180), autX = z => -98 + Math.sin(z * 0.028) * 12;
  const inAutumn = (x, z) => z > SZ + 6 && x < -24, inTulip = (x, z) => z > SZ + 6 && x > 24;
  const southH = (x, z) => {
    const ax = Math.abs(x - (z < 180 ? avX(z) : avoX)); if (z < 262 && ax < 13) return 0;
    if (z >= 236 && z <= 262 && Math.hypot(x - avoX, z - 249) < 16) return 0;
    const d = Math.max(0, ax - 13), fade = Math.min(1, d / 20);
    if (x >= 0) return Math.max(0, (mcFbm(x * 0.022, z * 0.022, 61) - 0.22) * 15) * fade;
    const av = Math.abs(x - autX(z)), floor = 1 + mcFbm(x * 0.05, z * 0.05, 63) * 2, wall = Math.max(0, av - 10);
    return (floor + Math.min(46, wall * (0.85 + mcNoise(x * 0.06, z * 0.06, 65) * 0.9)) + mcFbm(x * 0.09, z * 0.09, 67) * 6 * Math.min(1, wall / 6)) * fade;
  };
  const terr = (x, z) => {
    if (z > SZ){ const XE2 = MW.X0 + MW.NX - 1, ZE2 = MW.Z0 + MW.NZ - 1, edge = Math.min(x - MW.X0, XE2 - x, ZE2 - z), k = Math.min(1, (z - SZ) / 12);
      let h = southH(x, z) * k + (k < 1 ? Math.max(0, mcFbm(x * 0.035, z * 0.035, 13) - 0.42) * 14 * (1 - k) * (Math.abs(x) < 22 ? 0 : 1) : 0);
      if (edge < 20) h = Math.max(h, (20 - edge) * 1.55 + mcFbm(x * 0.06, z * 0.06, 41) * 6);
      return Math.max(0, Math.round(h)); }
    if (x >= IN.x0 && x <= IN.x1 && z >= IN.z0 && z <= IN.z1) return 0;
    if (Math.abs(x) < 22 && z > -214) return 0;
    const din = Math.max(IN.x0 - x, x - IN.x1, IN.z0 - z, z - IN.z1, 0), edge = Math.min(x - MW.X0, XE - x, z - MW.Z0, ZE - z);
    let h = Math.max(0, mcFbm(x * 0.035, z * 0.035, 13) - 0.42) * 14 * Math.min(1, din / 16);
    if (inSnow(x, z)) h = mcFbm(x * 0.05, z * 0.05, 17) * 3.2 * Math.min(1, din / 10);
    const ld = lakeD(x, z); if (ld < 2.1) h *= Math.max(0, (ld - 1.35) / 0.75);
    if (x > 58 && z < -170){
      const vx = valleyX(z), ax = Math.abs(x - vx), floor = 2 + Math.max(0, Math.min(1, (-176 - z) / 100)) * 6, wall = Math.max(0, ax - 13);
      let v = floor + Math.min(66, wall * (1.2 + mcNoise(x * 0.07, z * 0.07, 23) * 1.0)) + mcFbm(x * 0.1, z * 0.1, 29) * 5 * Math.min(1, wall / 4);
      if (z < -283 && ax < 34) v = Math.max(v, 34 + mcFbm(x * 0.1, z * 0.1, 31) * 3);
      const blend = Math.max(0, Math.min(1, Math.min(x - 58, -170 - z) / 14)); h = h * (1 - blend) + v * blend; }
    if (edge < 20) h = Math.max(h, (20 - edge) * 1.55 + mcFbm(x * 0.06, z * 0.06, 41) * 6);
    return Math.max(0, Math.round(h));
  };
  const TH = new Int16Array(MW.NX * MW.NZ), thI = (x, z) => (x - MW.X0) * MW.NZ + (z - MW.Z0);
  for (let x = MW.X0; x <= XE; x++) for (let z = MW.Z0; z <= ZE; z++) TH[thI(x, z)] = terr(x, z);
  const sy = (x, z) => { x = Math.floor(x); z = Math.floor(z); return x < MW.X0 || z < MW.Z0 || x > XE || z > ZE ? 0 : TH[thI(x, z)]; };
  const flatAt = (x, z) => { const h = sy(x, z); return Math.abs(sy(x + 1, z) - h) <= 1 && Math.abs(sy(x - 1, z) - h) <= 1 && Math.abs(sy(x, z + 1) - h) <= 1 && Math.abs(sy(x, z - 1) - h) <= 1; };
  for (let x = MW.X0; x <= XE; x++) for (let z = MW.Z0; z <= ZE; z++){
    const h = TH[thI(x, z)], wild = inValley(x, z) || Math.min(x - MW.X0, XE - x, z - MW.Z0, ZE - z) < 20;
    const steep = Math.max(Math.abs(sy(x + 1, z) - h), Math.abs(sy(x - 1, z) - h), Math.abs(sy(x, z + 1) - h), Math.abs(sy(x, z - 1) - h)) >= 3;
    const top = inSnow(x, z) || h > 52 ? B.SNOW : steep ? (wild ? B.CLIFF : B.STONE) : h > 0 && !inValley(x, z) ? B.GRASS2 : B.GRASS;
    const rim = !inValley(x, z) && !inSnow(x, z) && top !== B.SNOW && h > 0;
    for (let y = -4; y < h; y++) mcSet(x, y, z, y === h - 1 ? top : rim && y >= h - 4 ? B.MOSS : y >= h - 3 && !steep ? B.DIRT : wild ? B.CLIFF : y < -2 ? B.STONE : B.DIRT);
    if (h === 0) mcSet(x, -1, z, inSnow(x, z) ? B.SNOW : B.GRASS); }

  /* 1) plaza with a fountain */
  for (let x = -13; x <= 13; x++) for (let z = -17; z <= 9; z++){ const r = Math.hypot(x + 0.5, z + 4 + 0.5);
    if (r < 12.5) mcSet(x, -1, z, r > 11.3 ? B.BRICK : r < 4.2 ? B.BRICK : chance(0.12) ? B.MOSS : B.COBBLE); }
  reserve(-13, -17, 13, 9);
  { const fx = 8, fz = -8; for (let x = fx - 3; x <= fx + 3; x++) for (let z = fz - 3; z <= fz + 3; z++){ const r = Math.hypot(x - fx, z - fz); if (r <= 3.2){ mcSet(x, -1, z, r > 2.4 ? B.BRICK : B.WATER); if (r > 2.4) mcSet(x, 0, z, B.BRICK); } }
    mcFill(fx, 0, fz, fx, 2, fz, B.BRICK); lantern(fx + 0.5, 3.35, fz + 0.5); }
  for (const [x, z] of [[-11, -13], [11, -13], [-11, 5], [11, 5], [-5, 7], [5, 7]]) post(x + 0.5, z + 0.5, 2.6);
  for (const [x, z, yaw] of [[-7, -1, 0], [7, -1, 0]]){ box(x + 0.5, 0.45, z + 0.5, 0.6, 0.12, 2.4, "dplanks"); box(x + 0.5 + (x < 0 ? -0.25 : 0.25), 0.8, z + 0.5, 0.1, 0.6, 2.4, "dplanks"); }

  /* 2) golden avenue towards the mountains */
  for (let z = -17; z >= -206; z--){ for (let x = -4; x <= 4; x++) mcSet(x, -1, z, x === 0 && ((-z) % 6) < 3 ? B.LINE : B.ASPHALT); mcSet(-5, -1, z, B.CURB); mcSet(5, -1, z, B.CURB);
    for (let x = -18; x <= 18; x++) if (Math.abs(x) >= 6 && chance(0.33 - Math.abs(x) * 0.01)) plant(x + rnd(0, 1), 0, z + rnd(0, 1), "fallen", rnd(0.8, 1.3), true);
    if (chance(0.25)) plant(rnd(-4, 5), 0, z + rnd(0, 1), "fallen", rnd(0.6, 1), true); }
  reserve(-18, -206, 18, -17);
  const goldTree = (tx, tz) => {
    const th = ri(5, 7); mcFill(tx, 0, tz, tx + 1, th, tz + 1, B.DLOG);
    const top = th + ri(11, 16);
    for (let k = 0; k < 9; k++){ const w = ri(2, 4), h = ri(4, 8), ox = ri(-3, 3), oz = ri(-3, 3), oy = ri(th - 1, top - 4), t = chance(0.6) ? B.YLEAF : B.YLEAF2;
      for (let x = 0; x < w; x++) for (let z = 0; z < w; z++) for (let y = 0; y < h; y++) if (!(chance(0.05))) mcSetIfAir(tx + ox + x, oy + y, tz + oz + z, t); }
    for (let y = th - 1; y <= top; y++){ const r = 2.2 + Math.sin(y * 0.7 + tx) * 0.6 + (y > top - 3 ? -1 : 0); for (let x = -3; x <= 4; x++) for (let z = -3; z <= 4; z++) if (Math.hypot(x - 0.5, z - 0.5) <= r) mcSetIfAir(tx + x, y, tz + z, chance(0.7) ? B.YLEAF : B.YLEAF2); }
  };
  for (let z = -21; z > -200; z -= 5){ goldTree(-9, z); goldTree(8, z); if (z < -24){ goldTree(-15, z + 2); goldTree(14, z + 2); } }

  /* 3) stone tunnel to the west, under a grassy hill */
  const TX0 = -14, TX1 = -72;
  for (let x = TX1; x <= TX0 + 2; x++) for (let z = -10; z <= 10; z++){
    const edge = Math.min(1, Math.max(0, (TX0 + 2 - x) / 3), Math.max(0, (x - TX1 + 2) / 3)), hh = Math.round((9.5 - Math.pow(Math.abs(z) / 10, 2) * 9) * edge + mcFbm(x * 0.15, z * 0.15, 5) * 2 - 1);
    for (let y = 0; y < hh; y++) mcSet(x, y, z, y === hh - 1 ? B.GRASS : B.DIRT);
    if (hh > 0 && Math.abs(z) > 5 && chance(0.25)) plant(x + rnd(0, 1), hh, z + rnd(0, 1), chance(0.3) ? ["fyellow", "fwhite", "fpurple"][ri(0, 2)] : "tallgrass", rnd(0.8, 1.2));
    if (hh > 3 && chance(0.02)) mcFill(x, hh, z, x, hh, z, B.GLEAF); }
  for (let x = TX1; x <= TX0; x++){
    for (let y = 0; y <= 7; y++) for (const z of [-5, -4, 4, 5]) mcSet(x, y, z, chance(0.35) ? B.MOSSBRICK : B.BRICK);
    for (let z = -5; z <= 5; z++){ mcSet(x, 6, z, B.BRICK); mcSet(x, 7, z, B.BRICK); mcSet(x, -1, z, Math.abs(z) <= 3 ? (chance(0.22) ? B.MOSS : B.COBBLE) : B.BRICK); }
    for (let z = -3; z <= 3; z++) for (let y = 0; y <= 5; y++) mcSet(x, y, z, B.AIR);
    for (let z = -3; z <= 3; z++) if (mcGet(x, -1, z) === B.MOSS && chance(0.5)) plant(x + rnd(0, 1), 0, z + rnd(0, 1), "tallgrass", rnd(0.5, 0.8)); }
  for (let x = TX0 - 3; x >= TX1 + 2; x -= 6){
    for (const z of [-3, 3]){ mcFill(x, 0, z, x, 4, z, B.LOG); mcSet(x, 4, z > 0 ? 2 : -2, B.DPLANKS); }
    for (let z = -3; z <= 3; z++) mcSet(x, 5, z, B.DPLANKS);
    lantern(x + 0.5, 4.15, 0.5, 5);
    for (const z of [-3, 3]){ const px = x - 3; mcSet(px, 0, z, B.PLANKS); mcSet(px - 1, 0, z, B.PLANKS);
      for (const xx of [px, px - 1]) for (let k = 0; k < 2; k++) plant(xx + rnd(0.1, 0.9), 1, z + rnd(0.1, 0.9), ["fpurple", "fwhite", "fblue", "fpink", "fern"][ri(0, 4)], rnd(0.8, 1.2));
      if (chance(0.5)) lantern(px + 0.5, 1.22, z + 0.5); }
    for (let k = 0; k < 3; k++){ const vz = chance(0.5) ? 3.86 : -2.86; plant(x - ri(1, 5) + rnd(0, 1), rnd(2.4, 3.6), vz, "vine", rnd(1.2, 2)); }
  }
  for (const xe of [TX0 + 1, TX1 - 1]){ for (let y = 0; y <= 9; y++) for (let z = -6; z <= 6; z++) if (!(Math.abs(z) <= 3 && y <= 5)) mcSet(xe, y, z, y > 7 ? B.BRICK : chance(0.3) ? B.MOSSBRICK : B.BRICK);
    for (const z of [-4, 4]) lantern(xe + 0.5, 3.2, z + (z < 0 ? 0.9 : 0.1)); }
  for (let y = 0; y <= 6; y++) for (const z of [-4, 4]) mcSet(TX0 + 1, y, z, B.LOG);
  reserve(TX1 - 1, -10, TX0 + 2, 10);
  FF.push([(TX0 + TX1) / 2, 2.5, 0, 26, 2.5, 2.5, 30]);

  /* 4) mushroom village behind the tunnel */
  const MX = -92;
  { let z = 0; for (let x = TX1 - 2; x >= -108; x--){ z += Math.sin(x * 0.21) * 0.6; for (let k = -1; k <= 1; k++) mcSet(x, -1, Math.round(z) + k, chance(0.2) ? B.COBBLE : B.PATH); } }
  for (let z = -36; z <= 36; z += 1){ const x = Math.round(MX + Math.sin(z * 0.17) * 3); if (Math.abs(z) > 3) for (let k = -1; k <= 1; k++) mcSet(x + k, -1, z, chance(0.2) ? B.COBBLE : B.PATH); }
  const mushroom = (cx, cz, r, h) => {
    const s = r >= 6 ? 3 : 2, o = Math.floor(s / 2); mcFill(cx - o, 0, cz - o, cx - o + s - 1, h, cz - o + s - 1, B.STEM);
    for (let dy = 0; dy <= 3; dy++){ const rr = [r, r - 0.6, r - 1.8, r - 3.6][dy];
      for (let x = -r - 1; x <= r + 1; x++) for (let z = -r - 1; z <= r + 1; z++){ const d = Math.hypot(x, z); if (d > rr) continue;
        let t = B.RED; if (dy === 0 && d < r - 1.1) t = B.GILL; const above = [r - 0.6, r - 1.8, r - 3.6, -1][dy];
        if (t === B.RED && (d > above || dy === 3) && chance(0.13)) t = B.SPOT; mcSet(cx + x, h + 1 + dy, cz + z, t); } }
    for (let k = 0; k < 5; k++){ const a = k / 5 * Math.PI * 2 + rnd(0, 0.6), lx = cx + Math.cos(a) * (r - 1.4) + 0.5, lz = cz + Math.sin(a) * (r - 1.4) + 0.5; lantern(lx, h - rnd(0.3, 1.6), lz, h + 1); }
    reserve(cx - r, cz - r, cx + r, cz + r); };
  for (const [x, z, r, h] of [[-82, -15, 6, 11], [-99, -21, 7, 14], [-101, 9, 6, 12], [-80, 21, 5, 9], [-104, 31, 5, 10], [-86, 34, 4, 8], [-95, -36, 5, 10], [-77, -30, 4, 7]]) mushroom(x, z, r, h);
  const cabin = (cx, cz, w, d, face, lit) => { // face: +1 door on +z side, -1 on -z
    const x0 = cx - (w >> 1), x1 = x0 + w - 1, z0 = cz - (d >> 1), z1 = z0 + d - 1, H = 4;
    mcFill(x0, -1, z0, x1, -1, z1, B.PLANKS);
    for (let y = 0; y < H; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++){ const edgeX = x === x0 || x === x1, edgeZ = z === z0 || z === z1; if (!edgeX && !edgeZ) continue;
      mcSet(x, y, z, edgeX && edgeZ ? B.LOG : y === 0 ? B.COBBLE : B.PLANKS); }
    const dz = face > 0 ? z1 : z0; mcSet(cx, 0, dz, B.AIR); mcSet(cx, 1, dz, B.AIR);
    for (const wx of [x0 + 1, x1 - 1]) if (wx !== cx){ mcSet(wx, 1, dz, lit ? B.WINLIT : B.GLASS); }
    for (const wz of [z0 + 2, z1 - 2]) { mcSet(x0, 1, wz, lit ? B.WINLIT : B.GLASS); mcSet(x1, 1, wz, lit ? B.WINLIT : B.GLASS); }
    for (let k = 0; k <= (d >> 1) + 1; k++){ const y = H + k; for (let x = x0 - 1; x <= x1 + 1; x++){ mcSetIfAir(x, y, z0 - 1 + k, B.DPLANKS); mcSetIfAir(x, y, z1 + 1 - k, B.DPLANKS); }
      for (let z = z0 - 1 + k + 1; z <= z1 + 1 - k - 1; z++){ mcSetIfAir(x0, y, z, B.PLANKS); mcSetIfAir(x1, y, z, B.PLANKS); } }
    mcFill(x1 - 1, H, cz, x1 - 1, H + (d >> 1) + 2, cz, B.COBBLE);
    lantern(cx + 1.5, 2.6, dz + 0.5 + face * 0.72, null); box(cx + 1.5, 3.0, dz + 0.5 + face * 0.45, 0.1, 0.1, 0.6, "dplanks");
    for (let x = x0; x <= x1; x++) if (chance(0.7)) plant(x + rnd(0, 1), 0, dz + 0.5 + face * 1.6, ["fred", "fpink", "fwhite", "fyellow", "fblue"][ri(0, 4)], rnd(0.8, 1.1));
    reserve(x0 - 1, z0 - 1, x1 + 1, z1 + 1); };
  cabin(-88, -2, 7, 6, -1, true); cabin(-97, -6, 6, 6, 1, true); cabin(-90, 12, 7, 6, 1, true); cabin(-79, 8, 6, 5, -1, true); cabin(-100, 21, 6, 6, -1, true);
  for (let k = 0; k < 9; k++){ const z = -32 + k * 8, x = Math.round(MX + Math.sin(z * 0.17) * 3) + 3; if (isFree(x, z)) post(x + 0.5, z + 0.5, 2.2); }
  for (let k = 0; k < 900; k++){ const x = ri(-108, -74), z = ri(-42, 42); if (mcGet(x, -1, z) !== B.GRASS || mcGet(x, 0, z)) continue;
    plant(x + rnd(0, 1), 0, z + rnd(0, 1), chance(0.55) ? ["fred", "fpink", "fwhite", "fyellow", "fblue", "fpurple"][ri(0, 5)] : chance(0.3) ? "minimush" : "tallgrass", rnd(0.7, 1.15)); }
  rail(-84, 26.5, -76, 26.5, 0); rail(-84, -6.5, -76, -6.5, 0);
  FF.push([-92, 2.5, 0, 18, 2.5, 40, 160]);

  /* 5) treehouse forest to the east */
  const giant = (cx, cz, h, house, s) => {
    const w = s || 4; mcFill(cx, 0, cz, cx + w - 1, h, cz + w - 1, B.LOG);
    for (const [dx, dz] of [[-1, 0], [w, 0], [0, -1], [0, w], [w - 1, -1], [-1, w - 1], [w, w - 1], [w - 1, w]]) mcFill(cx + dx, 0, cz + dz, cx + dx, ri(0, 2), cz + dz, B.LOG);
    for (let k = 0; k < 4; k++){ const a = k * 1.57 + rnd(-0.4, 0.4), y0 = ri(h - 12, h - 4); for (let i = 0; i < 6; i++) mcSet(Math.round(cx + w / 2 + Math.cos(a) * (w / 2 + i)), y0 + (i >> 1), Math.round(cz + w / 2 + Math.sin(a) * (w / 2 + i)), B.LOG); }
    const blobs = [[0, h + 2, 0, rnd(8, 10)], [rnd(-6, 6), h - 3, rnd(-6, 6), rnd(5, 7)], [rnd(-7, 7), h - 6, rnd(-7, 7), rnd(4, 6)], [rnd(-5, 5), h + 6, rnd(-5, 5), rnd(5, 7)]];
    for (const [bx, by, bz, br] of blobs){ const ccx = cx + w / 2 + bx, ccz = cz + w / 2 + bz;
      for (let x = Math.floor(ccx - br); x <= ccx + br; x++) for (let z = Math.floor(ccz - br); z <= ccz + br; z++) for (let y = Math.floor(by - br * 0.7); y <= by + br * 0.7; y++){
        const d = Math.hypot((x - ccx) / br, (y - by) / (br * 0.7), (z - ccz) / br); if (d > 1 - mcNoise(x * 0.4, z * 0.4 + y * 0.3, 9) * 0.25) continue; mcSetIfAir(x, y, z, chance(0.75) ? B.GLEAF : chance(0.5) ? B.DLEAF : B.MLEAF); } }
    for (let k = 0; k < 10; k++) plant(cx + w / 2 + rnd(-8, 8), h - rnd(5, 9), cz + w / 2 + rnd(-8, 8), "vine", rnd(1.5, 2.5));
    reserve(cx - 3, cz - 3, cx + w + 2, cz + w + 2);
    if (house){ const py = house, r = 5, mx = cx + (w >> 1), mz = cz + (w >> 1);
      for (let x = mx - r; x <= mx + r; x++) for (let z = mz - r; z <= mz + r; z++) mcSetIfAir(x, py, z, B.PLANKS);
      for (let k = -r; k <= r; k += r){ mcSet(mx + k, py - 1, mz - r, B.LOG); mcSet(mx + k, py - 1, mz + r, B.LOG); }
      rail(mx - r, mz - r, mx + r + 1, mz - r, py + 1); rail(mx - r, mz + r + 1, mx + r + 1, mz + r + 1, py + 1); rail(mx - r, mz - r, mx - r, mz + r + 1, py + 1);
      // cabin on the platform, beside the trunk
      const hx0 = cx + w, hz0 = mz - 2, hw = 3, hd = 5;
      for (let y = py + 1; y <= py + 4; y++) for (let x = hx0; x <= hx0 + hw; x++) for (let z = hz0; z <= hz0 + hd; z++){ const ex = x === hx0 || x === hx0 + hw, ez = z === hz0 || z === hz0 + hd; if (!ex && !ez) continue; mcSetIfAir(x, y, z, ex && ez ? B.DLOG : B.PLANKS); }
      for (const z of [hz0 + 2, hz0 + 3]) mcSet(hx0 + hw, py + 2, z, B.WINLIT); mcSet(hx0 + 2, py + 2, hz0, B.WINLIT); mcSet(hx0 + 2, py + 2, hz0 + hd, B.WINLIT);
      for (let k = 0; k <= 3; k++) for (let z = hz0 - 1; z <= hz0 + hd + 1; z++){ mcSetIfAir(hx0 - 1 + k, py + 5 + k, z, B.DPLANKS); mcSetIfAir(hx0 + hw + 1 - k, py + 5 + k, z, B.DPLANKS); }
      lantern(mx + r + 0.5, py + 2.4, mz - r + 0.5, py + 3.2); lantern(mx - r + 0.5, py + 2.4, mz + r + 0.5, py + 3.2); box(mx + r + 0.5, py + 1.6, mz - r + 0.5, 0.14, 1.9, 0.14, "dplanks"); box(mx - r + 0.5, py + 1.6, mz + r + 0.5, 0.14, 1.9, 0.14, "dplanks");
      mcSet(hx0, py + 1, hz0 + 2, 0); mcSet(hx0, py + 2, hz0 + 2, 0);
      // spiral stairs round the trunk, one block up per step, up through a hole in the deck
      const ring = []; for (let x = cx - 1; x <= cx + w; x++) ring.push([x, cz + w]); for (let z = cz + w - 1; z >= cz - 1; z--) ring.push([cx + w, z]);
      for (let x = cx + w - 1; x >= cx - 1; x--) ring.push([x, cz - 1]); for (let z = cz; z <= cz + w - 1; z++) ring.push([cx - 1, z]);
      for (let i = 0; i < py; i++){ const [sx, sz] = ring[i % ring.length]; mcSet(sx, i, sz, B.DPLANKS); for (let y = i + 1; y <= i + 3; y++) mcSet(sx, y, sz, 0); }
      return [mx + 0.5, py + 1, mz + 0.5, r];
    }
  };
  const decks = [];
  for (const [x, z, h, hy] of [[38, -32, 32, 15], [64, -26, 30, 13], [56, -58, 34, 17], [86, -48, 31, 14], [36, -76, 33, 16], [72, -86, 35, 18], [96, -74, 30, 0], [52, -108, 34, 15], [90, -112, 30, 0], [100, -20, 28, 0]]){
    const d = giant(x, z, h, hy || 0); if (d) decks.push(d); }
  const bridge = (A, Bp) => { // rope bridge between two decks, sagging in the middle
    const dx = Bp[0] - A[0], dz = Bp[2] - A[2], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, a0 = A[3] + 0.3, b0 = Bp[3] + 0.3;
    const sx = A[0] + ux * a0, sz = A[2] + uz * a0, ex = Bp[0] - ux * b0, ez = Bp[2] - uz * b0, len = Math.hypot(ex - sx, ez - sz), n = Math.ceil(len / 0.5), yaw = Math.atan2(ux, uz);
    const yAt = t => A[1] + (Bp[1] - A[1]) * t - Math.sin(Math.PI * t) * Math.min(2.2, len * 0.08) - 0.04;
    let prev = null;
    for (let i = 0; i <= n; i++){ const t = i / n, x = sx + (ex - sx) * t, z = sz + (ez - sz) * t, y = yAt(t); box(x, y, z, 1.2, 0.07, 0.36, "planks", yaw); XC.push([x, y - 0.1, z, 0.45, 0.135, 0.45]);
      if (i % 3 === 0){ const pts = []; for (const sd of [-0.62, 0.62]){ const px = x + uz * sd, pz = z - ux * sd; box(px, y + 0.45, pz, 0.07, 0.9, 0.07, "dplanks", yaw); pts.push([px, y + 0.9, pz]); }
        if (prev) for (let s = 0; s < 2; s++){ const p = prev[s], q = pts[s], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], l = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
          box(m[0], m[1], m[2], 0.05, 0.05, l, "path", Math.atan2(q[0] - p[0], q[2] - p[2]), -Math.asin((q[1] - p[1]) / l)); }
        prev = pts; } }
    lantern((sx + ex) / 2 + uz * 0.62, yAt(0.5) + 0.62, (sz + ez) / 2 - ux * 0.62, null);
  };
  for (const [a, b] of [[0, 1], [0, 2], [1, 3], [2, 4], [2, 5], [4, 6], [5, 6]]) if (decks[a] && decks[b]) bridge(decks[a], decks[b]);
  for (let k = 0; k < 60; k++){ const x = ri(24, 108), z = ri(-150, -12); if (!isFree(x, z, 2)) continue; const t = chance(0.8);
    if (t){ const h = ri(5, 8); mcFill(x, 0, z, x, h, z, chance(0.2) ? B.BIRCH : B.LOG); for (let y = h - 2; y <= h + 2; y++){ const r = y > h ? 1.6 : 2.6; for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) if (Math.hypot(a, c) <= r && chance(0.92)) mcSetIfAir(x + a, y, z + c, chance(0.7) ? B.GLEAF : B.MLEAF); } reserve(x - 2, z - 2, x + 2, z + 2); }
    else { mcSetIfAir(x, 0, z, B.MOSSBRICK); mcSetIfAir(x + 1, 0, z, B.COBBLE); mcSetIfAir(x, 1, z, B.MOSS); } }
  for (let k = 0; k < 2600; k++){ const x = rnd(22, 110), z = rnd(-180, -8); if (mcGet(Math.floor(x), 0, Math.floor(z))) continue;
    plant(x, 0, z, chance(0.45) ? "fern" : chance(0.6) ? "tallgrass" : chance(0.5) ? "bush" : ["fwhite", "fyellow", "minimush"][ri(0, 2)], rnd(0.8, 1.4)); }
  for (let k = 0; k < 340; k++){ const x = ri(24, 108), z = ri(-150, -10); if (mcGet(x, -1, z) === B.GRASS && chance(0.6)) mcSet(x, -1, z, B.MOSS); }
  for (const [x, z] of [[46, -44], [70, -40], [48, -70], [80, -66], [60, -94], [42, -20], [86, -96]]) RAYS.push([x, z]);
  FF.push([66, 4, -70, 42, 4, 60, 220]);

  /* 6) greenhouse hall (south-east) */
  { const X0 = 16, X1 = 52, Z0 = 18, Z1 = 50, H = 14, ZC = 34;
    for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) mcSet(x, -1, z, x >= 32 && x <= 35 ? B.COBBLE : B.PLANKS);
    for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++){ const wall = x === X0 || x === X1 || z === Z0 || z === Z1; if (!wall) continue;
      mcSet(x, 0, z, B.BRICK);
      for (let y = 1; y <= H; y++){ const beam = (x === X0 || x === X1) ? (z - Z0) % 4 === 0 : (x - X0) % 4 === 0; mcSet(x, y, z, beam || y % 5 === 0 || y === H ? B.BLACK : B.GLASS); } }
    for (let z = Z0; z <= Z1; z++){ const ry = H + 1 + (16 - Math.abs(z - ZC)); for (let x = X0; x <= X1; x++){ mcSet(x, ry, z, (x - X0) % 4 === 0 || z === ZC ? B.BLACK : B.GLASS); if (x === X0 || x === X1) for (let y = H + 1; y < ry; y++) mcSet(x, y, z, (z - Z0) % 4 === 0 ? B.BLACK : B.GLASS); } }
    for (let x = 32; x <= 35; x++) for (let y = 0; y <= 5; y++) mcSet(x, y, Z0, B.AIR);
    for (const [tx, tz] of [[23, 30], [43, 41]]){ mcFill(tx, 0, tz, tx + 1, 11, tz + 1, B.LOG);
      for (let x = -6; x <= 7; x++) for (let z = -6; z <= 7; z++) for (let y = 9; y <= 16; y++){ const d = Math.hypot((x - 0.5) / 6, (y - 12.5) / 4, (z - 0.5) / 6); if (d < 1 - mcNoise(x * 0.5, z * 0.5 + y, 4) * 0.2) mcSetIfAir(tx + x, y, tz + z, chance(0.8) ? B.GLEAF : B.MLEAF); }
      for (let k = 0; k < 14; k++) plant(tx + rnd(-5, 6), rnd(6, 8.5), tz + rnd(-5, 6), "vine", rnd(1.4, 2.4)); }
    for (let z = 21; z <= 48; z++) for (let x = 45; x <= 51; x++) mcSet(x, 7, z, B.DPLANKS);
    rail(45, 21, 45, 49, 8); rail(45, 21, 52, 21, 8);
    for (let i = 0; i <= 7; i++) for (let x = 41; x <= 44; x++){ mcSet(x, i, 21 + i, B.DPLANKS); for (let y = 0; y < i; y++) mcSet(x, y, 21 + i, B.DPLANKS); }
    for (let z = 28; z <= 31; z++) for (let x = 41; x <= 44; x++) mcSet(x, 7, z, B.DPLANKS);
    mcFill(17, 0, 24, 17, 2, 28, B.SHELF); mcFill(17, 0, 38, 17, 2, 42, B.SHELF);
    box(21.5, 0.02, 34, 5, 0.04, 6, "rug"); box(20, 0.35, 32, 1.1, 0.7, 1.1, "wool"); box(20, 0.9, 31.6, 1.1, 0.8, 0.25, "wool"); box(20, 0.35, 36, 1.1, 0.7, 1.1, "wool"); box(20, 0.9, 36.4, 1.1, 0.8, 0.25, "wool");
    for (let x = 18; x <= 50; x++) for (const z of [19, 49]) if (chance(0.7)) plant(x + rnd(0, 1), 0, z + rnd(0, 1), chance(0.6) ? "fern" : ["fpurple", "fpink", "fwhite"][ri(0, 2)], rnd(0.9, 1.4));
    for (let k = 0; k < 140; k++){ const x = rnd(18, 44), z = rnd(20, 48); if (x > 31 && x < 37) continue; if (mcGet(Math.floor(x), 0, Math.floor(z))) continue; plant(x, 0, z, chance(0.6) ? "fern" : chance(0.5) ? "bush" : "tallgrass", rnd(0.8, 1.5)); }
    for (const [x, z] of [[26, 24], [40, 24], [26, 46], [38, 46], [33, 34], [48, 30]]){ const top = H + 1 + (16 - Math.abs(z - ZC)); lantern(x + 0.5, 6.2, z + 0.5, top); }
    reserve(X0 - 1, Z0 - 1, X1 + 1, Z1 + 1); }

  /* 7) the green tower (north-west) */
  { const X0 = -42, X1 = -31, Z0 = -46, Z1 = -35, TOP = 64;
    for (let x = -52; x <= -21; x++) for (let z = -56; z <= -25; z++) mcSet(x, -1, z, (x + z) % 7 === 0 ? B.BRICK : B.CURB);
    for (let y = 0; y <= TOP; y++){
      const fl = y % 8 === 0;
      for (let x = X0 - 1; x <= X1 + 1; x++) for (let z = Z0 - 1; z <= Z1 + 1; z++){
        const ox = x < X0 || x > X1, oz = z < Z0 || z > Z1; if (fl && y > 0){ mcSet(x, y, z, B.QUARTZ); continue; }
        if (ox || oz) continue;
        const ex = x === X0 || x === X1, ez = z === Z0 || z === Z1, corner = (x <= X0 + 1 || x >= X1 - 1) && (z <= Z0 + 1 || z >= Z1 - 1);
        if (corner && (ex || ez)) mcSet(x, y, z, B.QUARTZ); else if ((ex || ez) && y > 5) mcSet(x, y, z, (ex ? (z - Z0) % 3 === 0 : (x - X0) % 3 === 0) && y % 4 === 2 ? B.QUARTZ : B.GLASS);
        else if ((ex || ez) && y <= 5 && (ex ? (z - Z0) % 4 === 0 : (x - X0) % 4 === 0)) mcSet(x, y, z, B.QUARTZ); } }
    for (const [x, z] of [[X0, Z0], [X1, Z1]]){ mcFill(x, TOP + 1, z, x, TOP + 8, z, B.QUARTZ); box(x + 0.5, TOP + 11, z + 0.5, 0.12, 6, 0.12, "chain"); }
    for (let y = 1; y <= TOP + 2; y++){ for (let x = X0 - 2; x <= X1 + 2; x++) for (let z = Z0 - 2; z <= Z1 + 2; z++){
      const onRing = (x === X0 - 2 || x === X1 + 2 || z === Z0 - 2 || z === Z1 + 2) || ((x === X0 - 1 || x === X1 + 1 || z === Z0 - 1 || z === Z1 + 1) && y % 8 !== 0);
      if (!onRing) continue; const ang = Math.atan2(z - (Z0 + Z1) / 2, x - (X0 + X1) / 2), spiral = Math.sin(ang * 2 + y * 0.18), n = mcNoise(x * 0.35 + y * 0.2, z * 0.35 - y * 0.15, 11);
      const p = 0.02 + 0.4 * Math.max(0, spiral) + (n - 0.5) * 0.5 + (y % 8 === 1 ? 0.3 : 0) + ((x <= X0 || x >= X1) && (z <= Z0 || z >= Z1) ? 0.3 : 0) - (x === X0 - 2 || x === X1 + 2 || z === Z0 - 2 || z === Z1 + 2 ? 0.15 : 0);
      if (R() < p) mcSetIfAir(x, y, z, chance(0.6) ? B.GLEAF : chance(0.5) ? B.MLEAF : B.DLEAF); } }
    for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) if (chance(0.5)) mcSetIfAir(x, TOP + 1, z, chance(0.5) ? B.GLEAF : B.MLEAF);
    for (let k = 0; k < 24; k++) plant(rnd(X0 - 2, X1 + 3), ri(1, 8) * 8 - rnd(1, 3), chance(0.5) ? Z0 - 1.6 : Z1 + 2.6, "vine", rnd(1.5, 3));
    for (const [x, z] of [[-50, -54], [-23, -54], [-50, -27], [-23, -27]]){ const h = 4; mcFill(x, 0, z, x, h, z, B.LOG); for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) for (let y = h - 1; y <= h + 1; y++) if (Math.hypot(a, c, (y - h) * 1.3) <= 2.4) mcSetIfAir(x + a, y, z + c, B.GLEAF); }
    for (const [x, z] of [[-47, -40], [-26, -40], [-36, -51], [-36, -29]]) post(x + 0.5, z + 0.5, 2.6);
    // stairs inside the tower, one flight per storey, to the roof garden
    for (let k = 0; k < TOP / 8; k++){ const base = k * 8, up = k % 2 === 0, xs = up ? [X0 + 1, X0 + 2] : [X0 + 3, X0 + 4];
      for (let i = 0; i < 8; i++){ const z = up ? Z0 + 1 + i : Z0 + 9 - i; for (const x of xs){ mcSet(x, base + i, z, B.QUARTZ); for (let y = base + i + 1; y <= base + i + 3; y++) mcSet(x, y, z, 0); } }
      for (const x of xs) for (const z of up ? [Z0 + 9, Z0 + 10] : [Z0, Z0 + 1]) mcSet(x, base + 8, z, B.QUARTZ); }
    reserve(-53, -57, -20, -24); }

  /* 8) small pond in the old meadow */
  { const px = -50, pz = 38; for (let x = px - 9; x <= px + 9; x++) for (let z = pz - 7; z <= pz + 7; z++){ const d = Math.hypot((x - px) / 9, (z - pz) / 7); if (d < 0.8){ mcSet(x, -1, z, B.WATER); mcSet(x, -2, z, B.SAND); } else if (d < 1) mcSet(x, -1, z, B.SAND); }
    reserve(px - 10, pz - 8, px + 10, pz + 8); for (let k = 0; k < 8; k++) plant(px + rnd(-9, 9), 0, pz + rnd(-7, 7) * 1.05, "reed", rnd(1, 1.6)); }
  const SMOKE = [], MIST = [], CLOUDS = [], FALLS = [];
  // spruce: stacked tiers, optionally snow on every tier
  const spruce = (x, z, h, snow, big) => { const y0 = sy(x, z), w = big ? 2 : 1, R0 = big ? 4.2 : 2.6 + h * 0.06;
    mcFill(x, y0, z, x + w - 1, y0 + h - 1, z + w - 1, B.SPRUCE);
    const cx = x + (w - 1) / 2, cz = z + (w - 1) / 2, cells = [];
    for (let y = y0 + (big ? 4 : 2); y <= y0 + h; y++){ const t = (y - y0) / (h + 1), base = (1 - t) * R0 + 0.6, r = base * [1, 0.74, 0.48][(y - y0) % 3];
      for (let a = -Math.ceil(r); a <= Math.ceil(r) + w - 1; a++) for (let c = -Math.ceil(r); c <= Math.ceil(r) + w - 1; c++){ const d = Math.hypot(x + a - cx, z + c - cz); if (d <= r + 0.15 && mcGet(x + a, y, z + c) === 0){ mcSet(x + a, y, z + c, B.SPLEAF); cells.push([x + a, y, z + c]); } } }
    mcSetIfAir(x, y0 + h + 1, z, B.SPLEAF); cells.push([x, y0 + h + 1, z]);
    if (snow) for (const [a, y, c] of cells) if (!mcGet(a, y + 1, c)) mcSet(a, y, c, B.SNOWLEAF);
    reserve(x - 2, z - 2, x + w + 1, z + w + 1); };
  const snowCap = (x0, z0, x1, z1) => { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++){ for (let y = MW.Y0 + MW.NY - 1; y >= 0; y--){ const t = mcGet(x, y, z); if (!t) continue;
      if (t === B.DPLANKS || t === B.PLANKS || t === B.COBBLE || t === B.DLOG) box(x + 0.5, y + 1.09, z + 0.5, 1.02, 0.18, 1.02, "snow"); break; } } };
  const house = (cx, cz, w, d, opt) => { // cabin on terrain: stone base, log corners, gable roof along x, lit windows, chimney with smoke
    const y0 = sy(cx, cz), x0 = cx - (w >> 1), x1 = x0 + w - 1, z0 = cz - (d >> 1), z1 = z0 + d - 1, H = opt.H || 4, face = opt.face || 1;
    for (let x = x0 - 1; x <= x1 + 1; x++) for (let z = z0 - 1; z <= z1 + 1; z++){ for (let y = sy(x, z); y < y0; y++) mcSet(x, y, z, B.COBBLE); for (let y = y0; y < y0 + H + 12; y++) if (x >= x0 && x <= x1 && z >= z0 && z <= z1) mcSet(x, y, z, 0); }
    mcFill(x0, y0 - 1, z0, x1, y0 - 1, z1, B.PLANKS);
    for (let y = y0; y < y0 + H; y++) for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++){ const ex = x === x0 || x === x1, ez = z === z0 || z === z1; if (!ex && !ez) continue;
      mcSet(x, y, z, ex && ez ? B.DLOG : y === y0 ? B.COBBLE : opt.wall || B.PLANKS); }
    const dz = face > 0 ? z1 : z0; mcSet(cx, y0, dz, 0); mcSet(cx, y0 + 1, dz, 0);
    for (let x = x0 + 1; x < x1; x++) if (Math.abs(x - cx) > 1 && (x - x0) % 2 === 0){ mcSet(x, y0 + 1, dz, B.WINLIT); if (H > 5) mcSet(x, y0 + 4, dz, B.WINLIT); }
    for (let z = z0 + 2; z < z1 - 1; z += 3){ mcSet(x0, y0 + 1, z, B.WINLIT); mcSet(x1, y0 + 1, z, B.WINLIT); }
    const half = (d >> 1) + 1;
    for (let k = 0; k <= half; k++){ const y = y0 + H + k; for (let x = x0 - 1; x <= x1 + 1; x++){ mcSetIfAir(x, y, z0 - 1 + k, B.DPLANKS); mcSetIfAir(x, y, z1 + 1 - k, B.DPLANKS); }
      for (let z = z0 + k; z <= z1 - k; z++){ mcSetIfAir(x0, y, z, opt.wall || B.PLANKS); mcSetIfAir(x1, y, z, opt.wall || B.PLANKS); } }
    const chx = x1 - 2, chz = z0 + 1; mcFill(chx, y0 + H, chz, chx, y0 + H + half + 2, chz, B.COBBLE); SMOKE.push([chx + 0.5, y0 + H + half + 3.2, chz + 0.5]);
    lantern(cx + 1.6, y0 + 2.5, dz + 0.5 + face * 0.72, null); box(cx + 1.6, y0 + 2.9, dz + 0.5 + face * 0.45, 0.1, 0.1, 0.6, "dplanks");
    if (opt.porch){ for (let x = x0; x <= x1; x++) for (let k = 1; k <= 3; k++) mcSet(x, y0 - 1, dz + face * k, B.DPLANKS); rail(x0, dz + face * 3.5 + 0.5, x1 + 1, dz + face * 3.5 + 0.5, y0); }
    if (opt.snow) snowCap(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
    reserve(x0 - 2, z0 - 2, x1 + 2, z1 + 2); return { y0, dz }; };

  const isGr = t => t === B.GRASS || t === B.GRASS2;
  /* 9) alpine lake with a chalet, flower meadows and spruces (north) */
  { for (let x = LAKE.x - LAKE.rx - 2; x <= LAKE.x + LAKE.rx + 2; x++) for (let z = LAKE.z - LAKE.rz - 2; z <= LAKE.z + LAKE.rz + 2; z++){ const d = lakeD(x, z);
      if (d < 1){ const dep = d < 0.6 ? 3 : d < 0.85 ? 2 : 1; for (let y = -dep; y <= -1; y++) mcSet(x, y, z, B.WATER); mcSet(x, -dep - 1, z, d < 0.7 ? B.GRAVEL : B.SAND); for (let y = 0; y < 6; y++) mcSet(x, y, z, 0); }
      else if (d < 1.08) mcSet(x, -1, z, chance(0.5) ? B.SAND : B.GRAVEL); }
    reserve(LAKE.x - LAKE.rx, LAKE.z - LAKE.rz, LAKE.x + LAKE.rx, LAKE.z + LAKE.rz);
    for (let z = -207; z >= -226; z--){ for (let x = -1; x <= 1; x++) mcSet(x, 0, z, B.PLANKS); if (z % 4 === 0) for (const x of [-1, 1]) mcFill(x, -3, z, x, -1, z, B.LOG); }
    rail(-1, -207, -1, -226, 1); rail(2, -207, 2, -226, 1); post(-0.5, -226.5, 2.2, 1); post(2.5, -226.5, 2.2, 1);
    for (let z = -207; z >= -213; z--) for (let x = -2; x <= 2; x++) if (lakeD(x, z) >= 1) mcSet(x, -1, z, B.GRAVEL);
    for (let k = 0; k < 4200; k++){ const a = rnd(0, Math.PI * 2), dd = rnd(1.02, 1.75), x = LAKE.x + Math.cos(a) * LAKE.rx * dd, z = LAKE.z + Math.sin(a) * LAKE.rz * dd;
      if (Math.abs(x) < 4 && z > -212) continue; const ix = Math.floor(x), iz = Math.floor(z); if (mcGet(ix, sy(ix, iz), iz)) continue;
      plant(x, sy(ix, iz), z, dd < 1.12 ? (chance(0.7) ? "reed" : "tallgrass") : chance(0.7) ? ["fred", "fpink", "fwhite", "fyellow", "fblue", "fpurple", "fwhite"][ri(0, 6)] : "tallgrass", rnd(0.8, 1.35)); }
    const ch = house(14, -284, 15, 9, { face: 1, H: 7, porch: true, wall: B.DLOG });
    for (let x = 7; x <= 21; x += 2) plant(x + rnd(0, 1), ch.y0, ch.dz + 4.6, ["fred", "fpink", "fwhite"][ri(0, 2)], 1);
    for (let k = 0; k < 260; k++){ const a = rnd(0, Math.PI * 2), dd = rnd(1.75, 3.6), x = Math.round(LAKE.x + Math.cos(a) * LAKE.rx * dd), z = Math.round(LAKE.z + Math.sin(a) * LAKE.rz * dd);
      if (z > -206 || inSnow(x, z) || x > 58 || !isFree(x, z, 1) || !flatAt(x, z)) continue; spruce(x, z, ri(12, 24), false, chance(0.25)); }
    FF.push([0, 1.5, -250, 40, 1.2, 26, 120]); }

  /* 10) snowy spruce wood with a warm cabin and a frozen pond (north-west) */
  { const c = house(-112, -236, 9, 7, { face: 1, H: 4, snow: true });
    for (let z = c.dz + 1; z < -186; z++){ const x = Math.round(-112 + Math.sin(z * 0.08) * 3); for (let k = -1; k <= 1; k++) mcSet(x + k, sy(x + k, z) - 1, z, B.SNOW); if (z % 2 === 0) plant(x + 0.5 + rnd(-0.4, 0.4), sy(x, z), z + 0.5, "steps", 0.9, true); }
    const px = -88, pz = -272; for (let x = px - 10; x <= px + 10; x++) for (let z = pz - 8; z <= pz + 8; z++){ const d = Math.hypot((x - px) / 10, (z - pz) / 8); if (d < 1){ const h = sy(x, z); for (let y = h; y < h + 6; y++) mcSet(x, y, z, 0); mcSet(x, h - 1, z, B.ICE); } }
    reserve(px - 10, pz - 8, px + 10, pz + 8);
    lantern(-109.5, sy(-110, -229) + 1.6, -228.5, null); box(-109.5, sy(-110, -229) + 0.6, -228.5, 0.14, 1.2, 0.14, "dplanks");
    for (let k = 0; k < 300; k++){ const x = ri(-172, -64), z = ri(-308, -188); if (!isFree(x, z, 2) || !flatAt(x, z)) continue; spruce(x, z, ri(10, 22), true, chance(0.2)); }
    for (let k = 0; k < 700; k++){ const x = rnd(-172, -62), z = rnd(-308, -186), ix = Math.floor(x), iz = Math.floor(z); if (mcGet(ix, sy(ix, iz), iz) || !isFree(ix, iz)) continue; plant(x, sy(ix, iz), z, chance(0.5) ? "deadbush" : "tallgrass", rnd(0.5, 0.9)); }
    MC.snowZone = [-176, -312, -60, -184]; }

  /* 11) mountain valley: river, waterfall, spruce slopes, low clouds (north-east) */
  { const riverW = z => valleyX(z);
    for (let z = -311; z <= -150; z++){ const xc = riverW(z), w = z < -283 ? 2 : 3;
      for (let x = Math.floor(xc - w); x <= Math.ceil(xc + w); x++){ const h = z > -176 ? 0 : sy(x, z); const top = z < -283 ? Math.max(h, 34) : h;
        if (z <= -283) { for (let y = top - 1; y < top + 8; y++) mcSet(x, y, z, 0); mcSet(x, top - 2, z, B.WATER); mcSet(x, top - 3, z, B.GRAVEL); }
        else { for (let y = h - 1; y < h + 8; y++) mcSet(x, y, z, 0); mcSet(x, h - 2, z, B.WATER); mcSet(x, h - 3, z, B.GRAVEL); }
        if (chance(0.15)) plant(x + rnd(0, 1), z <= -283 ? top - 1 : h - 1, z + rnd(0, 1), "reed", rnd(0.8, 1.2)); }
      reserve(Math.floor(xc - w - 1), z, Math.ceil(xc + w + 1), z); }
    // pool under the falls
    const fx = Math.round(riverW(-283)), fz = -280, fy = sy(fx, fz);
    for (let x = fx - 7; x <= fx + 7; x++) for (let z = fz - 2; z <= fz + 9; z++){ const d = Math.hypot((x - fx) / 7, (z - fz - 3) / 6.5); if (d < 1){ const h = sy(x, z); for (let y = h - 2; y < h + 10; y++) mcSet(x, y, z, 0); mcSet(x, h - 2, z, B.WATER); mcSet(x, h - 3, z, B.GRAVEL); } }
    FALLS.push([fx + 0.5, 32.6, -281.85, 5.4, 32.6 - (fy - 1.6)]);
    { // stone steps cut into the west wall, from the valley floor to the plateau above the falls
      const x0 = Math.round(valleyX(-256)) - 13; let top = Math.min(sy(x0, -256), sy(x0 + 1, -256)) + 1;
      for (let z = -256; z >= -306; z--){ const ground = Math.max(sy(x0 - 1, z), sy(x0, z), sy(x0 + 1, z));
        if (top >= ground + 1 && z < -284) break;
        for (const x of [x0 - 1, x0, x0 + 1]){ for (let y = Math.min(sy(x, z), top - 1); y < top; y++) mcSet(x, y, z, B.COBBLE); for (let y = top; y < top + 4; y++) mcSet(x, y, z, 0); }
        if ((z & 3) === 0) lantern(x0 - 1.3, top + 1.2, z + 0.5, null);
        top = Math.min(top + 1, 40); }
      reserve(x0 - 3, -308, x0 + 3, -254);
    }
    { const ex = Math.round(riverW(-150)), ez = -145; for (let x = ex - 7; x <= ex + 7; x++) for (let z = ez - 6; z <= ez + 6; z++){ const d = Math.hypot((x - ex) / 7, (z - ez) / 6); if (d < 1){ const h = sy(x, z); for (let y = -1; y < h + 6; y++) mcSet(x, y, z, 0); mcSet(x, -2, z, B.WATER); mcSet(x, -3, z, B.SAND); } else if (d < 1.15 && !sy(x, z)) mcSet(x, -1, z, B.SAND); } reserve(ex - 8, ez - 7, ex + 8, ez + 7); }
    for (let k = 0; k < 10; k++) MIST.push([fx + rnd(-4, 4), fy + rnd(0, 2), fz + rnd(0, 6)]);
    // a little plank bridge over the river
    { const bz = -226, xc = Math.round(riverW(bz)), h = sy(xc - 5, bz); for (let x = xc - 5; x <= xc + 5; x++){ mcSet(x, h, bz, B.PLANKS); mcSet(x, h, bz + 1, B.PLANKS); } rail(xc - 5, bz, xc + 6, bz, h + 1); rail(xc - 5, bz + 2, xc + 6, bz + 2, h + 1); }
    for (let k = 0; k < 900; k++){ const x = ri(62, 172), z = ri(-308, -172); if (!isFree(x, z, 2) || !flatAt(x, z)) continue; const h = sy(x, z); if (h > 50 || !isGr(mcGet(x, h - 1, z))) continue; spruce(x, z, ri(9, 18), h > 40, chance(0.12)); }
    for (let k = 0; k < 2200; k++){ const x = rnd(62, 174), z = rnd(-310, -150), ix = Math.floor(x), iz = Math.floor(z), h = sy(ix, iz); if (!isGr(mcGet(ix, h - 1, iz)) || mcGet(ix, h, iz) || !isFree(ix, iz)) continue;
      plant(x, h, z, chance(0.6) ? "tallgrass" : chance(0.5) ? "fern" : ["fwhite", "fyellow", "fpurple"][ri(0, 2)], rnd(0.7, 1.2)); }
    for (const [x, y, z, s] of [[96, 58, -250, 60], [150, 64, -230, 70], [122, 52, -300, 80], [88, 46, -200, 50], [160, 70, -280, 60], [122, 70, -330, 90]]) CLOUDS.push([x, y, z, s]);
    FF.push([122, 2, -230, 14, 3, 40, 60]); }

  const oak = (x, z, kind) => { const y0 = sy(x, z), h = ri(4, 7), lg = kind === 1 ? B.BIRCH : B.LOG, lf = kind === 1 ? B.MLEAF : kind === 2 ? B.DLEAF : B.GLEAF;
    mcFill(x, y0, z, x, y0 + h, z, lg); for (let y = h - 2; y <= h + 1; y++){ const r = y > h ? 1.5 : 2.5; for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) if (Math.hypot(a, c) <= r && !(Math.abs(a) === 3 && chance(0.5))) mcSetIfAir(x + a, y0 + y, z + c, lf); } reserve(x - 2, z - 2, x + 2, z + 2); };
  /* ===== JANUBIY KENGAYISH (rasmlar asosida): 13) fonarli kuzgi xiyobon, 14) gulli kamar yo'lagi va bog' maydoni,
     15) lola dalasi (sharq), 16) kuzgi tog' vodiysi (g'arb) ===== */
  const LEAVES = [];   // [cx, cz, rx, rz, soni, rang] — tushayotgan barglar
  const autumnTree = (tx, tz, o) => { o = o || {}; const y0 = o.y0 ?? sy(tx, tz), big = !!o.big, w = big ? 2 : 1, th = o.th || (big ? ri(6, 8) : ri(4, 6)),
      rx = o.r || (big ? rnd(4.6, 5.8) : rnd(2.8, 3.8)), ry = rx * 0.72, cy = y0 + th + ry * 0.55, pal = o.pal || [B.OLEAF, B.ALEAF, B.RLEAF], wts = o.w || [0.5, 0.3, 0.2];
    const leaf = (x, y, z) => { const n = mcNoise(x * 0.35, z * 0.35 + y * 0.2, tx); let acc = 0, t = pal[0]; for (let i = 0; i < pal.length; i++){ acc += wts[i]; if (n < acc){ t = pal[i]; break; } } return t; };
    mcFill(tx, y0, tz, tx + w - 1, y0 + th, tz + w - 1, o.log || B.DLOG);
    const blobs = [[0, 0, 0, 1]]; for (let k = 0; k < (big ? 5 : 3); k++) blobs.push([rnd(-rx, rx) * 0.6, rnd(-0.3, 0.6) * ry, rnd(-rx, rx) * 0.6, rnd(0.55, 0.8)]);
    for (const [bx, by, bz, sc] of blobs){ const R1 = rx * sc, R2 = ry * sc, X = tx + (w - 1) / 2 + bx, Y = cy + by, Z = tz + (w - 1) / 2 + bz;
      for (let x = Math.floor(X - R1); x <= Math.ceil(X + R1); x++) for (let y = Math.floor(Y - R2); y <= Math.ceil(Y + R2); y++) for (let z = Math.floor(Z - R1); z <= Math.ceil(Z + R1); z++){
        const d = ((x - X) / R1) ** 2 + ((y - Y) / R2) ** 2 + ((z - Z) / R1) ** 2; if (d <= 1 && !(d > 0.75 && chance(0.35))) mcSetIfAir(x, y, z, leaf(x, y, z)); } }
    for (let k = 0; k < (big ? 4 : 2); k++){ const a = rnd(0, 6.28); for (let i = 1; i <= Math.round(rx * 0.6); i++) mcSetIfAir(Math.round(tx + Math.cos(a) * i), y0 + th - 1 + Math.floor(i / 2), Math.round(tz + Math.sin(a) * i), o.log || B.DLOG); }
    reserve(tx - 2, tz - 2, tx + w + 1, tz + w + 1); return { top: cy + ry, bottom: Math.floor(cy - ry * 0.7) }; };

  /* 13) fonarli kuzgi xiyobon: maydondan janubga, toshli yo'l, to'q sariq daraxtlar va osilgan fonarlar */
  { for (let z = 10; z < 74; z++) for (let x = -1; x <= 1; x++) if (mcGet(x, -1, z) === B.GRASS || mcGet(x, -1, z) === B.GRASS2) mcSet(x, -1, z, chance(0.25) ? B.GRAVEL : B.PATH);
    for (let z = 74; z <= 181; z++){ const cx = avX(z);
      for (let x = cx - 4; x <= cx + 4; x++){ const ax = Math.abs(x - cx); mcSet(x, -1, z, ax === 4 ? (chance(0.5) ? B.MOSS : B.GRASS2) : ax === 3 ? (chance(0.5) ? B.GRAVEL : B.COBBLE) : chance(0.12) ? B.GRAVEL : chance(0.1) ? B.MOSSBRICK : B.COBBLE); for (let y = 0; y < 9; y++) mcSet(x, y, z, 0); }
      for (let x = cx - 14; x <= cx + 14; x++){ const ax = Math.abs(x - cx); if (ax < 5 || mcGet(x, 0, z)) continue; if (chance(ax < 7 ? 0.5 : 0.22)) plant(x + rnd(0, 1), 0, z + rnd(0, 1), ax < 7 ? ["fred", "forange", "fpink", "fyellow", "fred", "tallgrass"][ri(0, 5)] : chance(0.5) ? "fallen" : "tallgrass", rnd(0.7, 1.15), false); }
      for (let k = 0; k < 2; k++) if (chance(0.4)) plant(cx + rnd(-3.5, 3.5), 0, z + rnd(0, 1), chance(0.6) ? "fallen" : "fallred", rnd(0.7, 1.1), true); }
    reserve(-22, 74, 22, 182);
    for (let z = 78; z <= 178; z += 7){ const cx = avX(z);
      for (const sd of [-1, 1]){ const t = autumnTree(cx + sd * (7 + ri(0, 1)) - (sd < 0 ? 1 : 0), z + ri(-1, 1), { big: true, y0: 0, pal: [B.OLEAF, B.ALEAF, B.RLEAF], w: [0.55, 0.3, 0.15] });
        for (let k = 0; k < 3; k++){ const lx = cx + sd * rnd(2.6, 5.5) + 0.5, lz = z + rnd(-2.5, 2.5) + 0.5; if (mcGet(Math.floor(lx), t.bottom, Math.floor(lz))) lantern(lx, t.bottom - rnd(1.2, 2.6), lz, t.bottom); } }
      // ikki fonarli ustun (o'rtada, daraxtlar oralig'ida)
      for (const sd of [-1, 1]){ const px = cx + sd * 5 + 0.5, pz = z + 3.5 + 0.5; box(px, 2.0, pz, 0.24, 4.0, 0.24, "black"); box(px - sd * 0.55, 3.85, pz, 1.1, 0.12, 0.12, "black"); lantern(px - sd * 1.0, 3.2, pz, 3.8); lantern(px, 4.35, pz); }
      // past tosh chiroqlar yo'l chetida
      if ((z / 7) % 2 === 0) for (const sd of [-1, 1]){ const x = cx + sd * 4; mcSet(x, 0, z + 5, B.COBBLE); lantern(x + 0.5, 1.22, z + 5.5); } }
    FF.push([0, 2.5, 128, 10, 2.5, 54, 160]); LEAVES.push([0, 128, 12, 54, 700, "#f08a32"]); }

  /* 14) gulli kamar yo'lagi: shaxmat yo'l, qizg'ish yog'och kamarlar, osilib turgan chirmovuq va mitti chiroqlar */
  { const cx = avoX, Z0 = 183, Z1 = 238;
    for (let z = Z0; z <= Z1; z++) for (let x = cx - 9; x <= cx + 9; x++){ const ax = Math.abs(x - cx); for (let y = 0; y < 10; y++) mcSet(x, y, z, 0);
      mcSet(x, -1, z, ax <= 2 ? (((Math.floor((x - cx + 2) / 2) + Math.floor(z / 2)) & 1) ? B.CREAM : B.TERRA) : ax === 3 ? B.TERRA : B.GRASS2);
      if (ax >= 4 && ax <= 7){ if ((z + ax) % 5 === 0 && ax === 5){ mcSet(x, 0, z, B.PLANKS); plant(x + 0.5, 1, z + 0.5, ["lily", "fred", "fpurple", "fwhite"][ri(0, 3)], rnd(0.9, 1.2)); }
        else if (chance(0.85)) plant(x + rnd(0, 1), 0, z + rnd(0, 1), ["fern", "fern", "tallgrass", "lily", "fred", "fpurple", "fwhite", "fpink", "bush"][ri(0, 8)], rnd(0.8, 1.5)); } }
    for (let z = Z0 + 1; z <= Z1 - 1; z += 4){
      const arch = [[-4, 0], [-4, 1], [-4, 2], [-4, 3], [-4, 4], [-4, 5], [-3, 6], [-2, 7], [-1, 7], [0, 7], [1, 7], [2, 7], [3, 6], [4, 0], [4, 1], [4, 2], [4, 3], [4, 4], [4, 5]];
      for (const [dx, y] of arch) mcSet(cx + dx, y, z, B.RPLANK);
      for (const dx of [-3, 3]) mcSet(cx + dx, 5, z, B.RPLANK);
      for (let dx = -4; dx <= 4; dx++) if (chance(0.55)) mcSetIfAir(cx + dx, 8, z, chance(0.5) ? B.GLEAF : B.MLEAF);
      // osilgan chirmovuq va mitti chiroqlar
      for (let k = 0; k < 7; k++){ const dx = rnd(-3.6, 3.6), topY = Math.abs(dx) > 2.6 ? 5.6 : 6.9, len = rnd(0.9, 2.4); plant(cx + 0.5 + dx, topY - len, z + 0.5 + rnd(-0.35, 0.35), "vine", len);
        for (let y = topY - 0.25; y > topY - len; y -= 0.55) box(cx + 0.5 + dx + rnd(-0.12, 0.12), y, z + 0.5 + rnd(-0.3, 0.3), 0.1, 0.1, 0.1, "fairy", 0, 0, true); }
      for (const [dx, y] of arch) if (chance(0.7)) box(cx + 0.5 + dx, y + 0.5, z + 0.5 + (chance(0.5) ? 0.55 : -0.55), 0.11, 0.11, 0.11, "fairy", 0, 0, true);
      if (((z - Z0) / 4) % 2 === 0) LAN.push([cx + 0.5, 6.4, z + 0.5]);
      if (((z - Z0) / 4) % 3 === 1) for (const sd of [-1, 1]) lantern(cx + sd * 2.6 + 0.5, 0.25, z + 2.5); }
    for (let z = Z0; z <= Z1; z += 9) for (const sd of [-1, 1]) oak(cx + sd * ri(10, 12), z + ri(0, 4), 2);
    reserve(cx - 9, Z0, cx + 9, Z1);
    // bog' maydoni: yo'lak oxirida doira, o'rtada qizil daraxt, atrofida skameykalar va fonarlar
    const PZ = 249; for (let x = cx - 12; x <= cx + 12; x++) for (let z = PZ - 12; z <= PZ + 12; z++){ const r = Math.hypot(x - cx, z - PZ); if (r > 11.5) continue; for (let y = 0; y < 12; y++) mcSet(x, y, z, 0);
      mcSet(x, -1, z, r < 3.2 ? B.GRASS2 : r < 3.9 ? B.TERRA : r > 10.6 ? B.TERRA : ((Math.floor(x / 2) + Math.floor(z / 2)) & 1) ? B.CREAM : B.TERRA);
      if (r < 3 && chance(0.6)) plant(x + rnd(0, 1), 0, z + rnd(0, 1), ["fred", "lily", "forange", "fpink"][ri(0, 3)], rnd(0.8, 1.1)); }
    autumnTree(cx, PZ, { big: true, y0: 0, pal: [B.RLEAF, B.OLEAF, B.ALEAF], w: [0.55, 0.3, 0.15], th: 6 });
    for (let k = 0; k < 6; k++){ const a = k / 6 * Math.PI * 2 + 0.5, bx = cx + 0.5 + Math.cos(a) * 8, bz = PZ + 0.5 + Math.sin(a) * 8;
      box(bx, 0.45, bz, 2.2, 0.12, 0.6, "dplanks", -a + Math.PI / 2); post(cx + 0.5 + Math.cos(a + 0.52) * 9.6, PZ + 0.5 + Math.sin(a + 0.52) * 9.6, 2.4); }
    reserve(cx - 12, PZ - 12, cx + 12, PZ + 12);
    FF.push([cx, 2, (Z0 + Z1) / 2, 4, 2.2, 28, 140], [cx, 2, PZ, 10, 2, 10, 60]); LEAVES.push([cx, PZ, 10, 10, 160, "#d8432a"]); }

  /* 15) lola dalasi (sharq): yumshoq tepaliklar bo'ylab egri qatorlarda sariq, to'q sariq va qizil lolalar */
  { const TPAL = ["tyellow", "tyellow", "torange", "tyellow", "tpeach", "tyellow", "tred", "torange"];
    for (let x = 26; x <= 152; x++) for (let z = 82; z <= 318; z++){ const h = sy(x, z); if (!isGr(mcGet(x, h - 1, z)) || mcGet(x, h, z) || !flatAt(x, z) || !isFree(x, z)) continue;
      const u = (z + Math.sin(x * 0.045) * 14 + mcFbm(x * 0.02, z * 0.02, 71) * 22) / 4.2, band = Math.floor(u), f = u - band;
      if (f < 0.16){ if (chance(0.5)) plant(x + rnd(0, 1), h, z + rnd(0, 1), "tallgrass", rnd(0.5, 0.8)); continue; }
      const tl = TPAL[((band % TPAL.length) + TPAL.length) % TPAL.length], n = chance(0.35) ? 2 : 1;
      for (let k = 0; k < n; k++) plant(x + rnd(0, 1), h, z + rnd(0, 1), chance(0.08) ? TPAL[ri(0, TPAL.length - 1)] : tl, rnd(0.8, 1.05)); }
    // dala orasidan o'tuvchi so'qmoq va kichik ferma uyi
    { let x = 14; for (let z = 140; x < 150; x++){ z += Math.round(Math.sin(x * 0.07) * 0.8); for (let k = -1; k <= 1; k++){ const h = sy(x, z + k); mcSet(x, h - 1, z + k, chance(0.2) ? B.GRAVEL : B.PATH); } } }
    house(112, 210, 9, 7, { face: -1, H: 4, porch: true });
    for (let k = 0; k < 14; k++){ const x = ri(34, 150), z = ri(90, 310); if (isFree(x, z, 3) && flatAt(x, z) && sy(x, z) > 3) oak(x, z, chance(0.3) ? 1 : 0); }
    for (const [x, z] of [[70, 120], [110, 170], [60, 240], [130, 280]]) RAYS.push([x, z]);
    for (let k = 0; k < 14; k++) MIST.push([rnd(40, 150), sy(90, 300) + rnd(1, 3), rnd(290, 335)]);
    FF.push([90, 2, 200, 60, 2, 110, 80]); }

  /* 16) kuzgi tog' vodiysi (g'arb): qizil, to'q sariq va sariq daraxtlar bilan qoplangan tepaliklar, vodiyda tuman, archalar orasida */
  { for (let k = 0; k < 2600; k++){ const x = ri(-172, -26), z = ri(80, 342); if (!isFree(x, z, 1)) continue; const h = sy(x, z);
      if (h > 47 || !isGr(mcGet(x, h - 1, z))) continue; const sl = Math.max(Math.abs(sy(x + 1, z) - h), Math.abs(sy(x - 1, z) - h), Math.abs(sy(x, z + 1) - h), Math.abs(sy(x, z - 1) - h)); if (sl > 2) continue;
      if (chance(0.16)) spruce(x, z, ri(8, 15), false, false);
      else autumnTree(x, z, { big: chance(0.25), pal: [B.RLEAF, B.OLEAF, B.ALEAF], w: chance(0.5) ? [0.6, 0.3, 0.1] : [0.25, 0.45, 0.3] }); }
    for (let k = 0; k < 9000; k++){ const x = rnd(-174, -24), z = rnd(78, 344), ix = Math.floor(x), iz = Math.floor(z), h = sy(ix, iz); if (!isGr(mcGet(ix, h - 1, iz)) || mcGet(ix, h, iz) || !isFree(ix, iz)) continue;
      plant(x, h, z, chance(0.45) ? "fallred" : chance(0.6) ? "tallgrass" : ["fern", "forange", "fred", "bush"][ri(0, 3)], rnd(0.7, 1.2), false); }
    // vodiy tubi bo'ylab tuman va past bulutlar
    for (let z = 90; z <= 340; z += 9){ const x = autX(z); MIST.push([x + rnd(-6, 6), sy(Math.round(x), z) + rnd(0.5, 2.5), z]); if (z % 27 === 0) CLOUDS.push([x + rnd(-10, 10), sy(Math.round(x), z) + rnd(10, 18), z, rnd(30, 50)]); }
    // xiyobondan vodiyga tushadigan so'qmoq va ko'rinish maydonchasi
    { let z = 150; for (let x = -18; x > autX(150) + 8; x--){ z += Math.round(Math.sin(x * 0.09) * 0.7); for (let k = -1; k <= 1; k++){ const h = sy(x, z + k); mcSet(x, h - 1, z + k, chance(0.3) ? B.GRAVEL : B.PATH); for (let y = h; y < h + 4; y++) if (T && mcGet(x, y, z + k) !== B.DLOG) mcSet(x, y, z + k, 0); } if (x % 9 === 0) post(x + 0.5, z + 2.5, 2.2, sy(x, z + 2)); } }
    { const vx = -60, vz = 210, h = Math.max(...[-2, 0, 2].map(d => sy(vx + d, vz + d))); for (let x = vx - 3; x <= vx + 3; x++) for (let z = vz - 3; z <= vz + 3; z++){ for (let y = sy(x, z); y < h; y++) mcSet(x, y, z, B.COBBLE); mcSet(x, h, z, B.DPLANKS); for (let y = h + 1; y < h + 6; y++) mcSet(x, y, z, 0); }
      rail(vx - 3, vz - 3, vx + 4, vz - 3, h + 1); rail(vx - 3, vz + 4, vx + 4, vz + 4, h + 1); rail(vx - 3, vz - 3, vx - 3, vz + 4, h + 1); post(vx + 3.5, vz + 3.5, 2, h + 1); reserve(vx - 4, vz - 4, vx + 4, vz + 4); }
    LEAVES.push([autX(200), 210, 60, 125, 1800, "#d8432a"], [autX(200), 210, 60, 125, 900, "#f08a32"]);
    FF.push([-98, 3, 210, 30, 3, 120, 120]); }

  /* 12) everything else: oaks, birches, spruces and flowers following the ground */
  for (let k = 0; k < 2600; k++){ const x = ri(MW.X0 + 3, XE - 3), z = ri(MW.Z0 + 3, ZE - 3); if (z > SZ + 2 || inSnow(x, z) || inValley(x, z) || lakeD(x, z) < 3.7 || !isFree(x, z, 2) || !flatAt(x, z)) continue;
    const h = sy(x, z); if (h > 40 || !isGr(mcGet(x, h - 1, z))) continue;
    const inner = x >= IN.x0 && x <= IN.x1 && z >= IN.z0 && z <= IN.z1;
    if (inner){ const zone = x < -50 && z < -60 ? 2 : x < 0 && z > 8 ? 1 : 0; if (chance(x < -50 && z < -60 ? 0.7 : 0.16)) oak(x, z, zone); }
    else if (x < IN.x0){ if (chance(0.35)) chance(0.5) ? spruce(x, z, ri(10, 18), false, false) : oak(x, z, 2); }
    else if (chance(0.2)) chance(0.3) ? spruce(x, z, ri(9, 15), false, false) : oak(x, z, chance(0.4) ? 1 : 0); }
  for (let k = 0; k < 900; k++){ const x = ri(MW.X0 + 1, XE - 1), z = ri(MW.Z0 + 1, ZE - 1), edge = Math.min(x - MW.X0, XE - x, z - MW.Z0, ZE - z); if (edge >= 20 || !isFree(x, z, 1)) continue;
    const h = sy(x, z), t = mcGet(x, h - 1, z); if (!isGr(t) && t !== B.SNOW) continue; if (Math.max(Math.abs(sy(x + 1, z) - h), Math.abs(sy(x - 1, z) - h), Math.abs(sy(x, z + 1) - h), Math.abs(sy(x, z - 1) - h)) > 2) continue;
    spruce(x, z, ri(9, 16), t === B.SNOW, false); }
  for (let k = 0; k < 16000; k++){ const x = rnd(MW.X0, XE), z = rnd(MW.Z0, ZE), ix = Math.floor(x), iz = Math.floor(z), h = sy(ix, iz);
    if (iz > SZ + 2 || inSnow(ix, iz) || inValley(ix, iz) || lakeD(ix, iz) < 1.8) continue;
    if (!isGr(mcGet(ix, h - 1, iz)) || mcGet(ix, h, iz) || !isFree(ix, iz)) continue;
    plant(x, h, z, chance(0.62) ? "tallgrass" : ["fyellow", "fwhite", "fpurple", "fred", "fblue", "fpink", "bush"][ri(0, 6)], rnd(0.7, 1.2)); }

  return { P, BX, EB, LAN, RAYS, FF, SMOKE, MIST, CLOUDS, FALLS, XC, LEAVES };
}

