/* ================= Q + sichqoncha: hamma narsani belgilash · Delete: o'chirish ================= */
// roads and plant patches join the box selection too
{ const candBase = msCandidates;
  msCandidates = function(){ const out = candBase(); const pl = rdPlace();
    for (const r of RD.roads) if (r.mesh && r.place === pl){ r.isRoad = true; out.push(r); }
    for (const p of PL.list) if (p.mesh && p.place === pl){ p.isPlant = true; out.push(p); }
    for (const t of TR.list) if (t.place === pl && t.line){ t.isTraj = true; out.push(t); }
    return out; }; }
{ const objBase = msObj; msObj = it => it.isRoad || it.isPlant ? it.mesh : it.isTraj ? it.line : objBase(it); }
{ const updBase = msUpdate;
  // the base check only knows shapes / things / characters: keep ours aside while it runs
  msUpdate = function(){ const ext = MS.items.filter(it => (it.isRoad && RD.roads.includes(it) && it.mesh) || (it.isPlant && PL.list.includes(it) && it.mesh) || (it.isTraj && TR.list.includes(it) && it.line));
    MS.items = MS.items.filter(it => !it.isRoad && !it.isPlant && !it.isTraj); updBase(); if (ext.length){ MS.items.push(...ext); msHelpersSync(); } }; }
{ const setBase = msSet;
  // a single road / plant patch / path stays a box selection (it has no normal "selected" state)
  msSet = function(list, quiet){ const extra = list.filter(x => x && (x.isRoad || x.isPlant || x.isTraj));
    if (extra.length && list.length === 1){ if (MS.tc) MS.tc.detach(); modSelect(null); select(null); MS.items = list.slice(); msHelpersSync(); msInfo(quiet); return; }
    setBase(list, quiet); if (extra.length && MS.tc) MS.tc.detach(); }; }
{ const dragBase = msDragMove; msDragMove = function(){ if (MS.items.some(x => x.isRoad || x.isPlant || x.isTraj)) return; dragBase(); }; }
{ const infoBase = msInfo;
  msInfo = function(quiet){ infoBase(quiet); const n = MS.items.length; if (!n) return;
    const r = MS.items.filter(x => x.isRoad).length, p = MS.items.filter(x => x.isPlant).length, t = MS.items.filter(x => x.isTraj).length;
    if (r || p || t){ const el = $("msBadge"); el.hidden = false;
      el.innerHTML = `<b>${n} ta belgilandi</b> <span>${[r && r + " yo'l", p && p + " o'simlik to'plami", t && t + " traektoriya"].filter(Boolean).join(", ")}${n > r + p + t ? " va boshqalar" : ""}</span><span class="k">Delete — o'chirish · Esc — bekor</span>`; } }; }
function selDeleteAll(){
  // everything selected: box selection, or the single selected shape / thing / character
  let list = msCurrent(); if (MS.items.length) list = MS.items.slice();
  if (!list.length) return false;
  let n = 0;
  const rest = list.filter(it => { if (it.isRoad){ if (RD.cur === it) rdStop(); if (it.mesh) RD.group.remove(it.mesh); RD.roads.splice(RD.roads.indexOf(it), 1); n++; return false; }
    if (it.isPlant){ if (PL.cur === it) plStop(); if (it.mesh) PL.group.remove(it.mesh); PL.list.splice(PL.list.indexOf(it), 1); n++; return false; }
    if (it.isTraj){ trRemove(it); n++; return false; } return true; });
  if (n){ rdSave(); rdList(); plSave(); plList(); trSave(); trList(); }
  if (rest.length){ if (rest.some(x => x.isPart)) modPush();
    for (const it of rest){ if (it.isPart){ const i = MOD.parts.indexOf(it.m); if (i >= 0){ MOD.group.remove(it.m); it.m.geometry.dispose(); MOD.parts.splice(i, 1); n++; } }
      else if (it.isThing){ it.remove(); n++; } else if (it.isChar){ takeOffStage(it); n++; } }
    modUi(); }
  msSet([], true); select(null); modSelect(null);
  setMsg("modMsg", n + " ta narsa o'chirildi" + (rest.some(x => x.isPart) ? " (shakllarni Ctrl+Z bilan qaytarasiz)." : "."), "ok");
  return true;
}
const QSEL = { down: false, start: null };
const qTyping = () => kbText();
window.addEventListener("keydown", e => {
  if (qTyping() || recording || TF.on) return;
  if (e.code === "KeyQ" && !opMode && viewMode === "free" && !e.ctrlKey && !e.metaKey){ if (!QSEL.down){ QSEL.down = true; canvas.style.cursor = "crosshair"; } }
  if ((e.code === "Delete" || (e.code === "Backspace" && document.activeElement === document.body)) && !opMode){
    if (RD.edit && RD.sel >= 0 || PL.edit && PL.sel >= 0 || TR.edit && TR.sel >= 0) return; // a curve point is selected: that tool deletes the point
    if (selDeleteAll()){ e.preventDefault(); e.stopImmediatePropagation(); } }
}, true);
window.addEventListener("keyup", e => { if (e.code === "KeyQ"){ QSEL.down = false; canvas.style.cursor = ""; } });
window.addEventListener("blur", () => { QSEL.down = false; canvas.style.cursor = ""; });
// Q held + left button: always box-select (even over objects, even in orbit mode); a click picks the one object under the mouse
window.addEventListener("pointerdown", e => {
  if (!QSEL.down || e.target !== canvas || e.button !== 0 || recording || opMode || viewMode !== "free") return;
  e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
  msBoxStart(e); QSEL.start = { x: e.clientX, y: e.clientY };
}, true);
window.addEventListener("pointerup", e => {
  if (!QSEL.start) return; const s = QSEL.start; QSEL.start = null;
  setTimeout(() => { controls.enabled = viewMode === "free" && !opMode; }, 0);
  if (Math.hypot(e.clientX - s.x, e.clientY - s.y) >= 5) return; // a drag: the box selection finishes it
  e.stopImmediatePropagation(); MS.start = null; if (MS.box) MS.box.hidden = true;
  camera.updateMatrixWorld(); let best = null, ba = 1e12;
  for (const it of msCandidates()){ const r = msRect(msObj(it)); if (!r || e.clientX < r[0] || e.clientX > r[2] || e.clientY < r[1] || e.clientY > r[3]) continue;
    const a = (r[2] - r[0]) * (r[3] - r[1]); if (a < ba){ ba = a; best = it; } }
  const cur = e.shiftKey ? msCurrent() : [];
  if (best){ const i = cur.findIndex(x => msSame(x, best)); if (i >= 0) cur.splice(i, 1); else cur.push(best); }
  msSet(cur);
}, true);

/* ================= 🧭 Traektoriya: personaj uchun yo'lni chizish ================= */
const TR = { list: [], seq: 0, edit: false, cur: null, sel: -1, drag: null, handles: new THREE.Group(), group: new THREE.Group(), show: true };
scene.add(TR.group); scene.add(TR.handles);
const TR_COLS = [0xff5a5a, 0x3d8bff, 0x2fbf71, 0xffb020, 0xb36bff, 0x19c3c3, 0xff7ac6];
function trCol(t){ return TR_COLS[(t.id - 1) % TR_COLS.length]; }
function trBuild(t){
  if (t.line){ TR.group.remove(t.line); t.line.traverse(o => { if (o.geometry && o.geometry !== TR_ARROW) o.geometry.dispose(); }); t.line = null; }
  const cv = rdCurve(t); if (!cv) return;
  const g = new THREE.Group(), col = trCol(t), len = cv.getLength(), pts = cv.getSpacedPoints(Math.max(8, Math.ceil(len / 0.25)));
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(p => p.clone().setY(p.y + 0.06))), new THREE.LineDashedMaterial({ color: col, dashSize: 0.45, gapSize: 0.25, depthTest: false }));
  line.computeLineDistances(); line.renderOrder = 997; g.add(line);
  const am = new THREE.MeshBasicMaterial({ color: col, depthTest: false });
  for (let d = 1.5; d < len; d += 3){ const u = d / len, p = cv.getPointAt(u), tg = cv.getTangentAt(u); const a = new THREE.Mesh(TR_ARROW, am); a.position.set(p.x, p.y + 0.08, p.z); tg.y = 0; a.quaternion.setFromUnitVectors(V3(0, 1, 0), tg.normalize()); a.scale.set(1, 1, 0.25); a.renderOrder = 997; g.add(a); }
  const end = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.4, 20), am); const pe = cv.getPointAt(1); end.position.set(pe.x, pe.y + 0.07, pe.z); end.rotation.x = -Math.PI / 2; end.renderOrder = 997; g.add(end);
  g.userData.traj = t; g.visible = TR.show && t.place === rdPlace(); TR.group.add(g); t.line = g;
}
const TR_ARROW = new THREE.ConeGeometry(0.16, 0.4, 3);
function trHandles(){
  TR.handles.clear(); const t = TR.cur; if (!t) return;
  t.pts.forEach((q, i) => { const m = new THREE.Mesh(RD_HG, new THREE.MeshBasicMaterial({ color: i === TR.sel ? 0xffa21a : i === 0 ? 0x2c8a57 : trCol(t), depthTest: false }));
    m.renderOrder = 999; m.position.set(q[0], q[1] + 0.25, q[2]); m.userData.tri = i; TR.handles.add(m); });
}
function trRemove(t){ if (TR.cur === t) trStop(); if (t.line) TR.group.remove(t.line); const i = TR.list.indexOf(t); if (i >= 0) TR.list.splice(i, 1); }
function trSave(){ try { localStorage.setItem("chizma_traj_v1", JSON.stringify({ seq: TR.seq, list: TR.list.map(t => ({ id: t.id, place: t.place, who: t.who, pts: t.pts, run: t.run, closed: false })) })); } catch (e){} }
function trLoad(){ try { const s = JSON.parse(localStorage.getItem("chizma_traj_v1") || "null"); if (!s) return; TR.seq = s.seq || 0; for (const t of s.list){ TR.list.push(t); trBuild(t); } } catch (e){} }
function trWhoName(l){ const c = chars.find(x => x.letter === l); return c ? (c.isMonster ? c.d.name : c.letter) : l; }
function trList(){
  const box = $("trList"); if (!box) return; box.innerHTML = "";
  TR.list.filter(t => t.place === rdPlace()).forEach(t => { const row = document.createElement("div"); row.className = "row rdrow" + (t === TR.cur ? " on" : "");
    const c = rdCurve(t), sw = document.createElement("i"); sw.style.cssText = `display:inline-block;width:12px;height:12px;border-radius:3px;background:#${trCol(t).toString(16).padStart(6, "0")}`;
    const s = document.createElement("span"); s.textContent = ` ${t.id}-traektoriya · ${trWhoName(t.who)} · ${c ? c.getLength().toFixed(0) : 0} m${t.run ? " · yugurib" : ""}`; row.append(sw, s);
    const who = document.createElement("select"); who.innerHTML = chars.map(c => `<option value="${c.letter}">${c.isMonster ? c.d.name : c.letter}</option>`).join(""); who.value = t.who; who.onchange = () => { t.who = who.value; trSave(); trList(); }; row.append(who);
    row.append(mkBtn("▶", "small", () => { if (TR.edit) trStop(); trWalk(t); }), mkBtn("✏", t === TR.cur ? "on" : "", () => trEdit(t)), mkBtn("🗑", "", () => { trRemove(t); trSave(); trList(); }));
    box.append(row); });
}
function trSyncUi(){ $("trNew").textContent = TR.edit ? "✔ Tugatish" : "➕ Yangi traektoriya"; $("trNew").classList.toggle("on", TR.edit); if (TR.cur){ $("trWho").value = TR.cur.who; $("trRun").checked = !!TR.cur.run; } }
function trEdit(t){ if (RD.edit) rdStop(); if (PL.edit) plStop(); TR.cur = t; TR.edit = true; TR.sel = -1; if (typeof setView === "function" && viewMode !== "free") setView("free"); trHandles(); trSyncUi(); trList();
  setMsg("trMsg", "Yerga ketma-ket bosing: personaj shu nuqtalardan silliq o'tadi (yashil — boshlanish). Nuqtani torting, X — o'chirish, Enter — tugatish.", "ok"); }
function trStop(){ TR.edit = false; TR.sel = -1; TR.drag = null; const t = TR.cur; TR.cur = null;
  if (t && t.pts.length < 2){ if (t.line) TR.group.remove(t.line); TR.list.splice(TR.list.indexOf(t), 1); }
  trHandles(); trSave(); trSyncUi(); trList(); controls.enabled = viewMode === "free" && !opMode;
  if (t && t.pts.length >= 2) setMsg("trMsg", `Saqlandi. ▶ bosing yoki ssenariyda «${trWhoName(t.who)} ${t.id}-traektoriya bo'ylab yursin» deb yozing.`, "ok"); }
// walk the path from its first point, in its own direction
function trWalk(t, run){
  const c = chars.find(x => x.letter === t.who); if (!c || t.pts.length < 2) return 0;
  if (!c.onStage) putOnStage(c, V3(t.pts[0][0], 0, t.pts[0][2]));
  const a = actRoadWalk(t, run != null ? run : t.run, false); if (!a) return 0;
  c.queue.length = 0; c.action = a; a.start(c);
  return a.dur + Math.hypot(t.pts[0][0] - c.pos.x, t.pts[0][2] - c.pos.z) / ((run != null ? run : t.run) ? 4.2 : 1.7);
}
function trPlayAll(){ if (TR.edit) trStop(); let n = 0; for (const t of TR.list) if (t.place === rdPlace() && trWalk(t)) n++; setMsg("trMsg", n ? n + " ta traektoriya birga boshlandi." : "Bu joyda traektoriya yo'q.", n ? "ok" : "err"); }
$("trNew").onclick = () => { if (TR.edit){ trStop(); return; }
  const t = { id: ++TR.seq, place: rdPlace(), who: $("trWho").value, pts: [], run: $("trRun").checked, closed: false, line: null }; TR.list.push(t); trEdit(t); };
$("trWho").onchange = () => { if (TR.cur){ TR.cur.who = $("trWho").value; trSave(); trList(); } };
$("trRun").onchange = () => { if (TR.cur){ TR.cur.run = $("trRun").checked; trSave(); trList(); } };
$("trAll").onclick = trPlayAll;
$("trShow").onchange = () => { TR.show = $("trShow").checked; for (const t of TR.list) if (t.line) t.line.visible = TR.show && t.place === rdPlace(); };
canvas.addEventListener("pointerdown", e => {
  if (!TR.edit || !TR.cur || recording || opMode || e.button !== 0 || e.altKey || QSEL.down) return;
  setNdc(e);
  const hh = ray.intersectObjects(TR.handles.children, false)[0];
  e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
  if (hh){ TR.sel = hh.object.userData.tri; TR.drag = { id: e.pointerId }; canvas.setPointerCapture(e.pointerId); trHandles(); return; }
  TR.group.visible = false; const q = rdGroundHit(); TR.group.visible = true; if (!q){ controls.enabled = true; return; }
  const t = TR.cur, at = TR.sel >= 0 ? TR.sel + 1 : t.pts.length;
  t.pts.splice(at, 0, [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)]); TR.sel = at;
  TR.drag = { id: e.pointerId }; canvas.setPointerCapture(e.pointerId); trBuild(t); trHandles(); trList();
}, true);
canvas.addEventListener("pointermove", e => {
  if (!TR.drag || !TR.cur || TR.sel < 0) return; setNdc(e); TR.group.visible = false; const q = rdGroundHit(); TR.group.visible = true; if (!q) return;
  TR.cur.pts[TR.sel] = [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)]; trBuild(TR.cur); trHandles();
}, true);
const trUp = () => { if (!TR.drag) return; TR.drag = null; trSave(); trList(); controls.enabled = false; setTimeout(() => { if (TR.edit) controls.enabled = viewMode === "free" && !opMode; }, 0); };
canvas.addEventListener("pointerup", trUp, true); canvas.addEventListener("pointercancel", trUp, true);
window.addEventListener("keydown", e => {
  if (!TR.edit || typing()) return;
  if (e.key === "Enter"){ e.preventDefault(); trStop(); return; }
  if ((e.key === "x" || e.key === "X" || e.key === "Delete") && TR.sel >= 0 && TR.cur){ e.preventDefault(); e.stopImmediatePropagation(); TR.cur.pts.splice(TR.sel, 1); TR.sel = Math.min(TR.sel, TR.cur.pts.length - 1); trBuild(TR.cur); trHandles(); trSave(); trList(); }
  if (e.key === "Escape"){ TR.sel = -1; trHandles(); }
}, true);
// starting a road or plant edit ends a path edit (and the other way round)
{ const a = rdEdit; rdEdit = function(r){ if (TR.edit) trStop(); return a(r); }; const b = plEdit; plEdit = function(p){ if (TR.edit) trStop(); return b(p); }; }
// lines are guides only: never in the recorded video
let trPlaceNow = null;
setInterval(() => { TR.handles.visible = TR.edit && !recording; TR.group.visible = !recording;
  const pl = rdPlace(); if (pl !== trPlaceNow){ trPlaceNow = pl; for (const t of TR.list) if (t.line) t.line.visible = TR.show && t.place === pl; if (TR.edit) trStop(); trList(); } }, 200);
$("trWho").innerHTML = chars.map(c => `<option value="${c.letter}">${c.isMonster ? c.d.name : c.letter}</option>`).join("");
trLoad(); trList();
{ const rb = recBegin; recBegin = function(){ TR.group.visible = false; TR.handles.visible = false; return rb(); }; }
msDelete = () => { selDeleteAll(); };
