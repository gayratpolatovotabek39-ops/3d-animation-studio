/* ================= 💠 Ko'k olov va 🤍 Oq alanga effektlari =================
   💠 Ko'k olov — tana qop-qora soyaga aylanadi, ko'zlar ko'k nur bilan yonadi, qo'l va bilaklardan ko'k
      alanga ko'tariladi, ko'krakda ko'k yorqin «tirnoq izi», atrofida ko'k uchqunlar suzadi.
   🤍 Oq alanga — boshi oq olov (sochdek tepaga va orqaga oqadi), oq ko'zlar, tana tepada qora, oyoqlarga
      qarab oq nurga aylanadi, bilaklardan va oyoqlardan oq alanga tillari ko'tariladi, yumshoq oq nur.
   Ikkalasi ham 👻 Soya-siyoh kabi: ✨ Effektlar bo'limida personajga biriktiriladi, timeline'da effekt klipi
   bo'lib tushadi (vaqtini surish mumkin), 🔗 Tugunlarda alohida tugun, videoga ham yoziladi.
   Bitta personajda bir vaqtda faqat bitta effekt (materiallar to'qnashmasin). */
const FL = { fx: new Map(), N: 900, K: {} };
FL.K.cyan = { key: "cyan", name: "💠 Ko'k olov", ic: "💠", body: 0x03060a, eye: [0.55, 1, 1], eyeG: [0.1, 0.85, 1],
  C0: [0.85, 1, 1], C1: [0.15, 0.85, 1], C2: [0.0, 0.3, 0.55], store: "chizma_fx_cyan_v1",
  desc: "Qop-qora tana, ko'k yonuvchi ko'zlar, qo'l va bilaklardan ko'tariladigan ko'k alanga, ko'krakda ko'k iz va suzib yuruvchi uchqunlar." };
FL.K.white = { key: "white", name: "🤍 Oq alanga", ic: "🤍", body: 0x07070a, grad: 0xf4f6ff, eye: [1, 1, 1], eyeG: [0.85, 0.9, 1],
  C0: [1, 1, 1], C1: [0.9, 0.93, 1], C2: [0.5, 0.55, 0.68], store: "chizma_fx_white_v1",
  desc: "Boshi oq olov, oq ko'zlar, tana pastga qarab oq nurga aylanadi, bilak va oyoqlardan oq alanga tillari, atrofida yumshoq oq nur." };
for (const k in FL.K){ const K = FL.K[k]; K.on = new Set(); try { (JSON.parse(localStorage.getItem(K.store) || "[]") || []).forEach(l => K.on.add(l)); } catch (e){} }
const flSave = K => { try { localStorage.setItem(K.store, JSON.stringify([...K.on])); } catch (e){} };
function flSet(k, letter, on){
  const K = FL.K[k];
  if (on){ // bitta personajga bitta effekt
    for (const j in FL.K) if (j !== k && FL.K[j].on.has(letter)){ FL.K[j].on.delete(letter); flRemove(j, letter); flSave(FL.K[j]); }
    if (SHD.on.has(letter)) inkSet(letter, false);
    K.on.add(letter); }
  else { K.on.delete(letter); flRemove(k, letter); }
  flSave(K);
}
// 👻 yoqilsa — olov effektlari shu personajdan olinadi
{ const base = inkSet; inkSet = function(letter, on){ if (on) for (const j in FL.K) if (FL.K[j].on.has(letter)) flSet(j, letter, false); return base(letter, on); }; }
for (const k in FL.K){ const K = FL.K[k]; FXT.NAME[k] = K.name.replace(/(\S+) (\S)/, (m, a, b) => a + " " + b.toLowerCase()); FXK[k] = { on: K.on, set: (l, o) => flSet(k, l, o), name: K.name, ic: K.ic }; }

// ---- suyaklar: skin (Mixamo) yoki oddiy personaj bo'g'inlari ----
function flBones(c){
  const R = inkSkin(c), B = {};
  if (R && R.bones){ const ks = Object.keys(R.bones), f = re => { const n = ks.find(x => re.test(x)); return n ? R.bones[n] : null; };
    B.elL = f(/left.?fore.?arm$/i); B.wrL = f(/left.?hand$/i); B.elR = f(/right.?fore.?arm$/i); B.wrR = f(/right.?hand$/i);
    B.ftL = f(/left.?foot$/i); B.ftR = f(/right.?foot$/i); B.head = f(/head$/i); B.top = f(/headtop/i); B.chest = f(/spine2$/i) || f(/spine1$/i) || f(/spine$/i); }
  const j = c.j || {};
  for (const [a, b] of [["elL", "elL"], ["wrL", "wrL"], ["elR", "elR"], ["wrR", "wrR"], ["ftL", "anL"], ["ftR", "anR"], ["head", "head"], ["chest", "chest"]]) if (!B[a] && j[b]) B[a] = j[b];
  return B;
}
// ---- zarrachalar: bitta Points (bitta chizish), har birining rangi, o'lchami, shaffofligi ----
const FL_VS = `attribute float aSize; attribute float aAlpha; attribute vec3 aCol; uniform float uVH; varying vec3 vC; varying float vA;
void main(){ vC = aCol; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * projectionMatrix[1][1] * uVH * 0.5 / max(0.05, -mv.z); }`;
const FL_FS = `varying vec3 vC; varying float vA;
void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0 || vA < 0.003) discard; float a = pow(1.0 - d, 1.5);
  vec3 c = mix(vC, vec3(1.0), pow(1.0 - d, 5.0) * 0.55); gl_FragColor = vec4(c, a * vA); }`;
const _fv = new THREE.Vector2();
function flBodyMat(m, F, K){
  const mat = new THREE.MeshBasicMaterial({ color: K.body, fog: false, toneMapped: false, transparent: !!m.transparent, opacity: m.opacity == null ? 1 : m.opacity, alphaTest: m.alphaTest || 0, side: m.side });
  if (K.grad != null){ // tepada qora → oyoqlarda oq nur
    mat.onBeforeCompile = sh => { sh.uniforms.uFeet = F.uFeet; sh.uniforms.uH = F.uH; sh.uniforms.uGC = { value: new THREE.Color(K.grad) };
      sh.vertexShader = "varying float vWY;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n  vWY = (modelMatrix * vec4(transformed, 1.0)).y;");
      sh.fragmentShader = "varying float vWY; uniform float uFeet; uniform float uH; uniform vec3 uGC;\n" + sh.fragmentShader.replace("vec4 diffuseColor = vec4( diffuse, opacity );",
        "float gk = 1.0 - smoothstep(uFeet + uH * 0.03, uFeet + uH * 0.52, vWY); vec4 diffuseColor = vec4( mix(diffuse, uGC, gk * gk * (3.0 - 2.0 * gk)), opacity );"); };
    mat.customProgramCacheKey = () => "flgrad1"; }
  return mat;
}
function flApply(k, c){
  const K = FL.K[k], id = k + ":" + c.letter; if (FL.fx.has(id)) return;
  const F = { k, K, c, mats: [], g: new THREE.Group(), roots: inkRoots(c), B: flBones(c), P: [], acc: {}, uFeet: { value: 0 }, uH: { value: 1.7 } };
  for (const r of F.roots) r.traverse(o => { if (!o.isMesh || o.userData.inkSkip) return; F.mats.push([o, o.material]); o.material = Array.isArray(o.material) ? o.material.map(m => flBodyMat(m, F, K)) : flBodyMat(o.material, F, K); });
  const N = FL.N, geo = new THREE.BufferGeometry();
  F.pos = new Float32Array(N * 3); F.col = new Float32Array(N * 3); F.siz = new Float32Array(N); F.alp = new Float32Array(N);
  geo.setAttribute("position", new THREE.BufferAttribute(F.pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aCol", new THREE.BufferAttribute(F.col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aSize", new THREE.BufferAttribute(F.siz, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aAlpha", new THREE.BufferAttribute(F.alp, 1).setUsage(THREE.DynamicDrawUsage));
  F.uVH = { value: 800 };
  F.pts = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: FL_VS, fragmentShader: FL_FS, uniforms: { uVH: F.uVH }, transparent: true, depthWrite: false, fog: false }));
  F.pts.frustumCulled = false; F.pts.renderOrder = 7; F.g.add(F.pts);
  if (K.grad != null){ F.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: inkGlowTex(), color: 0xe8eeff, transparent: true, opacity: 0.28, depthWrite: false, fog: false, toneMapped: false })); F.aura.renderOrder = 3; F.g.add(F.aura); }
  scene.add(F.g); FL.fx.set(id, F);
}
function flRemove(k, letter){
  const id = k + ":" + letter, F = FL.fx.get(id); if (!F) return;
  for (const [o, m] of F.mats){ const cur = o.material; (Array.isArray(cur) ? cur : [cur]).forEach(x => x.dispose && x.dispose()); o.material = m; }
  scene.remove(F.g); F.pts.geometry.dispose(); F.pts.material.dispose(); if (F.aura) F.aura.material.dispose(); FL.fx.delete(id);
}
const _fa = V3(), _fb = V3(), _fh = V3(), _ft = V3(), _fc = V3();
const rnd = (a, b) => a + Math.random() * (b - a);
function flWP(o, out){ return o ? o.getWorldPosition(out) : null; }
function flEmit(F, p, v, life, size, kind){
  if (F.P.length >= FL.N - 24) return;
  F.P.push({ x: p.x, y: p.y, z: p.z, vx: v[0], vy: v[1], vz: v[2], t: 0, life, s: size, kind, w: Math.random() * 6.28 });
}
// qo'l: tirsak → bilak → kaft (bilakdan biroz oldinga)
function flArm(F, el, wr, rate, dt, s, cfg){
  if (!flWP(el, _fa) || !flWP(wr, _fb)) return;
  const key = el.uuid; F.acc[key] = (F.acc[key] || 0) + dt * rate;
  while (F.acc[key] >= 1){ F.acc[key] -= 1; const u = rnd(cfg.u0, 1.35);
    _fc.copy(_fa).lerp(_fb, u).add(V3(rnd(-1, 1) * 0.035 * s, rnd(-1, 1) * 0.03 * s, rnd(-1, 1) * 0.035 * s));
    flEmit(F, _fc, [rnd(-0.12, 0.12) * s, rnd(cfg.v0, cfg.v1) * s, rnd(-0.12, 0.12) * s], rnd(cfg.l0, cfg.l1), rnd(cfg.s0, cfg.s1) * s, 0); }
}
let _fLast = 0;
function flTick(dt){
  { const t = performance.now() / 1000, real = _fLast ? Math.min(0.1, t - _fLast) : 0; _fLast = t; if (!(recording && dt > 0)) dt = SHD.frozen ? 0 : real; FL.tm = (FL.tm || 0) + dt; }
  // yoqish / o'chirish
  for (const k in FL.K) for (const l of FL.K[k].on){ const id = k + ":" + l;
    if (!fxGate(l, k)){ if (FL.fx.has(id)) flRemove(k, l); continue; }
    const c = chars.find(x => x.letter === l && !x.isSprProxy), F = FL.fx.get(id);
    if (!c || !c.onStage){ if (F) flRemove(k, l); continue; }
    if (F && F.roots[0] !== inkRoots(c)[0]) flRemove(k, l);
    if (!FL.fx.has(id)) flApply(k, c); }
  try { renderer.getDrawingBufferSize(_fv); } catch (e){ _fv.set(800, 800); }
  for (const [id, F] of FL.fx){ const k = F.k, K = F.K, c = F.c;
    if (!K.on.has(c.letter) || !fxGate(c.letter, k)){ flRemove(k, c.letter); continue; }
    const h = c.height || 1.7, s = h / 1.7, B = F.B, tm = FL.tm; F.g.visible = c.root.visible !== false;
    F.uVH.value = _fv.y || 800; F.uFeet.value = c.pos.y; F.uH.value = h;
    const yaw = c.root.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), sx = Math.cos(yaw), sz = -Math.sin(yaw);
    inkHead(c, _fh);
    // --- emitterlar ---
    if (k === "cyan"){
      const cfg = { u0: 0.15, v0: 0.55, v1: 1.15, l0: 0.32, l1: 0.7, s0: 0.07, s1: 0.15 };
      flArm(F, B.elL, B.wrL, 85, dt, s, cfg); flArm(F, B.elR, B.wrR, 85, dt, s, cfg);
      F.acc.sp = (F.acc.sp || 0) + dt * 9;
      while (F.acc.sp >= 1){ F.acc.sp -= 1; const a = Math.random() * 6.283, r = rnd(0.15, 0.6) * s;
        flEmit(F, V3(c.pos.x + Math.cos(a) * r, c.pos.y + rnd(0.1, 1.15) * h, c.pos.z + Math.sin(a) * r), [rnd(-0.08, 0.08), rnd(0.08, 0.3), rnd(-0.08, 0.08)], rnd(1.6, 3), rnd(0.022, 0.04) * s, 1); }
    } else {
      // boshdagi olov — sochdek tepaga va orqaga oqadi
      if (!flWP(B.top, _ft)) _ft.copy(_fh).add(V3(0, 0.1 * s, 0));
      F.acc.hd = (F.acc.hd || 0) + dt * 150;
      while (F.acc.hd >= 1){ F.acc.hd -= 1; const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 0.1 * s;
        _fc.copy(_fh).lerp(_ft, rnd(0.2, 1.1)).add(V3(Math.cos(a) * r - fx * 0.03 * s, rnd(-0.02, 0.05) * s, Math.sin(a) * r - fz * 0.03 * s));
        const back = rnd(0.12, 0.38) * s;
        flEmit(F, _fc, [-fx * back + rnd(-0.08, 0.08) * s, rnd(0.65, 1.25) * s, -fz * back + rnd(-0.08, 0.08) * s], rnd(0.35, 0.75), rnd(0.1, 0.2) * s, 0); }
      const cfg = { u0: 0.3, v0: 0.4, v1: 0.85, l0: 0.25, l1: 0.55, s0: 0.05, s1: 0.1 };
      flArm(F, B.elL, B.wrL, 38, dt, s, cfg); flArm(F, B.elR, B.wrR, 38, dt, s, cfg);
      for (const ft of [B.ftL, B.ftR]){ if (!flWP(ft, _fa)) continue; const key = "f" + ft.uuid; F.acc[key] = (F.acc[key] || 0) + dt * 26;
        while (F.acc[key] >= 1){ F.acc[key] -= 1; _fc.copy(_fa).add(V3(rnd(-0.07, 0.07) * s, rnd(-0.04, 0.12) * s, rnd(-0.07, 0.07) * s));
          flEmit(F, _fc, [rnd(-0.06, 0.06) * s, rnd(0.3, 0.65) * s, rnd(-0.06, 0.06) * s], rnd(0.25, 0.5), rnd(0.05, 0.1) * s, 0); } }
      F.acc.sp = (F.acc.sp || 0) + dt * 5;
      while (F.acc.sp >= 1){ F.acc.sp -= 1; const a = Math.random() * 6.283, r = rnd(0.12, 0.5) * s;
        flEmit(F, V3(c.pos.x + Math.cos(a) * r, c.pos.y + rnd(0.05, 1.2) * h, c.pos.z + Math.sin(a) * r), [rnd(-0.06, 0.06), rnd(0.1, 0.3), rnd(-0.06, 0.06)], rnd(1.2, 2.4), rnd(0.02, 0.035) * s, 1); }
      F.aura.position.copy(c.pos).add(V3(0, h * 0.5, 0)); F.aura.scale.set(h * 0.95, h * 1.3, 1);
    }
    // --- yozish: avval doimiy nuqtalar (ko'zlar, ko'krak izi), keyin zarrachalar ---
    let n = 0; const put = (x, y, z, col, size, al) => { const i = n++; F.pos[i * 3] = x; F.pos[i * 3 + 1] = y; F.pos[i * 3 + 2] = z;
      F.col[i * 3] = col[0]; F.col[i * 3 + 1] = col[1]; F.col[i * 3 + 2] = col[2]; F.siz[i] = size; F.alp[i] = al; };
    const fl = 0.9 + Math.sin(tm * 6.1) * 0.06 + Math.sin(tm * 11.7) * 0.04;
    for (let i = 0; i < 2; i++){ const q = i ? 1 : -1, px = _fh.x + (fx * 0.105 + sx * q * 0.05) * s, py = _fh.y + 0.012 * s, pz = _fh.z + (fz * 0.105 + sz * q * 0.05) * s;
      put(px, py, pz, K.eyeG, 0.2 * s * fl, 0.55);
      for (const d of [-1, 0, 1]) put(px + sx * d * 0.014 * s, py - Math.abs(d) * 0.003 * s, pz + sz * d * 0.014 * s, K.eye, (d ? 0.035 : 0.05) * s, 1); }
    if (k === "cyan" && flWP(B.chest, _fc)){ // ko'krakdagi qiya ko'k iz
      const cx = _fc.x + fx * 0.13 * s, cy = _fc.y - 0.02 * s, cz = _fc.z + fz * 0.13 * s;
      put(cx, cy, cz, K.C1, 0.22 * s, 0.35);
      for (let i = 0; i < 9; i++){ const u = i / 8 - 0.5, w = 1 - Math.abs(u) * 1.6;
        put(cx + sx * u * 0.2 * s, cy + u * 0.16 * s, cz + sz * u * 0.2 * s, K.C0, (0.018 + w * 0.03) * s, 0.95); } }
    for (let i = F.P.length - 1; i >= 0; i--){ const p = F.P[i]; p.t += dt;
      if (p.t >= p.life){ F.P[i] = F.P[F.P.length - 1]; F.P.pop(); continue; }
      const u = p.t / p.life;
      if (p.kind === 0){ p.vy += dt * 0.6 * s; p.vx *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5; p.x += Math.sin(tm * 9 + p.w) * dt * 0.08 * s; }
      else { p.x += Math.sin(tm * 1.7 + p.w) * dt * 0.05; p.z += Math.cos(tm * 1.3 + p.w) * dt * 0.05; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    for (const p of F.P){ if (n >= FL.N) break; const u = p.t / p.life;
      if (p.kind === 0){ // alanga: oq yadro → asosiy rang → to'q, kichrayib so'nadi
        const a = u < 0.35 ? u / 0.35 : (u - 0.35) / 0.65, A = u < 0.35 ? K.C0 : K.C1, Bc = u < 0.35 ? K.C1 : K.C2;
        put(p.x, p.y, p.z, [A[0] + (Bc[0] - A[0]) * a, A[1] + (Bc[1] - A[1]) * a, A[2] + (Bc[2] - A[2]) * a], p.s * (1 - u * 0.75) * Math.min(1, p.t / 0.06), Math.min(1, (1 - u) * 1.6) * 0.95); }
      else put(p.x, p.y, p.z, K.C0, p.s, (0.55 + 0.45 * Math.sin(tm * 8 + p.w * 3)) * Math.min(1, (1 - u) * 3, p.t * 4)); }
    const g = F.pts.geometry; g.setDrawRange(0, n);
    for (const a of ["position", "aCol", "aSize", "aAlpha"]){ const at = g.attributes[a]; at.needsUpdate = true; }
  }
}
{ const base = simStep; simStep = function(dt){ base(dt); try { flTick(dt); } catch (e){ console.warn("flame", e); } }; }

// ---- ✨ Effektlar bo'limiga qatorlar ----
(function flUi(){
  const msg = $("fxMsg"); if (!msg) return;
  const nm = c => c.isMonster ? (c.d.tag || "👹") + " " + c.d.name : c.letter;
  const st = document.createElement("style");
  st.textContent = `#vtBox .vtClip.fx.fx-cyan{background:linear-gradient(#1aa6c4,#0b5e78)}#vtBox .vtClip.fx.fx-white{background:linear-gradient(#cfd6e6,#8e97ab);color:#111}
.neNode.fx-cyan .nh{background:#11708a!important}.neNode.fx-white .nh{background:#7d8597!important}.flRow{border-top:1px solid var(--line);margin-top:8px;padding-top:6px}`;
  document.head.appendChild(st);
  let after = msg;
  for (const k in FL.K){ const K = FL.K[k], d = document.createElement("div"); d.className = "flRow";
    d.innerHTML = `<div style="font-weight:600;margin:2px 0 4px">${K.name}</div><div class="msg" style="margin:0 0 6px">${K.desc} Videoga ham yoziladi.</div>
      <div id="flList_${k}" class="row" style="gap:6px;flex-wrap:wrap"></div><div class="msg" id="flMsg_${k}"></div>`;
    after.after(d); after = d; }
  function fill(){
    const L = chars.filter(c => c.onStage && !c.isSprProxy);
    for (const k in FL.K){ const K = FL.K[k], el = $("flList_" + k); if (!el) continue;
      const sig = L.map(c => c.letter + (K.on.has(c.letter) ? 1 : 0)).join(); if (el.dataset.sig === sig) continue; el.dataset.sig = sig;
      el.innerHTML = L.length ? "" : `<span style="color:#888">sahnada personaj yo'q</span>`;
      for (const c of L){ const b = document.createElement("button"), on = K.on.has(c.letter);
        b.className = on ? "primary" : "small"; b.textContent = K.ic + (on ? " ✔ " : " ") + nm(c);
        b.title = on ? "Effektni olib tashlash" : K.name + " effektini biriktirish";
        b.onclick = () => { flSet(k, c.letter, !K.on.has(c.letter)); try { fxAuto(); } catch (e){} const il = $("fxList"); if (il) il.dataset.sig = ""; VT.sig = ""; NE.dirty = true;
          setMsg("flMsg_" + k, K.on.has(c.letter) ? `${K.ic} ${nm(c)}: ${K.name} effekti biriktirildi.` : `${nm(c)}: effekt olib tashlandi.`, "ok"); fill(); };
        el.appendChild(b); } }
  }
  fill(); setInterval(fill, 700);
  const h = $("h-fx"); if (h && h.nextElementSibling) { const t = h.nextElementSibling; if (/Soya-siyoh/.test(t.textContent)) t.textContent = "👻 Soya-siyoh"; }
})();
