/* ================= 🎛 Chiroqni boshqarish: surish, burish, aniq joylash, ergashish =================
   Tanlangan chiroqda 3D gizmo: ↔ Surish (G) — o'qlar bo'ylab (balandlik ham), ⟳ Burish (R) — projektor nurini aylantirish.
   Klaviatura (chiroq tanlanganda): strelkalar — 0.25 m (Shift — 1 m), PageUp/PageDown — balandlik, [ ] — burilish 15°,
   Delete — o'chirish, Ctrl+D — nusxa, Esc — tanlovdan chiqish. Panelda: X/Y/Z, burilish/egilish, «qaraydi» va «ergashadi». */
LG.px = new THREE.Object3D(); scene.add(LG.px);
LG.mode = "move"; LG.focus = false;
const lgIsSpot = l => LG_TYPES[l.type] && LG_TYPES[l.type].kind === "spot";
if (THREE.TransformControls){
  LG.tc = new THREE.TransformControls(camera, canvas); LG.tc.setSize(0.85); scene.add(LG.tc);
  LG.tc.addEventListener("dragging-changed", e => { controls.enabled = !e.value && viewMode === "free" && !opMode;
    const l = LG.sel; if (!l) return;
    if (e.value){ LG.tc0 = { p: V3(l.x, l.y, l.z), tg: V3(...l.tg), aoff: l.aoff ? l.aoff.slice() : null }; }
    else { lgSave(); lgUi(); } });
  LG.tc.addEventListener("objectChange", () => lgFromProxy());
}
function lgDirOf(l){ const d = V3(...l.tg).sub(V3(l.x, l.y, l.z)); if (d.lengthSq() < 1e-6) d.set(0, -1, 0.001); return d.normalize(); }
function lgToProxy(){ const l = LG.sel; if (!l) return; LG.px.position.set(l.x, l.y, l.z);
  LG.px.quaternion.setFromUnitVectors(V3(0, 0, 1), lgDirOf(l)); LG.px.updateMatrixWorld(); }
function lgFromProxy(){
  const l = LG.sel, S = LG.tc0; if (!l || !S) return; const p = LG.px.position;
  if (LG.tc.getMode() === "translate"){ const d = p.clone().sub(S.p);
    l.x = +p.x.toFixed(2); l.y = +Math.max(0.05, p.y).toFixed(2); l.z = +p.z.toFixed(2);
    if (!l.follow) l.tg = S.tg.clone().add(d).toArray().map(v => +v.toFixed(2));
    if (l.attach && S.aoff){ const c = chars.find(x => x.letter === l.attach); if (c) lgSetOff(l, c); } }
  else { const dist = Math.max(2, S.tg.distanceTo(S.p)); const dir = V3(0, 0, 1).applyQuaternion(LG.px.quaternion);
    l.tg = V3(l.x, l.y, l.z).addScaledVector(dir, dist).toArray().map(v => +v.toFixed(2)); l.follow = null; }
  lgBuild(l); lgFields();
}
// gizmo ko'rinishi
function lgGizmo(){
  const tc = LG.tc; if (!tc) return; const l = LG.sel;
  const show = !!l && !recording && l.place === rdPlace() && LG.show !== false && !(typeof CPX !== "undefined" && CPX.mode) && LG.mode !== "off";
  if (show){ if (tc.object !== LG.px) tc.attach(LG.px); if (!tc.dragging) lgToProxy();
    const m = LG.mode === "rotate" && lgIsSpot(l) ? "rotate" : "translate"; if (tc.getMode() !== m) tc.setMode(m); tc.visible = true; tc.enabled = true; }
  else if (tc.object){ tc.detach(); }
}
setInterval(lgGizmo, 120);
// gizmo bosilishi boshqa asboblardan (to'rtburchak belgilash, Blender G/R) oldin ushlanadi
window.addEventListener("pointerdown", e => {
  const tc = LG.tc; if (!tc || !tc.object || !tc.axis || e.button !== 0 || e.target !== canvas) return;
  e.stopImmediatePropagation(); e.preventDefault(); const ptr = lgPtr(e); tc.pointerHover(ptr); tc.pointerDown(ptr); LG.tcDrag = e.pointerId;
  try { canvas.setPointerCapture(e.pointerId); } catch (er){}
}, true);
window.addEventListener("pointermove", e => { if (LG.tcDrag == null){ if (LG.tc && LG.tc.object && e.target === canvas && !e.buttons) LG.tc.pointerHover(lgPtr(e)); return; } e.stopImmediatePropagation(); LG.tc.pointerMove(Object.assign(lgPtr(e), { button: -1 })); }, true);
const lgTcUp = e => { if (LG.tcDrag == null) return; e.stopImmediatePropagation(); LG.tc.pointerUp(lgPtr(e)); LG.tcDrag = null; };
window.addEventListener("pointerup", lgTcUp, true); window.addEventListener("pointercancel", lgTcUp, true);
function lgPtr(e){ const r = canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1, button: 0 }; }
// chiroqqa bosilsa — fokus chiroqda; sahnaning boshqa joyiga bosilsa — fokus ketadi
canvas.addEventListener("pointerdown", e => { if (e.button !== 0) return; setNdc(e);
  const h = LG.handles.visible && ray.intersectObjects(LG.handles.children.filter(o => o.visible && o.userData.lg), false)[0];
  LG.focus = !!h || !!(LG.tc && LG.tc.axis); }, true);

// --- klaviatura ---
window.addEventListener("keydown", e => {
  const l = LG.sel; if (!l || !LG.focus || typing() || recording || (typeof CPX !== "undefined" && CPX.mode) || (typeof TF !== "undefined" && TF.on)) return;
  const st = e.shiftKey ? 1 : 0.25, k = e.key; let used = true, mv = null;
  if (k === "g" || k === "G"){ LG.mode = "move"; lgUi(); }
  else if ((k === "r" || k === "R") && lgIsSpot(l)){ LG.mode = "rotate"; lgUi(); }
  else if (k === "ArrowLeft") mv = [-st, 0, 0]; else if (k === "ArrowRight") mv = [st, 0, 0];
  else if (k === "ArrowUp") mv = [0, 0, -st]; else if (k === "ArrowDown") mv = [0, 0, st];
  else if (k === "PageUp") mv = [0, st, 0]; else if (k === "PageDown") mv = [0, -st, 0];
  else if ((k === "[" || k === "]") && lgIsSpot(l)){ lgTurn(l, (k === "[" ? 1 : -1) * (e.shiftKey ? 45 : 15), 0); }
  else if (k === "Delete" || k === "x" || k === "X"){ lgRemove(l); lgSave(); lgUi(); }
  else if ((e.ctrlKey || e.metaKey) && (k === "d" || k === "D")){ $("lgDup") && $("lgDup").click(); }
  else if (k === "Escape"){ LG.sel = null; LG.focus = false; lgUi(); }
  else used = false;
  if (mv) lgMove(l, mv[0], mv[1], mv[2]);
  if (used){ e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
function lgMove(l, dx, dy, dz){ l.x = +(l.x + dx).toFixed(2); l.y = +Math.max(0.05, l.y + dy).toFixed(2); l.z = +(l.z + dz).toFixed(2);
  if (!l.follow) l.tg = [l.tg[0] + dx, l.tg[1] + dy, l.tg[2] + dz].map(v => +v.toFixed(2));
  if (l.attach){ const c = chars.find(x => x.letter === l.attach); if (c) lgSetOff(l, c); }
  lgBuild(l); lgSave(); lgFields(); }
// burilish (yaw, gradus) va egilish (pitch, gradus) — projektor nuri
function lgYP(l){ const d = lgDirOf(l); return [Math.atan2(d.x, d.z) / DEG, Math.asin(Math.max(-1, Math.min(1, d.y))) / DEG]; }
function lgSetYP(l, yaw, pitch){ const dist = Math.max(2, V3(...l.tg).distanceTo(V3(l.x, l.y, l.z))), y = yaw * DEG, p = Math.max(-89.5, Math.min(60, pitch)) * DEG;
  l.tg = [l.x + Math.sin(y) * Math.cos(p) * dist, l.y + Math.sin(p) * dist, l.z + Math.cos(y) * Math.cos(p) * dist].map(v => +v.toFixed(2)); l.follow = null; lgBuild(l); }
function lgTurn(l, dyaw, dpitch){ const [y, p] = lgYP(l); lgSetYP(l, y + dyaw, p + dpitch); lgSave(); lgFields(); }

// --- personajga qarash va ergashish ---
function lgSetOff(l, c){ const y = c.root.rotation.y, dx = l.x - c.pos.x, dz = l.z - c.pos.z;
  l.aoff = [+(dx * Math.cos(-y) - dz * Math.sin(-y)).toFixed(3), +(l.y - c.pos.y).toFixed(3), +(dx * Math.sin(-y) + dz * Math.cos(-y)).toFixed(3)];
  const t = V3(...l.tg).sub(c.pos), tx = t.x * Math.cos(-y) - t.z * Math.sin(-y), tz = t.x * Math.sin(-y) + t.z * Math.cos(-y); l.atg = [tx, t.y, tz]; }
function lgSync(l){ const L = l._L; if (!L) return; L.position.set(l.x, l.y, l.z); if (L.target) L.target.position.set(...l.tg);
  l._bulb.position.copy(L.position); if (lgIsSpot(l)) l._bulb.quaternion.setFromUnitVectors(V3(0, -1, 0), lgDirOf(l));
  l._h.position.copy(L.position); l._stem.visible = false; if (l._tl) l._tl.visible = false; }
function lgFollowTick(){
  for (const l of LG.list){ if (l.place !== rdPlace() || !(l.attach || l.follow)) continue; let ch = false;
    if (l.attach){ const c = chars.find(x => x.letter === l.attach && x.onStage); if (c && l.aoff){ const y = c.root.rotation.y, o = l.aoff;
      l.x = c.pos.x + o[0] * Math.cos(y) - o[2] * Math.sin(y); l.z = c.pos.z + o[0] * Math.sin(y) + o[2] * Math.cos(y); l.y = c.pos.y + o[1]; ch = true;
      if (!l.follow && l.atg){ const a = l.atg; l.tg = [c.pos.x + a[0] * Math.cos(y) - a[2] * Math.sin(y), c.pos.y + a[1], c.pos.z + a[0] * Math.sin(y) + a[2] * Math.cos(y)]; } } }
    if (l.follow){ const c = chars.find(x => x.letter === l.follow && x.onStage); if (c){ l.tg = [c.pos.x, c.pos.y + (c.height || 1.7) * 0.6, c.pos.z]; ch = true; } }
    if (ch) lgSync(l); }
  if (LG.sel && (LG.sel.attach || LG.sel.follow) && LG.tc && !LG.tc.dragging) lgToProxy();
}
{ const base = simStep; simStep = function(dt){ lgFollowTick(); base(dt); }; }
function lgAttach(l, who){ l.attach = who || null; if (who){ const c = chars.find(x => x.letter === who); if (c){ if (!c.onStage) putOnStage(c); lgSetOff(l, c); } } else { l.aoff = null; l.atg = null; } lgBuild(l); lgSave(); }

// --- panel: lgEditor'ga boshqaruv qo'shiladi ---
function lgFields(){ const l = LG.sel; if (!l || !$("lgX")) return;
  $("lgX").value = l.x; $("lgYy").value = l.y; $("lgZ").value = l.z;
  if ($("lgYaw")){ const [y, p] = lgYP(l); $("lgYaw").value = Math.round(((y % 360) + 360) % 360); $("lgYawV").textContent = $("lgYaw").value + "°"; $("lgPit").value = Math.round(p); $("lgPitV").textContent = Math.round(p) + "°"; } }
{ const base = lgEditor; lgEditor = function(){ base(); const l = LG.sel, ed = $("lgEd"); if (!l || ed.hidden) return; const spot = lgIsSpot(l);
  const opts = chars.filter(c => c.onStage).map(c => `<option value="${c.letter}">${c.isMonster ? c.d.name : c.letter}</option>`).join("");
  const box = document.createElement("div"); box.style.cssText = "display:flex;flex-direction:column;gap:4px;border-top:1px dashed var(--line);padding-top:5px";
  box.innerHTML = `<b style="font-size:12.5px">🎛 Boshqarish</b>
    <div class="row" style="gap:6px;flex-wrap:wrap"><button class="small" data-m="move">↔ Surish (G)</button>${spot ? `<button class="small" data-m="rotate">⟳ Burish (R)</button>` : ""}<button class="small" data-m="off">✋ Gizmosiz</button></div>
    <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">X <input type="number" id="lgX" step="0.25" style="width:68px"> Y <input type="number" id="lgYy" step="0.25" style="width:68px"> Z <input type="number" id="lgZ" step="0.25" style="width:68px"></div>
    ${spot ? `<label class="row" style="gap:6px;align-items:center">Burilish <input type="range" id="lgYaw" min="0" max="359" step="1" style="flex:1"><b id="lgYawV"></b></label>
    <label class="row" style="gap:6px;align-items:center">Egilish <input type="range" id="lgPit" min="-89" max="60" step="1" style="flex:1"><b id="lgPitV"></b></label>
    <label class="row" style="gap:6px;align-items:center">Qaraydi <select id="lgFol" style="flex:1"><option value="">— qo'zg'almas nuqtaga</option>${opts}</select></label>` : ""}
    <label class="row" style="gap:6px;align-items:center">Ergashadi <select id="lgAtt" style="flex:1"><option value="">— joyida turadi</option>${opts}</select></label>
    <small style="color:var(--graphite)">Gizmo o'qlarini torting (yashil — balandlik). Strelkalar — 0.25 m, Shift — 1 m, PageUp/PageDown — balandlik${spot ? ", [ ] — burish" : ""}, Delete — o'chirish, Ctrl+D — nusxa. «Ergashadi» — chiroq personaj bilan birga yuradi (qo'l fonari, bosh chirog'i).</small>`;
  ed.insertBefore(box, $("lgDup").parentElement);
  box.querySelectorAll("[data-m]").forEach(b => { b.classList.toggle("on", b.dataset.m === (LG.mode === "rotate" && !spot ? "move" : LG.mode)); b.onclick = () => { LG.mode = b.dataset.m; LG.focus = true; lgUi(); }; });
  const num = (id, k) => { $(id).onchange = () => { const v = +$(id).value; if (!isFinite(v)) return; const d = v - l[k]; lgMove(l, k === "x" ? d : 0, k === "y" ? d : 0, k === "z" ? d : 0); }; };
  num("lgX", "x"); num("lgYy", "y"); num("lgZ", "z");
  if (spot){ const yp = () => lgSetYP(l, +$("lgYaw").value, +$("lgPit").value);
    $("lgYaw").oninput = () => { yp(); $("lgYawV").textContent = $("lgYaw").value + "°"; $("lgFol").value = ""; }; $("lgPit").oninput = () => { yp(); $("lgPitV").textContent = $("lgPit").value + "°"; $("lgFol").value = ""; };
    $("lgYaw").onchange = $("lgPit").onchange = lgSave;
    $("lgFol").value = l.follow || ""; $("lgFol").onchange = e => { l.follow = e.target.value || null; if (!l.follow) lgBuild(l); lgSave(); lgUi(); }; }
  $("lgAtt").value = l.attach || ""; $("lgAtt").onchange = e => { lgAttach(l, e.target.value); lgUi(); };
  lgFields(); }; }
// ro'yxatdan tanlansa ham klaviatura chiroqqa ishlaydi
$("lgList").addEventListener("click", () => { LG.focus = true; });
{ const b = lgRemove; lgRemove = function(l){ if (LG.sel === l && LG.tc && LG.tc.object) LG.tc.detach(); return b(l); }; }

// --- ssenariy: «chiroq 1 A ga qarasin», «chiroq 2 A ga ergashsin», «chiroq 1 joyida tursin» ---
{ const base = parseLine; parseLine = function(l, no, ctx){
  const m = l.trim().match(/^chiroq\s*-?\s*(\d+)\s+(?:(\S+?)\s*(?:ga|ka|qa)\s+(qarasin|ergashsin|yopishsin)|(joyida\s+tursin|ergashmasin))\s*$/i); if (!m) return base(l, no, ctx);
  const id = +m[1]; if (!LG.list.some(x => x.id === id)) return { steps: [], errors: [no + "-qator: " + id + "-chiroq yo'q"], hard: true };
  if (m[4]) return { steps: [{ cmds: [{ lgc: { id, att: "", fol: "" } }], line: no }], errors: [] };
  const w = m[2].replace(/['‘’`]/g, ""), c = chars.find(x => x.letter.toLowerCase() === w.toLowerCase() || (x.d && x.d.name && x.d.name.toLowerCase() === w.toLowerCase()));
  if (!c) return { steps: [], errors: [no + "-qator: «" + w + "» degan personaj yo'q"], hard: true };
  return { steps: [{ cmds: [{ lgc: /qara/i.test(m[3]) ? { id, fol: c.letter } : { id, att: c.letter } }], line: no }], errors: [] }; }; }
{ const base = launchStep; launchStep = function(step){
  const mine = (step.cmds || []).filter(c => c.lgc); if (!mine.length) return base(step);
  for (const { lgc: c } of mine){ const l = LG.list.find(x => x.id === c.id); if (!l) continue;
    if (c.fol != null){ l.follow = c.fol || null; if (!l.follow) lgBuild(l); }
    if (c.att != null) lgAttach(l, c.att); }
  lgUi(); const rest = step.cmds.filter(c => !c.lgc); const r = rest.length ? base(Object.assign({}, step, { cmds: rest })) : { waitT: 0 };
  r.waitT = Math.max(r.waitT || 0, 0.05); return r; }; }
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
  const add = `🎛 Chiroq harakati: "chiroq 1 A ga qarasin" (projektor personajni kuzatadi), "chiroq 2 A ga ergashsin" (chiroq A bilan birga yuradi — qo'l fonari), "chiroq 2 joyida tursin".\n\n`;
  return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }
lgUi();

// kamera oynalari (PiP, rejissyor kamerasi) — chiroq gizmosi va halqalari u yerda ko'rinmasin
{ const hideIn = fn => function(){ const tc = LG.tc, tv = tc ? tc.visible : false, hv = LG.handles.visible;
    if (tc) tc.visible = false; LG.handles.visible = false;
    try { return fn.apply(this, arguments); } finally { if (tc) tc.visible = tv; LG.handles.visible = hv; } };
  drawPip = hideIn(drawPip); dirRender = hideIn(dirRender); drawDirPip = hideIn(drawDirPip); }
