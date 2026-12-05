/* ================= 🎯 Kamera qarash nuqtalari + 🎬 Operator bo'lib yozish =================
   Kamera traektoriyasi chizilgandan keyin:
   🎯 Qarash nuqtalari — yo'lning istalgan joyida (surgich bilan) kamera qayerga qarashini belgilaysiz: sahnaga bosasiz yoki
      sichqonchani tortib yo'nalish tanlab «✔ Saqlash». Uchishda kamera bir nuqtadan keyingisiga silliq buriladi.
   🎬 Operator — kamera yo'l bo'ylab yuradi, siz esa uni boshqarasiz: sichqoncha bilan qaraysiz, W/S tezlik (orqaga ham),
      Probel to'xtatish, Q/E balandlik, g'ildirak — zum. Hammasi yoziladi va saqlanadi; keyin xuddi shunday takrorlanadi
      (▶, «Hammasi birga», ssenariy, videoga yozish).
   Ma'lumot: t.camKeys = [{s, tg:[x,y,z]}], t.camRec = {dur, smp:[[vaqt, s, yaw, pitch, fov, h], …]}; t.camLook = "keys" | "rec". */
const CPX = { t: null, mode: null, s: 0, yaw: 0, pitch: 0, fov: 38, hOff: 0, spd: 3, paused: false, rec: null, t0: 0, held: {}, drag: null,
  save: null, g: new THREE.Group(), hud: null, withScript: false };
scene.add(CPX.g);
const cpxDir = (y, p) => V3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
const cpxYP = d => { d = d.clone().normalize(); return [Math.atan2(d.x, d.z), Math.asin(Math.max(-1, Math.min(1, d.y)))]; };
const cpxCamTrajs = () => TR.list.filter(t => isCamWho(t.who) && t.place === rdPlace() && t.pts.length >= 2);
const cpxSmooth = u => u * u * (3 - 2 * u);
function cpxAngLerp(a, b, u){ let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * u; }

// --- yo'lning s nuqtasidagi kamera joyi va belgilangan nuqtalardan qarash joyi ---
function cpxPos(t, s){ cpSet(t); const cv = rdCurve(t); if (!cv) return null; s = Math.max(0, Math.min(1, s));
  const p = cv.getPointAt(s); p.y += +t.camH + (+t.camH2 - +t.camH) * s; return p; }
function cpxKeyTgt(t, s){
  const K = (t.camKeys || []).slice().sort((a, b) => a.s - b.s); if (!K.length) return null;
  if (s <= K[0].s) return V3(...K[0].tg); if (s >= K[K.length - 1].s) return V3(...K[K.length - 1].tg);
  for (let i = 0; i < K.length - 1; i++) if (s <= K[i + 1].s){ const a = K[i], b = K[i + 1], u = cpxSmooth((s - a.s) / Math.max(1e-6, b.s - a.s));
    return V3(...a.tg).lerp(V3(...b.tg), u); }
  return V3(...K[K.length - 1].tg);
}
function cpxTanYP(t, s){ const cv = rdCurve(t); const tg = cv.getTangentAt(Math.min(0.999, Math.max(0.001, s))); tg.y *= 0.5; if (tg.lengthSq() < 1e-6) tg.set(0, 0, 1);
  const r = cpxYP(tg); r[1] = Math.max(-0.5, r[1] - 0.12); return r; }

// --- uchish: «keys» va «rec» rejimlari ---
const cpSOf = r => { let e = (now - r.t0) / r.dur; if (r.loop) e = ((e % 1) + 1) % 1; e = Math.max(0, Math.min(1, e)); return r.loop ? e : e - Math.sin(2 * Math.PI * e) / (2 * Math.PI); };
function cpxRecPose(k){
  const r = k.run, R = r.rec, S = R.smp; let τ = now - r.t0; if (τ >= R.dur){ τ = R.dur; r.done = true; } τ = Math.max(0, τ);
  let lo = 0, hi = S.length - 1; while (hi - lo > 1){ const m = (lo + hi) >> 1; if (S[m][0] <= τ) lo = m; else hi = m; }
  const a = S[lo], b = S[hi], u = b[0] > a[0] ? Math.max(0, Math.min(1, (τ - a[0]) / (b[0] - a[0]))) : 0;
  const s = a[1] + (b[1] - a[1]) * u, yaw = cpxAngLerp(a[2], b[2], u), pitch = a[3] + (b[3] - a[3]) * u, fov = a[4] + (b[4] - a[4]) * u, h = a[5] + (b[5] - a[5]) * u;
  const p = r.cv.getPointAt(Math.max(0, Math.min(1, s))); p.y += h;
  const tgt = p.clone().addScaledVector(cpxDir(yaw, pitch), 6);
  if (!k.main){ k.pos.copy(p); k.tgt.copy(tgt); k.fov = fov; }
  return { pos: p, tgt, fov, pov: null };
}
{ const base = cpPose; cpPose = function(k){
  const r = k.run;
  if (r.rec) return cpxRecPose(k);
  const out = base(k);
  if (r.look === "keys"){ const tg = cpxKeyTgt(r.t, Math.min(1, cpSOf(r))); if (tg){ out.tgt = tg; if (!k.main) k.tgt.copy(tg); } }
  return out; }; }
{ const base = cpStart; cpStart = function(t, idx, o){
  o = o || {}; const look = o.look || t.camLook || "fwd";
  if (look === "rec" && !(t.camRec && t.camRec.smp && t.camRec.smp.length > 1)) o = Object.assign({}, o, { look: "fwd" });
  if (look === "keys" && !(t.camKeys && t.camKeys.length)) o = Object.assign({}, o, { look: "fwd" });
  const d = base(t, idx, o); if (!d) return d;
  const run = idx > 0 ? cams[idx - 1] && cams[idx - 1].run : scriptCam && scriptCam.run;
  if (run && run.look === "rec" && t.camRec){ run.rec = t.camRec; run.dur = t.camRec.dur; run.loop = false; return t.camRec.dur; }
  return d; }; }

// --- saqlash (brauzer + 💾 Sahnalarim) ---
trSave = function(){ try { localStorage.setItem("chizma_traj_v1", JSON.stringify({ seq: TR.seq, list: TR.list.map(t => ({ id: t.id, place: t.place, who: t.who, pts: t.pts, run: t.run, closed: false,
  camH: t.camH, camH2: t.camH2, camSpd: t.camSpd, camLook: t.camLook, camLoop: t.camLoop, camKeys: t.camKeys, camRec: t.camRec })) })); } catch (e){} };

// --- belgilar sahnada: qarash nuqtalari (videoga tushmaydi) ---
const CPX_SPH = new THREE.SphereGeometry(0.18, 12, 8);
function cpxMarks(){
  CPX.g.traverse(o => { if (o.geometry && o.geometry !== CPX_SPH) o.geometry.dispose(); }); CPX.g.clear();
  const t = CPX.t; if (!t || !TR.show) return; const col = trCol(t);
  (t.camKeys || []).forEach((k, i) => { const a = cpxPos(t, k.s); if (!a) return; const b = V3(...k.tg);
    const m = new THREE.Mesh(CPX_SPH, new THREE.MeshBasicMaterial({ color: 0xffa21a, depthTest: false })); m.position.copy(b); m.renderOrder = 998; CPX.g.add(m);
    const c = new THREE.Mesh(CPX_SPH, new THREE.MeshBasicMaterial({ color: col, depthTest: false })); c.position.copy(a); c.scale.setScalar(0.7); c.renderOrder = 998; CPX.g.add(c);
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineDashedMaterial({ color: 0xffa21a, dashSize: 0.3, gapSize: 0.2, depthTest: false }));
    l.computeLineDistances(); l.renderOrder = 998; CPX.g.add(l); });
}
setInterval(() => { CPX.g.visible = !recording && CPX.mode !== "op" && TR.show && !!CPX.t && CPX.t.place === rdPlace(); }, 200);

// --- boshqaruv: 🎯 nishonga olish va 🎬 operator ---
function cpxBegin(mode){
  const t = CPX.t; if (!t || !rdCurve(t)) return;
  if (CPX.mode) cpxEnd(false);
  if (TR.edit) trStop();
  if (typeof setView === "function" && viewMode !== "free") setView("free");
  scriptCam = null; camFollow = null; camMove = null;
  CPX.save = { pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov, ctl: controls.enabled };
  controls.enabled = false; if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  CPX.mode = mode; CPX.held = {}; CPX.hOff = 0; CPX.fov = 38; CPX.paused = false;
  if (mode === "op"){ CPX.s = 0; CPX.spd = +t.camSpd || 3; CPX.rec = []; CPX.t0 = now; }
  else CPX.s = +$("cpxS").value / 100;
  cpxAimAt(cpxKeyTgt(t, CPX.s));
  if (mode === "op" && CPX.withScript) $("playBtn").click();
  cpxUi();
}
function cpxAimAt(tg){ const t = CPX.t, p = cpxPos(t, CPX.s); if (tg && p && tg.distanceTo(p) > 0.05) [CPX.yaw, CPX.pitch] = cpxYP(tg.clone().sub(p)); else [CPX.yaw, CPX.pitch] = cpxTanYP(t, CPX.s); }
function cpxEnd(keep){
  const t = CPX.t, mode = CPX.mode; if (!mode) return;
  CPX.mode = null; CPX.drag = null;
  if (mode === "op" && keep && t && CPX.rec && CPX.rec.length > 4){
    const smp = CPX.rec, dur = smp[smp.length - 1][0];
    t.camRec = { dur: +dur.toFixed(3), smp }; t.camLook = "rec"; trSave();
    setMsg("trMsg", `🎬 ${t.id}-traektoriyaga operator harakati saqlandi (${dur.toFixed(1)} s). ▶ bosing yoki ssenariyda «kamera ${t.id}-traektoriya bo'ylab uchsin».`, "ok");
  } else if (mode === "op") setMsg("trMsg", "Operator yozuvi bekor qilindi.", "");
  CPX.rec = null;
  if (CPX.save){ camera.position.copy(CPX.save.pos); controls.target.copy(CPX.save.tgt); camera.fov = CPX.save.fov; camera.updateProjectionMatrix(); controls.enabled = viewMode === "free" && !opMode; CPX.save = null; }
  if (mode === "op" && CPX.withScript) $("stopBtn").click();
  cpxMarks(); cpxUi(); trSyncUi();
}
function cpxTick(dt){
  const t = CPX.t; if (!t){ cpxEnd(false); return; } const H = CPX.held, cv = rdCurve(t); if (!cv) return; const L = Math.max(0.1, cv.getLength());
  if (H.q) CPX.hOff += dt * 1.5; if (H.e) CPX.hOff -= dt * 1.5;
  const lo = -(+t.camH + (+t.camH2 - +t.camH) * CPX.s) + 0.2; if (CPX.hOff < lo) CPX.hOff = lo;
  if (H.left) CPX.yaw += dt * 1.2; if (H.right) CPX.yaw -= dt * 1.2;
  if (CPX.mode === "op"){
    const top = Math.max(6, (+t.camSpd || 3) * 3);
    if (H.w) CPX.spd = Math.min(top, CPX.spd + dt * 3); if (H.s) CPX.spd = Math.max(-top, CPX.spd - dt * 3);
    if (!CPX.paused) CPX.s = Math.max(0, Math.min(1, CPX.s + CPX.spd * dt / L));
    const τ = now - CPX.t0, R = CPX.rec, last = R[R.length - 1];
    if (!last || τ - last[0] >= 1 / 30){ const h = +t.camH + (+t.camH2 - +t.camH) * CPX.s + CPX.hOff;
      R.push([+τ.toFixed(3), +CPX.s.toFixed(5), +CPX.yaw.toFixed(4), +CPX.pitch.toFixed(4), +CPX.fov.toFixed(2), +h.toFixed(3)]); }
    if (τ > 600) cpxEnd(true);   // 10 daqiqadan uzun yozuv to'xtatiladi
  }
  const p = cpxPos(t, CPX.s); p.y += CPX.hOff;
  camera.position.copy(p); controls.target.copy(p.clone().addScaledVector(cpxDir(CPX.yaw, CPX.pitch), 6));
  if (camera.fov !== CPX.fov){ camera.fov = CPX.fov; camera.updateProjectionMatrix(); }
  cpxHud();
}
{ const base = cameraTick; cameraTick = function(dt, role){ if (CPX.mode && role !== "dir"){ cpxTick(dt); return; } return base(dt, role); }; }
{ const base = resetScene; resetScene = function(){ const r = base.apply(this, arguments);
  if (CPX.mode === "op" && CPX.withScript){ CPX.t0 = now; CPX.s = 0; CPX.rec = []; }   // ssenariy boshidan — yozuv ham boshidan
  return r; }; }

// sichqoncha: tortish — qarash, bosish (🎯 rejimda) — qarash nuqtasi, g'ildirak — zum
function cpxPick(e){
  setNdc(e); const hide = [TR.group, TR.handles, CPX.g].map(g => [g, g.visible]); hide.forEach(([g]) => g.visible = false);
  const vis = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const h = ray.intersectObjects(scene.children, true).find(x => x.object.isMesh && x.distance < 300 && vis(x.object));
  let q = h ? h.point.clone() : rdGroundHit(); hide.forEach(([g, v]) => g.visible = v);
  if (!q) q = ray.ray.at(15, V3()); return q;
}
canvas.addEventListener("pointerdown", e => {
  if (!CPX.mode || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
  CPX.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId);
}, true);
canvas.addEventListener("pointermove", e => {
  if (!CPX.mode || !CPX.drag) return; e.stopImmediatePropagation();
  const dx = e.clientX - CPX.drag.x, dy = e.clientY - CPX.drag.y; CPX.drag.x = e.clientX; CPX.drag.y = e.clientY; CPX.drag.moved += Math.abs(dx) + Math.abs(dy);
  const k = 0.0035 * CPX.fov / 38; CPX.yaw -= dx * k; CPX.pitch = Math.max(-1.45, Math.min(1.45, CPX.pitch - dy * k));
}, true);
const cpxUp = e => { if (!CPX.mode || !CPX.drag) return; e.stopImmediatePropagation(); const d = CPX.drag; CPX.drag = null;
  if (CPX.mode === "aim" && d.moved < 5){ const q = cpxPick(e); cpxAddKey(q); } };
canvas.addEventListener("pointerup", cpxUp, true); canvas.addEventListener("pointercancel", e => { if (CPX.mode) CPX.drag = null; }, true);
canvas.addEventListener("wheel", e => { if (!CPX.mode) return; e.preventDefault(); e.stopImmediatePropagation();
  CPX.fov = Math.max(12, Math.min(90, CPX.fov * (e.deltaY > 0 ? 1.06 : 1 / 1.06))); }, { capture: true, passive: false });
const CPX_KEYS = { KeyW: "w", ArrowUp: "w", KeyS: "s", ArrowDown: "s", KeyQ: "q", KeyE: "e", ArrowLeft: "left", ArrowRight: "right", KeyA: "left", KeyD: "right" };
window.addEventListener("keydown", e => {
  if (!CPX.mode || typing()) return;
  const k = CPX_KEYS[e.code];
  if (k){ CPX.held[k] = true; e.preventDefault(); e.stopImmediatePropagation(); return; }
  if (e.code === "Space"){ e.preventDefault(); e.stopImmediatePropagation(); if (CPX.mode === "op") CPX.paused = !CPX.paused; else cpxAddKey(null); return; }
  if (e.key === "Enter"){ e.preventDefault(); e.stopImmediatePropagation(); cpxEnd(true); return; }
  if (e.key === "Escape"){ e.preventDefault(); e.stopImmediatePropagation(); cpxEnd(CPX.mode === "aim"); return; }
  if (/^[0-9]$/.test(e.key) && CPX.mode === "aim"){ e.preventDefault(); e.stopImmediatePropagation(); CPX.s = (+e.key || 10) / 10; $("cpxS").value = Math.round(CPX.s * 100); cpxAimAt(cpxKeyTgt(CPX.t, CPX.s)); return; }
  if (["KeyG", "KeyR", "KeyX", "KeyZ", "Delete"].includes(e.code)) e.stopImmediatePropagation();   // boshqa asboblar ishlab ketmasin
}, true);
window.addEventListener("keyup", e => { const k = CPX_KEYS[e.code]; if (k) CPX.held[k] = false; }, true);
window.addEventListener("blur", () => { CPX.held = {}; });

// qarash nuqtasini qo'shish: q berilsa — o'sha nuqta, yo'qsa — hozirgi qarash yo'nalishidagi narsa
function cpxAddKey(q){
  const t = CPX.t; if (!t) return; const p = cpxPos(t, CPX.s);
  if (!q){ ray.set(p, cpxDir(CPX.yaw, CPX.pitch)); const hide = [TR.group, TR.handles, CPX.g].map(g => [g, g.visible]); hide.forEach(([g]) => g.visible = false);
    const vis = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
    const h = ray.intersectObjects(scene.children, true).find(x => x.object.isMesh && x.distance > 0.3 && x.distance < 120 && vis(x.object)); hide.forEach(([g, v]) => g.visible = v);
    q = h ? h.point.clone() : p.clone().addScaledVector(cpxDir(CPX.yaw, CPX.pitch), 10); }
  t.camKeys = (t.camKeys || []).filter(k => Math.abs(k.s - CPX.s) > 0.004);
  t.camKeys.push({ s: +CPX.s.toFixed(4), tg: [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)] }); t.camKeys.sort((a, b) => a.s - b.s);
  if (t.camLook !== "rec") t.camLook = "keys";
  cpxAimAt(q); trSave(); cpxMarks(); cpxUi(); trSyncUi();
}

// --- HUD (videoga tushmaydi: alohida HTML qatlam) ---
function cpxHud(){
  let h = CPX.hud; if (!h){ h = CPX.hud = document.createElement("div"); h.id = "cpxHud";
    h.style.cssText = "position:absolute;left:10px;top:10px;z-index:20;background:rgba(15,18,24,.78);color:#fff;font:13px/1.45 system-ui,sans-serif;padding:8px 12px;border-radius:8px;pointer-events:none;max-width:min(560px,80%)";
    (frame || $("stage")).appendChild(h); }
  h.hidden = !CPX.mode || recording; if (h.hidden) return;
  const pc = Math.round(CPX.s * 100), mm = Math.round(12 / Math.tan(CPX.fov * DEG / 2));
  h.innerHTML = CPX.mode === "op"
    ? `<b style="color:#ff5a5a">● OPERATOR YOZMOQDA</b> ${(now - CPX.t0).toFixed(1)} s · yo'l ${pc}% · ${CPX.paused ? "⏸ to'xtagan" : "tezlik " + CPX.spd.toFixed(1) + " m/s"} · ${mm} mm<br>
       <span style="opacity:.85">Sichqonchani torting — qarash · W/S — tezlik (orqaga ham) · Probel — to'xtat/yur · Q/E — baland/past · A/D — burilish · g'ildirak — zum · <b>Enter — saqlash</b> · Esc — bekor</span>`
    : `<b style="color:#ffa21a">🎯 QARASH NUQTASI</b> · yo'l ${pc}% · ${mm} mm · belgilangan: ${(CPX.t.camKeys || []).length}<br>
       <span style="opacity:.85">Sahnaga bosing — kamera shu yerga qaraydi · yoki sichqonchani tortib, Probel — saqlash · surgich yoki 1…9, 0 — yo'l nuqtasi · Enter/Esc — chiqish</span>`;
}

// --- panel ---
(function cpxPanel(){
  const box = document.createElement("div"); box.id = "cpxBox";
  box.style.cssText = "border:1.5px solid var(--line);border-radius:8px;padding:6px 8px;margin:6px 0;display:flex;flex-direction:column;gap:5px";
  box.innerHTML = `<b style="font-size:13px">🎥 Kamera yo'li: qarash va operator</b>
    <label class="row" style="gap:6px;align-items:center">Traektoriya <select id="cpxT" style="flex:1"></select></label>
    <div style="border-top:1px dashed var(--line);padding-top:5px"><b style="font-size:12.5px">🎯 Qayerga qarab olsin</b></div>
    <label class="row" style="gap:6px;align-items:center">Yo'l nuqtasi <input type="range" id="cpxS" min="0" max="100" step="1" value="0" style="flex:1"><b id="cpxSV">0%</b></label>
    <div class="row" style="gap:6px;flex-wrap:wrap"><button id="cpxAim">🎯 Qarash nuqtasini belgilash</button><button id="cpxKClr" class="small">🗑 Hammasini o'chirish</button></div>
    <div id="cpxKeys" style="display:flex;flex-direction:column;gap:3px"></div>
    <div style="border-top:1px dashed var(--line);padding-top:5px"><b style="font-size:12.5px">🎬 Operator bo'lib boshqarish</b></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center"><button class="primary" id="cpxOp">● Operator bo'lib yozish</button>
      <label class="trk"><input type="checkbox" id="cpxScr"> ssenariy ham o'ynasin</label></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center"><span id="cpxRecInfo" style="font-size:12.5px"></span><button id="cpxPlay" class="small">▶ Ko'rish</button><button id="cpxRDel" class="small">🗑 Yozuvni o'chirish</button></div>
    <label class="row" style="gap:6px;align-items:center">Uchganda <select id="cpxUse" style="flex:1"><option value="fwd">yo'l bo'yicha oldinga qarasin</option><option value="keys">🎯 belgilangan nuqtalarga qarasin</option><option value="rec">🎬 operator yozuvi bo'yicha</option></select></label>
    <small id="cpxNote" style="color:var(--graphite)">Avval «Traektoriya»da 🎥 kamerani egasi qilib yo'l chizing.</small>`;
  const after = $("cpBox") || $("trList"); after.after(box);
  $("cpxT").onchange = () => { CPX.t = TR.list.find(t => t.id === +$("cpxT").value) || null; if (CPX.mode) cpxEnd(false); cpxMarks(); cpxUi(); };
  $("cpxS").oninput = () => { CPX.s = +$("cpxS").value / 100; $("cpxSV").textContent = $("cpxS").value + "%"; if (CPX.mode === "aim") cpxAimAt(cpxKeyTgt(CPX.t, CPX.s)); };
  $("cpxAim").onclick = () => { if (CPX.mode === "aim") cpxEnd(true); else cpxBegin("aim"); };
  $("cpxKClr").onclick = () => { const t = CPX.t; if (!t) return; t.camKeys = []; if (t.camLook === "keys") t.camLook = "fwd"; trSave(); cpxMarks(); cpxUi(); trSyncUi(); };
  $("cpxOp").onclick = () => { if (CPX.mode === "op") cpxEnd(true); else cpxBegin("op"); };
  $("cpxScr").onchange = e => { CPX.withScript = e.target.checked; };
  $("cpxPlay").onclick = () => { const t = CPX.t; if (!t) return; if (CPX.mode) cpxEnd(true); trWalk(t); };
  $("cpxRDel").onclick = () => { const t = CPX.t; if (!t) return; t.camRec = null; if (t.camLook === "rec") t.camLook = (t.camKeys || []).length ? "keys" : "fwd"; trSave(); cpxUi(); trSyncUi(); };
  $("cpxUse").onchange = e => { const t = CPX.t; if (!t) return; t.camLook = e.target.value; trSave(); trSyncUi(); };
})();
function cpxUi(){
  const list = cpxCamTrajs(); const box = $("cpxBox"); box.hidden = !list.length && !CPX.mode;
  if (CPX.t && !TR.list.includes(CPX.t)) CPX.t = null;
  if (!CPX.t || !list.includes(CPX.t)) CPX.t = (TR.cur && list.includes(TR.cur)) ? TR.cur : list[list.length - 1] || null;
  $("cpxT").innerHTML = list.map(t => `<option value="${t.id}">${t.id}-traektoriya · ${trWhoName(t.who)}</option>`).join("");
  if (CPX.t) $("cpxT").value = CPX.t.id;
  const t = CPX.t, on = !!t;
  for (const id of ["cpxAim", "cpxKClr", "cpxOp", "cpxPlay", "cpxRDel", "cpxUse", "cpxS"]) $(id).disabled = !on;
  $("cpxAim").textContent = CPX.mode === "aim" ? "✔ Tugatish" : "🎯 Qarash nuqtasini belgilash"; $("cpxAim").classList.toggle("on", CPX.mode === "aim");
  $("cpxOp").textContent = CPX.mode === "op" ? "■ To'xtatib saqlash (Enter)" : "● Operator bo'lib yozish"; $("cpxOp").classList.toggle("on", CPX.mode === "op");
  const K = on ? (t.camKeys || []) : [];
  $("cpxKeys").innerHTML = "";
  K.forEach((k, i) => { const row = document.createElement("div"); row.className = "row rdrow"; row.style.gap = "6px";
    const s = document.createElement("span"); s.style.flex = "1"; s.textContent = `🎯 ${i + 1}. yo'lning ${Math.round(k.s * 100)}% joyida → (${k.tg.map(v => v.toFixed(1)).join(", ")})`; row.append(s);
    row.append(mkBtn("👁", "small", () => { $("cpxS").value = Math.round(k.s * 100); CPX.s = k.s; $("cpxSV").textContent = $("cpxS").value + "%"; if (CPX.mode !== "aim") cpxBegin("aim"); else cpxAimAt(V3(...k.tg)); }),
      mkBtn("🗑", "small", () => { t.camKeys.splice(i, 1); if (!t.camKeys.length && t.camLook === "keys") t.camLook = "fwd"; trSave(); cpxMarks(); cpxUi(); trSyncUi(); }));
    $("cpxKeys").append(row); });
  const R = on && t.camRec;
  $("cpxRecInfo").textContent = R ? `🎬 Yozuv bor: ${R.dur.toFixed(1)} s` : "Yozuv yo'q";
  $("cpxPlay").hidden = !on; $("cpxRDel").hidden = !R;
  const opt = v => $("cpxUse").querySelector(`option[value=${v}]`); opt("keys").disabled = !K.length; opt("rec").disabled = !R;
  if (on){ const lk = t.camLook || "fwd"; $("cpxUse").value = ["keys", "rec"].includes(lk) ? lk : "fwd"; }
  $("cpxNote").textContent = !list.length ? "Avval «Traektoriya»da 🎥 kamerani egasi qilib yo'l chizing."
    : on && t.camLook === "rec" ? `Ssenariyda: «kamera ${t.id}-traektoriya bo'ylab uchsin» — operator harakati aynan takrorlanadi (videoga yozishda ham).`
    : on && t.camLook === "keys" ? `Ssenariyda: «kamera ${t.id}-traektoriya bo'ylab uchsin» — kamera belgilangan nuqtalarga qarab uchadi.`
    : "🎯 bilan qarash joylarini belgilang yoki ● bilan operator bo'lib yozing.";
  cpxMarks();
}
// 20t paneli «Qaraydi» ro'yxatida yangi variantlar
function cpxLookOpts(){ const sel = $("cpLook"); if (!sel) return; const t = TR.cur;
  for (const [v, n] of [["keys", "🎯 belgilangan nuqtalarga"], ["rec", "🎬 operator yozuvi bo'yicha"]]) if (!sel.querySelector(`option[value=${v}]`)){ const o = document.createElement("option"); o.value = v; o.textContent = n; sel.append(o); }
  if (t && isCamWho(t.who) && ["keys", "rec"].includes(t.camLook)) sel.value = t.camLook; }
{ const b = trSyncUi; trSyncUi = function(){ b(); cpxLookOpts(); cpxUi(); }; }
{ const b = trList; trList = function(){ b(); cpxLookOpts(); cpxUi(); }; }
$("cpLook").addEventListener("focus", cpxLookOpts); $("cpLook").addEventListener("pointerdown", () => setTimeout(cpxLookOpts, 0));
$("trWho").addEventListener("change", () => setTimeout(cpxUi, 0));
{ let pl = rdPlace(); setInterval(() => { const p = rdPlace(); if (p !== pl){ pl = p; if (CPX.mode) cpxEnd(false); cpxUi(); } }, 400); }
// traektoriya o'chirilsa yoki nuqtalari o'zgarsa
{ const b = trRemove; trRemove = function(t){ if (CPX.t === t){ if (CPX.mode) cpxEnd(false); CPX.t = null; } return b(t); }; }
{ const b = trBuild; trBuild = function(t){ b(t); if (t === CPX.t) cpxMarks(); }; }
// boshqa rejimlar boshlansa operator/nishon tugaydi
{ const b = trEdit; trEdit = function(t){ if (CPX.mode) cpxEnd(CPX.mode === "aim"); return b(t); }; }
$("playBtn").addEventListener("click", () => { if (CPX.mode === "aim") cpxEnd(true); }, true);

// --- ssenariy: «… nuqtalarga qarab» / «… operator yozuvi bilan» ---
{ const base = parseLine; parseLine = function(l, no, ctx){ const r = base(l, no, ctx);
  const c = r && r.steps && r.steps[0] && r.steps[0].cmds && r.steps[0].cmds.find(x => x.camPath);
  if (c){ if (/operator|yozuv/i.test(l)) c.camOpt.look = "rec"; else if (/belgilangan|nuqtalar/i.test(l)) c.camOpt.look = "keys"; }
  return r; }; }
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
  const add = `🎯/🎬 Kamera traektoriyasida qarash nuqtalari yoki operator yozuvi saqlangan bo'lsa, «kamera N-traektoriya bo'ylab uchsin» o'zi shularni ishlatadi; aniq aytish uchun: "kamera 2-traektoriya bo'ylab operator yozuvi bilan uchsin", "kamera 2-traektoriya bo'ylab belgilangan nuqtalarga qarab uchsin".\n\n`;
  return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }
cpxUi();
