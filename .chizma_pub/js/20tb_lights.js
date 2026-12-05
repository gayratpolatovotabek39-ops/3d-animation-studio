/* ================= 💡 Chiroqlar va yorug'lik =================
   Sahnaga lampochka, projektor, sham, gulxan, sirena, ko'cha fonari, sahna projektori, buzuq lampa qo'yiladi.
   Har birining rangi, yorqinligi, masofasi, balandligi, (projektorda) burchagi va yumshoqligi, soyasi va effekti
   (doimiy, miltillash, lipillash, puls, sirena, buzuq lampa) sozlanadi. Lampani sichqoncha bilan surish mumkin.
   Umumiy kun yorug'ligi: ☀ Kun / 🌆 Shom / 🌙 Tun. Ssenariy: «chiroq 2 o'chsin», «hamma chiroqlar yonsin», «chiroq 1 qizil bo'lsin»,
   «chiroq 3 miltillasin», «tun bo'lsin». Joyga bog'liq, brauzerda va «💾 Sahnalarim»da saqlanadi. */
const LG = { list: [], seq: 0, sel: null, place: false, aim: false, drag: null, amb: 1, group: new THREE.Group(), handles: new THREE.Group() };
scene.add(LG.group, LG.handles);
const LG_TYPES = {
  bulb:   { n: "💡 Lampochka",        kind: "point", col: "#ffd9a0", I: 1.2,   d: 12, h: 2.6, fx: "none" },
  spot:   { n: "🔦 Projektor",        kind: "spot",  col: "#ffffff", I: 1.6,   d: 25, h: 4,   fx: "none", ang: 28, pen: 0.35 },
  candle: { n: "🕯 Sham",             kind: "point", col: "#ff9a40", I: 0.8, d: 5,  h: 0.9, fx: "flicker" },
  fire:   { n: "🔥 Gulxan",           kind: "point", col: "#ff6a1a", I: 2,   d: 14, h: 0.6, fx: "flicker" },
  siren:  { n: "🚨 Sirena",           kind: "point", col: "#ff2020", col2: "#2050ff", I: 2, d: 16, h: 2.2, fx: "siren", spd: 2 },
  street: { n: "🏮 Ko'cha fonari",    kind: "spot",  col: "#ffc777", I: 1.8, d: 18, h: 4.5, fx: "none", ang: 50, pen: 0.6, down: true },
  stage:  { n: "🎭 Sahna projektori", kind: "spot",  col: "#fff4e0", I: 2.5, d: 35, h: 7,   fx: "none", ang: 16, pen: 0.25 },
  broken: { n: "👻 Buzuq lampa",      kind: "point", col: "#cfe8ff", I: 1.2, d: 10, h: 2.6, fx: "broken", spd: 1 },
  rgb:    { n: "🌈 Rangli (disko)",   kind: "point", col: "#ff40d0", I: 1.5, d: 14, h: 3,   fx: "rainbow", spd: 0.6 }
};
const LG_FX = { none: "doimiy", blink: "miltillash", flicker: "lipillash (olov)", pulse: "puls (nafas)", siren: "sirena (2 rang)", broken: "buzuq lampa", rainbow: "kamalak ranglar" };
const LG_COLS = { oq: "#ffffff", sariq: "#ffd34d", iliq: "#ffc58a", qizil: "#ff2a2a", "to'q sariq": "#ff8a1a", yashil: "#2fe060", "ko'k": "#2f6bff", moviy: "#40c8ff",
  binafsha: "#a040ff", pushti: "#ff5ad0", sovuq: "#cfe8ff" };
const lgCur = () => LG.list.filter(l => l.place === rdPlace());

// --- yasash ---
const LG_BULB = new THREE.SphereGeometry(0.11, 16, 10), LG_RING = new THREE.TorusGeometry(0.32, 0.035, 8, 28), LG_CONE = new THREE.ConeGeometry(0.16, 0.28, 16, 1, true);
function lgBuild(l){
  lgDrop(l);
  const T = LG_TYPES[l.type] || LG_TYPES.bulb, L = T.kind === "spot" ? new THREE.SpotLight(l.col, l.I, l.d, l.ang * DEG, l.pen, 2) : new THREE.PointLight(l.col, l.I, l.d, 2);
  L.position.set(l.x, l.y, l.z); L.castShadow = !!l.shadow;
  if (L.castShadow){ L.shadow.mapSize.set(1024, 1024); L.shadow.bias = -0.002; L.shadow.camera.near = 0.1; }
  const g = new THREE.Group(); g.add(L);
  if (T.kind === "spot"){ L.target.position.set(...l.tg); g.add(L.target); }
  const bm = new THREE.MeshBasicMaterial({ color: l.col, toneMapped: false }), bulb = new THREE.Mesh(T.kind === "spot" ? LG_CONE : LG_BULB, bm);
  bulb.position.copy(L.position); if (T.kind === "spot"){ const d = V3(...l.tg).sub(L.position).normalize(); bulb.quaternion.setFromUnitVectors(V3(0, -1, 0), d); }
  bulb.visible = lgBodyOn(l); bulb.castShadow = false; bulb.userData.noPick = true; g.add(bulb);
  const hm = new THREE.Mesh(LG_RING, new THREE.MeshBasicMaterial({ color: 0xffb020, depthTest: false, transparent: true, opacity: 0.9 }));
  hm.position.copy(L.position); hm.renderOrder = 999; hm.userData.lg = l; hm.layers.set(CAM_LAYER); LG.handles.add(hm);
  const stem = new THREE.Line(new THREE.BufferGeometry().setFromPoints([L.position.clone(), V3(l.x, supportY(l.x, l.z), l.z)]), new THREE.LineDashedMaterial({ color: 0xffb020, dashSize: 0.15, gapSize: 0.1, depthTest: false }));
  stem.computeLineDistances(); stem.renderOrder = 998; stem.layers.set(CAM_LAYER); LG.handles.add(stem);
  if (T.kind === "spot"){ const tl = new THREE.Line(new THREE.BufferGeometry().setFromPoints([L.position.clone(), V3(...l.tg)]), new THREE.LineDashedMaterial({ color: 0xffe080, dashSize: 0.2, gapSize: 0.15, depthTest: false }));
    tl.computeLineDistances(); tl.renderOrder = 998; tl.layers.set(CAM_LAYER); LG.handles.add(tl); l._tl = tl; }
  l._L = L; l._g = g; l._bulb = bulb; l._h = hm; l._stem = stem; l._c1 = new THREE.Color(l.col); l._c2 = new THREE.Color(l.col2 || l.col);
  g.visible = l.place === rdPlace(); LG.group.add(g); lgHandles();
}
// lampa tanasi (shar/konus): «lampa ko'rinsin» yoqiq VA «belgilarni ko'rsat» yoqiq bo'lsagina ko'rinadi
function lgBodyOn(l){ return l.body !== false && LG.show !== false; }
function lgDrop(l){ if (l._g){ LG.group.remove(l._g); if (l._L && l._L.shadow && l._L.shadow.map) l._L.shadow.map.dispose(); }
  for (const k of ["_h", "_stem", "_tl"]) if (l[k]){ LG.handles.remove(l[k]); if (k !== "_h") l[k].geometry.dispose(); l[k].material.dispose(); }
  l._g = l._L = l._bulb = l._h = l._stem = l._tl = null; }
function supportY(x, z){ try { if (typeof terH === "function"){ const y = terH(x, z); if (isFinite(y)) return y; } } catch (e){} return 0; }
function lgHandles(){ for (const l of LG.list) if (l._h){ const on = l.place === rdPlace(); l._h.visible = on; l._stem.visible = on; if (l._tl) l._tl.visible = on && l === LG.sel;
  l._h.material.color.set(l === LG.sel ? 0x2fbf71 : 0xffb020); l._h.scale.setScalar(l === LG.sel ? 1.35 : 1); } }
function lgNew(type, at){
  const T = LG_TYPES[type]; if (!T) return null;
  const gy = at ? at.y : 0, x = at ? at.x : 0, z = at ? at.z : 0;
  const l = { id: ++LG.seq, place: rdPlace(), type, x: +x.toFixed(2), y: +(gy + T.h).toFixed(2), z: +z.toFixed(2), col: T.col, col2: T.col2 || "#2050ff", I: T.I, d: T.d,
    ang: T.ang || 30, pen: T.pen != null ? T.pen : 0.4, fx: T.fx, spd: T.spd || 1, shadow: false, body: true, on: true, tg: [+x.toFixed(2), +gy.toFixed(2), +(z + (T.down ? 0 : 3)).toFixed(2)] };
  if (T.down) l.tg = [l.x, +gy.toFixed(2), l.z];
  LG.list.push(l); lgBuild(l); return l;
}
function lgRemove(l){ lgDrop(l); const i = LG.list.indexOf(l); if (i >= 0) LG.list.splice(i, 1); if (LG.sel === l) LG.sel = null; lgHandles(); }

// --- effektlar (sahna vaqtiga bog'liq: videoda ham bir xil) ---
const LG_HSL = new THREE.Color();
function lgTick(){
  if (recording && LG.tc && LG.tc.visible) LG.tc.visible = false; // yozuv boshlanganda gizmo bir kadr ham tushmasin
  for (const l of LG.list){ const L = l._L; if (!L) continue; const on = l.place === rdPlace(); l._g.visible = on; if (!on) continue;
    const t = now * (l.spd || 1), ph = l.id * 1.37; let k = 1, col = null;
    switch (l.fx){
      case "blink": k = Math.sin(t * Math.PI * 2 + ph) > 0 ? 1 : 0; break;
      case "flicker": k = 0.72 + 0.14 * Math.sin(t * 11 + ph) + 0.09 * Math.sin(t * 23.7 + ph * 2) + 0.05 * Math.sin(t * 41.3); break;
      case "pulse": k = 0.55 + 0.45 * Math.sin(t * 2.2 + ph); break;
      case "siren": { const a = (t * 2 + ph) % 2 < 1; col = a ? l._c1 : l._c2; k = 0.6 + 0.4 * Math.abs(Math.sin(t * Math.PI * 2)); break; }
      case "broken": { const s = Math.sin(t * 1.3 + ph) + Math.sin(t * 3.7 + ph * 3) * 0.6 + Math.sin(t * 9.1) * 0.35; k = s > 1.05 ? (Math.sin(t * 60) > 0 ? 0.1 : 0.8) : s < -1.2 ? 0.05 : 1; break; }
      case "rainbow": LG_HSL.setHSL(((t * 0.25 + ph) % 1 + 1) % 1, 1, 0.55); col = LG_HSL; break;
    }
    k = l.on ? Math.max(0, k) : 0;
    L.intensity = l.I * k; L.visible = k > 0.001;
    l._bulb.visible = lgBodyOn(l); const c = col || l._c1; L.color.copy(c); l._bulb.material.color.copy(c).multiplyScalar(0.25 + 0.75 * Math.min(1, k * 1.2));
  }
}
{ const base = simStep; simStep = function(dt){ base(dt); lgTick(); }; }
setInterval(() => { LG.handles.visible = !recording && LG.show !== false; }, 200);

// --- umumiy kun yorug'ligi (quyosh + osmon) — ob-havo sozlamasini buzmasdan, faqat chizishda ko'paytiriladi ---
{ const base = renderMain; renderMain = function(){ if (LG.amb === 1) return base.apply(this, arguments);
  const a = hemi.intensity, b = sun.intensity, bg = scene.background && scene.background.isColor ? scene.background.clone() : null, fc = scene.fog ? scene.fog.color.clone() : null;
  hemi.intensity = a * LG.amb; sun.intensity = b * LG.amb;
  const dk = Math.min(1, 0.15 + LG.amb * 0.85); if (bg) scene.background.multiplyScalar(dk); if (fc) scene.fog.color.multiplyScalar(dk);
  try { return base.apply(this, arguments); } finally { hemi.intensity = a; sun.intensity = b; if (bg) scene.background.copy(bg); if (fc) scene.fog.color.copy(fc); } }; }

// --- saqlash ---
const lgSer = l => ({ id: l.id, place: l.place, type: l.type, x: l.x, y: l.y, z: l.z, col: l.col, col2: l.col2, I: l.I, d: l.d, ang: l.ang, pen: l.pen, fx: l.fx, spd: l.spd, shadow: l.shadow, body: l.body, on: l.on, tg: l.tg, follow: l.follow || null, attach: l.attach || null, aoff: l.aoff || null, atg: l.atg || null });
function lgSave(){ try { localStorage.setItem("chizma_lights_v1", JSON.stringify({ seq: LG.seq, amb: LG.amb, show: LG.show !== false, list: LG.list.map(lgSer) })); } catch (e){} }
function lgLoad(){ try { const s = JSON.parse(localStorage.getItem("chizma_lights_v1") || "null"); if (!s) return; LG.seq = s.seq || 0; LG.amb = s.amb != null ? s.amb : 1; LG.show = s.show !== false; { const cb = document.getElementById("lgShow"); if (cb) cb.checked = LG.show; }
  for (const l of s.list || []){ LG.list.push(l); lgBuild(l); } } catch (e){} }
{ const base = scnCols; scnCols = function(){ const C = base(); C.push({ k: "lights", list: () => LG.list, ser: lgSer,
    del: l => lgRemove(l), add: l => { l.id = ++LG.seq; LG.list.push(l); lgBuild(l); }, done: () => { lgSave(); lgUi(); } }); return C; }; }

// --- sichqoncha: qo'yish, tanlash va surish, projektorni yo'naltirish ---
function lgPickScene(e){ setNdc(e); const hv = [LG.handles, TR.group].map(g => [g, g.visible]); hv.forEach(([g]) => g.visible = false);
  const vis = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const h = ray.intersectObjects(scene.children, true).find(x => x.object.isMesh && !x.object.userData.noPick && x.distance < 300 && vis(x.object));
  hv.forEach(([g, v]) => g.visible = v); return h ? h.point.clone() : rdGroundHit(); }
canvas.addEventListener("pointerdown", e => {
  if (recording || opMode || e.button !== 0 || e.altKey || (typeof CPX !== "undefined" && CPX.mode)) return;
  if (LG.place){ e.stopImmediatePropagation(); e.preventDefault(); const q = lgPickScene(e); if (!q) return;
    const l = lgNew(LG.place, q); LG.place = null; LG.sel = l; lgSave(); lgUi(); setMsg("lgMsg", `${LG_TYPES[l.type].n} qo'yildi (${l.id}-chiroq). Uni sudrab surish, pastda sozlash mumkin.`, "ok"); return; }
  if (LG.aim && LG.sel){ e.stopImmediatePropagation(); e.preventDefault(); const q = lgPickScene(e); if (!q) return;
    LG.sel.tg = [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)]; LG.aim = false; lgBuild(LG.sel); lgSave(); lgUi(); setMsg("lgMsg", "Projektor yo'naltirildi.", "ok"); return; }
  if (!LG.handles.visible) return;
  setNdc(e); const h = ray.intersectObjects(LG.handles.children.filter(o => o.visible && o.userData.lg), false)[0]; if (!h) return;
  e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
  const l = h.object.userData.lg; LG.sel = l; LG.drag = { id: e.pointerId, l, dx: 0, dz: 0, moved: false };
  const q = rdGroundHit(); if (q){ LG.drag.dx = l.x - q.x; LG.drag.dz = l.z - q.z; }
  canvas.setPointerCapture(e.pointerId); lgHandles(); lgUi();
}, true);
canvas.addEventListener("pointermove", e => {
  const D = LG.drag; if (!D) return; e.stopImmediatePropagation(); setNdc(e);
  const hv = LG.handles.visible; LG.handles.visible = false; const q = rdGroundHit(); LG.handles.visible = hv; if (!q) return;
  const l = D.l, nx = q.x + D.dx, nz = q.z + D.dz, dx = nx - l.x, dz = nz - l.z, gy = supportY(nx, nz) - supportY(l.x, l.z);
  l.x = +nx.toFixed(2); l.z = +nz.toFixed(2); l.y = +(l.y + gy).toFixed(2);
  if (LG_TYPES[l.type].kind === "spot"){ l.tg = [+(l.tg[0] + dx).toFixed(2), l.tg[1], +(l.tg[2] + dz).toFixed(2)]; }
  D.moved = true; lgBuild(l);
}, true);
const lgUp = () => { if (!LG.drag) return; const m = LG.drag.moved; LG.drag = null; if (m) lgSave(); controls.enabled = false; setTimeout(() => { controls.enabled = viewMode === "free" && !opMode; }, 0); lgUi(); };
canvas.addEventListener("pointerup", lgUp, true); canvas.addEventListener("pointercancel", lgUp, true);
window.addEventListener("keydown", e => {
  if (typing() || !LG.sel || (typeof CPX !== "undefined" && CPX.mode)) return;
  if (e.key === "Escape" && (LG.place || LG.aim)){ LG.place = null; LG.aim = false; lgUi(); return; }
  if ((e.key === "Delete" || e.key === "x" || e.key === "X") && LG.sel && document.activeElement && document.activeElement.closest && document.activeElement.closest("#lgBox")){ }
}, true);

// --- panel ---
(function lgPanel(){
  const sec = document.createElement("section"); sec.className = "block"; sec.setAttribute("aria-labelledby", "h-lg");
  sec.innerHTML = `<h2 id="h-lg">💡 Chiroqlar <small>lampa, projektor, sham, sirena — rang, yorqinlik, effekt</small></h2>
    <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center"><b style="font-size:13px">Kun yorug'ligi</b>
      <button class="small" data-amb="1">☀ Kun</button><button class="small" data-amb="0.45">🌆 Shom</button><button class="small" data-amb="0.12">🌙 Tun</button><button class="small" data-amb="0.03">⬛ Qorong'i</button>
      <input type="range" id="lgAmb" min="0" max="1.5" step="0.01" style="flex:1;min-width:90px"><b id="lgAmbV"></b></div>
    <details class="cfold" open><summary>📁 Chiroq qo'shish</summary><div class="palette" id="lgPal"></div></details>
    <div class="row" style="gap:6px;flex-wrap:wrap"><label class="trk"><input type="checkbox" id="lgShow" checked> belgilarni ko'rsat</label><button class="small" id="lgAllOn">💡 Hammasi yonsin</button><button class="small" id="lgAllOff">⚫ Hammasi o'chsin</button></div>
    <div class="msg" id="lgMsg">Chiroq turini tanlab, sahnada qo'ymoqchi bo'lgan joyga bosing. Sariq halqani sudrab suring. Halqa va chiziqlar videoga va kamera oynalariga tushmaydi. «belgilarni ko'rsat» o'chirilsa, lampa shari/konusi ham yashirinadi — faqat yorug'lik qoladi.</div>
    <div id="lgList"></div>
    <div id="lgEd" hidden style="border:1.5px dashed var(--line);border-radius:8px;padding:6px 8px;margin-top:6px;display:flex;flex-direction:column;gap:4px"></div>`;
  const tr = document.querySelector('section[aria-labelledby="h-traj"]'); (tr || document.querySelector("section.block:last-of-type")).after(sec);
  $("lgPal").innerHTML = Object.entries(LG_TYPES).map(([k, T]) => `<button data-lt="${k}">${T.n}</button>`).join("");
  $("lgPal").onclick = e => { const b = e.target.closest("[data-lt]"); if (!b) return; LG.place = LG.place === b.dataset.lt ? null : b.dataset.lt; LG.aim = false;
    if (LG.place){ if (typeof setView === "function" && viewMode !== "free") setView("free"); if (TR.edit) trStop(); setMsg("lgMsg", `${LG_TYPES[LG.place].n}: sahnada joyni bosing (Esc — bekor).`, "ok"); } lgUi(); };
  sec.querySelectorAll("[data-amb]").forEach(b => b.onclick = () => { LG.amb = +b.dataset.amb; lgSave(); lgUi(); });
  $("lgAmb").oninput = e => { LG.amb = +e.target.value; lgUi(true); }; $("lgAmb").onchange = lgSave;
  $("lgShow").onchange = e => { LG.show = e.target.checked; for (const l of LG.list) if (l._bulb) l._bulb.visible = lgBodyOn(l); lgSave(); };
  $("lgAllOn").onclick = () => { for (const l of lgCur()) l.on = true; lgSave(); lgUi(); };
  $("lgAllOff").onclick = () => { for (const l of lgCur()) l.on = false; lgSave(); lgUi(); };
})();
function lgUi(soft){
  $("lgAmb").value = LG.amb; $("lgAmbV").textContent = Math.round(LG.amb * 100) + "%";
  document.querySelectorAll("#h-lg ~ .row [data-amb]").forEach(b => b.classList.toggle("on", Math.abs(+b.dataset.amb - LG.amb) < 0.005));
  if (soft) return;
  document.querySelectorAll("#lgPal [data-lt]").forEach(b => b.classList.toggle("on", b.dataset.lt === LG.place));
  const box = $("lgList"); box.innerHTML = ""; const list = lgCur(); if (LG.sel && !list.includes(LG.sel)) LG.sel = null;
  for (const l of list){ const row = document.createElement("div"); row.className = "row rdrow" + (l === LG.sel ? " on" : ""); row.style.gap = "6px";
    const sw = document.createElement("i"); sw.style.cssText = `display:inline-block;width:12px;height:12px;border-radius:50%;background:${l.col};border:1px solid var(--line)`;
    const s = document.createElement("span"); s.style.flex = "1"; s.style.cursor = "pointer"; s.textContent = ` ${l.id}-chiroq · ${LG_TYPES[l.type].n} · ${LG_FX[l.fx]}${l.on ? "" : " · o'chiq"}`;
    s.onclick = () => { LG.sel = l; lgHandles(); lgUi(); };
    row.append(sw, s, mkBtn(l.on ? "💡" : "⚫", "small", () => { l.on = !l.on; lgSave(); lgUi(); }), mkBtn("⚙", l === LG.sel ? "small on" : "small", () => { LG.sel = LG.sel === l ? null : l; lgHandles(); lgUi(); }),
      mkBtn("🗑", "small", () => { lgRemove(l); lgSave(); lgUi(); })); box.append(row); }
  lgHandles(); lgEditor();
}
function lgEditor(){
  const ed = $("lgEd"), l = LG.sel; ed.hidden = !l; if (!l) return; const T = LG_TYPES[l.type], spot = T.kind === "spot";
  const rng = (id, label, min, max, st, v, unit) => `<label class="row" style="gap:6px;align-items:center">${label} <input type="range" id="${id}" min="${min}" max="${max}" step="${st}" value="${v}" style="flex:1"><b id="${id}V">${(+v).toFixed(st < 1 ? 1 : 0)}${unit}</b></label>`;
  ed.innerHTML = `<b style="font-size:13px">⚙ ${l.id}-chiroq · ${T.n}</b>
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><label>Rang <input type="color" id="lgC" value="${l.col}"></label>
      <label ${l.fx === "siren" ? "" : "hidden"}>2-rang <input type="color" id="lgC2" value="${l.col2}"></label>
      <span id="lgSw" style="display:flex;gap:3px">${Object.entries(LG_COLS).map(([n, c]) => `<button class="small" title="${n}" data-c="${c}" style="width:22px;height:22px;padding:0;border-radius:50%;background:${c}"></button>`).join("")}</span></div>
    ${rng("lgI", "Yorqinlik", 0, 10, 0.05, l.I, "")}
    ${rng("lgD", "Masofa", 1, 80, 0.5, l.d, " m")}
    ${rng("lgY", "Balandlik", 0.1, 25, 0.1, l.y - supportY(l.x, l.z), " m")}
    ${spot ? rng("lgA", "Nur burchagi", 3, 85, 1, l.ang, "°") + rng("lgP", "Chet yumshoqligi", 0, 1, 0.05, l.pen, "") +
      `<div class="row" style="gap:6px"><button id="lgAim">🎯 Qayerga yoritsin — sahnaga bosing</button><button id="lgDown" class="small">⬇ Pastga</button></div>` : ""}
    <label class="row" style="gap:6px;align-items:center">Effekt <select id="lgFx" style="flex:1">${Object.entries(LG_FX).map(([k, n]) => `<option value="${k}" ${k === l.fx ? "selected" : ""}>${n}</option>`).join("")}</select></label>
    ${l.fx !== "none" ? rng("lgS", "Effekt tezligi", 0.1, 6, 0.1, l.spd, "×") : ""}
    <div class="row" style="gap:10px;flex-wrap:wrap"><label class="trk"><input type="checkbox" id="lgOn" ${l.on ? "checked" : ""}> yoniq</label>
      <label class="trk"><input type="checkbox" id="lgSh" ${l.shadow ? "checked" : ""}> soya tushirsin</label>
      <label class="trk"><input type="checkbox" id="lgB" ${l.body !== false ? "checked" : ""}> lampa ko'rinsin</label></div>
    <div class="row" style="gap:6px"><button id="lgDup" class="small">⧉ Nusxa</button><button id="lgDel" class="small">🗑 O'chirish</button></div>
    <small style="color:var(--graphite)">Soya ko'p chiroqda kompyuterni sekinlashtiradi — 1–3 ta muhim chiroqqa yoqing. Ssenariyda: «chiroq ${l.id} o'chsin», «chiroq ${l.id} qizil bo'lsin», «chiroq ${l.id} miltillasin».</small>`;
  const live = (k, v, rebuild) => { l[k] = v; if (rebuild) lgBuild(l); else if (l._L){ if (k === "I"){} else if (k === "d") l._L.distance = v; else if (k === "ang") l._L.angle = v * DEG; else if (k === "pen") l._L.penumbra = v; } };
  const bindR = (id, k, f) => { const el = $(id); if (!el) return; el.oninput = () => { const v = +el.value; $(id + "V").textContent = v.toFixed(+el.step < 1 ? 1 : 0) + ($(id + "V").textContent.replace(/^[-\d.]+/, "")); f ? f(v) : live(k, v); };
    el.onchange = () => { lgSave(); lgUi(); }; };
  bindR("lgI", "I"); bindR("lgD", "d"); bindR("lgA", "ang"); bindR("lgP", "pen"); bindR("lgS", "spd");
  bindR("lgY", null, v => { const ny = +(supportY(l.x, l.z) + v).toFixed(2); l.y = ny; lgBuild(l); });
  $("lgC").oninput = e => { l.col = e.target.value; l._c1.set(l.col); if (l._bulb) l._bulb.material.color.set(l.col); }; $("lgC").onchange = () => { lgSave(); lgUi(); };
  if ($("lgC2")){ $("lgC2").oninput = e => { l.col2 = e.target.value; l._c2.set(l.col2); }; $("lgC2").onchange = lgSave; }
  $("lgSw").onclick = e => { const b = e.target.closest("[data-c]"); if (!b) return; l.col = b.dataset.c; l._c1.set(l.col); lgSave(); lgUi(); };
  $("lgFx").onchange = e => { l.fx = e.target.value; lgSave(); lgUi(); };
  $("lgOn").onchange = e => { l.on = e.target.checked; lgSave(); lgUi(); };
  $("lgSh").onchange = e => { l.shadow = e.target.checked; lgBuild(l); lgSave(); };
  $("lgB").onchange = e => { l.body = e.target.checked; if (l._bulb) l._bulb.visible = lgBodyOn(l); lgSave(); };
  if ($("lgAim")) $("lgAim").onclick = () => { LG.aim = !LG.aim; LG.place = null; $("lgAim").classList.toggle("on", LG.aim); if (LG.aim) setMsg("lgMsg", "Projektor qayerga yoritsin — sahnaga bosing (Esc — bekor).", "ok"); };
  if ($("lgDown")) $("lgDown").onclick = () => { l.tg = [l.x, supportY(l.x, l.z), l.z + 0.01]; lgBuild(l); lgSave(); };
  $("lgDup").onclick = () => { const c = Object.assign(lgSer(l), { id: ++LG.seq, x: +(l.x + 1).toFixed(2), tg: [l.tg[0] + 1, l.tg[1], l.tg[2]] }); LG.list.push(c); lgBuild(c); LG.sel = c; lgSave(); lgUi(); };
  $("lgDel").onclick = () => { lgRemove(l); lgSave(); lgUi(); };
}
{ let pl = rdPlace(); setInterval(() => { const p = rdPlace(); if (p !== pl){ pl = p; LG.place = null; LG.aim = false; lgUi(); } }, 400); }

// --- ssenariy ---
function lgColOf(s){ s = s.toLowerCase().replace(/[‘’`]/g, "'"); for (const n of Object.keys(LG_COLS).sort((a, b) => b.length - a.length)) if (s.includes(n)) return LG_COLS[n]; return null; }
{ const base = parseLine; parseLine = function(l, no, ctx){
  const s = l.trim(); let m;
  if ((m = s.match(/^(tun|kun|shom|qorong['‘’`]?i)\s+bo['‘’`]?lsin\b/i))){ const v = { tun: 0.12, kun: 1, shom: 0.45 }[m[1].toLowerCase()] ?? 0.03; return { steps: [{ cmds: [{ lgt: { amb: v } }], line: no }], errors: [] }; }
  m = s.match(/^(?:(hamma|barcha)\s+chiroq\S*|chiroq\s*-?\s*(\d+))\s+(.*)$/i); if (!m) return base(l, no, ctx);
  const rest = m[3], ids = m[2] ? [+m[2]] : null, cmd = { ids };
  if (ids && !LG.list.some(x => x.id === ids[0])) return { steps: [], errors: [no + "-qator: " + ids[0] + "-chiroq yo'q («💡 Chiroqlar» bo'limida qo'ying)"], hard: true };
  if (/o['‘’`]?ch(sin|ir)/i.test(rest)) cmd.on = false; else if (/yon(sin|g)|yoqil/i.test(rest)) cmd.on = true;
  const fx = /miltilla/i.test(rest) ? "blink" : /lipilla|olov/i.test(rest) ? "flicker" : /puls|nafas/i.test(rest) ? "pulse" : /sirena/i.test(rest) ? "siren" : /buzuq|uzil/i.test(rest) ? "broken" : /kamalak|disko/i.test(rest) ? "rainbow" : /doimiy|tinch/i.test(rest) ? "none" : null;
  if (fx){ cmd.fx = fx; if (cmd.on == null) cmd.on = true; }
  const c = lgColOf(rest); if (c) cmd.col = c;
  const n = rest.match(/(\d+(?:[.,]\d+)?)\s*(?:barobar|marta|x)?\s*(?:yorqin|kuchli)/i); if (n) cmd.I = parseFloat(n[1].replace(",", "."));
  else if (/juda\s+yorqin/i.test(rest)) cmd.mul = 2.5; else if (/yorqin|kuchli/i.test(rest)) cmd.mul = 1.6; else if (/xira|kuchsiz/i.test(rest)) cmd.mul = 0.45;
  if (cmd.on == null && !cmd.fx && !cmd.col && cmd.I == null && !cmd.mul) return { steps: [], errors: [no + "-qator: chiroqqa nima qilish kerak? (o'chsin, yonsin, qizil bo'lsin, miltillasin, yorqin bo'lsin)"], hard: true };
  return { steps: [{ cmds: [{ lgt: cmd }], line: no }], errors: [] }; }; }
{ const base = launchStep; launchStep = function(step){
  const mine = (step.cmds || []).filter(c => c.lgt); if (!mine.length) return base(step);
  for (const { lgt: c } of mine){
    if (c.amb != null){ LG.amb = c.amb; lgUi(true); continue; }
    for (const l of lgCur().filter(x => !c.ids || c.ids.includes(x.id))){
      if (c.on != null) l.on = c.on; if (c.fx) l.fx = c.fx; if (c.col){ l.col = c.col; l._c1 && l._c1.set(c.col); }
      if (c.I != null) l.I = c.I; if (c.mul) l.I = +(l.I * c.mul).toFixed(2); }
  }
  lgUi();
  const rest = step.cmds.filter(c => !c.lgt); const r = rest.length ? base(Object.assign({}, step, { cmds: rest })) : { waitT: 0 };
  r.waitT = Math.max(r.waitT || 0, 0.05); return r; }; }
// ssenariy boshidan o'ynasa — chiroqlar saqlangan holatiga qaytadi
{ const base = resetScene; resetScene = function(){ const r = base.apply(this, arguments);
  try { const s = JSON.parse(localStorage.getItem("chizma_lights_v1") || "null"); if (s){ LG.amb = s.amb != null ? s.amb : 1; LG.show = s.show !== false; { const cb = document.getElementById("lgShow"); if (cb) cb.checked = LG.show; }
    for (const o of s.list || []){ const l = LG.list.find(x => x.id === o.id); if (l){ Object.assign(l, { on: o.on, fx: o.fx, col: o.col, I: o.I }); l._c1 && l._c1.set(l.col); } } lgUi(); } } catch (e){}
  return r; }; }
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
  const add = `💡 Chiroqlar (raqami «💡 Chiroqlar» ro'yxatida): "chiroq 2 o'chsin", "chiroq 2 yonsin", "hamma chiroqlar o'chsin", "chiroq 1 qizil bo'lsin" (ranglar: ${Object.keys(LG_COLS).join(", ")}), "chiroq 3 miltillasin" / "lipillasin" / "buzuq lampa bo'lsin" / "sirena bo'lsin" / "doimiy bo'lsin", "chiroq 1 yorqin bo'lsin" / "xira bo'lsin"; umumiy yorug'lik: "tun bo'lsin", "shom bo'lsin", "kun bo'lsin", "qorong'i bo'lsin". Mavjud chiroqlar: ${lgCur().map(l => l.id + " (" + LG_TYPES[l.type].n.replace(/^\S+\s/, "") + ")").join(", ") || "yo'q"}.\n\n`;
  return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }

lgLoad(); lgUi();
