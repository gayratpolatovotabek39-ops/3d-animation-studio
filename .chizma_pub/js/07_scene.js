/* ================= scene setup ================= */
for (const d of DEFS) chars.push(new Char(d, 0, 0));
for (const c of chars) if (!c.d.glb) dressChar(c);
function putOnStage(c, at){
  if (c.onStage) return; const p = at || freeSpot(null);
  c.home.x = p.x; c.home.z = p.z; c.home.yaw = 0; c.onStage = true; c.root.visible = true; cast.push(c); c.reset(); renderChips();
  if (STYLE_READY) applyCharStyle(charStyle, true);
}
function takeOffStage(c){ if (!c.onStage) return; if (c.holding) dropHeld(c, V3()); if (c.carriedBy){ c.carriedBy.holding = null; c.carriedBy = null; }
  c.onStage = false; c.root.visible = false; cast.splice(cast.indexOf(c), 1); c.label.style.display = "none"; if (selected === c) selected = null; renderChips(); }
// sahna bo'sh boshlanadi (Blender kabi): personaj va buyumlarni foydalanuvchi o'zi qo'shadi
$("kubAll").onclick = () => { if (recording || runner.active) return; const ks = chars.filter(c => c.d.group === "kub");
  ks.forEach((c, i) => { const col = i % 5, row = Math.floor(i / 5); const p = V3((col - 2) * 1.0, 0, 2.4 - row * 1.25); if (c.onStage) takeOffStage(c); putOnStage(c, p); });
  setMsg("cmdMsg", "15 ta kubik sahnaga chiqdi. Har birini alohida tanlab yoki ssenariyda K1…K15 / ismi bilan boshqaring.", "ok"); };
$("kubOff").onclick = () => { if (recording || runner.active) return; chars.filter(c => c.d.group === "kub" && c.onStage).forEach(takeOffStage); setMsg("cmdMsg", "Kubiklar sahnadan olindi.", "ok"); };
function select(x){ selected = x; if (viewMode !== "free" && x && x.isChar && x.onStage){ player = x; updateHud(); } renderChips(); renderThingList(); }
function renderChips(){
  const box = $("chips"), mbox = $("mchips"), kbox = $("kchips"), pbox = $("pchips"); if (!box) return; box.innerHTML = ""; mbox.innerHTML = ""; if (kbox) kbox.innerHTML = ""; if (pbox) pbox.innerHTML = "";
  for (const c of chars){ const b = document.createElement("button"); b.className = "chip" + (c.onStage ? "" : " off") + (c.isMonster ? " mon" : "");
    if (c.d.group === "kub" || c.d.fluffy){ b.className += " mon"; b.innerHTML = `<span class="sq" style="background:#${c.d.tint.toString(16).padStart(6, "0")}"></span>${c.d.tag || c.letter}<i>${c.d.name.replace(/ \(.*\)$/, "")}</i>`; }
    else b.innerHTML = c.isMonster ? `${c.d.tag}<i>${c.d.name}</i>` : `<span class="dot" style="background:#${c.d.tint.toString(16).padStart(6, "0")};border-color:#${c.inkHex.toString(16).padStart(6, "0")}"></span>${c.letter}`;
    b.title = (c.isMonster ? c.d.tag + "-maxluq: " + c.d.name + ". " : "") + (c.onStage ? "Tanlash" : "Sahnaga qo'shish");
    b.setAttribute("aria-pressed", selected === c ? "true" : "false");
    b.onclick = () => { if (recording || runner.active) return; if (!c.onStage){ putOnStage(c, freeSpot(null)); select(c); setMsg("cmdMsg", (c.isMonster ? c.d.tag + "-maxluq (" + c.d.name + ")" : c.d.group === "kub" ? c.letter + " — " + c.d.name : c.letter) + " sahnaga chiqdi.", "ok"); } else select(selected === c ? null : c); };
    (c.d.group === "kub" && kbox ? kbox : c.d.fluffy && pbox ? pbox : c.isMonster ? mbox : box).appendChild(b); c.label.classList.toggle("sel", selected === c); }
}
function renderThingList(){
  const box = $("thingList"); if (!box) return; box.innerHTML = "";
  for (const t of things){ const b = document.createElement("button"); b.className = "tag"; b.textContent = t.k.uz + " " + t.n + (t.state === "broken" ? " (singan)" : "");
    b.setAttribute("aria-pressed", selected === t ? "true" : "false"); b.onclick = () => select(selected === t ? null : t); box.appendChild(b); t.label.classList.toggle("sel", selected === t); }
}
(function palette(){
  const box = $("palette");
  for (const kind in KINDS) paletteBtn(kind);
})();
renderChips();
// the things palette is split into folders by kind
function palFolders(){ return [["car", "🚗 Mashinalar"], ["tree", "🌳 Daraxtlar"], ["nature", "🪨 Tabiat"], ["mine", "🛠 Mening modellarim"], ["misc", "📦 Buyumlar"]]; }
function palFolder(kind){
  const k = KINDS[kind], id = k.car ? "car" : k.tree ? "tree" : k.nature ? "nature" : k.custom ? "mine" : "misc";
  let d = document.getElementById("palF_" + id);
  if (!d){ const root = $("palette");
    d = document.createElement("details"); d.className = "cfold"; d.id = "palF_" + id; d.open = false;
    d.innerHTML = `<summary>${palFolders().find(f => f[0] === id)[1]} <small></small></summary><div class="palette"></div>`;
    const order = palFolders().map(f => f[0]), after = [...root.children].find(c => order.indexOf(c.id.slice(5)) > order.indexOf(id));
    root.insertBefore(d, after || null); }
  return d;
}
function paletteBtn(kind){ const fd = palFolder(kind), box = fd.querySelector(".palette"); fd.querySelector("small").textContent = "(" + (box.children.length + 1) + ")"; const b = document.createElement("button"); b.className = "small"; b.textContent = "＋ " + KINDS[kind].uz;
  b.onclick = () => { const p = freeSpot(selected && selected.isChar ? selected : null); const t = new Thing(kind, p.x, p.z); select(t); setMsg("cmdMsg", t.k.uz + " " + t.n + " qo'shildi. Sichqoncha bilan sudrab joylang.", "ok"); };
  box.appendChild(b); }
function resetScene(){
  stopRunner(); camMove = null; camFollow = null; scriptPov = null; scriptCam = null; for (const k of cams) k._p = null; clearChunks(); dmgRestore();
  for (const t of things.slice()) if (t.scripted) t.remove();
  for (const c of cast) c.reset(); for (const t of things){ t.reset(); t.landed = false; }
  setWeather(baseWeather, true);
  shake = 0; renderThingList();
}
$("resetBtn").onclick = resetScene;
function rotateSel(a){
  if (!selected) return setMsg("cmdMsg", "Avval personaj yoki narsani tanlang.", "err");
  selected.home.yaw += a; if (selected.isChar) selected.root.rotation.y = selected.home.yaw; else selected.mesh.rotation.y = selected.home.yaw;
}
$("rotL").onclick = () => rotateSel(Math.PI / 4); $("rotR").onclick = () => rotateSel(-Math.PI / 4);
$("delBtn").onclick = () => { if (!selected) return setMsg("cmdMsg", "Avval personaj yoki narsani tanlang.", "err"); const n = selected.name;
  if (selected.isChar) takeOffStage(selected); else { selected.remove(); select(null); } setMsg("cmdMsg", n + " sahnadan olib tashlandi.", "ok"); };
window.addEventListener("keydown", e => { if ((e.key === "Delete" || e.key === "Backspace") && document.activeElement === document.body && selected && selected.isThing){ selected.remove(); select(null); } });

/* drag */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), groundPlane = new THREE.Plane(V3(0, 1, 0), 0);
let drag = null;
function setNdc(e){ const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
canvas.addEventListener("pointerdown", e => {
  if (opMode || recording) return;
  // faqat chap tugma (yoki barmoq) narsani ushlaydi: o'rta tugma (g'ildirak) va o'ng tugma — faqat kamerani harakatlantiradi
  if (e.pointerType === "mouse" && e.button !== 0) return;
  if (MS.tc && MS.tc.object && (MS.tc.axis || MS.tc.dragging)) return;
  if (modPick(e)) return;
  if (pickCam(e)) return;
  camClick = camSel >= 0 ? { x: e.clientX, y: e.clientY } : null;
  if (runner.active) return;
  setNdc(e); const hit = ray.intersectObjects(pickMeshes, false).find(h => { const x = h.object.userData.pick; return !(x.isChar && !x.onStage); });
  if (!hit && e.button === 0 && e.pointerType === "mouse" && MS.leftSelect && !e.altKey && viewMode === "free"){ msBoxStart(e); return; }
  if (hit){ const x = hit.object.userData.pick; if (x.isThing && x.state === "broken") return; if (x.isChar && !x.onStage) return;
    if (e.shiftKey && viewMode === "free"){ const l = msCurrent(), i = l.findIndex(y => msSame(y, x)); if (i >= 0) l.splice(i, 1); else l.push(x); msSet(l); return; }
    if (MS.items.length){ if (MS.items.some(y => msSame(y, x))) return; msSet([], true); }
    select(x); dragStart(x, e, hit.point); }
});
/* ushlab ko'chirish: obyekt kursorga "sakramaydi" (ushlagan nuqta saqlanadi), balandlikka mos tushadi, harakat to'xtaydi */
let dragInfo = null;
function dragStart(x, e, hp){
  const base = x.isChar ? (x.gy || 0) : Math.max(0, x.mesh.position.y);
  // ushlangan nuqta balandligidagi tekislik: kursor ostidagi nuqta kursor bilan birga yuradi
  const gy = hp ? hp.y : base, plane = new THREE.Plane(V3(0, 1, 0), -gy), hit = hp ? hp.clone() : V3();
  if (!hp && !ray.ray.intersectPlane(plane, hit)) hit.set(x.pos.x, gy, x.pos.z);
  dragInfo = { plane, base, off: V3(x.pos.x - hit.x, 0, x.pos.z - hit.z), pid: e.pointerId, moved: false, sx: e.clientX, sy: e.clientY };
  if (x.isChar){ if (x.action && !x.action.isCarMove) x.action = null; x.queue = []; x.knock.set(0, 0, 0); x.vy = 0; x.yawTarget = null; if (x.sitting) x.sitting = null; }
  if (x.isThing){ x.dragging = true; x.kin = now + 0.35; }
  drag = x; controls.enabled = false; canvas.classList.add("dragging"); try { canvas.setPointerCapture(e.pointerId); } catch (_){}
}
function dragEnd(){
  if (!drag) return; const x = drag; drag = null; dragInfo = null;
  controls.enabled = viewMode === "free" && !opMode; canvas.classList.remove("dragging");
  if (x.isChar){ x.home.x = x.pos.x; x.home.z = x.pos.z; x.vy = 0; }
  else { x.dragging = false; x.state = "rest"; x.kin = now + 0.35; x.vel && x.vel.set(0, 0, 0); }
}
canvas.addEventListener("pointermove", e => {
  if (!drag || !dragInfo || (dragInfo.pid != null && e.pointerId !== dragInfo.pid)) return; setNdc(e); const p = V3();
  if (!ray.ray.intersectPlane(dragInfo.plane, p)) return;
  p.add(dragInfo.off);
  // kamera ufqqa qarab turganda nuqta juda uzoqqa "uchib" ketmasin
  const cx = drag.pos.x, cz = drag.pos.z, dd = Math.hypot(p.x - cx, p.z - cz), maxStep = 6; if (dd > maxStep){ p.x = cx + (p.x - cx) / dd * maxStep; p.z = cz + (p.z - cz) / dd * maxStep; }
  p.x = Math.max(-LIM, Math.min(LIM, p.x)); p.z = Math.max(-LIM, Math.min(LIM, p.z));
  if (Math.hypot(e.clientX - dragInfo.sx, e.clientY - dragInfo.sy) > 3) dragInfo.moved = true;
  if (drag.isChar){ const c = drag, top = supportAt(p.x, p.z, Math.max(0.12, c.r * 0.45), dragInfo.base + 1.3, c);
    c.root.position.set(p.x, top, p.z); c.gy = top; c.vy = 0; c.knock.set(0, 0, 0); c.home.x = p.x; c.home.z = p.z; }
  else { const t = drag, r = t.r || 0.3, top = thFloorAt(t, p.x, p.z, dragInfo.base + 1.3);
    // faqat o'zidan katta (yoki teng) narsaning ustiga chiqadi: uy kichik quti yoki stul ustiga "minib" havoda qolmaydi
    const tops = things.filter(o => o !== t && climbable(o) && (o.r || 0.3) >= r * 0.8 && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < o.r * 0.95 + Math.min(0.4, r * 0.5)).map(o => o.pos.y + o.h);
    const y = Math.max(0, tops.length ? Math.max(top, ...tops.filter(v => v <= dragInfo.base + 1.3)) : top);
    t.mesh.position.set(p.x, y, p.z); t.mesh.rotation.x = t.mesh.rotation.z = 0; t.state = "rest"; t.kin = now + 0.35; if (t.vel) t.vel.set(0, 0, 0);
    t.home.x = p.x; t.home.z = p.z; }
});
canvas.addEventListener("pointerup", e => { if (drag && (!dragInfo || dragInfo.pid == null || e.pointerId === dragInfo.pid)) dragEnd(); });
canvas.addEventListener("pointercancel", () => dragEnd());
canvas.addEventListener("lostpointercapture", () => { if (drag) dragEnd(); });
window.addEventListener("blur", () => dragEnd());

/* ===== cameras as objects in the scene (like Blender) and a hand-held operator mode ===== */
const CAM_LAYER = 1; camera.layers.enable(CAM_LAYER); ray.layers.enable(CAM_LAYER);
const camGizmos = new THREE.Group(); scene.add(camGizmos);
const pipCam = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 200);
var camSel = -1, camClick = null;
const tcon = THREE.TransformControls ? new THREE.TransformControls(camera, canvas) : null;
if (tcon){ tcon.setSize(0.85); scene.add(tcon);
  tcon.addEventListener("dragging-changed", e => { controls.enabled = !e.value && !opMode && viewMode === "free"; if (!e.value) syncGizmos(); });
  tcon.addEventListener("objectChange", camFromGizmo); }
function numSprite(n, sel){
  const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d");
  g.fillStyle = sel ? "#f97316" : "#1e293b"; g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fff"; g.font = "bold 34px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(n), 32, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, fog: false })); sp.scale.set(0.32, 0.32, 1); sp.renderOrder = 5; return sp;
}
function makeCamGizmo(i, k){
  const sel = i === camSel, col = sel ? 0xf97316 : 0x334155, g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: col, fog: false }), m2 = new THREE.MeshBasicMaterial({ color: sel ? 0xfdba74 : 0x64748b, fog: false });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.34), m); body.position.z = 0.08;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.14, 14), m2); lens.rotation.x = Math.PI / 2; lens.position.z = -0.16;
  const r1 = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 16), m2); r1.rotation.z = Math.PI / 2; r1.position.set(0, 0.19, 0.0);
  const r2 = r1.clone(); r2.position.z = 0.17;
  g.add(body, lens, r1, r2);
  // the view cone: what this camera sees
  const fov = (k.fov || 38) * DEG, d = 1.1, hh = Math.tan(fov / 2) * d, hw = hh * aspect, z = -0.23 - d;
  const c = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], P = [];
  c.forEach(([x, y]) => P.push(0, 0, -0.23, x, y, z));
  for (let a = 0; a < 4; a++){ const [x1, y1] = c[a], [x2, y2] = c[(a + 1) % 4]; P.push(x1, y1, z, x2, y2, z); }
  P.push(-hw * 0.4, hh * 1.08, z, 0, hh * 1.4, z, 0, hh * 1.4, z, hw * 0.4, hh * 1.08, z, hw * 0.4, hh * 1.08, z, -hw * 0.4, hh * 1.08, z);
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: col, fog: false })));
  const sp = numSprite(i + 1, sel); sp.position.y = 0.42; g.add(sp);
  g.traverse(o => { o.layers.set(CAM_LAYER); o.userData.camIdx = i; });
  g.position.copy(k.pos); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(k.pos, k.tgt, UPV));
  return g;
}
function syncGizmos(){
  if (tcon && tcon.dragging) return;
  for (const g of camGizmos.children.slice()){ camGizmos.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material){ if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); }
  cams.forEach((k, i) => camGizmos.add(makeCamGizmo(i, k)));
  if (!tcon) return;
  if (camSel >= 0 && cams[camSel] && !opMode) tcon.attach(camGizmos.children[camSel]); else tcon.detach();
}
function camFromGizmo(){
  const k = cams[camSel], g = camGizmos.children[camSel]; if (!k || !g) return;
  const d = Math.max(1, k.pos.distanceTo(k.tgt));
  g.position.y = Math.max(0.15, g.position.y); k.pos.copy(g.position);
  k.tgt.copy(k.pos).addScaledVector(V3(0, 0, -1).applyQuaternion(g.quaternion), d);
  const sp = document.querySelector(`#cams .cam[data-i="${camSel}"] span`); if (sp) sp.textContent = camInfo(k);
}
function selectCam(i){ camSel = i; renderCams(); if (i >= 0) setMsg("camMsg", "Kamera " + (i + 1) + " tanlandi: strelkalarni torting (G — ko'chirish, R — burish). Burchakda uning ko'rinishi.", "ok"); }
function setTool(mode){ if (tcon) tcon.setMode(mode); document.querySelectorAll("#camTool button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === mode ? "true" : "false")); }
document.querySelectorAll("#camTool button").forEach(b => b.onclick = () => setTool(b.dataset.m));
function pickCam(e){
  if (opMode || recording) return false;
  if (tcon && (tcon.dragging || tcon.axis)) return true;
  const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };   // raycasts ignore .visible: skip the hidden gizmo of the camera we look through
  setNdc(e); const h = ray.intersectObjects(camGizmos.children, true).find(x => shown(x.object) && (x.object.userData.camIdx != null && !x.object.isSprite || x.object.isSprite));
  if (h){ selectCam(h.object.userData.camIdx); return true; }
  return false;
}
function drawPip(){
  const pip = $("camPip"), k = cams[camSel];
  if (!k || recording || opMode || camSel < 0 || (k.mode === "fixed" || !k.mode) && camera.position.distanceTo(k.pos) < 0.3){ pip.hidden = true; return; }
  const sz = renderer.getSize(new THREE.Vector2()), w = Math.round(sz.x * 0.3), h = Math.round(w / aspect), x = sz.x - w - 10, y = 10;
  const cpp = camPose(k, 1 / 60); pipCam.position.copy(cpp.pos); pipCam.fov = cpp.fov; pipCam.near = cpp.pov ? 0.28 : 0.1; pipCam.aspect = aspect; pipCam.updateProjectionMatrix(); pipCam.lookAt(cpp.tgt);
  renderer.setScissorTest(true); renderer.setScissor(x, y, w, h); renderer.setViewport(x, y, w, h);
  const tv = tcon ? tcon.visible : false; if (tcon) tcon.visible = false;
  renderer.render(scene, pipCam);
  if (tcon) tcon.visible = tv;
  renderer.setScissorTest(false); renderer.setViewport(0, 0, sz.x, sz.y);
  const s = frame.clientWidth / sz.x; pip.hidden = false;
  Object.assign(pip.style, { width: w * s + "px", height: h * s + "px", right: 10 * s + "px", bottom: 10 * s + "px" });
  pip.firstChild.textContent = "Kamera " + (camSel + 1);
}

/* operator: walk the camera around by hand, like a camera operator */
let opMode = false;
const op = { vel: V3(), yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, tfov: 38, keys: {}, look: null, t: 0, bind: -1, gT: 0 };
const OP_SMOOTH = { hand: [14, 9], steady: [5, 4], crane: [2.2, 1.6] };
function opDir(y, p){ return V3(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)); }
function setOp(on){
  if (on === opMode) return;
  opMode = on; $("opBtn").setAttribute("aria-pressed", on ? "true" : "false"); $("opHud").hidden = true; // the help panel stays hidden in operator mode $("camPad").hidden = !on;
  $("camPadT").textContent = on && op.bind >= 0 ? "🎮 Kamera " + (op.bind + 1) + " boshqarilmoqda" : "🎥 Operator";
  document.querySelectorAll("#camPad button[data-k]").forEach(b => b.classList.remove("on"));
  for (const k in op.keys) op.keys[k] = false;
  if (on){
    if (viewMode !== "free") setView("free");
    camMove = null; camFollow = null; scriptPov = null; controls.enabled = false;
    const d = controls.target.clone().sub(camera.position).normalize();
    op.yaw = op.tyaw = Math.atan2(-d.x, -d.z); op.pitch = op.tpitch = Math.asin(clampN(d.y, -1, 1)); op.tfov = camera.fov; op.vel.set(0, 0, 0);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  } else {
    controls.enabled = viewMode === "free";
    controls.target.copy(camera.position).addScaledVector(opDir(op.yaw, op.pitch), 4); if (controls.target.y < 0.2) controls.target.y = 0.2;
    if (op.bind >= 0){ const i = op.bind; op.bind = -1; camBindWrite(i); renderCams(); setMsg("camMsg", "Kamera " + (i + 1) + " yangi joyida saqlandi. Yana boshqarish uchun — 🎮 tugmasi yoki kamerani tanlab F.", "ok"); }
  }
  syncGizmos();
}
function opTick(dt){
  const [lookR, moveR] = OP_SMOOTH[$("opSmooth").value] || OP_SMOOTH.steady;
  const kl = 1 - Math.exp(-dt * lookR), km = 1 - Math.exp(-dt * moveR);
  op.yaw += (op.tyaw - op.yaw) * kl; op.pitch += (op.tpitch - op.pitch) * kl;
  const K = op.keys, sp = (K.ShiftLeft || K.ShiftRight || K.Fast ? 7 : K.ControlLeft || K.ControlRight ? 0.8 : 2.8);
  const tr = K.Fast || K.ShiftLeft ? 1.6 : 0.9;
  if (K.TurnL || K.ArrowLeft) op.tyaw += tr * dt; if (K.TurnR || K.ArrowRight) op.tyaw -= tr * dt;
  if (K.TiltU || K.ArrowUp) op.tpitch = clampN(op.tpitch + tr * 0.7 * dt, -1.45, 1.45); if (K.TiltD || K.ArrowDown) op.tpitch = clampN(op.tpitch - tr * 0.7 * dt, -1.45, 1.45);
  if (K.ZoomIn || K.Equal || K.NumpadAdd) op.tfov = clampN(op.tfov * Math.exp(-dt * 0.9), 12, 80); if (K.ZoomOut || K.Minus || K.NumpadSubtract) op.tfov = clampN(op.tfov * Math.exp(dt * 0.9), 12, 80);
  const f = V3(-Math.sin(op.yaw), 0, -Math.cos(op.yaw)), r = V3(Math.cos(op.yaw), 0, -Math.sin(op.yaw)), want = V3();
  if (K.KeyW) want.add(f); if (K.KeyS) want.sub(f);
  if (K.KeyD) want.add(r); if (K.KeyA) want.sub(r);
  if (K.KeyE || K.Space) want.y += 1; if (K.KeyQ) want.y -= 1;
  if (want.lengthSq() > 0) want.normalize().multiplyScalar(sp);
  op.vel.lerp(want, km);
  camera.position.addScaledVector(op.vel, dt);
  camera.position.x = clampN(camera.position.x, -40, 40); camera.position.z = clampN(camera.position.z, -40, 40); camera.position.y = clampN(camera.position.y, 0.2, 25);
  let y = op.yaw, p = op.pitch;
  if ($("opSmooth").value === "hand"){ op.t += dt; y += Math.sin(op.t * 1.3) * 0.004 + Math.sin(op.t * 3.1) * 0.0015; p += Math.sin(op.t * 1.7 + 1) * 0.003; }
  controls.target.copy(camera.position).addScaledVector(opDir(y, p), 4);
  if (Math.abs(camera.fov - op.tfov) > 0.01){ camera.fov += (op.tfov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); }
  if (op.bind >= 0){ camBindWrite(op.bind); op.gT += dt; if (op.gT > 0.3){ op.gT = 0; const sp2 = document.querySelector(`#cams .cam[data-i="${op.bind}"] span`); if (sp2 && cams[op.bind]) sp2.textContent = camInfo(cams[op.bind]); } }
}
function camBindWrite(i){
  const k = cams[i]; if (!k) return;
  k.pos.copy(camera.position); k.tgt.copy(controls.target); k.fov = camera.fov; k._p = null;
  const g = camGizmos.children[i]; if (g){ g.position.copy(k.pos); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(k.pos, k.tgt, UPV)); g.visible = !opMode || op.bind !== i; }
}
function camDrive(i){
  const k = cams[i]; if (!k || recording) return;
  if (opMode) setOp(false);
  if (viewMode !== "free") setView("free");
  camMove = null; camFollow = null;
  const cp0 = camPose(k, null), cp = { pos: cp0.pos.clone(), tgt: cp0.tgt.clone(), fov: cp0.fov };
  if (k.mode && k.mode !== "fixed"){ k.mode = "fixed"; k.pos.copy(cp.pos); k.tgt.copy(cp.tgt); k._p = null; }
  camera.position.copy(cp.pos); controls.target.copy(cp.tgt); camera.fov = cp.fov || 38; camera.updateProjectionMatrix(); camera.lookAt(controls.target);
  camSel = i; op.bind = i; setOp(true); renderCams(); camBindWrite(i);
  setMsg("camMsg", "🎮 Kamera " + (i + 1) + " boshqarilmoqda: WASD — yurish, E/Q — tepa/past, strelkalar — burilish va qarash, +/− — zoom, Shift — tez, sichqoncha bilan tortib ham qaraysiz. Ekrandagi tugmalar ham ishlaydi. Tugatish — Esc yoki «Tayyor».", "ok");
}
canvas.addEventListener("pointerdown", e => { if (!opMode) return; op.look = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); canvas.classList.add("dragging"); }, true);
canvas.addEventListener("pointermove", e => { if (!opMode || !op.look) return;
  op.tyaw -= (e.clientX - op.look.x) * 0.0032; op.tpitch = clampN(op.tpitch - (e.clientY - op.look.y) * 0.0032, -1.45, 1.45); op.look = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener("pointerup", e => { if (op.look){ op.look = null; canvas.classList.remove("dragging"); }
  if (camClick && Math.hypot(e.clientX - camClick.x, e.clientY - camClick.y) < 5 && !(tcon && tcon.dragging)) selectCam(-1); camClick = null; });
canvas.addEventListener("wheel", e => { if (!opMode) return; e.preventDefault(); op.tfov = clampN(op.tfov * (e.deltaY > 0 ? 1.08 : 1 / 1.08), 12, 80); }, { passive: false });
window.addEventListener("keydown", e => {
  const tp = kbText(); if (tp) return;
  if (opMode){
    if (e.code === "Escape"){ setOp(false); return; }
    if (e.code === "KeyC" && !e.ctrlKey){ addCam(camera.position, controls.target); setMsg("camMsg", "Kamera " + cams.length + " saqlandi. Ssenariyda: kamera " + cams.length, "ok"); return; }
    if (/^(Key[WASDQE]|Arrow\w+|Space|Shift\w+|Control\w+|Equal|Minus|NumpadAdd|NumpadSubtract)$/.test(e.code)){ op.keys[e.code] = true; e.preventDefault(); }
    return;
  }
  if (camSel >= 0 && viewMode === "free"){
    if (e.code === "KeyG") setTool("translate"); else if (e.code === "KeyR") setTool("rotate");
    else if (e.code === "Escape") selectCam(-1);
    else if (e.code === "Numpad0" || e.code === "Digit0") lookThrough(camSel);
    else if (e.code === "KeyF"){ e.preventDefault(); camDrive(camSel); }
  }
});
window.addEventListener("keyup", e => { if (op.keys[e.code]) op.keys[e.code] = false; });
window.addEventListener("blur", () => { for (const k in op.keys) op.keys[k] = false; });
$("opBtn").onclick = () => { op.bind = -1; setOp(!opMode); };
document.querySelectorAll("#camPad button[data-k]").forEach(b => {
  const on = e => { e.preventDefault(); e.stopPropagation(); op.keys[b.dataset.k] = true; b.classList.add("on"); try { b.setPointerCapture(e.pointerId); } catch (_){} };
  const off = () => { op.keys[b.dataset.k] = false; b.classList.remove("on"); };
  b.addEventListener("pointerdown", on); b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("lostpointercapture", off);
  b.addEventListener("contextmenu", e => e.preventDefault());
});
$("camPad").addEventListener("pointerdown", e => e.stopPropagation());
$("camPadDone").onclick = () => setOp(false);
function lookThrough(i){ const k = cams[i]; if (!k) return; camFollow = null; camMove = { fp: camera.position.clone(), ft: controls.target.clone(), tp: k.pos.clone(), tt: k.tgt.clone(), t: 0, dur: 0.6, ff: camera.fov, tf: k.fov || 38 }; }

