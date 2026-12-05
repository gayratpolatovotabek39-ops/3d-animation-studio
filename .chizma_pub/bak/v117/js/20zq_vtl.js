/* ================= 👻 Soya-siyoh effekti + 🎞 Video montaj kabi timeline =================
   👻 Soya effekti (personajga biriktiriladi): tana qop-qora siyohga aylanadi, ko'zlari oq nur bilan yonadi,
      tanadan siyoh tomchilari uzilib, cho'zilib tepaga uchib ketadi (ba'zilari pastga tomadi), atrofida qora tuman.
      Timeline'da personaj qatoridagi 👻 tugmasi yoki «👻» bilan yoqiladi/o'chiriladi. Videoga ham yoziladi.
   🎞 Timeline (sahna ostida, video montaj dasturi kabi): har personaj va har kamera — alohida qator (dorojka).
      • ✏ Yo'l — shu personaj (kamera) uchun yerga traektoriya chizasiz; tugatganda u timeline'ga ko'k klip bo'lib tushadi
        (kursor turgan kadrdan). Klipni sudrab surasiz — qachon yura boshlaydi; o'ng chetini tortasiz — qancha vaqtda yetib boradi.
      • ＋ Harakat — kursor turgan kadrga yashil klip (qo'l silkitsin, musht ursin…). Sudrab qayerda bajarishini o'zgartirasiz.
      • Klipni bosib tanlang → Delete — o'chirish; harakatni ikki marta bosish — matnini o'zgartirish.
      • Yuqoridagi o'lchagich yoki bo'sh joyni bosing/sudrang — kursor (kadr). ▶ / Probel — o'ynatish. Ctrl+g'ildirak — kattalashtirish.
   Ma'lumot: BL.dir ({k:"tr", f, f2, tid} va {k:"act", f, line}) — rejissyor dvigateli (20zj) bajaradi, ▶ va video yozishda bir xil. */

/* ======================= 👻 SOYA-SIYOH EFFEKTI (GIF uslubida) =======================
   Tana — to'q siyoh-ko'k (deyarli qora), ko'zlar — oq yadro + iliq to'q sariq nur. Tanadan suyuq siyoh
   «paypaslagichlari» o'sib chiqadi: to'lqinlanib tepaga egiladi, uchida dumaloq tomchi; tomchi uzilib
   tepaga suzib ketadi, paypaslagich qaytib tortiladi. Uchlari va ko'zlar atrofida yumshoq iliq nur. */
const SHD = { on: new Set(), fx: new Map(), geo: new THREE.SphereGeometry(1, 10, 8), glowTex: null, NT: 9, NS: 18, ND: 48, col: 0x0b0918, gate: () => true };
try { (JSON.parse(localStorage.getItem("chizma_ink_v1") || "[]") || []).forEach(l => SHD.on.add(l)); } catch (e){}
const shdSave = () => { try { localStorage.setItem("chizma_ink_v1", JSON.stringify([...SHD.on])); } catch (e){} };
function inkGlowTex(){
  if (SHD.glowTex) return SHD.glowTex;
  const cv = document.createElement("canvas"); cv.width = cv.height = 64; const x = cv.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.3, "rgba(255,255,255,.6)"); g.addColorStop(0.65, "rgba(255,255,255,.15)"); g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); SHD.glowTex = new THREE.CanvasTexture(cv); return SHD.glowTex;
}
function inkSkin(c){ try { const R = typeof activeSkin === "function" ? activeSkin(c) : null; return R && R.model && R.model.visible ? R : null; } catch (e){ return null; } }
function inkRoots(c){ const R = inkSkin(c); return R ? [R.model] : [c.root]; }
function inkHead(c, out){
  const R = inkSkin(c), hb = R && R.bones && (R.bones.Head || R.bones.HeadTop_End);
  if (hb){ hb.getWorldPosition(out); if (R.bones.Head && R.bones.HeadTop_End){ const t = V3(); R.bones.HeadTop_End.getWorldPosition(t); out.lerp(t, 0.35); } return out; }
  if (c.j && c.j.head){ c.j.head.getWorldPosition(out); return out; }
  return out.copy(c.pos).add(V3(0, (c.height || 1.7) * 0.9, 0));
}
// paypaslagich qayerdan chiqadi: suyak (skin) yoki tanadagi nuqta
function inkAnchor(F){
  const c = F.c, R = inkSkin(c);
  if (R && R.bones){ const B = Object.entries(R.bones).filter(([n]) => /spine|neck|head|shoulder|arm|leg|hips/i.test(n) && !/end|toe|hand|finger/i.test(n)).map(x => x[1]);
    if (B.length) return { bone: B[(Math.random() * B.length) | 0] }; }
  const h = c.height || 1.7, a = Math.random() * 6.283;
  return { loc: V3(Math.cos(a) * 0.13, 0.25 + Math.random() * h * 0.72, Math.sin(a) * 0.1) };
}
function inkAnchorPos(F, T, out){
  if (T.an.bone) return T.an.bone.getWorldPosition(out);
  const c = F.c, y = c.root.rotation.y, l = T.an.loc;
  return out.set(c.pos.x + l.x * Math.cos(y) + l.z * Math.sin(y), c.pos.y + l.y, c.pos.z - l.x * Math.sin(y) + l.z * Math.cos(y));
}
function inkNewTendril(F, T, delay){
  const c = F.c, h = c.height || 1.7, s = h / 1.7;
  T.an = inkAnchor(F); T.t = -(delay || 0); T.grow = 0.5 + Math.random() * 0.4; T.hold = 0.5 + Math.random() * 0.9; T.back = 0.45;
  T.len = (0.22 + Math.random() * 0.38) * s; T.r = (0.022 + Math.random() * 0.02) * s; T.ph = Math.random() * 6.28; T.wf = 2.5 + Math.random() * 2;
  const a = Math.random() * 6.283; T.dir = V3(Math.cos(a) * 0.55, 0.75 + Math.random() * 0.5, Math.sin(a) * 0.55).normalize(); T.dropped = false;
}
function inkApply(c){
  if (SHD.fx.has(c.letter)) return;
  const F = { c, mats: [], g: new THREE.Group(), roots: inkRoots(c), T: [], D: [] };
  const dark = m => new THREE.MeshBasicMaterial({ color: SHD.col, fog: false, toneMapped: false, transparent: !!m.transparent, opacity: m.opacity == null ? 1 : m.opacity, alphaTest: m.alphaTest || 0, side: m.side });
  for (const r of F.roots) r.traverse(o => { if (!o.isMesh || o.userData.inkSkip) return; F.mats.push([o, o.material]); o.material = Array.isArray(o.material) ? o.material.map(dark) : dark(o.material); });
  // siyoh: bitta InstancedMesh (paypaslagich bo'g'inlari + uzilgan tomchilar)
  F.inst = new THREE.InstancedMesh(SHD.geo, new THREE.MeshBasicMaterial({ color: SHD.col, fog: false, toneMapped: false }), SHD.NT * SHD.NS + SHD.ND);
  F.inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage); F.inst.frustumCulled = false; F.g.add(F.inst);
  // iliq nurlar (uchlar va ko'zlar atrofida) — oq fonda ham ko'rinishi uchun oddiy aralashma
  const spr = (col, op) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: inkGlowTex(), color: col, transparent: true, opacity: op, depthWrite: false, fog: false, toneMapped: false })); s.renderOrder = 4; F.g.add(s); return s; };
  F.halo = []; for (let i = 0; i < SHD.NT; i++) F.halo.push(spr(0xd9873f, 0));
  F.eyeH = [spr(0xf0a050, 0.55), spr(0xf0a050, 0.55)]; F.eyes = [spr(0xffffff, 1), spr(0xffffff, 1)];
  F.eyes.forEach(e => { e.material.depthTest = true; e.renderOrder = 6; });
  F.aura = spr(0x241c3a, 0.22);
  for (let i = 0; i < SHD.NT; i++){ const T = {}; inkNewTendril(F, T, Math.random() * 1.5); F.T.push(T); }
  scene.add(F.g); SHD.fx.set(c.letter, F);
}
function inkRemove(letter){
  const F = SHD.fx.get(letter); if (!F) return;
  for (const [o, m] of F.mats){ const cur = o.material; (Array.isArray(cur) ? cur : [cur]).forEach(x => x.dispose && x.dispose()); o.material = m; }
  scene.remove(F.g); F.inst.material.dispose(); F.inst.dispose && F.inst.dispose();
  F.g.children.forEach(s => s.isSprite && s.material.dispose()); SHD.fx.delete(letter);
}
function inkSet(letter, on){
  if (on) SHD.on.add(letter); else { SHD.on.delete(letter); inkRemove(letter); } shdSave();
}
const _ih = V3(), _ip = V3(), _iq = V3(), _iUp = V3(0, 1, 0), _iM = new THREE.Matrix4(), _iQ = new THREE.Quaternion(), _iS = V3(), _iZ = new THREE.Matrix4().makeScale(0, 0, 0);
let _iLast = 0;
function inkTick(dt){
  { const t = performance.now() / 1000, real = _iLast ? Math.min(0.1, t - _iLast) : 0; _iLast = t; if (!(recording && dt > 0)) dt = SHD.frozen ? 0 : real; SHD.tm = (SHD.tm || 0) + dt; }
  for (const l of SHD.on){ if (!SHD.gate(l)){ if (SHD.fx.has(l)) inkRemove(l); continue; } const c = chars.find(x => x.letter === l && !x.isSprProxy); const F = SHD.fx.get(l);
    if (!c || !c.onStage){ if (F) inkRemove(l); continue; }
    if (F && (F.roots[0] !== inkRoots(c)[0])){ inkRemove(l); }
    if (!SHD.fx.has(l)) inkApply(c); }
  for (const [l, F] of SHD.fx){ if (!SHD.on.has(l) || !SHD.gate(l)){ inkRemove(l); continue; }
    const c = F.c, h = c.height || 1.7, s = h / 1.7; F.g.visible = c.root.visible !== false;
    // ko'zlar
    inkHead(c, _ih); const yaw = c.root.rotation.y, fx = Math.sin(yaw), fz = Math.cos(yaw), sx = Math.cos(yaw), sz = -Math.sin(yaw);
    const fl = 0.9 + Math.sin(SHD.tm * 6.1) * 0.06 + Math.sin(SHD.tm * 11.7) * 0.04;
    for (let i = 0; i < 2; i++){ const k = i ? 1 : -1, px = _ih.x + (fx * 0.105 + sx * k * 0.048) * s, py = _ih.y + 0.012 * s, pz = _ih.z + (fz * 0.105 + sz * k * 0.048) * s;
      F.eyes[i].position.set(px, py, pz); F.eyes[i].scale.setScalar(0.075 * s * fl * (i ? 0.85 : 1));
      F.eyeH[i].position.set(px, py, pz); F.eyeH[i].scale.setScalar(0.26 * s * fl); }
    F.aura.position.copy(c.pos).add(V3(0, h * 0.55, 0)); F.aura.scale.set(h * 0.9, h * 1.25, 1);
    // tomchilar tanadan alohida uchib chiqadi (paypaslagich yo'q)
    F.acc = (F.acc || 0) + dt * 9;
    while (F.acc >= 1){ F.acc -= 1; const T = F.T[(Math.random() * F.T.length) | 0]; T.an = inkAnchor(F); const a = Math.random() * 6.283;
      T.dir = V3(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize(); T.len = 0; T.r = (0.02 + Math.random() * 0.03) * s; inkDrop(F, T); }
    F.halo.forEach(H => { H.material.opacity = 0; });
    // uzilgan tomchilar (n — instance sanagichi; avval e'lon qilinmagani uchun tomchilar umuman chiqmay qolardi)
    let n = 0;
    for (let i = 0; i < SHD.ND; i++){ const d = F.D[i];
      if (!d || d.t >= d.life){ F.inst.setMatrixAt(n++, _iZ); continue; }
      d.t += dt; const u = d.t / d.life; d.v.y += dt * 0.55; d.p.addScaledVector(d.v, dt); d.p.x += Math.sin(SHD.tm * 2.3 + d.w) * dt * 0.06;
      const r = d.r * (1 - u * 0.7) * Math.min(1, d.t / 0.15); _iS.set(r * 0.9, r * (1.2 + d.v.y * 0.6), r * 0.9); _iM.compose(d.p, _iQ.identity(), _iS); F.inst.setMatrixAt(n++, _iM); }
    F.inst.count = n; F.inst.instanceMatrix.needsUpdate = true;
  }
}
function inkDrop(F, T){
  const s = (F.c.height || 1.7) / 1.7; let k = F.D.findIndex(d => !d || d.t >= d.life); if (k < 0) k = (Math.random() * SHD.ND) | 0;
  const p = V3(); inkAnchorPos(F, T, p); p.addScaledVector(T.dir, T.len); p.y += 0.02 * s;
  F.D[k] = { p, v: V3(T.dir.x * 0.18, 0.55 + Math.random() * 0.45, T.dir.z * 0.18), r: T.r * (1.1 + Math.random() * 0.5), t: 0, life: 1.4 + Math.random() * 1.2, w: Math.random() * 6 };
  if (Math.random() < 0.5){ const q = F.D.findIndex(d => !d || d.t >= d.life); if (q >= 0) F.D[q] = { p: p.clone().add(V3((Math.random() - .5) * .06, .05, (Math.random() - .5) * .06)), v: V3(0, 0.7 + Math.random() * 0.4, 0), r: T.r * 0.45, t: 0, life: 1.2, w: Math.random() * 6 }; }
}
{ const base = simStep; simStep = function(dt){ base(dt); try { inkTick(dt); } catch (e){ console.warn("ink", e); } }; }

/* ======================= 🎞 VIDEO MONTAJ TIMELINE ======================= */
const VT = { ppf: 4, sel: null, drag: null, sig: "", wait: null, lab: 150 };
(function vtBuild(){
  const jl = $("jlBox"); if (!jl) return;
  const trRow = $("jlWho") && $("jlWho").closest(".r"); if (trRow) trRow.style.display = "none";
  const st = document.createElement("style");
  st.textContent = `#vtBox{display:flex;flex-direction:column;background:#1b1b1b;border:1px solid #111;border-radius:6px;overflow:hidden}
#vtBar{display:flex;align-items:center;gap:6px;padding:4px 8px;background:#262626;flex-wrap:wrap}
#vtBar .tc{font:600 13px monospace;color:#9fd0ff;min-width:150px}#vtBar input[type=number]{width:52px}
#vtScroll{position:relative;overflow:auto;max-height:230px;min-height:90px}
#vtIn{position:relative}
.vtRow{display:flex;height:50px;border-bottom:1px solid #111}
.vtRow.rul{height:22px;position:sticky;top:0;z-index:4;background:#202020}
.vtLab{position:sticky;left:0;z-index:3;width:150px;flex:none;background:#2a2a2a;border-right:1px solid #111;display:flex;align-items:center;gap:3px;padding:0 4px;font-size:12px;overflow:hidden;white-space:nowrap}
.vtLab .n{flex:1;overflow:hidden;text-overflow:ellipsis}.vtLab button,.vtLab select{padding:1px 4px!important;font-size:11px!important}
.vtLane{position:relative;flex:none;background:repeating-linear-gradient(90deg,transparent 0 calc(var(--sec) - 1px),#2a2a2a calc(var(--sec) - 1px) var(--sec))}
.vtRow.rul .vtLane{background:none;cursor:ew-resize}
.vtTick{position:absolute;top:0;bottom:0;border-left:1px solid #444;font:10px monospace;color:#8a8a8a;padding-left:3px;pointer-events:none}
.vtClip{position:absolute;top:3px;height:21px;border-radius:5px;font-size:11px;color:#fff;display:flex;align-items:center;padding:0 6px;overflow:hidden;white-space:nowrap;cursor:grab;box-sizing:border-box;border:1px solid rgba(0,0,0,.5);user-select:none}
.vtClip.tr{background:linear-gradient(#3f7fc4,#2c5f99)}.vtClip.cam{background:linear-gradient(#c4703f,#99512c)}.vtClip.act{background:linear-gradient(#4f9a45,#3a7633);top:26px}
.vtClip.sel{outline:2px solid #fff;outline-offset:-1px}.vtClip .rs{position:absolute;right:0;top:0;bottom:0;width:7px;cursor:ew-resize;background:rgba(255,255,255,.25)}
#vtHead{position:absolute;top:0;bottom:0;width:2px;background:#ff4d4d;z-index:5;pointer-events:none}
#vtHead::before{content:"";position:absolute;top:0;left:-5px;border:6px solid transparent;border-top:8px solid #ff4d4d}
.vtLab .ink.on{background:#5a3a8a!important;color:#fff}`;
  document.head.appendChild(st);
  const box = document.createElement("div"); box.id = "vtBox";
  box.innerHTML = `<div id="vtBar"><b style="color:#9fe08f">🎞 Timeline</b>
      <button id="vtFirst" title="Boshiga">⏮</button><button id="vtPlay" title="O'ynatish / to'xtatish (Probel)">▶</button>
      <span class="tc" id="vtTc"></span>
      <label>Uzunligi <input type="number" id="vtLen" min="1" step="1"> s</label>
      <button id="vtZo" title="Kichraytirish">−</button><button id="vtZi" title="Kattalashtirish">＋</button>
      <button id="vtDel" title="Tanlangan klipni o'chirish (Delete)">🗑</button>
      <span id="vtMsg" style="color:#a9a9a9;font-size:12px"></span></div>
    <div id="vtScroll"><div id="vtIn"><div id="vtHead"></div></div></div>`;
  jl.appendChild(box);
  $("vtFirst").onclick = () => { BL.playing = false; blSetFrame(BL.start); };
  $("vtPlay").onclick = () => { if (TR.edit) trStop(); blPlay(); };
  $("vtLen").onchange = e => { const s = Math.max(1, +e.target.value || 10); BL.end = Math.round(BL.start + s * BL.fps); blSave(); VT.sig = ""; };
  $("vtZi").onclick = () => { VT.ppf = Math.min(24, VT.ppf * 1.4); VT.sig = ""; };
  $("vtZo").onclick = () => { VT.ppf = Math.max(0.6, VT.ppf / 1.4); VT.sig = ""; };
  $("vtDel").onclick = () => vtDelSel();
  $("vtScroll").addEventListener("wheel", e => { if (!e.ctrlKey) return; e.preventDefault(); VT.ppf = Math.max(0.6, Math.min(24, VT.ppf * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); VT.sig = ""; }, { passive: false });
})();
const vtMsg = t => { const m = $("vtMsg"); if (m) m.textContent = t; };
const vtX = f => VT.lab + (f - BL.start) * VT.ppf;
const vtF = x => Math.max(BL.start, Math.round(BL.start + (x - VT.lab) / VT.ppf));
function vtRows(){
  const R = [];
  for (const c of chars) if (c.onStage && !c.isSprProxy) R.push({ who: c.letter, name: c.isMonster ? (c.d.tag || "👹") + " " + c.d.name : "👤 " + c.letter, ch: c });
  cams.forEach((k, i) => R.push({ who: "CAM:" + (i + 1), name: "🎥 Kamera " + (i + 1), cam: true }));
  // ega sahnada bo'lmasa ham klipi bor qatorlar
  for (const e of BL.dir){ const w = e.k === "tr" ? (dirTraj(e.tid) || {}).who : dirSubj(e.line); if (w && !R.some(r => r.who === w)) R.push({ who: w, name: "⚠ " + trWhoName(w), off: true }); }
  return R;
}
const vtClipsOf = w => BL.dir.filter(e => e.k === "tr" ? (dirTraj(e.tid) || {}).who === w && dirTraj(e.tid).place === rdPlace() : dirSubj(e.line) === w);
function vtRender(){
  const rows = vtRows(), sig = JSON.stringify([rows.map(r => r.who + (r.off ? "!" : "")), BL.dir, VT.ppf, BL.start, BL.end, BL.fps, [...SHD.on], VT.sel && BL.dir.indexOf(VT.sel), TR.edit, VT.wait && VT.wait.who]);
  if (sig === VT.sig) return; VT.sig = sig;
  const inn = $("vtIn"), head = $("vtHead"), W = (BL.end - BL.start + BL.fps * 2) * VT.ppf;
  inn.innerHTML = ""; inn.appendChild(head); inn.style.width = (VT.lab + W) + "px"; $("vtLen").value = Math.round((BL.end - BL.start) / BL.fps);
  const lane = () => { const l = document.createElement("div"); l.className = "vtLane"; l.style.width = W + "px"; l.style.setProperty("--sec", (BL.fps * VT.ppf) + "px"); return l; };
  // o'lchagich
  const ru = document.createElement("div"); ru.className = "vtRow rul"; const rl = document.createElement("div"); rl.className = "vtLab"; rl.textContent = "⏱ soniya"; const rL = lane();
  const step = VT.ppf * BL.fps < 40 ? 5 : VT.ppf * BL.fps < 70 ? 2 : 1;
  for (let s = 0; s * BL.fps <= BL.end - BL.start + BL.fps; s += step){ const t = document.createElement("div"); t.className = "vtTick"; t.style.left = (s * BL.fps * VT.ppf) + "px"; t.textContent = s + "s"; rL.appendChild(t); }
  ru.append(rl, rL); inn.appendChild(ru);
  if (!rows.length){ const r = document.createElement("div"); r.className = "vtRow"; r.innerHTML = `<div class="vtLab" style="width:auto;position:static;background:none;color:#9a9a9a">Personajni yuqoridan tanlab sahnaga qo'ying — shu yerda uning qatori paydo bo'ladi. Kamera uchun «Kameralar» bo'limi yoki 🎥 tugma.</div>`; inn.appendChild(r); }
  for (const R of rows){
    const row = document.createElement("div"); row.className = "vtRow"; const lab = document.createElement("div"); lab.className = "vtLab";
    const n = document.createElement("span"); n.className = "n"; n.textContent = R.name; n.title = R.name; lab.appendChild(n);
    if (!R.off){
      const bY = document.createElement("button"); bY.textContent = VT.wait && VT.wait.who === R.who ? "✔" : "✏"; bY.title = VT.wait && VT.wait.who === R.who ? "Yo'lni tugatish (Enter)" : "Shu " + (R.cam ? "kamera" : "personaj") + " uchun yo'l chizish — tugagach timeline'ga klip bo'lib tushadi";
      bY.onclick = () => vtDraw(R.who); lab.appendChild(bY);
      if (!R.cam){
        const sA = document.createElement("select"); sA.title = "Kursor turgan kadrga harakat qo'shish";
        sA.innerHTML = `<option value="">＋ Harakat</option>` + SQ_ACTS.map((a, i) => `<option value="${i}">${a[0]}</option>`).join("");
        sA.onchange = () => { const i = sA.value; sA.value = ""; if (i !== "") vtAddAct(R, +i); }; lab.appendChild(sA);
        const bI = document.createElement("button"); bI.textContent = "👻"; bI.className = "ink" + (SHD.on.has(R.who) ? " on" : ""); bI.title = "Soya-siyoh effekti (qora tana, nurli ko'zlar, uchuvchi siyoh tomchilari)";
        bI.onclick = () => { inkSet(R.who, !SHD.on.has(R.who)); VT.sig = ""; vtMsg(SHD.on.has(R.who) ? "👻 " + R.name + ": soya effekti yoqildi." : "Soya effekti o'chirildi."); }; lab.appendChild(bI); }
    }
    const L = lane();
    for (const e of vtClipsOf(R.who)){
      const d = document.createElement("div"); const isTr = e.k === "tr";
      d.className = "vtClip " + (isTr ? (R.cam ? "cam" : "tr") : "act") + (VT.sel === e ? " sel" : "");
      const f2 = isTr ? (e.f2 > e.f ? e.f2 : e.f + vtEst(dirTraj(e.tid))) : e.f + Math.round(1.5 * BL.fps);
      d.style.left = ((e.f - BL.start) * VT.ppf) + "px"; d.style.width = Math.max(14, (f2 - e.f) * VT.ppf) + "px";
      d.textContent = isTr ? (R.cam ? "🎥 " : "🧭 ") + e.tid + "-yo'l · " + ((f2 - e.f) / BL.fps).toFixed(1) + " s" : "🎭 " + e.line.replace(new RegExp("^" + R.who.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+"), "");
      d.title = isTr ? "Sudrang — boshlanish vaqti; o'ng chetini torting — yetib borish vaqti" : "Sudrang — qachon bajarishi; ikki marta bosing — o'zgartirish";
      if (isTr){ const rs = document.createElement("div"); rs.className = "rs"; d.appendChild(rs); }
      d.addEventListener("pointerdown", ev => vtDown(ev, e, ev.target.classList.contains("rs") ? "rs" : "mv", f2));
      if (!isTr) d.addEventListener("dblclick", () => vtEditAct(e));
      L.appendChild(d); }
    row.append(lab, L); inn.appendChild(row);
  }
}
function vtEst(t){ if (!t) return 5 * BL.fps; let L = 0; for (let i = 1; i < t.pts.length; i++) L += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][2] - t.pts[i - 1][2]);
  return Math.max(BL.fps, Math.round(L / (isCamWho(t.who) ? (+t.camSpd || 3) : t.run ? 4.2 : 1.7) * BL.fps)); }
// sudrash
function vtDown(ev, e, mode, f2){
  ev.stopPropagation(); ev.preventDefault(); VT.sel = e; VT.sig = "";
  VT.drag = { e, mode, x: ev.clientX, f: e.f, f2: e.k === "tr" ? f2 : null, moved: false };
  window.addEventListener("pointermove", vtMove); window.addEventListener("pointerup", vtUp, { once: true });
}
function vtMove(ev){ const D = VT.drag; if (!D) return; const df = Math.round((ev.clientX - D.x) / VT.ppf); if (df) D.moved = true;
  if (D.mode === "mv"){ D.e.f = Math.max(BL.start, D.f + df); if (D.e.k === "tr" && D.e.f2 > 0) D.e.f2 = D.e.f + (D.f2 - D.f); }
  else D.e.f2 = Math.max(D.e.f + Math.round(BL.fps * 0.3), D.f2 + df);
  vtMsg(D.e.k === "tr" ? `${(D.e.f - BL.start) / BL.fps}s dan → ${((D.e.f2 || D.f2) - BL.start) / BL.fps}s gacha`.replace(/(\.\d)\d+/g, "$1") : `${((D.e.f - BL.start) / BL.fps).toFixed(1)} s (${D.e.f}-kadr)`);
  VT.sig = ""; vtRender(); }
function vtUp(){ window.removeEventListener("pointermove", vtMove); const D = VT.drag; VT.drag = null; if (!D) return;
  if (D.e.k === "tr" && D.mode === "mv" && !(D.e.f2 > D.e.f)) D.e.f2 = null;
  BL.dir.sort((a, b) => a.f - b.f); dirExtendEnd(Math.max(D.e.f, D.e.f2 || 0) + BL.fps); dirSave(); VT.sig = ""; }
function vtDelSel(){ const e = VT.sel; if (!e) { vtMsg("Avval klipni bosib tanlang."); return; } const i = BL.dir.indexOf(e); if (i >= 0) BL.dir.splice(i, 1);
  VT.sel = null; dirSave(); VT.sig = ""; vtMsg("Klip o'chirildi."); }
// kursor: o'lchagich yoki bo'sh joy
(function vtScrub(){
  const sc = $("vtScroll"); if (!sc) return; let on = false;
  const at = ev => { const r = $("vtIn").getBoundingClientRect(), x = ev.clientX - r.left; if (x < VT.lab) return; BL.playing = false; blSetFrame(Math.min(BL.end, vtF(x))); };
  sc.addEventListener("pointerdown", ev => { if (ev.target.closest(".vtClip, .vtLab")) return; VT.sel = null; VT.sig = ""; on = true; sc.setPointerCapture(ev.pointerId); at(ev); });
  sc.addEventListener("pointermove", ev => { if (on) at(ev); });
  sc.addEventListener("pointerup", () => on = false);
})();
// yo'l chizish → klip
function vtDraw(who){
  if (VT.wait){ if (TR.edit) trStop(); return; }
  if (TR.edit) trStop();
  const tw = $("trWho"); if (typeof trWhoRefresh === "function") trWhoRefresh();
  if (![...tw.options].some(o => o.value === who)){ const o = document.createElement("option"); o.value = who; o.textContent = who; tw.appendChild(o); }
  tw.value = who; const before = TR.seq; $("trNew").click();
  VT.wait = { who, f: blFrame(), seq: before }; VT.sig = "";
  vtMsg(`✏ ${trWhoName(who)}: sahnada yerga ketma-ket nuqta qo'ying. Tugatish — ✔ yoki Enter.`);
}
setInterval(() => {
  if (!VT.wait || TR.edit) return; const W = VT.wait; VT.wait = null; VT.sig = "";
  const t = TR.list.filter(x => x.id > W.seq && x.who === W.who && x.pts && x.pts.length >= 2).pop();
  if (!t){ vtMsg("Yo'l chizilmadi (kamida 2 nuqta kerak)."); return; }
  const f2 = W.f + vtEst(t); BL.dir.push({ k: "tr", f: W.f, f2, tid: t.id, run: false }); BL.dir.sort((a, b) => a.f - b.f);
  dirExtendEnd(f2 + BL.fps); dirSave(); vtMsg(`🧭 ${t.id}-yo'l timeline'ga qo'shildi: ${((W.f - BL.start) / BL.fps).toFixed(1)}–${((f2 - BL.start) / BL.fps).toFixed(1)} s. Sudrab vaqtini o'zgartiring.`);
}, 250);
// harakat qo'shish
async function vtAddAct(R, i){
  const a = SQ_ACTS[i]; let line;
  if (a[2] === -1){ line = prompt("Harakatni yozing (masalan: «" + R.who + " stulga o'tirsin»):", R.who + " "); if (!line) return; }
  else { let t = "";
    if (a[2] === 2){ const o = chars.filter(c => c.onStage && c !== R.ch && !c.isSprProxy);
      if (!o.length){ vtMsg("Bu harakat uchun sahnada yana bitta personaj kerak."); return; }
      t = o.length === 1 ? o[0].letter : (prompt("Kimga? (" + o.map(c => c.letter).join(", ") + ")", o[0].letter) || "").trim(); if (!t) return; }
    line = a[1].replace("{w}", R.who).replace("{t}", t); }
  vtMsg("tekshirilmoqda…"); const r = await sqCheck(line.trim()); if (r.err){ vtMsg("✖ " + r.err); return; }
  const e = { k: "act", f: blFrame(), line: r.line }; BL.dir.push(e); BL.dir.sort((x, y) => x.f - y.f); VT.sel = e;
  dirExtendEnd(e.f + 2 * BL.fps); dirSave(); VT.sig = ""; vtMsg(`🎭 ${((e.f - BL.start) / BL.fps).toFixed(1)} s: «${r.line}» — sudrab joyini o'zgartiring.`);
}
async function vtEditAct(e){ const s = prompt("Harakat:", e.line); if (!s || s.trim() === e.line) return; const r = await sqCheck(s.trim()); if (r.err){ vtMsg("✖ " + r.err); return; } e.line = r.line; dirSave(); VT.sig = ""; }
// klaviatura
window.addEventListener("keydown", e => {
  if (typing() || recording) return;
  if (VT.wait && e.key === "Enter"){ e.preventDefault(); if (TR.edit) trStop(); return; }
  if ((e.key === "Delete" || e.key === "Backspace") && VT.sel && document.activeElement && document.activeElement.closest && document.activeElement.closest("#vtBox, body") && !(typeof MS !== "undefined" && MS.items && MS.items.length)){ e.preventDefault(); e.stopImmediatePropagation(); vtDelSel(); }
}, true);
// jonli yangilash: klip/qatorlar va kursor
(function vtLoop(){
  try { vtRender();
    const h = $("vtHead"); if (h) h.style.left = vtX(BL.t) + "px";
    const tc = $("vtTc"); if (tc){ const s = (BL.t - BL.start) / BL.fps, txt = `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")} · ${Math.round(BL.t)}-kadr`; if (tc.textContent !== txt) tc.textContent = txt; }
    const p = $("vtPlay"), pt = BL.playing ? "⏸" : "▶"; if (p && p.textContent !== pt) p.textContent = pt;
    if (BL.playing){ const sc = $("vtScroll"), x = vtX(BL.t); if (sc && (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft + VT.lab)) sc.scrollLeft = x - VT.lab - 40; }
  } catch (e){ console.warn("vt", e); }
  requestAnimationFrame(vtLoop);
})();
// Probel — o'ynatish (timeline yashiringan bo'lsa ham)
window.addEventListener("keydown", e => { if (e.code !== "Space" || BL.on || typing() || recording || viewMode !== "free" || opMode) return;
  if (document.activeElement && document.activeElement.tagName === "BUTTON") return; e.preventDefault(); if (TR.edit) trStop(); blPlay(); });
