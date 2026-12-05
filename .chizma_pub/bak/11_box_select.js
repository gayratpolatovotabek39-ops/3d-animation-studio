/* ================= Box select like Blender: left-drag on empty space draws a rectangle ================= */
const MS = { items: [], helpers: new THREE.Group(), box: null, start: null, add: false, sub: false, tc: null, pivot: new THREE.Object3D(), snap0: null, leftSelect: true };
scene.add(MS.helpers); scene.add(MS.pivot);
function msObj(it){ return it.isPart ? it.m : it.isThing ? it.mesh : it.root; }
function msWrap(x){ return x && x.isMesh && x.userData.part ? { isPart: true, m: x } : x; }
function msSame(a, b){ return a === b || (a.isPart && b.isPart && a.m === b.m); }
function msCandidates(){
  const out = MOD.parts.map(m => ({ isPart: true, m }));
  for (const t of things) if (t.state !== "broken" && t.state !== "held" && t.mesh.visible) out.push(t);
  for (const c of cast) if (c.onStage && !c.carriedBy) out.push(c);
  return out;
}
function msRect(o){
  // screen rectangle of an object's bounding box (null if behind the camera)
  const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) return null;
  const r = canvas.getBoundingClientRect(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, front = 0;
  for (let i = 0; i < 8; i++){ const p = V3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
    const q = p.clone().applyMatrix4(camera.matrixWorldInverse); if (q.z < -camera.near) front++; else continue;
    p.project(camera); const sx = r.left + (p.x + 1) / 2 * r.width, sy = r.top + (1 - p.y) / 2 * r.height;
    x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); }
  return front ? [x0, y0, x1, y1] : null;
}
function msHelpersSync(){
  while (MS.helpers.children.length > MS.items.length){ const h = MS.helpers.children.pop(); h.geometry.dispose(); h.material.dispose(); }
  while (MS.helpers.children.length < MS.items.length){ const h = new THREE.Box3Helper(new THREE.Box3(), 0xff8a00); h.material.depthTest = false; h.material.transparent = true; h.renderOrder = 999; h.layers.set(CAM_LAYER); MS.helpers.add(h); }
  MS.items.forEach((it, i) => MS.helpers.children[i].box.setFromObject(msObj(it)));
}
function msUpdate(){
  if (MS.items.length){ MS.items = MS.items.filter(it => it.isPart ? MOD.parts.includes(it.m) : it.isThing ? things.includes(it) && it.state !== "broken" : it.onStage); msHelpersSync(); }
  MS.helpers.visible = !recording && !opMode;
  if (MS.tc) MS.tc.visible = !!MS.tc.object && !recording && !opMode;
}
function msMulti(){ return MS.items.length >= 2; }
function msPivotPlace(){
  const c = V3(), b = new THREE.Box3(); MS.items.forEach(it => b.union(new THREE.Box3().setFromObject(msObj(it)))); b.getCenter(c); c.y = b.min.y;
  MS.pivot.position.copy(c); MS.pivot.rotation.set(0, 0, 0); MS.pivot.scale.set(1, 1, 1); MS.pivot.updateMatrixWorld(true);
}
function msSet(list, quiet){
  MS.items = []; for (const x of list) if (x && !MS.items.some(y => msSame(x, y))) MS.items.push(x);
  if (MS.tc) MS.tc.detach();
  if (MS.items.length === 1){ const it = MS.items[0]; if (it.isPart){ modSelect(it.m); select(null); } else { modSelect(null); select(it); } MS.items = []; }
  else if (MS.items.length >= 2){ modSelect(null); select(null); msPivotPlace(); if (MS.tc) MS.tc.attach(MS.pivot); }
  msHelpersSync(); msInfo(quiet);
}
function msCurrent(){ // what is selected now, as a list
  if (MS.items.length) return MS.items.slice();
  const l = []; if (MOD.sel) l.push({ isPart: true, m: MOD.sel }); if (selected && (selected.isThing || selected.isChar && selected.onStage)) l.push(selected); return l;
}
function msInfo(quiet){
  const el = $("msBadge"), n = MS.items.length;
  if (!n){ el.hidden = true; return; }
  const p = MS.items.filter(x => x.isPart).length, t = MS.items.filter(x => x.isThing).length, c = MS.items.filter(x => x.isChar).length;
  el.hidden = false;
  el.innerHTML = `<b>${n} ta belgilandi</b> <span>${[p && p + " shakl", t && t + " narsa", c && c + " personaj"].filter(Boolean).join(", ")}</span><span class="k">G ko'chirish · R burish · S o'lcham · Shift+D nusxa · X o'chirish · Esc bekor</span>`;
}
// rectangle
function msBoxStart(e){
  MS.start = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }; MS.add = e.shiftKey; MS.sub = e.ctrlKey || e.metaKey;
}
function msBoxMove(e){
  const s = MS.start; if (!s) return false;
  if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 5) return true;
  if (!s.moved){ s.moved = true; canvas.setPointerCapture(s.id); if (!MS.box){ MS.box = document.createElement("div"); MS.box.id = "msBox"; $("frame").appendChild(MS.box); } MS.box.hidden = false; }
  const fr = $("frame").getBoundingClientRect(), x0 = Math.min(s.x, e.clientX), y0 = Math.min(s.y, e.clientY);
  Object.assign(MS.box.style, { left: (x0 - fr.left) + "px", top: (y0 - fr.top) + "px", width: Math.abs(e.clientX - s.x) + "px", height: Math.abs(e.clientY - s.y) + "px" });
  return true;
}
function msBoxEnd(e){
  const s = MS.start; MS.start = null; if (!s) return false;
  if (MS.box) MS.box.hidden = true;
  if (!s.moved){ // a plain click on empty space: deselect everything (Blender)
    if (!MS.add && !MS.sub && (MS.items.length || MOD.sel)){ msSet([], true); modSelect(null); }
    return true; }
  const x0 = Math.min(s.x, e.clientX), x1 = Math.max(s.x, e.clientX), y0 = Math.min(s.y, e.clientY), y1 = Math.max(s.y, e.clientY);
  camera.updateMatrixWorld(); const hit = [];
  for (const it of msCandidates()){ const r = msRect(msObj(it)); if (r && r[0] <= x1 && r[2] >= x0 && r[1] <= y1 && r[3] >= y0) hit.push(it); }
  let list = MS.add || MS.sub ? msCurrent() : [];
  if (MS.sub) list = list.filter(x => !hit.some(h => msSame(h, x))); else list.push(...hit);
  msSet(list);
  return true;
}
// moving the whole group with one gizmo
function msDragStart(){
  MS.pivot.updateMatrixWorld(true); MS.inv0 = MS.pivot.matrixWorld.clone().invert(); MS.yaw0 = MS.pivot.rotation.y;
  if (MS.items.some(x => x.isPart)) modPush();
  MS.snap0 = MS.items.map(it => { const o = msObj(it); o.updateMatrixWorld(true); return { m: o.matrixWorld.clone(), p: o.position.clone(), yaw: it.isPart ? 0 : (it.home ? it.home.yaw : o.rotation.y) }; });
}
function msDragMove(){
  if (!MS.snap0) return;
  MS.pivot.updateMatrixWorld(true); const D = MS.pivot.matrixWorld.clone().multiply(MS.inv0), dyaw = MS.pivot.rotation.y - MS.yaw0;
  MS.items.forEach((it, i) => { const s = MS.snap0[i], o = msObj(it);
    if (it.isPart){ const M = D.clone().multiply(s.m); M.decompose(o.position, o.quaternion, o.scale); o.rotation.setFromQuaternion(o.quaternion); }
    else { const p = s.p.clone().applyMatrix4(D); p.x = clamp(p.x, -LIM, LIM); p.z = clamp(p.z, -LIM, LIM);
      if (it.isChar){ o.position.set(p.x, o.position.y, p.z); o.rotation.y = s.yaw + dyaw; }
      else { o.position.set(p.x, 0, p.z); o.rotation.set(0, s.yaw + dyaw, 0); it.state = "rest"; it.kin = now + 0.3; }
      it.home.x = p.x; it.home.z = p.z; it.home.yaw = s.yaw + dyaw; } });
}
function msDragEnd(){ MS.snap0 = null; MS.items.forEach(it => { if (it.isPart) partData(it.m); }); msPivotPlace(); modUi(); }
function msDelete(){
  const list = MS.items; if (!list.length) return;
  if (list.some(x => x.isPart)) modPush();
  let n = 0;
  for (const it of list){ if (it.isPart){ const i = MOD.parts.indexOf(it.m); if (i >= 0){ MOD.group.remove(it.m); it.m.geometry.dispose(); it.m.material.dispose(); MOD.parts.splice(i, 1); n++; } }
    else if (it.isThing){ it.remove(); n++; } else if (it.isChar){ takeOffStage(it); n++; } }
  msSet([], true); modUi(); setMsg("modMsg", n + " ta belgilangan narsa o'chirildi (shakllarni Ctrl+Z bilan qaytarasiz).", "ok");
}
function msDuplicate(){
  const list = MS.items; if (!list.length) return; const out = [];
  if (list.some(x => x.isPart)) modPush();
  for (const it of list){
    if (it.isPart){ const d = JSON.parse(JSON.stringify(partData(it.m))); d.pos[0] += 0.5; const n = partMesh(d); MOD.group.add(n); MOD.parts.push(n); out.push({ isPart: true, m: n }); }
    else if (it.isThing){ out.push(new Thing(it.kind, clamp(it.pos.x + 0.8, -LIM, LIM), it.pos.z, it.home.yaw)); }
  }
  msSet(out); modUi();
}
function msSelectAll(){ msSet(msCandidates()); }
if (THREE.TransformControls){
  MS.tc = new THREE.TransformControls(camera, canvas); MS.tc.setSize(1); MS.tc.showY = true; scene.add(MS.tc);
  MS.tc.addEventListener("dragging-changed", e => { controls.enabled = !e.value && viewMode === "free" && !opMode; if (e.value) msDragStart(); else msDragEnd(); });
  MS.tc.addEventListener("objectChange", msDragMove);
}
function msSetMode(md){ if (MS.tc) MS.tc.setMode(md); }
function msMouseMode(left){
  MS.leftSelect = left; try { localStorage.setItem("chizma_lmb", left ? "sel" : "orbit"); } catch (e){}
  controls.mouseButtons.LEFT = left ? -1 : THREE.MOUSE.ROTATE; controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE; controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
  document.querySelectorAll("#msMouse button").forEach(b => b.setAttribute("aria-pressed", (b.dataset.m === "sel") === left ? "true" : "false"));
}
// Alt + left drag orbits even in select mode (Blender's "emulate 3 button mouse")
canvas.addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && e.button === 0 && MS.leftSelect) controls.mouseButtons.LEFT = e.altKey ? THREE.MOUSE.ROTATE : -1; }, true);
canvas.addEventListener("pointermove", e => { if (MS.start && msBoxMove(e)){ e.stopPropagation(); } });
canvas.addEventListener("pointerup", e => { if (MS.start) msBoxEnd(e); });
canvas.addEventListener("pointercancel", () => { MS.start = null; if (MS.box) MS.box.hidden = true; });
window.addEventListener("keydown", e => {
  const tp = kbText(); if (tp || opMode || recording || viewMode !== "free" || TF.on) return;
  if (e.code === "KeyA" && !e.ctrlKey && !e.metaKey){ e.preventDefault(); e.stopImmediatePropagation(); if (e.altKey) msSet([], true), modSelect(null), select(null); else msSelectAll(); return; }
  if (!msMulti()) return;
  let ok = true;
  if (e.code === "KeyD" && e.shiftKey) msDuplicate();
  else if (e.code === "KeyX" || e.code === "Delete" || e.code === "Backspace") msDelete();
  else if (e.code === "Escape") msSet([], true);
  else ok = false;
  if (ok){ e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
// gizmo + picking
if (THREE.TransformControls){
  MOD.tc = new THREE.TransformControls(camera, canvas); MOD.tc.setSize(0.9); scene.add(MOD.tc);
  MOD.tc.addEventListener("dragging-changed", e => { controls.enabled = !e.value && viewMode === "free" && !opMode; if (e.value) modPush(); else { if (MOD.sel) partData(MOD.sel); modUi(); } });
  MOD.tc.addEventListener("objectChange", () => { if (MOD.sel) modUi(); });
}
function modPick(e){
  if (!MOD.parts.length || recording || opMode) return false;
  if (MOD.tc && (MOD.tc.dragging || MOD.tc.axis)) return true;
  setNdc(e); const h = ray.intersectObjects(MOD.parts, false)[0];
  if (h){ const w = { isPart: true, m: h.object };
    if (e.shiftKey){ const l = msCurrent(), i = l.findIndex(y => msSame(y, w)); if (i >= 0) l.splice(i, 1); else l.push(w); msSet(l); }
    else if (MS.items.some(y => msSame(y, w))) return true;
    else { if (MS.items.length) msSet([], true); modSelect(h.object); }
    $("modBox").open = true; return true; }
  return false;
}
window.addEventListener("keydown", e => {
  const tp = kbText(); if (tp || opMode) return;
  if (e.ctrlKey && e.code === "KeyZ" && MOD.undo.length && MOD.sel){ e.preventDefault(); modUndo(); return; }
  if (!MOD.sel) return;
  if (e.code === "KeyG") modSetMode("translate"); else if (e.code === "KeyR") modSetMode("rotate"); else if (e.code === "KeyS") modSetMode("scale");
  else if (e.code === "KeyD" && e.shiftKey){ e.preventDefault(); modDup(); }
  else if (e.code === "KeyX" || e.code === "Delete") modDel();
  else if (e.code === "Escape") modSelect(null);
});
{
  const sb = $("modShapes"); for (const k in SHAPES){ if (SHAPES[k].hidden) continue; const b = document.createElement("button"); b.className = "small"; b.textContent = "＋ " + SHAPES[k].name; b.onclick = () => modAdd(k); sb.appendChild(b); }
  document.querySelectorAll("#modTool button").forEach(b => b.onclick = () => modSetMode(b.dataset.m));
  ["x", "y", "z"].forEach(a => ["mp", "mr", "ms"].forEach(p => $(p + a).onchange = modFromFields));
  ["modColor", "modRough", "modMetal", "modGlow", "modOpacity", "modFlat"].forEach(id => $(id).oninput = $(id).onchange = modMatFromUi);
  $("modSeg").oninput = () => { const m = MOD.sel; if (!m) return; m.userData.part.p = Object.assign({}, m.userData.part.p, { seg: +$("modSeg").value }); modRebuild(m); };
  $("modTop").oninput = () => { const m = MOD.sel; if (!m) return; m.userData.part.p = Object.assign({}, m.userData.part.p, { top: +$("modTop").value }); modRebuild(m); };
  $("modTube").oninput = () => { const m = MOD.sel; if (!m) return; m.userData.part.p = Object.assign({}, m.userData.part.p, { tube: +$("modTube").value }); modRebuild(m); };
  $("modDup").onclick = modDup; $("modDel").onclick = modDel; $("modUndo").onclick = modUndo; $("modMirX").onclick = () => modMirror("x");
  $("modDrop").onclick = () => { const m = MOD.sel; if (!m) return; modPush(); m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m); m.position.y -= b.min.y; modUi(); };
  $("modSnap").onchange = e => modSnapOn(e.target.checked);
  $("modSave").onclick = modSave; $("modExport").onclick = modExport; $("modClear").onclick = () => { if (!MOD.parts.length) return; modPush(); modLoad([]); setMsg("modMsg", "Ish stoli tozalandi (Ctrl+Z bilan qaytarasiz).", "ok"); };
  $("imgPick").onchange = e => { const f = e.target.files[0]; if (f) imgPick(f); e.target.value = ""; };
  document.querySelectorAll("#imgMode button").forEach(b => b.onclick = () => imgSetMode(b.dataset.m));
  document.querySelectorAll("#msMouse button").forEach(b => b.onclick = () => msMouseMode(b.dataset.m === "sel"));
  { let v = "sel"; try { v = localStorage.getItem("chizma_lmb") || "sel"; } catch (e){} msMouseMode(v === "sel"); }
  $("imgGo").onclick = imgGo; $("imgStop").onclick = () => { if (IMG.ac) IMG.ac.abort(); };
  { const z = document.querySelector(".imgmod");
    z.addEventListener("dragover", e => { e.preventDefault(); z.classList.add("drop"); }); z.addEventListener("dragleave", () => z.classList.remove("drop"));
    z.addEventListener("drop", e => { e.preventDefault(); z.classList.remove("drop"); const f = [...(e.dataTransfer.files || [])].find(f => /^image\//.test(f.type)); if (f && !IMG.busy) imgPick(f); }); }
  window.addEventListener("paste", e => { if (!$("modBox").open || IMG.busy) return; const it = [...(e.clipboardData && e.clipboardData.items || [])].find(i => /^image\//.test(i.type)); if (it){ e.preventDefault(); imgPick(it.getAsFile()); } });
  $("modImport").onchange = e => { const f = e.target.files[0]; if (f) modImport(f); e.target.value = ""; };
  try { MOD.lib = JSON.parse(localStorage.getItem("chizma_models") || "{}") || {}; } catch (e){ MOD.lib = {}; }
  for (const key in MOD.lib){ KINDS[key] = modelKind(MOD.lib[key].name, MOD.lib[key].parts); paletteBtn(key); }
  renderLib(); modUi();
}

/* ready-made 30 s fight in the big city: J against the Mutant, the director's camera moves are in the script */
const FIGHT_SCRIPT = `kamera keng J M9
M9 g'alaba qilsin
kamera yaqin J
J M9 ga qarasin va J himoyalansin 1 soniya
kamera yonidan J M9
M9 J ga yugursin
M9 J ga musht ursin
J M9 ga musht ursin
J M9 ni tepsin
M9 J ni uchirib ursin
kamera keng J M9
kut 2 soniya
kamera yaqin J
J o'rnidan tursin
kamera yonidan M9 J
M9 mashinani J ga otsin
kut 2 soniya
kamera tepadan J M9
J o'rnidan tursin
kamera J ko'zi bilan M9 ga
J M9 ga yugursin
kamera yonidan J M9
J M9 ni uchirib ursin
kamera keng J M9
kut 3 soniya
kamera yaqin J
J g'alaba qilsin`;
$("fightPreset").onclick = async () => {
  if (recording || runner.active) return;
  setMsg("cmdMsg", "Sahna tayyorlanmoqda: shahar yuklanmoqda…");
  if (!PLACES.w_kocha) return;
  setPlace("w_kocha");
  for (let k = 0; k < 120 && !WCOL.on; k++) await new Promise(r => setTimeout(r, 250));
  const J = chars.find(c => c.letter === "J"), M = chars.find(c => c.letter === "M9");
  for (const c of chars.slice()) if (c !== J && c !== M) takeOffStage(c);
  for (const t of things.slice()) t.remove();
  for (const [c, x, yaw] of [[J, 2.5, -Math.PI / 2], [M, -2.5, Math.PI / 2]]){ if (!c.onStage) putOnStage(c, V3(x, 0, -5)); c.home.x = x; c.home.z = -5; c.home.yaw = yaw; c.reset(); }
  new Thing("mashina", -5.2, -7.4, 1.2);
  try { $("aiAll").checked = false; } catch (e){}
  scriptEl.value = FIGHT_SCRIPT; checkScript();
  $("recCams").querySelectorAll("input").forEach(i => i.checked = i.dataset.v === "main");
  $("sndOn").checked = true; SND.on = true;
  camera.position.set(0, 4, 8); controls.target.set(0, 1.2, -5);
  setMsg("cmdMsg", "Tayyor! ▶ — ko'rish, ⏺ Ssenariyni videoga yozish — ovozli video (kamera harakatlari ssenariyda).", "ok");
};
$("sndOn").onchange = e => { SND.on = e.target.checked; };
$("recBtn").onclick = () => startRecording(false);
/* 🥊 Jang rejimi paneli */
function fgFill(){
  const opt = c => `<option value="${c.letter}">${c.isMonster ? c.d.tag + ": " + c.d.name : c.d.group === "kub" || c.d.fluffy ? c.letter + " " + c.d.name.replace(/ \(.*\)$/, "") : c.letter}</option>`;
  const a = $("fgA"), b = $("fgB"), va = a.value, vb = b.value;
  a.innerHTML = chars.map(opt).join(""); b.innerHTML = chars.map(opt).join("");
  a.value = va || (chars.find(c => c.letter === "J") ? "J" : chars[0].letter); b.value = vb || (chars.find(c => c.letter === "M9") ? "M9" : chars[1].letter);
}
function fgScript(){
  const A = $("fgA").value, B = $("fgB").value, sec = Math.max(5, Math.min(600, Math.round(+$("fgSec").value || 30))), cm = $("fgCam").value;
  if (A === B){ setMsg("cmdMsg", "Ikki xil jangchini tanlang.", "err"); return null; }
  const lines = [];
  if (cm === "auto") lines.push(`kamera avto jang ${A} ${B}`); else if (cm === "plan") lines.push(`kamera asosiy plan ${A} ${B}`);
  lines.push(`${A} ${B} bilan ${sec} soniya jang qilsin${$("fgNon").checked ? " tinimsiz" : ""}${$("fgDraw").checked ? " durang" : ""}`);
  return lines.join("\n");
}
async function fgRun(record){
  if (recording || runner.active) return;
  const txt = fgScript(); if (!txt) return;
  if ($("fgSolo").checked){ const keep = [$("fgA").value, $("fgB").value]; for (const c of cast.slice()) if (!keep.includes(c.letter)) takeOffStage(c);
    for (const L of keep){ const c = chars.find(x => x.letter === L); if (c && !c.onStage) putOnStage(c); } }
  $("script").value = txt; const was = aiOff; aiOff = true;   // aniq buyruqlar — Claude tarjimasi shart emas
  try { if (record) await startRecording(false); else { const steps = await prepareScript("cmdMsg"); if (!steps) return; resetScene(); runSteps(steps);
      setMsg("cmdMsg", "Jang boshlandi: " + $("fgSec").value + " soniya" + ($("fgCam").value === "auto" ? ", kamerani avto-operator boshqaradi." : $("fgCam").value === "plan" ? ", ikkala jangchi doim kadrda." : "."), "ok"); } }
  finally { aiOff = was; }
}
$("fgGo").onclick = () => fgRun(false);
$("fgRec").onclick = () => fgRun(true);
fgFill();

$("fwBtn").onclick = () => setFreeWatch(!freeWatch);
$("pixOn").onchange = e => setPix(e.target.checked);
$("pixRows").onchange = e => { PIX.rows = +e.target.value; };
$("pixGlow").oninput = e => { PIX.glow = +e.target.value; };
$("ttlText").oninput = e => { TITLE.text = e.target.value; TITLE.key = ""; };
$("ttlSub").oninput = e => { TITLE.sub = e.target.value; TITLE.key = ""; };
$("ttlPos").onchange = e => { TITLE.pos = e.target.value; TITLE.key = ""; };
$("liveRecBtn").onclick = () => { if (recording) stopRecording(); else startRecording(true); };
$("dlBtn").onclick = async () => {
  if (!videoBlob) return;
  let dl = null;
  try { dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null; } catch (e){ dl = null; }
  if (!dl){ setMsg("recMsg", "Bu oynada yuklab olish ishlamayapti. Sahifani claude.ai saytida oching va qayta urinib ko'ring.", "err"); return; }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  try { await dl.save({ filename: "chizma-sahna-" + stamp + "." + videoExt, data: videoBlob }); setMsg("recMsg", "Video yuklab olindi.", "ok"); }
  catch (e){ const code = e && e.code;
    setMsg("recMsg", code === "declined" ? "Yuklab olish bekor qilindi." : code === "rate_limited" ? "Oldingi so'rov hali ochiq. Bir oz kutib, qayta bosing." : code === "too_large" ? "Video juda katta. Qisqaroq ssenariy yozing." : "Yuklab olib bo'lmadi (" + (code || "xato") + ").", "err"); }
};

