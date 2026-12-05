/* ================= 🧱 Real teksturalar (Poly Haven, CC0): yangi yer qoplamalari, qiyaliklarga avtomatik tosh,
   g'isht/tosh devorlar; 🏔 yer shablonlari va chiziq bilan tog' tizmasi / dara / yo'l chizish ================= */
// --- yangi yer qoplamalari (setGround ular uchun nature/ground/<id>.jpg ni yuklaydi) ---
{ const NEW_G = { maysazor: ["Maysazor", 20], siyrak: ["Siyrak o't", 20], egat: ["Ekin egati", 14], toshyer: ["Toshli yer", 20], shagal: ["Shag'al", 22], qoratosh: ["Qora tosh", 18], qoya: ["Qoya", 16], plitka: ["Plitka", 26], gisht: ["G'isht pol", 26] };
  const row = $("groundRow");
  for (const id in NEW_G){ GROUNDS[id] = NEW_G[id][0]; GROUND_REP[id] = NEW_G[id][1];
    if (row){ const b = document.createElement("button"); b.className = "small"; b.dataset.g = id; b.textContent = "✨ " + NEW_G[id][0]; b.setAttribute("aria-pressed", "false");
      b.onclick = () => { if (window.__skyOn) setSky(null); setGround(id); }; row.appendChild(b); } } }

// --- qiyaliklarga avtomatik tosh: tik joylar tanlangan tosh teksturasi bilan qoplanadi ---
const TXR = { on: "qoya", tex: {}, uni: { rockMap: { value: null }, rockOn: { value: 0 }, rockRep: { value: 0.35 } } };
function txrTex(id){ if (TXR.tex[id]) return TXR.tex[id];
  const t = new THREE.TextureLoader().load(new URL("nature/ground/" + id + ".jpg", document.baseURI).href); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return (TXR.tex[id] = t); }
{ const gm = GROUND.material;
  gm.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, TXR.uni);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "varying float vSlope;\n#include <common>")
      .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\n vSlope = normalize(objectNormal).z;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "varying float vSlope; uniform sampler2D rockMap; uniform float rockOn, rockRep;\n#include <common>")
      .replace("#include <map_fragment>", `#include <map_fragment>
#ifdef USE_MAP
 if (rockOn > 0.5){ float rk = smoothstep(0.9, 0.72, vSlope); if (rk > 0.0){ vec3 rc = texture2D(rockMap, vMapUv * rockRep).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, rc, rk); } }
#endif`);
  };
  gm.customProgramCacheKey = () => "terRock1"; gm.needsUpdate = true; }
function txrSet(id){ TXR.on = id; TXR.uni.rockOn.value = id ? 1 : 0; if (id) TXR.uni.rockMap.value = txrTex(id); try { localStorage.setItem("chizma_slope_rock", id || "-"); } catch (e){} if ($("terRock")) $("terRock").value = id || ""; }
{ let s = null; try { s = localStorage.getItem("chizma_slope_rock"); } catch (e){} txrSet(s === "-" ? "" : (s || "qoratosh")); }

// --- devor, ustun, plitka, tosh blok: real teksturali narsalar ---
const TXW_MAT = {};
function txwMat(id){ if (TXW_MAT[id]) return TXW_MAT[id];
  const L = new THREE.TextureLoader(), u = s => new URL("nature/tex/" + id + s, document.baseURI).href, d = L.load(u("_d.jpg")), n = L.load(u("_n.jpg"));
  for (const t of [d, n]){ t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; } d.encoding = THREE.sRGBEncoding;
  return (TXW_MAT[id] = new THREE.MeshStandardMaterial({ map: d, normalMap: n, normalScale: new THREE.Vector2(1, 1), roughness: 0.92, metalness: 0 })); }
// a box whose texture keeps its real size on every face (no stretching)
function txwBox(w, h, d, tile){
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++){ const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile); }
  return g; }
// a lumpy rock: displaced sphere, UVs projected along its main axis
function txwRock(w, h, d, tile, seed){
  const g = new THREE.IcosahedronGeometry(0.5, 3), p = g.attributes.position, uv = g.attributes.uv, R = plRand(seed || 7), ph = [R() * 9, R() * 9, R() * 9];
  for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + 0.16 * Math.sin(x * 7 + ph[0]) * Math.cos(z * 6 + ph[1]) + 0.09 * Math.sin(y * 11 + ph[2]) + 0.05 * Math.sin((x + y + z) * 19);
    let X = x * n * w, Y = (y * n + 0.5) * h, Z = z * n * d; if (Y < 0.03) Y = 0.03 * Math.random(); p.setXYZ(i, X, Y, Z);
    const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z); uv.setXY(i, (ay > ax && ay > az ? X : ax > az ? Z : X) / tile, (ay > ax && ay > az ? Z : Y) / tile); }
  g.computeVertexNormals(); return g; }
const TXK = {
  gisht_devor: { uz: "g'isht devor", en: ["brick wall"], al: ["g'isht devor", "gisht devor", "g'ishtli devor"], tex: "gisht", sz: [3, 2.2, 0.3], tile: 1.6, color: 0x9a5a44 },
  gisht_ustun: { uz: "g'isht ustun", en: ["brick pillar"], al: ["g'isht ustun", "gisht ustun"], tex: "gisht", sz: [0.6, 2.6, 0.6], tile: 1.6, color: 0x9a5a44 },
  tosh_devor: { uz: "tosh devor", en: ["stone wall"], al: ["tosh devor", "qoya devor", "toshli devor"], tex: "qoya", sz: [3, 1.6, 0.6], tile: 2.2, color: 0x857d72 },
  plitka: { uz: "plitka yo'lak", en: ["paving", "tiles"], al: ["plitka", "plitka yo'lak", "trotuar"], tex: "plitka", sz: [2, 0.06, 2], tile: 1.5, color: 0xa7a39b, flat: true },
  tosh_blok: { uz: "katta tosh", en: ["boulder", "big rock"], al: ["katta tosh", "qora tosh", "xarsang"], tex: "qoratosh", sz: [1.6, 1.1, 1.3], tile: 1.4, color: 0x4a4845, rock: true },
  qoya_tosh: { uz: "qoya", en: ["cliff rock"], al: ["qoya", "qoyatosh"], tex: "qoya", sz: [3.2, 2.6, 2.4], tile: 2.4, color: 0x857d72, rock: true }
};
for (const key in TXK){ const t = TXK[key]; KINDS[key] = { uz: t.uz, en: t.en, al: t.al, r: Math.max(t.sz[0], t.sz[2]) / 2, h: t.sz[1], heavy: true, fragile: false, color: t.color, txw: t }; }
{ const base = buildThing; buildThing = function(kind){ const k = KINDS[kind]; if (!k || !k.txw) return base(kind);
    const t = k.txw, g = new THREE.Group(), mat = txwMat(t.tex);
    const m = new THREE.Mesh(t.rock ? txwRock(t.sz[0], t.sz[1], t.sz[2], t.tile, kind.length * 13) : txwBox(t.sz[0], t.sz[1], t.sz[2], t.tile), mat);
    if (!t.rock) m.position.y = t.sz[1] / 2; m.castShadow = !t.flat; m.receiveShadow = true; g.add(m); return g; }; }
{ const base = physAdd; physAdd = function(th){ const k = th.k; if (!k || !k.txw || !PH) return base(th);
    const t = k.txw, b = new CANNON.Body({ mass: 0, material: PH.mThing }); b.addShape(new CANNON.Box(new CANNON.Vec3(t.sz[0] / 2 * (t.rock ? 0.85 : 1), t.sz[1] / 2, t.sz[2] / 2 * (t.rock ? 0.85 : 1))));
    th.body = b; b.th = th; th.ph = t.sz[1]; th.isStatic = true; PH.w.addBody(b); physReset(th); }; }
// own palette folder
{ const pf = palFolders; palFolders = function(){ const a = pf(); a.splice(Math.max(0, a.findIndex(f => f[0] === "nature")) + 1, 0, ["wall", "🧱 Devor va tosh"]); return a; }; }
{ const base = palFolder; palFolder = function(kind){ const k = KINDS[kind]; if (!k || !k.txw) return base(kind);
    let d = document.getElementById("palF_wall"); if (d) return d;
    d = document.createElement("details"); d.className = "cfold"; d.id = "palF_wall"; d.open = false; d.innerHTML = `<summary>🧱 Devor va tosh <small></small></summary><div class="palette"></div>`;
    const root = $("palette"), nat = document.getElementById("palF_nature"); if (nat && nat.parentNode === root) nat.after(d); else root.appendChild(d); return d; }; }
for (const key in TXK) paletteBtn(key);

/* ================= 🏔 Yer shablonlari ================= */
function terNoise(seed){ // smooth 2D value noise
  const N = 256, R = plRand(seed), v = new Float32Array(N * N); for (let i = 0; i < v.length; i++) v[i] = R();
  const at = (i, j) => v[(j & 255) * N + (i & 255)], s = t => t * t * (3 - 2 * t);
  return (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = s(x - i), w = s(z - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w; }; }
function terFbm(n, x, z, oct, ridged){ let a = 0.5, f = 1, s = 0, t = 0; for (let o = 0; o < oct; o++){ let v = n(x * f + o * 31.7, z * f - o * 17.3); if (ridged) v = 1 - Math.abs(v * 2 - 1); s += v * a; t += a; a *= 0.5; f *= 2.03; } return s / t; }
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TER_PRESETS = {
  tog: { name: "⛰ Tog'li", fn: (n, x, z, r) => { const m = terFbm(n, x / 34, z / 34, 5, true); return (Math.pow(m, 1.8) * 13 + terFbm(n, x / 9, z / 9, 3) * 1.2 - 0.5) * sstep(10, 32, r); } },
  qir: { name: "🌄 Qirlar", fn: (n, x, z, r) => (terFbm(n, x / 26, z / 26, 4) - 0.35) * 5.5 * sstep(6, 22, r) },
  vodiy: { name: "🏞 Vodiy", fn: (n, x, z, r) => { const off = (terFbm(n, z / 40, 3.1, 3) - 0.5) * 18, d = Math.abs(x - off); return sstep(9, 45, d) * (6 + terFbm(n, x / 18, z / 18, 4, true) * 6) + (terFbm(n, x / 7, z / 7, 2) - 0.5) * 0.6 - sstep(4, 0, d) * 1.2; } },
  jarlik: { name: "🪨 Jarlik", fn: (n, x, z, r) => { const edge = x + 10 + (terFbm(n, z / 16, 7.7, 4) - 0.5) * 14; return sstep(-1.2, 1.2, edge) * (6.5 + terFbm(n, x / 12, z / 12, 3) * 1.5) + (terFbm(n, x / 8, z / 8, 3) - 0.5) * 0.5; } },
  kanyon: { name: "🌋 Kanyon", fn: (n, x, z, r) => { const off = (terFbm(n, z / 30, 9.2, 3) - 0.5) * 20, d = Math.abs(x - off); return -sstep(9, 3, d) * 5.5 + sstep(10, 30, d) * terFbm(n, x / 20, z / 20, 4, true) * 4 + (terFbm(n, x / 6, z / 6, 2) - 0.5) * 0.4; } }
};
function terPreset(id){
  const P = TER_PRESETS[id]; if (!P || !GROUND.visible) return;
  TER.prev = TER.cur ? TER.cur.slice() : null; const H = TER.cur = TER.maps[TER.place] = new Float32Array(TR_N * TR_N);
  const seed = (TER.seed = ((TER.seed || 1) * 48271 + 11) % 2147483647), n = terNoise(seed);
  for (let j = 0; j < TR_N; j++) for (let i = 0; i < TR_N; i++){ const x = -TR_SZ / 2 + i * TR_STEP, z = -TR_SZ / 2 + j * TR_STEP, r = Math.hypot(x, z), e = Math.min(Math.abs(Math.abs(x) - TR_SZ / 2), Math.abs(Math.abs(z) - TR_SZ / 2));
    H[terIdx(i, j)] = Math.max(-6, Math.min(10, P.fn(n, x, z, r) * sstep(0, 10, e))); }
  terMesh(); terPhys(true); terSave(); TER.dirty = false;
  setMsg("terMsg", P.name.slice(2) + " yer tayyor (o'rtadagi sahna joyi tekis qoldi). Yana bossangiz — boshqa variant. Endi cho'tka yoki chiziq bilan to'g'rilashingiz mumkin.", "ok");
}

/* ================= 〰 Chiziq bilan chizish: tog' tizmasi, dara/daryo o'zani, tekis yo'l ================= */
const TLN = { pts: [], line: null, modes: { ridge: 1, valley: 1, road: 1 } };
function tlnLine(){ if (!TLN.line){ TLN.line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffa21a, depthTest: false })); TLN.line.renderOrder = 999; scene.add(TLN.line); } return TLN.line; }
function tlnDraw(){ const l = tlnLine(); l.visible = TLN.pts.length > 1 && !recording; l.geometry.dispose(); l.geometry = new THREE.BufferGeometry().setFromPoints(TLN.pts.map(p => V3(p.x, terH(p.x, p.z) + 0.15, p.z))); }
// while a line tool is active the round brush does nothing
{ const base = terBrush; terBrush = function(x, z, dt){ if (TLN.modes[TER.mode]) return; return base(x, z, dt); }; }
canvas.addEventListener("pointerdown", e => { if (TER.on && TLN.modes[TER.mode] && e.button === 0 && !e.altKey){ TLN.pts = []; } }, true);
canvas.addEventListener("pointermove", e => { if (!TER.on || !TER.down || !TLN.modes[TER.mode]) return; const p = terHit(e); if (!p) return;
  const l = TLN.pts[TLN.pts.length - 1]; if (!l || Math.hypot(p.x - l.x, p.z - l.z) > 0.8){ TLN.pts.push({ x: p.x, z: p.z }); tlnDraw(); } });
function tlnApply(){
  const pts = TLN.pts; if (pts.length < 2) return false;
  if (!TER.cur) TER.cur = TER.maps[TER.place] = new Float32Array(TR_N * TR_N);
  const H = TER.cur, mode = TER.mode, W = TER.r * 1.6, A = TER.k * 3.2, n = terNoise(pts.length * 7 + 3);
  // road: target heights along the line, smoothed
  let ys = pts.map(p => terH(p.x, p.z)); for (let it = 0; it < 6; it++) ys = ys.map((y, i) => (ys[Math.max(0, i - 1)] + y * 2 + ys[Math.min(ys.length - 1, i + 1)]) / 4);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts){ x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  const i0 = Math.max(1, Math.floor((x0 - W + TR_SZ / 2) / TR_STEP)), i1 = Math.min(TR_N - 2, Math.ceil((x1 + W + TR_SZ / 2) / TR_STEP)),
    j0 = Math.max(1, Math.floor((z0 - W + TR_SZ / 2) / TR_STEP)), j1 = Math.min(TR_N - 2, Math.ceil((z1 + W + TR_SZ / 2) / TR_STEP));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++){
    const x = -TR_SZ / 2 + i * TR_STEP, z = -TR_SZ / 2 + j * TR_STEP; let best = 1e9, bu = 0, bs = 0;
    for (let s = 0; s < pts.length - 1; s++){ const a = pts[s], b = pts[s + 1], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1e-6, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L)), d = Math.hypot(a.x + dx * u - x, a.z + dz * u - z);
      if (d < best){ best = d; bu = u; bs = s; } }
    if (best > W) continue;
    const k = terIdx(i, j), t = best / W, along = (bs + bu) / (pts.length - 1), ends = sstep(0, 0.06, along) * sstep(1, 0.94, along), wob = 0.75 + terFbm(n, x / 6, z / 6, 3) * 0.5;
    if (mode === "ridge"){ const h = A * Math.pow(Math.cos(t * Math.PI / 2), 1.5) * wob * (0.55 + 0.45 * ends); H[k] = Math.max(H[k], H[k] * 0.3 + h); }
    else if (mode === "valley"){ const h = A * 0.7 * Math.pow(Math.cos(t * Math.PI / 2), 1.2) * (0.6 + 0.4 * ends); H[k] = Math.min(H[k], H[k] * 0.3 - h); }
    else { const y = ys[bs] * (1 - bu) + ys[bs + 1] * bu, f = t < 0.55 ? 1 : sstep(1, 0.55, t); H[k] += (y - H[k]) * f; }
    H[k] = Math.max(-6, Math.min(10, H[k])); }
  for (let q = 0; q < TR_N; q++){ H[terIdx(q, 0)] = H[terIdx(q, TR_N - 1)] = H[terIdx(0, q)] = H[terIdx(TR_N - 1, q)] = 0; }
  return true;
}
const tlnUp = () => { if (!TLN.modes[TER.mode] || !TLN.pts.length) return; const ok = tlnApply(); TLN.pts = []; tlnDraw();
  if (ok){ terMesh(); terPhys(true); terSave(); TER.dirty = false; } };
canvas.addEventListener("pointerup", tlnUp); canvas.addEventListener("pointercancel", tlnUp);

// UI: line tool buttons, presets and slope-rock select go into the 🏔 panel
{ const seg = $("terMode");
  for (const [m, label] of [["ridge", "⛰ Tizma chizig'i"], ["valley", "🏞 Dara / ariq chizig'i"], ["road", "🛤 Yo'l (tekis)"]]){
    const b = document.createElement("button"); b.dataset.m = m; b.textContent = label; b.setAttribute("aria-pressed", "false"); seg.appendChild(b); }
  const pr = document.createElement("div"); pr.className = "row"; pr.id = "terPresets"; pr.innerHTML = "<span>Tayyor yer:</span>";
  for (const id in TER_PRESETS){ const b = document.createElement("button"); b.className = "small"; b.textContent = TER_PRESETS[id].name; b.onclick = () => terPreset(id); pr.appendChild(b); }
  const rk = document.createElement("div"); rk.className = "row";
  rk.innerHTML = `<label>Tik qiyaliklarga <select id="terRock"><option value="qoratosh">Qora qoya</option><option value="qoya">Tosh terma</option><option value="toshyer">Toshli yer</option><option value="shagal">Shag'al</option><option value="">— yo'q —</option></select></label>`;
  const anchor = $("terOn").parentNode; anchor.after(pr); pr.after(rk);
  $("terRock").value = TXR.on || ""; $("terRock").onchange = () => txrSet($("terRock").value);
  const baseMode = seg.onclick; seg.onclick = e => { baseMode(e); const lm = !!TLN.modes[TER.mode];
    setMsg("terMsg", lm ? (TER.mode === "ridge" ? "Yer ustida chiziq torting — chiziq bo'ylab tog' tizmasi ko'tariladi. Kengligi = «Cho'tka kattaligi», balandligi = «Kuchi»." : TER.mode === "valley" ? "Chiziq torting — chiziq bo'ylab dara yoki ariq o'yiladi." : "Chiziq torting — chiziq bo'ylab silliq, tekis yo'l ochiladi (tepalik orqali ham).") : "Chap tugmani bosib turib yer ustida yuring: cho'tka bilan yer o'zgaradi.", "ok"); }; }

// tall landscapes need to be seen: push the fog back while this place has mountains or deep valleys
{ const base = terMesh; terMesh = function(){ base(); const H = TER.cur; let m = 0; if (H) for (let i = 0; i < H.length; i += 7) m = Math.max(m, Math.abs(H[i])); TER.big = m > 2.5; }; }
{ const base = updateWeather; updateWeather = function(dt){ const m = window.FOG_MUL || 1; if (TER.big && GROUND.visible) window.FOG_MUL = Math.max(m, 3.2); try { return base(dt); } finally { window.FOG_MUL = m; } }; }
