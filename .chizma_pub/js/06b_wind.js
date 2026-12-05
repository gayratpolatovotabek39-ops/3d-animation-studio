/* ================= 🌬 Ob-havoning o'simliklarga ta'siri (fizika) =================
   Daraxt, buta, o't, gul — hammasi GPU'da (vertex shader) egiladi:
   • shamol kuchi → prujina (massa-prujina-so'ndirgich) orqali egilish: kuchli shamolda egiladi, tinganda tebranib qaytadi;
     o't tez va yumshoq (≈1.4 Hz), katta daraxt sekin va qattiq (≈0.45 Hz);
   • shamol to'lqinlari maydon bo'ylab yuguradi (o'tloqda "to'lqin" ko'rinadi), har o'simlikning o'z fazasi bor;
   • barglar titraydi (shamol + yomg'ir tomchilari urilishi);
   • yomg'ir: barglar ho'llanadi (to'qroq, yaltiroq) va suv og'irligidan uchlari pastga osiladi;
   • qor: asta-sekin yog'ib, tepaga qaragan barg/shoxlarni oqartiradi va og'irligidan shoxlar egiladi; havo ochilsa eriydi;
   • tornado: yaqindagi o'simliklar girdob tomonga buriladi;
   • personaj yoki mashina o'tdan/butadan o'tsa — o'simlik chetga egiladi.
   Egilish balandlikka qarab (konsol to'sin kabi ~h²) — ildizi joyida qoladi, uchi ko'proq qimirlaydi. */
const WIND_PLANT_RE = /^(vx_(oak|birch|spruce|bush|grass|flower|pale)|lowpoly_tree|d_(kuzgi|bargli|burama|oltin|qoyali)|quiver_tree|island_tree|tree_small|pine_sapling|fir_sapling|t_(akatsiya|dub|zarang)|shrub_|grass_|celandine|dandelion|fern|flower_|potted_plant|my_daraxt|my_ot)/;
const WIND_GENERIC_RE = /tree|leaf|leaves|foliage|bush|shrub|grass|plant|flower|fern|palm|daraxt|barg|maysa|buta|ivy|pine|spruce|birch|maple|willow|conifer|hedge/i;
const WIND = { mul: 1, on: true, ang: Math.atan2(0.25, 1), g: 0, gv: 0, burst: 0, burstT: 4, str: 0,
  sG: [0, 0, 0, 0], sT: [0, 0, 0, 0], wet: 0, snow: 0, scanT: 0,
  pbox: new WeakMap(), cacheTagged: false, seen: new WeakSet(), mats: new WeakSet(), depth: new WeakMap() };
const WINDU = {
  uWTime: { value: 0 }, uWStr: { value: 0 }, uWRain: { value: 0 }, uWWet: { value: 0 }, uWSnow: { value: 0 }, uWOn: { value: 1 },
  uWDir: { value: new THREE.Vector2(1, 0) }, uWBendG: { value: new THREE.Vector2() }, uWBendT: { value: new THREE.Vector2() },
  uWPush: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uWTor: { value: new THREE.Vector4() } };
try { const s = JSON.parse(localStorage.getItem("chizma_wind_v1") || "null"); if (s){ WIND.mul = +s.mul || 1; WIND.on = s.on !== false; if (isFinite(s.ang)) WIND.ang = s.ang; } } catch (e){}
function windSave(){ try { localStorage.setItem("chizma_wind_v1", JSON.stringify({ mul: WIND.mul, on: WIND.on, ang: WIND.ang })); } catch (e){} }

/* ---- har bir uchga (vertex) "o'simlik ma'lumoti": aWind = (balandlik 0..1, o'qdan uzoqlik 0..1, o'simlik balandligi (lokal), 0) ---- */
// daraxt turi bo'yicha qattiqlik (0 — yumshoq/yengil, 9 — qattiq/og'ir): archa qattiq, eman o'rtacha, qayin/tol egiluvchan
function windStiff(name){
  name = String(name || "").toLowerCase();
  if (/grass|flower|fern|celandine|dandelion|maysa|o't|gul|ot\b|bush|shrub|buta/.test(name)) return 0;
  if (/spruce|pine|fir|archa|qarag|conifer|quiver|saksovul|cactus/.test(name)) return 7;
  if (/oak|dub|chinor|island_tree|zarang|maple|qoyali|bargli|lowpoly_tree|kulba/.test(name)) return 5;
  if (/birch|qayin|willow|tol|akatsiya|burama|kuzgi|oltin|tree_small|pale|sapling/.test(name)) return 2;
  return 4;
}
// mayda shox va barg to'plamlarini topish: bir-biriga ulangan uchburchaklar bitta «shox» — har biriga o'z fazasi beriladi
function windComps(geo){
  const pos = geo.attributes.position, n = pos.count; if (n > 400000) return null;
  const idx = geo.index ? geo.index.array : null, tri = idx ? idx.length : n;
  geo.computeBoundingBox(); const bb = geo.boundingBox, ext = Math.max(1e-6, bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z), Q = 2e4 / ext;
  const weld = new Map(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++){ const k = Math.round(pos.getX(i) * Q) + "," + Math.round(pos.getY(i) * Q) + "," + Math.round(pos.getZ(i) * Q);
    let r = weld.get(k); if (r === undefined){ r = i; weld.set(k, i); } rep[i] = r; }
  const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
  const find = a => { while (par[a] !== a){ par[a] = par[par[a]]; a = par[a]; } return a; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  for (let t = 0; t + 2 < tri; t += 3){ const a = rep[idx ? idx[t] : t], b = rep[idx ? idx[t + 1] : t + 1], c = rep[idx ? idx[t + 2] : t + 2]; uni(a, b); uni(a, c); }
  const comp = new Int32Array(n), cnt = new Map(), cx = new Map();
  for (let i = 0; i < n; i++){ const r = find(rep[i]); comp[i] = r; cnt.set(r, (cnt.get(r) || 0) + 1);
    const c = cx.get(r) || [0, 0, 0]; c[0] += pos.getX(i); c[1] += pos.getY(i); c[2] += pos.getZ(i); cx.set(r, c); }
  const ph = new Map();
  for (const [r, c] of cx){ const m = cnt.get(r); const h = Math.sin((c[0] / m) * 12.9898 + (c[1] / m) * 78.233 + (c[2] / m) * 37.719) * 43758.5453; ph.set(r, (h - Math.floor(h)) * 0.98); }
  return { comp, cnt, ph, n };
}
function windTag(geo, box, name){
  if (!geo || !geo.attributes || !geo.attributes.position) return;
  const pos = geo.attributes.position, n = pos.count, a = new Float32Array(n * 4);
  const H = Math.max(1e-4, box.max.y - box.min.y), cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const R = Math.max(1e-4, Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2);
  const st = windStiff(name); let C = null; try { C = windComps(geo); } catch (e){ C = null; }
  for (let i = 0; i < n; i++){ const j = i * 4;
    a[j] = Math.min(1, Math.max(0, (pos.getY(i) - box.min.y) / H));
    a[j + 1] = Math.min(1, Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz) / R);
    a[j + 2] = H;
    // w = qattiqlik*2 + (katta yaxlit bo'lak? 1 : 0) + faza(0..0.98)
    let cont = 1, ph = 0;
    if (C){ const r = C.comp[i]; if (C.cnt.get(r) < C.n * 0.4){ cont = 0; ph = C.ph.get(r); } }
    a[j + 3] = st * 2 + cont + ph; }
  geo.setAttribute("aWind", new THREE.BufferAttribute(a, 4));
}
function windBoxOfSize(s){ return new THREE.Box3(V3(-s.x / 2, 0, -s.z / 2), V3(s.x / 2, s.y, s.z / 2)); }
function windTagNature(a, name){
  if (!a || a.__wind) return; a.__wind = true;
  for (const v of a.variants || []){ const b = windBoxOfSize(v.size); for (const p of v.parts) windTag(p.geo, b, name); }
  if (a.whole && a.whole.parts.length){ const b = windBoxOfSize(a.whole.size); for (const p of a.whole.parts) windTag(p.geo, b, name); }
}
// tabiat modellari yuklanganda — o'simliklarni belgilab qo'yamiz
{ const base = natureLoad; natureLoad = function(name){ const p = base(name); if (!WIND_PLANT_RE.test(name)) return p; return p.then(a => { windTagNature(a, name); return a; }); }; }
// 🌳 O'simlik chizish modellari (balandligi 1 m ga keltirilgan) — butun o'simlik qutisi bo'yicha qayta belgilash
{ const base = plModel; plModel = function(key){ const p = base(key);
    return p && p.then ? p.then(parts => { if (parts && !parts.__wind){ parts.__wind = true;
        const K = (PL.kinds || []).find(k => k.key === key);
        if (K && K.group !== "yer" && !/kulba|shox|barg/.test(key)){
          const box = new THREE.Box3(); parts.forEach(pt => { pt.geo.computeBoundingBox(); box.union(pt.geo.boundingBox); });
          parts.forEach(pt => windTag(pt.geo, box, key)); } }
      return parts; }) : p; }; }

/* ---- shader: egilish, to'lqin, titrash, qor/yomg'ir ---- */
const WIND_VHEAD = `
attribute vec4 aWind;
uniform float uWTime, uWStr, uWRain, uWWet, uWSnow, uWOn;
uniform vec2 uWDir, uWBendG, uWBendT;
uniform vec4 uWPush[8];
uniform vec4 uWTor;
`;
const WIND_VBODY = `
#ifndef WND_DEPTH
vWnd = vec3(0.0);
#endif
if (aWind.z > 0.0001 && uWOn > 0.5) {
#ifdef USE_INSTANCING
  mat4 wM = modelMatrix * instanceMatrix;
#else
  mat4 wM = modelMatrix;
#endif
  float sY = max(length(wM[1].xyz), 1e-4);
  float H = max(aWind.z * sY, 0.05);
  float hn = clamp(aWind.x, 0.0, 1.0), rn = clamp(aWind.y, 0.0, 1.0), hw = hn * hn;
  vec3 wbase = (wM * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 wp = (wM * vec4(transformed, 1.0)).xyz;
  float rnd = fract(sin(dot(wbase.xz, vec2(12.9898, 78.233))) * 43758.5453);
  float flex = 1.0 - smoothstep(0.7, 6.0, H);
  vec2 bend = mix(uWBendT, uWBendG, flex);
  float wave = 0.5 + 0.5 * sin(dot(wbase.xz, uWDir) * 0.35 - uWTime * mix(1.3, 2.6, flex) + rnd * 1.3);
  float f0 = mix(0.5, 1.7, flex) * (0.8 + 0.4 * rnd);
  float osc = sin(uWTime * 6.2832 * f0 + rnd * 6.2832);
  float osc2 = sin(uWTime * 6.2832 * f0 * 0.73 + rnd * 17.0);
  vec2 perp = vec2(-uWDir.y, uWDir.x);
  // qattiqlik (daraxt turi): qattiq daraxt kamroq egiladi va tezroq qaytadi, yumshog'i ko'proq va sekinroq
  float iw = floor(aWind.w + 1e-3), stf = floor(iw * 0.5) / 9.0, cont = mod(iw, 2.0), bph = fract(aWind.w);
  float kk = mix(0.06, 0.32, flex) * H * mix(1.2, 0.55, stf);
  vec2 lean = bend * (0.6 + 0.7 * wave) + (uWDir * osc * 0.22 + perp * osc2 * 0.12) * (uWStr + 0.05);
  vec3 off = vec3(lean.x, 0.0, lean.y) * kk * hw;
  // shox-shox tebranish (Crysis «detail bending»): har bir shox/barg to'plami o'z fazasida, uchi ko'proq
  {
    float dPh = cont > 0.5 ? dot(wp, vec3(0.9, 0.6, 0.75)) : bph * 6.2832;
    float dAmp = (0.012 + 0.085 * uWStr + 0.03 * uWRain) * clamp(H * 0.06, 0.03, 0.4) * rn * smoothstep(0.2, 0.85, hn) * (1.0 - 0.6 * stf);
    float tt = uWTime * (1.6 + 0.7 * fract(bph * 7.31) + 0.6 * (1.0 - stf)) + dPh;
    off += (vec3(uWDir.x, 0.0, uWDir.y) * sin(tt) * 0.8 + vec3(perp.x, 0.0, perp.y) * sin(tt * 1.37 + 1.3) * 0.5 + vec3(0.0, sin(tt * 2.1 + dPh) * 0.35, 0.0)) * dAmp;
  }
  if (uWTor.w > 0.02) {
    vec2 dv = wbase.xz - uWTor.xz; float d = length(dv) + 1e-3; float fall = clamp(1.0 - d / 14.0, 0.0, 1.0);
    vec2 nd = dv / d; vec2 tg = vec2(-nd.y, nd.x);
    off.xz += (tg * 1.1 - nd * 0.5) * uWTor.w * fall * fall * kk * hw * 2.2;
  }
  for (int i = 0; i < 8; i++) {
    vec4 p = uWPush[i];
    if (p.w > 0.0) {
      vec2 dv = wp.xz - p.xz; float d = length(dv);
      if (d < p.w && wp.y < p.y + 2.2 && wp.y > p.y - 0.6) {
        float s = 1.0 - d / p.w; s *= s;
        off.xz += (dv / max(d, 1e-3)) * s * p.w * 0.7 * hn / (1.0 + H * 0.6);
        off.y -= s * 0.35 * hn * H / (1.0 + H);
      }
    }
  }
  float fa = (0.012 + 0.05 * uWStr + 0.03 * uWRain) * clamp(H * 0.12, 0.04, 0.5) * rn * hn;
  off += vec3(sin(uWTime * 7.3 + wp.x * 2.1 + wp.y * 1.3 + rnd * 20.0), sin(uWTime * 9.1 + wp.z * 2.4 + rnd * 9.0) * 0.6, cos(uWTime * 8.2 + wp.z * 1.9 + wp.x * 0.7)) * fa;
  off.y -= (uWWet * 0.03 + uWSnow * 0.07) * rn * hw * min(H, 8.0);
  float hh = max(hn * H, 0.05);
  off.y -= min(dot(off.xz, off.xz) / (2.0 * hh), hn * H * 0.5);
  transformed += vec3(dot(wM[0].xyz, off), dot(wM[1].xyz, off), dot(wM[2].xyz, off)) / (sY * sY);
#ifndef WND_DEPTH
  vWnd = vec3(1.0, normalize((wM * vec4(normal, 0.0)).xyz).y, hn * (0.4 + 0.6 * rn));
#endif
}
`;
const WIND_FHEAD = `
uniform float uWWet, uWSnow;
varying vec3 vWnd;
`;
const WIND_FCOL = `
if (vWnd.x > 0.5) {
  float snw = uWSnow * clamp(smoothstep(0.1, 0.75, vWnd.y) + vWnd.z * 0.45, 0.0, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.25 * uWWet), vec3(0.92, 0.95, 1.0), snw * 0.9);
}
`;
function windPatch(mat, depth){
  if (!mat || WIND.mats.has(mat) || mat.isShaderMaterial || mat.isRawShaderMaterial) return;
  WIND.mats.add(mat);
  const old = mat.onBeforeCompile, oldKey = mat.customProgramCacheKey, proto = THREE.Material.prototype.onBeforeCompile;
  const tag = old && old !== proto ? String(old).length : 0;
  mat.onBeforeCompile = function(sh, r){
    if (old && old !== proto) old.call(this, sh, r);
    Object.assign(sh.uniforms, WINDU);
    if (sh.vertexShader.indexOf("#include <begin_vertex>") < 0) return;
    sh.vertexShader = (depth ? "#define WND_DEPTH\n" : "varying vec3 vWnd;\n") + WIND_VHEAD + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n" + WIND_VBODY);
    if (!depth){
      sh.fragmentShader = WIND_FHEAD + sh.fragmentShader.replace("#include <alphatest_fragment>", "#include <alphatest_fragment>\n" + WIND_FCOL)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif (vWnd.x > 0.5) roughnessFactor = mix(roughnessFactor, 0.32, uWWet * 0.6 * (1.0 - uWSnow));");
    }
  };
  mat.customProgramCacheKey = function(){ return (oldKey && oldKey !== THREE.Material.prototype.customProgramCacheKey ? oldKey.call(this) : "") + "|wind" + (depth ? "D" : "") + tag; };
  mat.needsUpdate = true;
}
function windDepthFor(mat){
  let d = WIND.depth.get(mat); if (d) return d;
  d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.alphaTest > 0 ? mat.map : null, alphaTest: mat.alphaTest || 0, side: mat.side });
  windPatch(d, true); WIND.depth.set(mat, d); return d;
}
// nuqtali chiroq (lampochka, gulxan, sham, sirena…) soyasi uchun alohida material kerak (MeshDistanceMaterial):
// avval u yo'q edi — barglar tebransa ham ularning chiroqdan tushgan soyasi joyida qotib qolardi
function windDistFor(mat){
  WIND.dist = WIND.dist || new WeakMap(); let d = WIND.dist.get(mat); if (d) return d;
  d = new THREE.MeshDistanceMaterial({ map: mat.alphaTest > 0 ? mat.map : null, alphaTest: mat.alphaTest || 0, side: mat.side });
  windPatch(d, true); WIND.dist.set(mat, d); return d;
}
function windIsCharLike(o){ for (let q = o; q; q = q.parent){ const u = q.userData || {}; if (u.isChar || u.placeholder) return true; } return false; }
function windGeneric(o){
  // tanish bo'lmagan modellar (kitlar, papka modellari): nomi o'simlikka o'xshasa — ota-guruhi qutisi bo'yicha belgilash
  const nm = (o.name || "") + " " + (o.parent && o.parent.name || "") + " " + [].concat(o.material || []).map(m => m && m.name || "").join(" ");
  if (!WIND_GENERIC_RE.test(nm) || o.isSkinnedMesh || windIsCharLike(o)) return false;
  const geo = o.geometry; if (!geo || !geo.attributes.position || geo.attributes.aWind) return !!(geo && geo.attributes.aWind);
  geo.computeBoundingBox(); const lb = geo.boundingBox.clone(); if (lb.max.y - lb.min.y < 0.02) return false;
  // ota-guruh butun daraxt bo'lsa (tana + barg alohida) — shuning qutisi
  let box = lb; const par = o.parent;
  if (par && par !== scene){ o.updateWorldMatrix(true, false); let wb = WIND.pbox.get(par); if (!wb){ wb = new THREE.Box3().setFromObject(par); WIND.pbox.set(par, wb); } const sz = wb.getSize(V3());
    if (sz.y < 30 && sz.x < 30 && sz.z < 30 && sz.y > 0.05){ const inv = new THREE.Matrix4().copy(o.matrixWorld).invert(); box = wb.clone().applyMatrix4(inv); if (!(box.max.y - box.min.y > 1e-3)) box = lb; } }
  windTag(geo, box, nm); return true;
}
function windShadowMats(o, mats){
  WIND.tagged = WIND.tagged || new Set(); WIND.tagged.add(o);
  if (!o.castShadow || !mats[0]) return;
  if (o.customDepthMaterial) windPatch(o.customDepthMaterial, true); else o.customDepthMaterial = windDepthFor(mats[0]);
  if (o.customDistanceMaterial) windPatch(o.customDistanceMaterial, true); else o.customDistanceMaterial = windDistFor(mats[0]);
}
function windScan(){
  if (!WIND.cacheTagged){ WIND.cacheTagged = true; windTagCache(); }
  scene.traverse(o => {
    if (!o.isMesh || WIND.seen.has(o)) return; WIND.seen.add(o);
    const geo = o.geometry; if (!geo || !geo.attributes) return;
    if (!geo.attributes.aWind && !windGeneric(o)) return;
    const mats = [].concat(o.material || []); mats.forEach(m => windPatch(m, false));
    windShadowMats(o, mats);
  });
  // soya keyin yoqilgan o'simliklar ham (masalan, chiroq qo'yilgandan keyin)
  for (const o of WIND.tagged || []){ if (!o.parent){ WIND.tagged.delete(o); continue; } if (o.castShadow && !o.customDistanceMaterial) windShadowMats(o, [].concat(o.material || [])); }
}
// eski kesh: bu bo'lakdan oldin yuklangan tabiat modellari ham belgilansin
function windTagCache(){ try { for (const k in NAT.cache){ if (WIND_PLANT_RE.test(k)) NAT.cache[k].then(a => windTagNature(a, k)).catch(() => {}); } } catch (e){} }

/* ---- CPU fizikasi: shamol shiddati (tasodifiy shamol zarbalari) + ikki prujina ---- */
function windSpring(s, fx, fz, f, zeta, dt){
  const w = 6.2832 * f, n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n;
  for (let i = 0; i < n; i++){ s[2] += (w * w * (fx - s[0]) - 2 * zeta * w * s[2]) * h; s[3] += (w * w * (fz - s[1]) - 2 * zeta * w * s[3]) * h; s[0] += s[2] * h; s[1] += s[3] * h; }
}
function windTick(dt){
  dt = Math.min(dt, 0.1);
  const U = WINDU, wx = typeof WNOW !== "undefined" ? WNOW : { wind: 0, rain: 0, snow: 0, tornado: 0 };
  // yo'nalish (yomg'ir qiyaligi, shamol chiziqlari ham shu tomonga)
  const dx = Math.cos(WIND.ang), dz = Math.sin(WIND.ang); windDir.set(dx, 0, dz); U.uWDir.value.set(dx, dz);
  // shamolning tayanch kuchi: ob-havodan + doim ozgina shabada
  const base = (0.07 + wx.wind + wx.tornado * 0.6) * WIND.mul;
  // shiddat: Ornstein–Uhlenbeck shovqini + vaqti-vaqti bilan kuchli zarba
  WIND.gv += (-WIND.g * 1.2 - WIND.gv * 1.6) * dt + (Math.random() - 0.5) * 6 * Math.sqrt(dt); WIND.g += WIND.gv * dt;
  WIND.burstT -= dt; if (WIND.burstT <= 0){ WIND.burst = 0.35 + Math.random() * 0.5; WIND.burstT = 3 + Math.random() * 7; }
  WIND.burst = Math.max(0, WIND.burst - dt * 0.35);
  const gust = Math.max(0.2, Math.min(1.9, 0.75 + 0.45 * WIND.g + WIND.burst));
  const str = base * gust; WIND.str += (str - WIND.str) * Math.min(1, dt * 3);
  // havo qarshiligi ~ tezlik² — kuchsiz shamolda deyarli egilmaydi, kuchlida keskin egiladi
  const F = Math.pow(Math.max(0, str), 1.35);
  windSpring(WIND.sG, dx * F, dz * F, 1.4, 0.35, dt);   // o't, gul: yumshoq, tez
  windSpring(WIND.sT, dx * F, dz * F, 0.45, 0.12, dt);  // daraxt: qattiq, sekin, uzoq tebranadi
  U.uWBendG.value.set(WIND.sG[0], WIND.sG[1]); U.uWBendT.value.set(WIND.sT[0], WIND.sT[1]);
  U.uWStr.value = WIND.str; U.uWTime.value = now; U.uWRain.value = wx.rain; U.uWOn.value = WIND.on ? 1 : 0;
  // ho'llik va qor qatlami asta-sekin to'planadi / quriydi / eriydi
  const wetT = wx.rain > 0.3 ? 1 : 0; WIND.wet += (wetT - WIND.wet) * Math.min(1, dt / (wetT > WIND.wet ? 6 : 25));
  const snT = Math.min(1, wx.snow * 1.05); WIND.snow += (snT - WIND.snow) * Math.min(1, dt / (snT > WIND.snow ? 25 : 45));
  if (str > 0.9 && WIND.snow > 0.05) WIND.snow = Math.max(0, WIND.snow - dt * 0.004 * str); // kuchli shamol qorni silkitib tushiradi
  U.uWWet.value = WIND.wet; U.uWSnow.value = WIND.snow;
  // tornado
  if (typeof tor !== "undefined") U.uWTor.value.set(tor.pos.x, 0, tor.pos.z, wx.tornado > 0.03 ? Math.min(1, wx.tornado) : 0);
  // o'simlik orasidan o'tayotganlar (personaj, mashina, uchayotgan narsa)
  const tg = controls.target, list = [];
  try { for (const c of cast){ if (!c.pos || (c.root && !c.root.visible)) continue; list.push([c.pos.x, c.pos.y, c.pos.z, 0.6]); } } catch (e){}
  try { for (const th of things){ if (!th.pos || !th.k) continue; if (th.k.car) list.push([th.pos.x, th.pos.y, th.pos.z, Math.max(1.2, (th.k.r || 1) * 1.1)]);
      else if (th.state && th.state !== "rest" && th.state !== "held") list.push([th.pos.x, th.pos.y, th.pos.z, Math.max(0.4, (th.k.r || 0.3) * 1.3)]); } } catch (e){}
  list.sort((a, b) => Math.hypot(a[0] - tg.x, a[2] - tg.z) - Math.hypot(b[0] - tg.x, b[2] - tg.z));
  for (let i = 0; i < 8; i++){ const p = list[i]; if (p) U.uWPush.value[i].set(p[0], p[1], p[2], p[3]); else U.uWPush.value[i].set(0, 0, 0, 0); }
  // yangi paydo bo'lgan o'simliklarni ulash
  { const t = performance.now(); if (t - WIND.scanT > 800){ WIND.scanT = t; windScan(); } }
}
{ const base = updateWeather; updateWeather = function(dt){ const r = base(dt); try { windTick(dt); } catch (e){ console.warn("wind", e); } return r; }; }
// sahna "darhol" ob-havo bilan ochilsa — qor/ho'llik ham darhol bo'lsin (videoni boshidan qorli boshlash uchun)
{ const base = setWeather; setWeather = function(mode, instant){ const r = base(mode, instant);
    if (instant && WX[mode]){ const t = Object.assign({}, WX_BASE, WX[mode]); WIND.snow = t.snow ? 1 : 0; WIND.wet = t.rain ? 1 : 0; WINDU.uWSnow.value = WIND.snow; WINDU.uWWet.value = WIND.wet; }
    return r; }; }

/* ---- boshqaruv: Ob-havo qatorida shamol kuchi, yo'nalishi, o'simlik tebranishi ---- */
function windUi(){
  const row = document.getElementById("wxRow"); if (!row || document.getElementById("windCtl")) return;
  const sp = document.createElement("span"); sp.id = "windCtl";
  sp.style.cssText = "display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;margin-left:4px;font:500 13px var(--body);color:var(--ink)";
  const dirs = [["Sharqqa", 0], ["Janubi-sharqqa", 45], ["Janubga", 90], ["Janubi-g'arbga", 135], ["G'arbga", 180], ["Shimoli-g'arbga", 225], ["Shimolga", 270], ["Shimoli-sharqqa", 315]];
  const curDeg = ((Math.round(WIND.ang * 180 / Math.PI / 45) * 45) % 360 + 360) % 360;
  sp.innerHTML = `<label title="Daraxt, buta, o't va gullar shamol, yomg'ir, qor va tornado ta'sirida tebransin, egilsin"><input type="checkbox" id="windOn"${WIND.on ? " checked" : ""}> 🌿 O'simliklar tebransin</label>
    <label title="O'simliklarga ta'sir qiladigan shamol kuchi (1 = oddiy)">🌬 Kuch <input type="range" id="windMul" min="0" max="2.5" step="0.1" value="${WIND.mul}" style="width:90px;vertical-align:middle"> <b id="windMulV">${WIND.mul.toFixed(1)}</b></label>
    <label title="Shamol qaysi tomonga esadi">Yo'nalish <select id="windDirSel">${dirs.map(d => `<option value="${d[1]}"${d[1] === curDeg ? " selected" : ""}>${d[0]}</option>`).join("")}</select></label>`;
  row.appendChild(sp);
  document.getElementById("windOn").onchange = e => { WIND.on = e.target.checked; windSave(); };
  document.getElementById("windMul").oninput = e => { WIND.mul = +e.target.value; document.getElementById("windMulV").textContent = WIND.mul.toFixed(1); windSave(); };
  document.getElementById("windDirSel").onchange = e => { WIND.ang = +e.target.value * Math.PI / 180; windSave(); };
}
windUi();
