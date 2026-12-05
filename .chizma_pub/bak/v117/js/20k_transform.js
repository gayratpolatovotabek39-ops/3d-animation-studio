/* ================= Blender kabi G / R / S + X / Y / Z: belgilangan HAMMA narsaga birdaniga ================= */
// G — ko'chirish, R — aylantirish, S — o'lcham; keyin X / Y / Z — o'q (Shift+X — X dan boshqa ikki o'q tekisligi);
// sichqonchani suring yoki raqam yozing (masalan  G Z 2  yoki  R Y 90); chap tugma / Enter — tasdiqlash, o'ng tugma / Esc — bekor.
// Ctrl ushlab tursangiz qadam bilan: 0.5 m, 15°, 0.1 marta.
const TF = { on: false, mode: "", axis: null, plane: false, num: "", items: [], snap: [], pivot: V3(), m0: null, mouse: { x: 0, y: 0 }, ctrl: false, undo: [], panel: null, hud: null };
// Blender o'qlari: X — o'ng/chap, Y — oldinga/orqaga, Z — yuqori/past (sahnada Y tepaga qaragani uchun almashtiriladi)
const TF_AX = { x: V3(1, 0, 0), y: V3(0, 0, -1), z: V3(0, 1, 0) };
const tfB = v => V3(v.x, -v.z, v.y); // sahna vektori → Blender sonlari
const TF_COL = { x: "#e0443a", y: "#4caf3c", z: "#2f7fe0" };
const tfTyping = () => kbText();
function tfObj(it){ return it.isPart ? it.m : it.isThing ? it.mesh : it.root; }
function tfList(){ return msCurrent().filter(it => it && (it.isPart || it.isThing || it.isChar)); }
function tfCanUse(){ return viewMode === "free" && !opMode && !recording; }
function tfScreen(p){ const r = canvas.getBoundingClientRect(), q = p.clone().project(camera); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; }
function tfRay(x, y){ const r = canvas.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera); return rc.ray; }
function tfPlaneHit(x, y, normal){ const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, TF.pivot), out = V3(); return tfRay(x, y).intersectPlane(pl, out) ? out : null; }
function tfCamDir(){ return camera.getWorldDirection(V3()); }

// ---- axis guide line in the scene ----
TF.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(-500, 0, 0), V3(500, 0, 0)]), new THREE.LineBasicMaterial({ color: 0xff0000, depthTest: false, transparent: true }));
TF.line.renderOrder = 1000; TF.line.visible = false; if (typeof CAM_LAYER !== "undefined") TF.line.layers.set(CAM_LAYER); scene.add(TF.line);
function tfGuide(){
  const show = TF.on && TF.axis && !TF.plane; TF.line.visible = !!show; if (!show) return;
  TF.line.position.copy(TF.pivot); TF.line.quaternion.setFromUnitVectors(V3(1, 0, 0), TF_AX[TF.axis]); TF.line.material.color.set(TF_COL[TF.axis]);
}

// ---- start / update / finish ----
function tfStart(mode){
  const items = tfList(); if (!items.length || !tfCanUse()) return false;
  if (TF.on) tfCancel();
  TF.on = true; TF.mode = mode; TF.axis = null; TF.plane = false; TF.num = ""; TF.items = items;
  if (items.some(x => x.isPart) && typeof modPush === "function") modPush();
  TF.snap = items.map(it => { const o = tfObj(it); o.updateMatrixWorld(true);
    return { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), home: it.home ? Object.assign({}, it.home) : null }; });
  // pivot: middle of everything, at the bottom for things/people, at the centre for shapes
  const b = new THREE.Box3(); items.forEach(it => b.union(new THREE.Box3().setFromObject(tfObj(it)))); b.getCenter(TF.pivot);
  if (!items.some(x => x.isPart)) TF.pivot.y = b.min.y;
  // bitta narsa/personaj o'z joyida aylanadi (quti markazi atrofida emas — aks holda burilganda yon tomonga siljib ketardi)
  if (items.length === 1 && !items[0].isPart){ const o = tfObj(items[0]); TF.pivot.set(o.position.x, o.position.y, o.position.z); }
  TF.m0 = { x: TF.mouse.x, y: TF.mouse.y };
  if (MS.tc) MS.tc.enabled = false; if (MOD.tc) MOD.tc.enabled = false; controls.enabled = false;
  tfApply(); return true;
}
function tfSetAxis(a, plane){
  if (!TF.on) return;
  if (TF.axis === a && TF.plane === !!plane){ TF.axis = null; TF.plane = false; } else { TF.axis = a; TF.plane = !!plane; }
  tfApply();
}
function tfNumber(){ if (!TF.num || TF.num === "-" || TF.num === ".") return null; const v = parseFloat(TF.num); return isFinite(v) ? v : null; }
function tfApply(){
  if (!TF.on) return;
  TF.numZ = TF.mode === "move" && TF.axis === "z" && tfNumber() != null;
  const n = tfNumber(), mx = TF.mouse.x, my = TF.mouse.y, P = TF.pivot;
  let move = V3(), rot = new THREE.Quaternion(), scl = V3(1, 1, 1), txt = "";
  if (TF.mode === "move"){
    if (n != null){ move.copy(TF.axis ? TF_AX[TF.axis] : TF_AX.x).multiplyScalar(n); }
    else if (TF.axis && !TF.plane){ const A = TF_AX[TF.axis], s0 = tfScreen(P), s1 = tfScreen(P.clone().add(A)), dx = s1.x - s0.x, dy = s1.y - s0.y, L2 = dx * dx + dy * dy;
      const t = L2 > 1e-6 ? ((mx - TF.m0.x) * dx + (my - TF.m0.y) * dy) / L2 : 0; move.copy(A).multiplyScalar(t); }
    else if (!TF.plane && tfOnlyScene()){ // odam/narsa: faqat yer bo'ylab — sichqoncha tepaga = kameradan uzoqqa, pastga = yaqinga
      const nrm = tfCamDir(), a = tfPlaneHit(TF.m0.x, TF.m0.y, nrm), b = tfPlaneHit(mx, my, nrm);
      if (a && b){ const d = b.sub(a), cd = tfCamDir();
        let right = V3().crossVectors(cd, V3(0, 1, 0)); if (right.lengthSq() < 1e-4) right = V3(1, 0, 0).applyQuaternion(camera.quaternion); right.normalize();
        const sup = V3().crossVectors(right, cd).normalize(), f = Math.abs(cd.y) > 0.9 ? V3(sup.x, 0, sup.z) : V3(cd.x, 0, cd.z), rh = V3(right.x, 0, right.z);
        if (f.lengthSq() > 1e-6) f.normalize(); if (rh.lengthSq() > 1e-6) rh.normalize();
        move.copy(rh).multiplyScalar(d.dot(right)).addScaledVector(f, d.dot(sup)); } }
    else { const nrm = TF.plane ? TF_AX[TF.axis] : tfCamDir(), a = tfPlaneHit(TF.m0.x, TF.m0.y, nrm), b = tfPlaneHit(mx, my, nrm); if (a && b) move.subVectors(b, a);
      if (TF.plane) move.addScaledVector(TF_AX[TF.axis], -move.dot(TF_AX[TF.axis])); }
    if (TF.ctrl && n == null){ move.x = Math.round(move.x * 2) / 2; move.y = Math.round(move.y * 2) / 2; move.z = Math.round(move.z * 2) / 2; }
    { const B = tfB(move); txt = `Ko'chirish  X ${B.x.toFixed(2)}  Y ${B.y.toFixed(2)}  Z ${B.z.toFixed(2)} m`; }
  } else if (TF.mode === "rot"){
    const turn = !TF.axis && tfOnlyScene();   // odam/narsa: o'qsiz R — faqat tik o'q atrofida (boshqa tarafga qaratish)
    const A = TF.axis ? TF_AX[TF.axis].clone() : turn ? TF_AX.z.clone() : tfCamDir().negate();
    let ang;
    if (n != null) ang = n * DEG;
    else if (turn){ ang = -(mx - TF.m0.x) * 0.012; if (TF.ctrl) ang = Math.round(ang / (15 * DEG)) * 15 * DEG; }
    else { const c = tfScreen(P), a0 = Math.atan2(TF.m0.y - c.y, TF.m0.x - c.x), a1 = Math.atan2(my - c.y, mx - c.x);
      ang = -(a1 - a0); if (TF.axis && A.dot(tfCamDir()) > 0) ang = -ang; // turn the way the mouse goes, whichever side the axis faces
      if (TF.ctrl) ang = Math.round(ang / (15 * DEG)) * 15 * DEG; }
    rot.setFromAxisAngle(A, ang);
    txt = `Aylantirish  ${(ang / DEG).toFixed(1)}°  ${TF.axis ? TF.axis.toUpperCase() + " o'qi atrofida" : turn ? "o'z joyida (sichqonchani chapga/o'ngga suring)" : "ekran bo'yicha"}`;
  } else if (TF.mode === "scale"){
    let f;
    if (n != null) f = n;
    else { const c = tfScreen(P), d0 = Math.max(8, Math.hypot(TF.m0.x - c.x, TF.m0.y - c.y)); f = Math.hypot(mx - c.x, my - c.y) / d0; if (TF.ctrl) f = Math.round(f * 10) / 10; }
    f = Math.max(0.02, f);
    if (TF.axis && !TF.plane) scl.set(1, 1, 1).setComponent("xyz".indexOf(TF.axis), f);
    else if (TF.plane) scl.set(f, f, f).setComponent("xyz".indexOf(TF.axis), 1);
    else scl.set(f, f, f);
    txt = `O'lcham  ×${f.toFixed(2)}${TF.axis ? (TF.plane ? "  (" + TF.axis.toUpperCase() + " dan tashqari)" : "  " + TF.axis.toUpperCase() + " bo'yicha") : ""}`;
  }
  TF.items.forEach((it, i) => tfSetOne(it, TF.snap[i], move, rot, scl));
  tfGuide();
  const ax = TF.axis ? `<b style="color:${TF_COL[TF.axis]}">${TF.plane ? "Shift+" : ""}${TF.axis.toUpperCase()}</b>` : "erkin";
  tfHud(`${txt} · o'q: ${ax}${TF.num ? " · ⌨ " + TF.num : ""}<br><small>X / Y / Z — o'q · raqam yozing · chap tugma / Enter — tasdiqlash · o'ng tugma / Esc — bekor · Ctrl — qadam bilan</small>`);
}
function tfSetOne(it, s, move, rot, scl){
  const o = tfObj(it), P = TF.pivot;
  // new place: turned around the pivot, scaled from the pivot, then moved
  const rel = s.p.clone().sub(P).applyQuaternion(rot).multiply(scl), p = P.clone().add(rel).add(move);
  const q = rot.clone().multiply(s.q);
  if (it.isPart){ o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s.s).multiply(scl); o.rotation.setFromQuaternion(o.quaternion); return; }
  if (it.isChar){ // people stand on the floor and only turn around Y
    const e = new THREE.Euler().setFromQuaternion(q, "YXZ"); p.x = clamp(p.x, -LIM, LIM); p.z = clamp(p.z, -LIM, LIM);
    o.position.set(p.x, o.position.y, p.z); o.rotation.set(0, e.y, 0); if (it.home){ it.home.x = p.x; it.home.z = p.z; it.home.yaw = e.y; } return; }
  p.x = clamp(p.x, -LIM, LIM); p.z = clamp(p.z, -LIM, LIM);
  // things: stand on the floor; only an explicit Z move (G Z, number in Z) lifts them into the air
  const fl = thFloorAt(it, p.x, p.z, Math.max(p.y, s.p.y) + 0.6), upMove = TF.mode === "move" && (TF.axis === "z" || TF.numZ || (TF.plane && TF.axis !== "z"));
  const wasUp = !!(s.home && s.home.lift), tilted = Math.abs(new THREE.Euler().setFromQuaternion(q, "YXZ").x) > 1e-3 || Math.abs(new THREE.Euler().setFromQuaternion(q, "YXZ").z) > 1e-3;
  if (upMove || wasUp) p.y = Math.max(fl, p.y); else if (!tilted) p.y = fl; else p.y = Math.max(fl, p.y);
  it.home.lift = p.y > fl + 0.05;
  o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s.s).multiply(scl);
  const e = new THREE.Euler().setFromQuaternion(q, "YXZ");
  it.home.x = p.x; it.home.z = p.z; it.home.y = p.y; it.home.yaw = e.y;
  it.home.q = Math.abs(e.x) > 1e-3 || Math.abs(e.z) > 1e-3 ? [q.x, q.y, q.z, q.w] : null;
  it.state = "rest"; it.kin = now + 0.4;
  if (it.mon){ it.mon.yaw = e.y; it.mon.lastQ = null; }
}
function tfOnlyScene(){ return TF.items.length && !TF.items.some(x => x.isPart); }
// pol balandligi (tekis yer, o'zgartirilgan yer shakli, bloklar, ustiga chiqsa bo'ladigan narsalar) — o'zini hisobga olmay
function thFloorAt(th, x, z, top){
  // o'zi va o'zidan kichik narsalar hisobga olinmaydi (katta uy kichik quti ustida turmaydi)
  const r = th.r || 0.3, skip = things.filter(o => o === th || (!o.dragging && (o.r || 0.3) < r * 0.8)), was = skip.map(o => o.dragging);
  skip.forEach(o => o.dragging = true);
  try { return typeof supportAt === "function" ? supportAt(x, z, Math.min(0.35, r * 0.5), top, null) : 0; } catch (e){ return 0; } finally { skip.forEach((o, i) => o.dragging = was[i]); } }
function tfFinish(ok){
  if (!TF.on) return;
  if (!ok) TF.items.forEach((it, i) => { const s = TF.snap[i], o = tfObj(it); o.position.copy(s.p); o.quaternion.copy(s.q); o.scale.copy(s.s); if (s.home) Object.assign(it.home, s.home); if (it.home && !s.home.q) it.home.q = s.home.q || null; });
  else TF.undo.push(TF.items.map((it, i) => ({ it, s: TF.snap[i] })));
  if (TF.undo.length > 30) TF.undo.shift();
  TF.items.forEach(it => { if (it.isPart && typeof partData === "function") partData(it.m); if (it.isThing){ tfFixBody(it); } });
  if (!ok && TF.items.some(x => x.isPart) && MOD.undo.length) MOD.undo.pop();
  TF.on = false; TF.line.visible = false; tfHud("");
  if (MS.tc) MS.tc.enabled = true; if (MOD.tc) MOD.tc.enabled = true; controls.enabled = viewMode === "free" && !opMode;
  if (MS.items.length >= 2) msPivotPlace(); msHelpersSync(); if (typeof modUi === "function") modUi(); tfPanelSync();
}
function tfCancel(){ tfFinish(false); }
// the physics body follows the new place / tilt / size; a lifted thing stays in the air until something pushes it
function tfFixBody(th){
  if (!th.body || typeof physReset !== "function") return;
  if (typeof physShape === "function" && !th.k.car && !th.k.tree && th.pw){ const s = th.mesh.scale; if (Math.abs(s.x - 1) > 1e-3 || Math.abs(s.y - 1) > 1e-3 || Math.abs(s.z - 1) > 1e-3){ th.__base = th.__base || [th.pw, th.ph, th.pd]; physShape(th, th.__base[0] * s.x, th.__base[1] * s.y, th.__base[2] * s.z); } }
  th.kin = 0; th.wasLed = false; th.state = "rest"; physReset(th);
}
{ const base = physReset; physReset = function(th){ base(th); if (!th || !th.body || !th.home) return; const b = th.body;
    if (th.home.q){ const q = new THREE.Quaternion().fromArray(th.home.q), off = V3(0, (th.ph || th.h) / 2, 0).applyQuaternion(q);
      b.position.set(th.home.x + off.x, off.y + 0.002 + (th.home.y || 0), th.home.z + off.z); b.quaternion.set(q.x, q.y, q.z, q.w);
      if (th.mesh){ th.mesh.quaternion.copy(q); } }
    // put in the air or tilted on purpose: it stays exactly there (until someone picks it up or throws it)
    if (!th.isStatic && (th.home.q || th.home.lift)){ b.type = CANNON.Body.STATIC; b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.updateMassProperties(); th.__tfHold = true; }
    else if (th.__tfHold){ th.__tfHold = false; } }; }
function tfUndo(){
  const last = TF.undo.pop(); if (!last) return false;
  for (const { it, s } of last){ const o = tfObj(it); if (!o) continue; o.position.copy(s.p); o.quaternion.copy(s.q); o.scale.copy(s.s);
    if (s.home && it.home){ Object.assign(it.home, s.home); if (!s.home.q) it.home.q = null; } if (it.isThing) tfFixBody(it); if (it.isPart && typeof partData === "function") partData(it.m); }
  if (MS.items.length >= 2) msPivotPlace(); msHelpersSync(); if (typeof modUi === "function") modUi(); return true;
}

// ---- keyboard & mouse (captured before the older shortcuts) ----
window.addEventListener("pointermove", e => { TF.mouse.x = e.clientX; TF.mouse.y = e.clientY; TF.ctrl = e.ctrlKey; if (TF.on) tfApply(); }, true);
window.addEventListener("pointerdown", e => { if (!TF.on) return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); tfFinish(e.button === 0); }, true);
window.addEventListener("contextmenu", e => { if (TF.on){ e.preventDefault(); tfCancel(); } }, true);
window.addEventListener("keydown", e => {
  if (tfTyping()) return;
  const stop = () => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
  if (TF.on){
    TF.ctrl = e.ctrlKey;
    if (e.code === "KeyX" || e.code === "KeyY" || e.code === "KeyZ"){ stop(); tfSetAxis(e.code.slice(3).toLowerCase(), e.shiftKey); return; }
    if (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space"){ stop(); tfFinish(true); return; }
    if (e.code === "Escape"){ stop(); tfCancel(); return; }
    if (e.code === "KeyG"){ stop(); TF.mode = "move"; tfApply(); return; } if (e.code === "KeyR"){ stop(); TF.mode = "rot"; tfApply(); return; } if (e.code === "KeyS"){ stop(); TF.mode = "scale"; tfApply(); return; }
    if (e.code === "Backspace"){ stop(); TF.num = TF.num.slice(0, -1); tfApply(); return; }
    if (/^[0-9]$/.test(e.key) || e.key === "." || e.key === ","){ stop(); TF.num += e.key === "," ? "." : e.key; tfApply(); return; }
    if (e.key === "-" || e.code === "NumpadSubtract"){ stop(); TF.num = TF.num.startsWith("-") ? TF.num.slice(1) : "-" + TF.num; tfApply(); return; }
    if (e.code === "ControlLeft" || e.code === "ControlRight"){ tfApply(); return; }
    stop(); return;
  }
  if (!tfCanUse() || e.altKey || e.metaKey) return;
  if (e.ctrlKey && e.code === "KeyZ" && TF.undo.length && !e.shiftKey && TF.undo[TF.undo.length - 1].some(x => x.it.isPart)){ // our last move goes back first
    if (tfUndo()){ stop(); return; } }
  if (e.ctrlKey) return;
  const m = e.code === "KeyG" ? "move" : e.code === "KeyR" ? "rot" : e.code === "KeyS" ? "scale" : "";
  if (m && tfList().length){ stop(); tfStart(m); }
}, true);
window.addEventListener("keyup", e => { if (TF.on && (e.code === "ControlLeft" || e.code === "ControlRight")){ TF.ctrl = false; tfApply(); } }, true);

// ---- on-screen panel: buttons + exact numbers (works without the keyboard too) ----
function tfHud(html){
  if (!TF.hud){ TF.hud = document.createElement("div"); TF.hud.id = "tfHud"; TF.hud.style.cssText = "position:absolute;left:50%;bottom:10px;transform:translateX(-50%);z-index:7;background:rgba(20,22,28,.88);color:#fff;font:12px/1.5 system-ui,sans-serif;padding:6px 12px;border-radius:7px;pointer-events:none;text-align:center;max-width:94%"; $("frame").appendChild(TF.hud); }
  TF.hud.innerHTML = html; TF.hud.hidden = !html;
}
function tfPanelBuild(){
  const d = document.createElement("div"); d.id = "tfPanel";
  d.style.cssText = "position:absolute;right:8px;top:44px;z-index:6;background:rgba(255,255,255,.96);border:1.5px solid #ff8a00;border-radius:8px;padding:7px 8px;font:12px system-ui,sans-serif;width:214px;box-shadow:0 2px 8px rgba(0,0,0,.12)";
  const inp = (id, ph) => `<input id="${id}" type="number" step="any" placeholder="${ph}" style="width:52px;padding:2px 4px;font-size:12px;border:1px solid #ccc;border-radius:4px">`;
  const bt = (id, t, tip) => `<button class="small" id="${id}" title="${tip}" style="padding:2px 7px">${t}</button>`;
  d.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px"><b id="tfCount">Belgilangan</b><span style="color:#888">Blender kabi</span></div>
    <div style="display:flex;gap:4px;margin-bottom:6px">${bt("tfG", "✥ G", "Ko'chirish: sichqoncha bilan, keyin X/Y/Z")}${bt("tfR", "⟳ R", "Aylantirish: sichqoncha bilan, keyin X/Y/Z")}${bt("tfS", "⤢ S", "O'lcham: sichqoncha bilan, keyin X/Y/Z")}</div>
    <div style="margin-bottom:3px;color:#555">Aniq son bilan (hammasiga birdan). Z — tepaga:</div>
    <div style="display:grid;grid-template-columns:auto 1fr 1fr 1fr;gap:3px;align-items:center">
      <span></span><b style="color:${TF_COL.x};text-align:center">X</b><b style="color:${TF_COL.y};text-align:center">Y</b><b style="color:${TF_COL.z};text-align:center">Z</b>
      <span title="metr">↔ m</span>${inp("tfMx", "0")}${inp("tfMy", "0")}${inp("tfMz", "0")}
      <span title="gradus">⟳ °</span>${inp("tfRx", "0")}${inp("tfRy", "0")}${inp("tfRz", "0")}
    </div>
    <div style="display:flex;gap:4px;margin-top:6px">${bt("tfApplyBtn", "Qo'llash", "Yuqoridagi sonlar bo'yicha siljitish va burish")}${bt("tfUndoBtn", "↶ Ortga", "Oxirgi ko'chirish/burishni qaytarish (Ctrl+Z)")}${bt("tfFloor", "⤓ Yerga", "Belgilangan narsalarni yerga tushirish")}</div>`;
  $("frame").appendChild(d); TF.panel = d;
  const go = m => e => { e.stopPropagation(); const r = canvas.getBoundingClientRect(); if (!TF.mouse.x){ TF.mouse.x = r.left + r.width / 2; TF.mouse.y = r.top + r.height / 2; } tfStart(m); };
  // start from a button: the next click on the canvas confirms, so ignore this click itself
  ["tfG", "tfR", "tfS"].forEach((id, i) => { const b = $(id); b.addEventListener("pointerdown", e => e.stopPropagation(), true); b.onclick = e => setTimeout(() => go(["move", "rot", "scale"][i])(e), 0); });
  $("tfApplyBtn").onclick = tfApplyNumbers; $("tfUndoBtn").onclick = () => { if (!tfUndo() && MOD.undo.length && typeof modUndo === "function") modUndo(); };
  $("tfFloor").onclick = tfToFloor;
  d.addEventListener("keydown", e => { if (e.code === "Enter" && e.target.tagName === "INPUT"){ e.preventDefault(); tfApplyNumbers(); } });
}
function tfApplyNumbers(){
  const v = id => { const x = parseFloat($(id).value); return isFinite(x) ? x : 0; };
  const mv = V3(v("tfMx"), v("tfMz"), -v("tfMy")), rx = v("tfRx") * DEG, ry = v("tfRy") * DEG, rz = v("tfRz") * DEG;
  if (!mv.lengthSq() && !rx && !ry && !rz) return;
  if (!tfStart("move")) return;
  TF.numZ = Math.abs(v("tfMz")) > 1e-6;
  // Blender tartibi: avval X, keyin Y, keyin Z atrofida
  const q = a => new THREE.Quaternion().setFromAxisAngle(TF_AX[a], a === "x" ? rx : a === "y" ? ry : rz);
  const rot = q("z").multiply(q("y")).multiply(q("x"));
  TF.items.forEach((it, i) => tfSetOne(it, TF.snap[i], mv, rot, V3(1, 1, 1)));
  TF.numZ = false; TF.line.visible = false; tfFinish(true);
  ["tfMx", "tfMy", "tfMz", "tfRx", "tfRy", "tfRz"].forEach(id => $(id).value = "");
}
function tfToFloor(){
  const items = tfList(); if (!items.length) return;
  if (!tfStart("move")) return;
  TF.items.forEach((it, i) => { const s = TF.snap[i]; if (it.isChar) return;
    if (it.home) it.home.lift = false; if (s.home) s.home.lift = false;
    const o = tfObj(it), b = new THREE.Box3().setFromObject(o), fl = thFloorAt(it, o.position.x, o.position.z, o.position.y + 0.6);
    tfSetOne(it, s, V3(0, fl - b.min.y, 0), new THREE.Quaternion(), V3(1, 1, 1)); });
  TF.line.visible = false; tfFinish(true);
}
function tfPanelSync(){
  if (!TF.panel) tfPanelBuild();
  const n = tfCanUse() ? tfList().length : 0, show = n > 0 || TF.on;
  TF.panel.hidden = !show; if (!show) return;
  $("tfCount").textContent = n + " ta belgilangan";
}
setInterval(tfPanelSync, 250);
// the old multi-select shortcuts G/R/S only switched the gizmo — now they start the Blender-style move for everything
{ const el = $("msBadge"); const base = msInfo; msInfo = function(q){ base(q); if (el && !el.hidden){ const k = el.querySelector(".k"); if (k) k.textContent = "G ko'chirish · R aylantirish · S o'lcham → keyin X / Y / Z · raqam · Shift+D nusxa · X o'chirish · Esc bekor"; } }; }
