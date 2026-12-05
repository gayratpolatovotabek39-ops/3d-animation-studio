/* ================= cameras ================= */
const cams = [];
let camMove = null, camFollow = null;
function addCam(pos, tgt){ cams.push({ pos: pos.clone(), tgt: tgt.clone(), fov: camera.fov, mode: "fixed", who: null }); renderCams(); }
/* a saved camera can stand still, or follow a fighter: from above, from the side of the fight, or through his eyes */
let scriptCam = null;
const CAM_MODES = [["fixed", "Qotgan"], ["top", "Tepadan kuzatadi"], ["side", "Yonidan kuzatadi"], ["pov", "Ko'zi bilan (1-shaxs)"]];
function fightPair(c, vs){
  const v = vs && chars.find(x => x.letter === vs && x.onStage && x !== c);
  if (v) return { o: v, mid: c.pos.clone().add(v.pos).multiplyScalar(0.5) };
  let o = null, bd = 1e9; for (const x of cast){ if (x === c || !x.onStage || x.inCar) continue; const d = x.pos.distanceTo(c.pos); if (d < bd){ bd = d; o = x; } }
  return { o: bd < 9 ? o : null, mid: bd < 9 ? c.pos.clone().add(o.pos).multiplyScalar(0.5) : c.pos.clone() }; }
function camGoal(k){
  const c = k.who ? chars.find(x => x.letter === k.who && x.onStage) : null;
  if (!k.mode || k.mode === "fixed" || !c) return { pos: k.pos, tgt: k.tgt, fov: k.fov || 38 };
  const { o, mid } = fightPair(c, k.vs);
  if (k.mode === "pov"){ c.root.updateMatrixWorld(true); const p = povPose(c, "1");
    if (o){ const oc = o.pos.clone().add(V3(0, o.height * 0.72, 0)), d = oc.clone().sub(p.pos); if (d.length() < 10 && d.clone().setY(0).normalize().dot(c.forward()) > 0.2) p.tgt = p.tgt.clone().lerp(oc, 0.75); }
    return { pos: p.pos, tgt: p.tgt, fov: 62, pov: c }; }
  if (k.mode === "top") return { pos: mid.clone().add(V3(0, 9.5, 2.6)), tgt: mid.clone().add(V3(0, 0.4, 0)), fov: k.fov || 38 };
  if (k.mode === "close"){ const f = c.forward(), sd = V3(f.z, 0, -f.x), t = c.pos.clone().add(V3(0, c.height * 0.78, 0));
    const cand = [[2.3, 0.9], [2.3, -0.9], [0.6, 2.4], [0.6, -2.4], [-2.6, 0.8]].map(([a, b]) => c.pos.clone().addScaledVector(f, a).addScaledVector(sd, b).add(V3(0, c.height * 0.85, 0)));
    return { pos: cand.find(p => camClear(p, t)) || cand[0], tgt: t, fov: 34 }; }
  if (k.mode === "wide"){ let dir = o ? o.pos.clone().sub(c.pos).setY(0) : V3(1, 0, 0); if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0); dir.normalize();
    const side = V3(-dir.z, 0, dir.x), ref = (k._p || k.pos).clone().sub(mid); if (side.dot(ref) < 0) side.negate();
    return { pos: camPick(mid, side, 11, 3.6, 1.4, k), tgt: mid.clone().add(V3(0, 1.4, 0)), fov: 42 }; }
  let dir = o ? o.pos.clone().sub(c.pos).setY(0) : c.forward().setY(0); if (dir.lengthSq() < 1e-4) dir = V3(1, 0, 0); dir.normalize();
  const side = V3(-dir.z, 0, dir.x), ref = (k._p || k.pos).clone().sub(mid); if (side.dot(ref) < 0) side.negate();
  const dist = 3.2 + (o ? Math.min(4, c.pos.distanceTo(o.pos)) * 0.6 : 0);
  return { pos: camPick(mid, side, dist, 1.45, 1.05, k), tgt: mid.clone().add(V3(0, 1.05, 0)), fov: k.fov || 38 };
}
function camClear(pos, tgt){
  // a tracking camera must not sit inside a house or a tree, nor look through a wall
  if (!WCOL.on) return true;
  const dx = pos.x - tgt.x, dz = pos.z - tgt.z, len = Math.hypot(dx, dz);
  for (const n of wcNear((pos.x + tgt.x) / 2, (pos.z + tgt.z) / 2, len / 2 + 4)){ const B = WCOL.boxes[n]; if (B.dead || B.y + B.hy < 1.0) continue;
    const trunk = B.hx < 0.6 && B.hz < 0.6, r = trunk && pos.y > 1.9 ? 2.8 : 0.35;
    let t0 = 0, t1 = 1, ok = true;
    for (const [p, d, lo, hi] of [[tgt.x, dx, B.x - B.hx - r, B.x + B.hx + r], [tgt.z, dz, B.z - B.hz - r, B.z + B.hz + r]]){
      if (Math.abs(d) < 1e-9){ if (p < lo || p > hi){ ok = false; break; } continue; }
      let u0 = (lo - p) / d, u1 = (hi - p) / d; if (u0 > u1){ const q = u0; u0 = u1; u1 = q; } t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1){ ok = false; break; } }
    if (ok && t1 > 0.15) return false; }
  return true;
}
function camPick(mid, side, dist, h, lookY, k){
  for (const f of [1, 0.75, 0.55, 0.4]) for (const sg of [1, -1]){ const p = mid.clone().addScaledVector(side, dist * f * sg).add(V3(0, h, 0)), t = mid.clone().add(V3(0, lookY, 0));
    if (camClear(p, t)) return p; }
  return mid.clone().addScaledVector(side, dist * 0.4).add(V3(0, h, 0));
}

/* ===== Jang uchun avto-operator: ikkala jangchi kadrda; zarbada yaqin, uchib ketishda uzoq, kadrlar o'zi almashadi ===== */
let FDEV = null;
function fdEvent(type, a, v){ FDEV = { type, a, v, at: now }; }
function fdPose(k, dt){
  const A = chars.find(c => c.letter === k.who), Bq = k.vs ? chars.find(c => c.letter === k.vs) : null;
  const B = Bq || (A ? cast.filter(o => o !== A && o.onStage).sort((x, y) => A.dist(x) - A.dist(y))[0] : null);
  if (!A) return { pos: camera.position.clone(), tgt: controls.target.clone(), fov: 38 };
  const fd = k.fd || (k.fd = { shot: "two", cut: true, t: 0, age: 0, dur: 2.5, side: Math.random() < 0.5 ? 1 : -1, evAt: -1, shake: 0, hold: 0, last: [], fov: 38, focus: null });
  dt = dt == null ? 0 : Math.min(dt, 0.1); fd.age += dt; fd.shake = Math.max(0, fd.shake - dt * 2.2);
  const pa = A.pos.clone(), pb = B ? B.pos.clone() : pa.clone().addScaledVector(A.forward(), 1.2), ha = A.height, hb = B ? B.height : ha, hm = Math.max(ha, hb);
  const M = pa.clone().add(pb).multiplyScalar(0.5); let u = pb.clone().sub(pa).setY(0); const D = Math.max(0.6, u.length()); if (u.lengthSq() < 1e-6) u.set(1, 0, 0); u.normalize();
  const n = V3(u.z, 0, -u.x).multiplyScalar(fd.side), up = (y) => V3(0, y, 0);
  const asp = camera.aspect || 16 / 9;
  const fit = fov => { const vf = fov * DEG / 2, hf = Math.atan(Math.tan(vf) * asp); return Math.max((D / 2 + 0.85) / Math.tan(hf), (hm * 0.62 + 0.35) / Math.tan(vf)) + 0.6; };
  const auto = k.fmode !== "plan";
  // voqealar
  let want = null;
  const ev = FDEV && FDEV.at > fd.evAt ? FDEV : null;
  const flying = [A, B].find(c => c && (c.flying || (c.knock && c.knock.length() > 3.0)));
  const down = [A, B].find(c => c && c.lying);
  if (auto){
    if (ev){ fd.evAt = ev.at;
      if ((ev.type === "fly" || ev.type === "fall") && fd.age > 0.25){ want = "far"; fd.focus = ev.v; fd.hold = ev.type === "fly" ? 2.2 : 1.6; fd.shake = 0.5; }
      else if (ev.type === "hit"){ fd.shake = 0.6; if (fd.age > 0.5 && !["far", "impact"].includes(fd.shot)){ want = "impact"; fd.focus = ev.v; fd.hold = 0.75; } }
      else if (ev.type === "jab"){ fd.shake = Math.max(fd.shake, 0.3); }
      else if (ev.type === "wind" && fd.age > 1.1 && !["far", "impact", "ots", "ots2"].includes(fd.shot) && Math.random() < 0.5){ want = Math.random() < 0.5 ? "ots" : "impact"; fd.focus = ev.v && ev.v.isChar ? ev.v : (ev.a === A ? B : A); fd.hold = 0.9; }
    }
    if (!want && (flying || down) && fd.shot !== "far" && fd.age > 0.4){ want = "far"; fd.focus = flying || down; fd.hold = 1.4; }
    if (!want && fd.age > Math.max(fd.dur, fd.hold) && !(fd.shot === "far" && (flying || down))){
      const pool = ["two", "medium", "ots", "low", "two", "top", "ots2", "medium"].filter(x => x !== fd.shot && !fd.last.includes(x));
      want = pool[Math.floor(Math.random() * pool.length)] || "two"; fd.focus = null; fd.hold = 0;
    }
  } else {
    if (!fd.shot) want = "two";
    if (fd.shot === "two" && fd.age > 7){ want = "medium"; } else if (fd.shot === "medium" && fd.age > 5){ want = "two"; }
  }
  if (want && want !== fd.shot){
    if (fd.shot === "top" && auto && Math.random() < 0.5) fd.side *= -1;   // tepadan kadrdan keyin chiziqni xavfsiz almashtirish
    fd.last.push(fd.shot); if (fd.last.length > 2) fd.last.shift();
    fd.shot = want; fd.age = 0; fd.dur = 1.8 + Math.random() * 1.6; fd.cut = true;
  }
  // kadr geometriyasi (sd — chiziqning qaysi tomoni)
  const F = fd.focus && fd.focus.isChar ? fd.focus : null;
  const geom = sd => {
    const nn = V3(u.z, 0, -u.x).multiplyScalar(sd); let pos, tgt, fov;
    const ots = (back, front, dir) => { const br = back.r || 0.35; fov = 34; pos = back.pos.clone().addScaledVector(u, dir * (1.1 + br * 2.2)).addScaledVector(nn, 0.45 + br * 1.1).add(up(back.height * 0.92 + br * 0.3)); tgt = front.pos.clone().add(up(front.height * 0.6)); };
    switch (fd.shot){
      case "medium": fov = 32; pos = M.clone().addScaledVector(nn, fit(fov) * 0.85).add(up(hm * 0.78)).addScaledVector(u, -0.4); tgt = M.clone().add(up(hm * 0.6)); break;
      case "ots": ots(A, B || A, -1); break;
      case "ots2": ots(B || A, A, 1); break;
      case "impact": { const v = F || B || A; fov = 32; pos = M.clone().addScaledVector(nn, 1.0 + hm * 0.85 + D * 0.4).addScaledVector(u, v === A ? -0.5 : 0.5).add(up(hm * 0.7)); tgt = v.pos.clone().add(up(v.height * 0.6)).lerp(M.clone().add(up(hm * 0.6)), 0.35); break; }
      case "low": fov = 40; pos = M.clone().addScaledVector(nn, fit(fov) * 0.8).add(up(0.3)); tgt = M.clone().add(up(hm * 0.72)); break;
      case "top": fov = 44; pos = M.clone().addScaledVector(nn, 2.0).add(up(5.2 + D * 0.4)); tgt = M.clone().add(up(0.3)); break;
      case "far": { const v = F || B || A, mid = M.clone().lerp(v.pos, 0.55); fov = 42; pos = mid.clone().addScaledVector(nn, Math.max(7.5, fit(fov) + 3 + v.pos.distanceTo(M))).add(up(2.4)); tgt = mid.clone().add(up(0.8)); break; }
      default: fov = 38; pos = M.clone().addScaledVector(nn, fit(fov)).add(up(hm * 0.68)).addScaledVector(u, 0.25 * Math.sin(now * 0.15)); tgt = M.clone().add(up(hm * 0.55));
    }
    if (pos.y < 0.25) pos.y = 0.25; return { pos, tgt, fov };
  };
  // boshqa personajlar kadrni to'sib qo'ymasin: kesishda to'siqsiz tomonni tanlaymiz
  const blocked = g => { let n = 0; const seg = g.tgt.clone().sub(g.pos), L = seg.length(); seg.normalize();
    for (const o of cast){ if (o === A || o === B || !o.onStage) continue; const p = o.pos.clone().add(up(o.height * 0.55)), w = p.clone().sub(g.pos), t = w.dot(seg);
      if (t < 0.2 || t > L - 0.3) continue; const d = w.addScaledVector(seg, -t).length(); if (d < (o.r || 0.35) + 0.35) n++; }
    return n; };
  if (fd.cut){ const g1 = geom(fd.side), b1 = blocked(g1); if (b1){ const g2 = geom(-fd.side); if (blocked(g2) < b1) fd.side = -fd.side; } }
  let { pos, tgt, fov } = geom(fd.side);
  if (!k._p || fd.cut){ k._p = pos.clone(); k._t = tgt.clone(); fd.cut = false; }
  else { const a = 1 - Math.exp(-dt * (fd.shot === "far" ? 2.5 : 4.5)); k._p.lerp(pos, a); k._t.lerp(tgt, 1 - Math.exp(-dt * 7)); }
  fd.fov += (fov - fd.fov) * (fd.age < 0.05 ? 1 : 1 - Math.exp(-dt * 5));
  const sh = fd.shake * fd.shake * 0.09, sp = k._p.clone().add(V3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh));
  return { pos: sp, tgt: k._t.clone(), fov: fd.fov };
}
function camPose(k, dt){
  if (k.mode === "fightdir") return fdPose(k, dt);
  const g = camGoal(k);
  if (!k._p || dt == null || !k.mode || k.mode === "fixed"){ k._p = g.pos.clone(); k._t = g.tgt.clone(); }
  else if (g.pov){ k._p.copy(g.pos); k._t.lerp(g.tgt, 1 - Math.exp(-dt * 8)); }
  else { const a = 1 - Math.exp(-dt * 3.5); k._p.lerp(g.pos, a); k._t.lerp(g.tgt, 1 - Math.exp(-dt * 6)); }
  return { pos: k._p, tgt: k._t, fov: g.fov, pov: g.pov };
}
function cameraCommand(cmd){
  if (fwOn() && !cameraCommand.inner){ cameraCommand.inner = true; try { withDir(() => cameraCommand(cmd)); } finally { cameraCommand.inner = false; } return; }
  if ((opMode && !cameraCommand.inner) || camLock) return;
  scriptPov = null; scriptCam = null;
  if (cmd.cam === "pov"){ const c = cmd.who || (selected && selected.isChar && selected.onStage ? selected : cast[0]); if (!c) return; if (!c.onStage) putOnStage(c); scriptPov = { c, mode: cmd.mode }; camMove = null; camFollow = null; return; }
  if (cmd.cam === "free"){ camFollow = null; camMove = null; return; }
  if (cmd.cam === "track"){ if (!cmd.who.onStage) putOnStage(cmd.who); camFollow = null; camMove = null;
    scriptCam = { mode: cmd.mode, who: cmd.who.letter, vs: cmd.vs ? cmd.vs.letter : null, fov: 38, _p: camera.position.clone(), _t: controls.target.clone() }; return; }
  if (cmd.cam === "fightdir"){ for (const x of [cmd.who, cmd.vs]) if (x && !x.onStage) putOnStage(x); camFollow = null; camMove = null;
    scriptCam = { mode: "fightdir", fmode: cmd.mode, who: cmd.who.letter, vs: cmd.vs ? cmd.vs.letter : null, fov: 38, _p: null, _t: null, fd: null }; return; }
  if (cmd.cam === "follow"){ const c = cmd.who || cast[0]; if (!c) return; if (!c.onStage) putOnStage(c); camFollow = { c, off: camera.position.clone().sub(c.pos), toff: controls.target.clone().sub(c.pos) }; return; }
  const k = cams[cmd.idx]; camFollow = null;
  if (opMode && !cameraCommand.inner) return;
  if (k.mode && k.mode !== "fixed" && k.who){ scriptCam = k; camMove = null; k._p = null; return; }
  if (cmd.cam === "cut"){ camera.position.copy(k.pos); controls.target.copy(k.tgt); camMove = null; if (k.fov && camera.fov !== k.fov){ camera.fov = k.fov; camera.updateProjectionMatrix(); } }
  else camMove = { fp: camera.position.clone(), ft: controls.target.clone(), tp: k.pos.clone(), tt: k.tgt.clone(), t: 0, dur: cmd.dur, ff: camera.fov, tf: k.fov || camera.fov };
}
function povPose(c, mode){
  const f = c.forward(), h = c.height;
  if (mode === "1"){ c.root.updateMatrixWorld(true); const hp = V3(); c.j.head.getWorldPosition(hp); hp.y += c.d.headR * 1.1;
    const pos = hp.clone().addScaledVector(f, c.d.headR * 0.8 + (c.d.glb ? 0.22 : 0)); return { pos, tgt: pos.clone().addScaledVector(f, 6).add(V3(0, -1.1, 0)) }; }
  if (mode === "2") return { pos: c.pos.clone().addScaledVector(f, 3.4).add(V3(0, h * 0.9, 0)), tgt: c.pos.clone().add(V3(0, h * 0.62, 0)) };
  return { pos: c.pos.clone().addScaledVector(f, -3.6).add(V3(0, h + 0.85, 0)), tgt: c.pos.clone().addScaledVector(f, 2.2).add(V3(0, h * 0.7, 0)) };
}
function activePov(){ if (viewMode !== "free" && player && player.onStage) return { c: player, mode: viewMode }; if (scriptPov && scriptPov.c.onStage && !fwOn()) return scriptPov; return null; }
/* free watching: while a scenario plays, the script's camera moves drive a separate "director" camera (shown in a corner
   and used for the main video); your own view stays yours to orbit, fly (operator) or follow anyone */
let freeWatch = false;
const DIR = { pos: V3(), tgt: V3(), fov: 38, ok: false, headless: null }, dirCam = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 200);
function fwOn(){ return freeWatch && !camLock; }
function withDir(fn){
  if (!DIR.ok){ DIR.pos.copy(camera.position); DIR.tgt.copy(controls.target); DIR.fov = camera.fov; DIR.ok = true; }
  const sp = camera.position.clone(), st = controls.target.clone(), sf = camera.fov;
  camera.position.copy(DIR.pos); controls.target.copy(DIR.tgt); camera.fov = DIR.fov;
  try { fn(); } finally {
    DIR.pos.copy(camera.position); DIR.tgt.copy(controls.target); DIR.fov = camera.fov;
    camera.position.copy(sp); controls.target.copy(st); camera.fov = sf; camera.updateProjectionMatrix();
    for (const c of chars) c.j.head.visible = true; }
}
function dirRender(asp){
  dirCam.position.copy(DIR.pos); dirCam.fov = DIR.fov; dirCam.aspect = asp; dirCam.near = DIR.headless ? 0.28 : 0.1; dirCam.updateProjectionMatrix(); dirCam.lookAt(DIR.tgt);
  const hc = DIR.headless, hv = hc && hc.j.head.visible; if (hc) hc.j.head.visible = false;
  const tv = tcon ? tcon.visible : false; if (tcon) tcon.visible = false;
  const mv = MOD.tc ? MOD.tc.visible : false, sv = MS.tc ? MS.tc.visible : false; if (MOD.tc) MOD.tc.visible = false; if (MS.tc) MS.tc.visible = false;
  dirCam.layers.disableAll(); dirCam.layers.enable(0);
  renderView(dirCam);
  if (tcon) tcon.visible = tv; if (MOD.tc) MOD.tc.visible = mv; if (MS.tc) MS.tc.visible = sv; if (hc) hc.j.head.visible = hv;
}
function drawDirPip(){
  const pip = $("dirPip");
  if (!fwOn() || recording || !DIR.ok || !(runner.active || scriptCam || scriptPov || camMove || camFollow)){ pip.hidden = true; return; }
  const sz = renderer.getSize(new THREE.Vector2()), w = Math.round(sz.x * 0.3), hh = Math.round(w / aspect), x = sz.x - w - 10, y = 10;
  renderer.setScissorTest(true); renderer.setScissor(x, y, w, hh); renderer.setViewport(x, y, w, hh);
  const hc = DIR.headless, hv = hc && hc.j.head.visible; if (hc) hc.j.head.visible = false;
  dirCam.position.copy(DIR.pos); dirCam.fov = DIR.fov; dirCam.aspect = aspect; dirCam.near = hc ? 0.28 : 0.1; dirCam.updateProjectionMatrix(); dirCam.lookAt(DIR.tgt);
  dirCam.layers.disableAll(); dirCam.layers.enable(0);
  const tv = tcon ? tcon.visible : false; if (tcon) tcon.visible = false;
  renderer.render(scene, dirCam);
  if (tcon) tcon.visible = tv; if (hc) hc.j.head.visible = hv;
  renderer.setScissorTest(false); renderer.setViewport(0, 0, sz.x, sz.y);
  const s = frame.clientWidth / sz.x; pip.hidden = false;
  Object.assign(pip.style, { width: w * s + "px", height: hh * s + "px", right: 10 * s + "px", bottom: 10 * s + "px" });
}
function setFreeWatch(on){
  if (on === freeWatch) return;
  if (on){ DIR.pos.copy(camera.position); DIR.tgt.copy(controls.target); DIR.fov = camera.fov; DIR.ok = true; }
  else if (DIR.ok && (runner.active || scriptCam || scriptPov)){ camera.position.copy(DIR.pos); controls.target.copy(DIR.tgt); camera.fov = DIR.fov; camera.updateProjectionMatrix(); }
  freeWatch = on; $("fwBtn").setAttribute("aria-pressed", on ? "true" : "false");
  $("fwBtn").textContent = on ? "👁 Erkin kuzatish: yoqiq" : "👁 Erkin kuzatish";
  for (const c of chars) c.j.head.visible = true;
}
function cameraTick(dt, role){
  const pv = role === "dir" ? (scriptPov && scriptPov.c.onStage ? scriptPov : null) : activePov();
  if (role === "dir") DIR.headless = pv && pv.mode === "1" ? pv.c : null;
  else for (const c of chars) c.j.head.visible = !(pv && pv.mode === "1" && pv.c === c);
  const lk = camLock || scriptCam;
  if (role === "dir" && lk){ const p = camPose(lk, dt); camera.position.copy(p.pos); controls.target.copy(p.tgt); camera.fov = p.fov; DIR.headless = p.pov || DIR.headless; return; }
  if (lk && role !== "user"){ const p = camPose(lk, dt); camera.position.copy(p.pos); controls.target.copy(p.tgt); if (camera.fov !== p.fov){ camera.fov = p.fov; camera.updateProjectionMatrix(); }
    if (p.pov) p.pov.j.head.visible = false; return; }
  if (opMode && role !== "dir"){ opTick(dt); return; }
  if (pv){ const p = povPose(pv.c, pv.mode), k = pv.mode === "1" ? 1 : Math.min(1, dt * 6); camera.position.lerp(p.pos, k); controls.target.lerp(p.tgt, k); return; }
  if (role === "user") return;
  if (camMove){ camMove.t += dt; let u = Math.min(1, camMove.t / camMove.dur); u = u * u * (3 - 2 * u);
    camera.position.lerpVectors(camMove.fp, camMove.tp, u); controls.target.lerpVectors(camMove.ft, camMove.tt, u);
    if (camMove.tf && camMove.ff){ camera.fov = camMove.ff + (camMove.tf - camMove.ff) * u; camera.updateProjectionMatrix(); }
    if (camMove.t >= camMove.dur) camMove = null; }
  else if (camFollow){ const c = camFollow.c; const tp = c.pos.clone().add(camFollow.off), tt = c.pos.clone().add(camFollow.toff); tt.y = Math.max(tt.y, 0.8);
    camera.position.lerp(tp, Math.min(1, dt * 4)); controls.target.lerp(tt, Math.min(1, dt * 4)); }
}
var CAM_READY = false;
const camInfo = k => k.pos.distanceTo(k.tgt).toFixed(1) + " m · " + Math.round(12 / Math.tan((k.fov || 38) * DEG / 2)) + " mm";
function isDriving(i){ try { return opMode && op.bind === i; } catch (e){ return false; } }
function renderCams(){
  const box = $("cams"); box.innerHTML = "";
  cams.forEach((k, i) => {
    const row = document.createElement("div"); row.className = "cam" + (i === camSel ? " on" : ""); row.dataset.i = i;
    const nm = document.createElement("button"); nm.className = "small"; nm.innerHTML = `<b>Kamera ${i + 1}</b>`; nm.title = "Sahnada tanlash va ko'chirish";
    nm.onclick = () => selectCam(i === camSel ? -1 : i);
    const info = document.createElement("span"); info.textContent = camInfo(k);
    const go = document.createElement("button"); go.className = "small"; go.textContent = "👁 Ko'rish"; go.title = "Shu kamera orqali qarash (0)";
    go.onclick = () => lookThrough(i);
    const drv = document.createElement("button"); drv.className = "small"; drv.textContent = isDriving(i) ? "🎮 Boshqarilmoqda" : "🎮 Boshqarish"; drv.title = "Shu kameraga kirib, uni tugmalar bilan erkin harakatlantirish (kamerani tanlab F)";
    drv.onclick = () => { if (isDriving(i)) setOp(false); else camDrive(i); };
    const up = document.createElement("button"); up.className = "small"; up.textContent = "Shu yerga"; up.title = "Kamerani hozirgi ko'rinish joyiga qo'yish";
    up.onclick = () => { k.pos.copy(camera.position); k.tgt.copy(controls.target); k.fov = camera.fov; renderCams(); };
    const del = document.createElement("button"); del.className = "small"; del.textContent = "✕"; del.title = "O'chirish";
    del.onclick = () => { cams.splice(i, 1); blShiftIds("k:", i); if (camSel === i) camSel = -1; else if (camSel > i) camSel--; renderCams(); };
    const rec = document.createElement("button"); rec.className = "small"; rec.textContent = "⏺ Rec"; rec.title = "Ssenariyni faqat shu kameradan yozish"; rec.style.color = "var(--red)";
    rec.onclick = () => { if (!recording) startRecording(false, i); };
    const md = document.createElement("select"); md.setAttribute("aria-label", "Kamera " + (i + 1) + " rejimi"); md.innerHTML = CAM_MODES.map(([v, t]) => `<option value="${v}"${(k.mode || "fixed") === v ? " selected" : ""}>${t}</option>`).join("");
    const wh = document.createElement("select"); wh.setAttribute("aria-label", "Kimni kuzatadi"); wh.innerHTML = chars.map(c => `<option value="${c.letter}"${k.who === c.letter ? " selected" : ""}>${c.isMonster ? c.d.tag + ": " + c.d.name : c.letter}</option>`).join(""); wh.hidden = !k.mode || k.mode === "fixed";
    const vs = document.createElement("select"); vs.setAttribute("aria-label", "Kim bilan jang"); vs.innerHTML = `<option value="">— eng yaqini —</option>` + chars.map(c => `<option value="${c.letter}"${k.vs === c.letter ? " selected" : ""}>${c.isMonster ? c.d.tag + ": " + c.d.name : c.letter}</option>`).join(""); vs.hidden = wh.hidden; vs.title = "Kim bilan jang qilmoqda";
    vs.onchange = () => { k.vs = vs.value || null; k._p = null; };
    md.onchange = () => { k.mode = md.value; if (k.mode !== "fixed" && !k.who) k.who = (selected && selected.isChar ? selected.letter : (cast[0] && cast[0].letter) || "A"); k._p = null; renderCams(); };
    wh.onchange = () => { k.who = wh.value; k._p = null; const c = chars.find(x => x.letter === k.who); if (c && !c.onStage) putOnStage(c, freeSpot(null)); };
    const ln = document.createElement("select"); ln.setAttribute("aria-label", "Kamera " + (i + 1) + " ob'ektivi"); ln.title = "Ob'ektiv (fokus masofasi)";
    const mmNow = Math.round(12 / Math.tan((k.fov || 38) * DEG / 2));
    ln.innerHTML = [14, 18, 24, 35, 50, 85, 135].map(mm => `<option value="${mm}"${Math.abs(mm - mmNow) <= (mm > 60 ? 10 : 3) ? " selected" : ""}>${mm} mm</option>`).join("");
    ln.onchange = () => { k.fov = 2 * Math.atan(12 / +ln.value) / DEG; info.textContent = camInfo(k); if (CAM_READY) syncGizmos(); };
    const row2 = document.createElement("div"); row2.className = "camrow2"; row2.append(ln); const vsl = document.createElement("span"); vsl.textContent = "↔"; vsl.hidden = wh.hidden; row2.append(md, wh, vsl, vs);
    row.append(nm, info, go, drv, rec, up, del, row2); box.appendChild(row);
  });
  if (CAM_READY){ syncGizmos(); updateRecCams(); }
}
// sahna bo'sh boshlanadi: kameralarni foydalanuvchi o'zi qo'shadi (C yoki «Kamera saqlash»)


