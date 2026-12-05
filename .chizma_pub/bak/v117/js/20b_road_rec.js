/* ================= 🛣 Yo'l chizish (Blender egri chizig'i kabi) ================= */
const RD = { roads: [], seq: 0, edit: false, cur: null, sel: -1, drag: null, handles: new THREE.Group(), group: new THREE.Group() };
scene.add(RD.group); scene.add(RD.handles); RD.handles.visible = false;
const RD_TYPES = {
  asfalt: { name: "Asfalt", base: "#3b3d40", grain: 26, edge: "#e8e8e8", mid: "#f2c230", dash: true },
  shahar: { name: "Shahar ko'chasi", base: "#4a4c50", grain: 20, edge: "#ffffff", mid: "#ffffff", dash: true },
  tuproq: { name: "Tuproq yo'l", base: "#8a6a45", grain: 40, edge: null, mid: null, ruts: true },
  tosh: { name: "Tosh yo'l", base: "#7d7468", grain: 18, cobble: true },
  qor: { name: "Qorli yo'l", base: "#cfd6de", grain: 14, ruts: true, rutCol: "#8f99a3" }
};
const rdTexCache = {};
function rdTex(type){
  if (rdTexCache[type]) return rdTexCache[type];
  const T = RD_TYPES[type], W = 256, H = 512, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
  g.fillStyle = T.base; g.fillRect(0, 0, W, H);
  const im = g.getImageData(0, 0, W, H), d = im.data;
  for (let i = 0; i < d.length; i += 4){ const n = (Math.random() - 0.5) * T.grain; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(im, 0, 0);
  if (T.cobble){ for (let y = 0; y < H; y += 22) for (let x = (y / 22) % 2 ? -14 : 0; x < W; x += 28){ const s = 70 + Math.random() * 40;
      g.fillStyle = `rgb(${s + 30},${s + 22},${s + 12})`; g.beginPath(); g.roundRect ? g.roundRect(x + 2, y + 2, 24, 18, 5) : g.rect(x + 2, y + 2, 24, 18); g.fill(); } }
  if (T.ruts){ g.fillStyle = T.rutCol || "rgba(60,40,20,.35)"; g.globalAlpha = 0.45; g.fillRect(W * 0.24, 0, W * 0.1, H); g.fillRect(W * 0.66, 0, W * 0.1, H); g.globalAlpha = 1; }
  if (T.edge){ g.fillStyle = T.edge; g.fillRect(W * 0.04, 0, W * 0.025, H); g.fillRect(W * 0.935, 0, W * 0.025, H); }
  if (T.mid){ g.fillStyle = T.mid; if (T.dash) g.fillRect(W * 0.49, 0, W * 0.02, H * 0.5); else g.fillRect(W * 0.49, 0, W * 0.02, H); }
  const tx = new THREE.CanvasTexture(cv); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.anisotropy = 8; if (THREE.sRGBEncoding) tx.encoding = THREE.sRGBEncoding;
  return (rdTexCache[type] = tx);
}
const RD_WALK_MAT = new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.95 });
const RD_CURB_MAT = new THREE.MeshStandardMaterial({ color: 0x8d8a85, roughness: 0.9 });
function rdCurve(r){ if (r.pts.length < 2) return null; return new THREE.CatmullRomCurve3(r.pts.map(p => V3(p[0], p[1], p[2])), !!r.closed && r.pts.length > 2, "centripetal", 0.5); }
function rdSamples(r){
  const cv = rdCurve(r); if (!cv) return [];
  const len = cv.getLength(), n = Math.max(2, Math.ceil(len / 0.4)), out = [];
  for (let i = 0; i <= n; i++){ const u = i / n, p = cv.getPointAt(u), t = cv.getTangentAt(u); t.y = 0; if (t.lengthSq() < 1e-6) t.set(1, 0, 0); t.normalize(); out.push({ p, side: V3(-t.z, 0, t.x), d: u * len }); }
  return out;
}
function rdStrip(S, off0, off1, y0, mat, uScale, w){
  const pos = [], uv = [], idx = [];
  const prev = [null, null];
  S.forEach((s, i) => { [[off0, 0], [off1, 1]].forEach(([o, u], k) => { let q = s.p.clone().addScaledVector(s.side, o);
      // tight bend: the inner edge must not fold back over itself
      const pr = prev[k]; if (pr){ const tx = s.side.z, tz = -s.side.x; if ((q.x - pr.x) * tx + (q.z - pr.z) * tz < 0.01) q = pr.clone().setY(q.y); }
      prev[k] = q; pos.push(q.x, q.y + y0, q.z); uv.push(u, s.d / uScale); });
    if (i){ const a = (i - 1) * 2; if (off1 > off0) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; return m;
}
function rdSide(S, off0, off1, y, mat){
  // a raised slab (top + inner wall) for sidewalks / curbs
  const g = new THREE.Group(); g.add(rdStrip(S, off0, off1, y, mat, 2, 1));
  const pos = [], idx = []; const io = Math.abs(off0) < Math.abs(off1) ? off0 : off1;
  let pw = null; S.forEach((s, i) => { let q = s.p.clone().addScaledVector(s.side, io); if (pw && (q.x - pw.x) * s.side.z - (q.z - pw.z) * s.side.x < 0.01) q = pw.clone().setY(q.y); pw = q; pos.push(q.x, q.y + 0.03, q.z, q.x, q.y + y, q.z); if (i){ const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const wm = new THREE.Mesh(geo, RD_CURB_MAT.clone()); wm.material.side = THREE.DoubleSide; g.add(wm); return g;
}
function rdBuild(r){
  if (r.mesh){ RD.group.remove(r.mesh); r.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); }); r.mesh = null; }
  const S = rdSamples(r); if (S.length < 2) return;
  const g = new THREE.Group(), hw = r.w / 2;
  const mat = new THREE.MeshStandardMaterial({ map: rdTex(r.type), roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  g.add(rdStrip(S, -hw, hw, 0.035, mat, r.w * 2, r.w));
  if (r.walk){ g.add(rdSide(S, -hw, -hw - 1.6, 0.14, RD_WALK_MAT)); g.add(rdSide(S, hw, hw + 1.6, 0.14, RD_WALK_MAT)); }
  g.userData.road = r; RD.group.add(g); r.mesh = g;
}
const RD_HG = new THREE.SphereGeometry(0.22, 14, 10);
function rdHandles(){
  RD.handles.clear();
  const r = RD.cur; if (!r) return;
  r.pts.forEach((p, i) => { const m = new THREE.Mesh(RD_HG, new THREE.MeshBasicMaterial({ color: i === RD.sel ? 0xffa21a : i === 0 ? 0x2c8a57 : 0x2f63c9, depthTest: false }));
    m.renderOrder = 999; m.position.set(p[0], p[1] + 0.25, p[2]); m.userData.rdi = i; RD.handles.add(m); });
  if (r.pts.length >= 2){ const S = rdSamples(r); const geo = new THREE.BufferGeometry().setFromPoints(S.map(s => s.p.clone().setY(s.p.y + 0.25)));
    const ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffa21a, depthTest: false })); ln.renderOrder = 998; RD.handles.add(ln); }
}
function rdGroundHit(){
  const hits = ray.intersectObjects(scene.children, true);
  for (const h of hits){ let o = h.object, skip = false;
    for (let q = o; q; q = q.parent){ if (q === RD.handles || q === RD.group || !q.visible || q.userData.pick || q === camGizmos) { skip = true; break; } }
    if (skip || !o.isMesh) continue;
    const n = h.face ? h.face.normal.clone().transformDirection(o.matrixWorld) : V3(0, 1, 0); if (n.y < 0.5) continue;
    return h.point; }
  const p = V3(); return ray.ray.intersectPlane(groundPlane, p) ? p : null;
}
function rdSave(){ try { localStorage.setItem("chizma_roads_v1", JSON.stringify({ seq: RD.seq, roads: RD.roads.map(r => ({ id: r.id, place: r.place, pts: r.pts, w: r.w, type: r.type, walk: r.walk, closed: r.closed })) })); } catch (e){} }
function rdPlace(){ const b = document.querySelector('#placeRow [aria-pressed="true"], #placeRowReal [aria-pressed="true"], #placeRowWorld [aria-pressed="true"]'); return (b && b.dataset.p) || "oddiy"; }
let rdPlaceNow = null, rdPT = 0;
function rdTick(dt){ rdPT -= dt; if (rdPT > 0) return; rdPT = 0.4; const pl = rdPlace();
  RD.handles.visible = RD.edit && !recording;
  if (pl === rdPlaceNow) return; rdPlaceNow = pl; for (const r of RD.roads) if (r.mesh) r.mesh.visible = r.place === pl; if (RD.edit) rdStop(); rdList(); }
function rdLoad(){ try { const s = JSON.parse(localStorage.getItem("chizma_roads_v1") || "null"); if (!s) return; RD.seq = s.seq || 0; for (const r of s.roads){ RD.roads.push(r); rdBuild(r); } } catch (e){} }
function rdList(){
  const box = $("rdList"); box.innerHTML = "";
  RD.roads.filter(r => r.place === rdPlace()).forEach(r => { const row = document.createElement("div"); row.className = "row rdrow" + (r === RD.cur ? " on" : "");
    const len = (() => { const c = rdCurve(r); return c ? c.getLength() : 0; })();
    const t = document.createElement("span"); t.textContent = r.id + "-yo'l · " + RD_TYPES[r.type].name + " · " + len.toFixed(0) + " m · " + r.pts.length + " nuqta"; row.append(t);
    row.append(mkBtn("✏ Tahrir", r === RD.cur ? "on" : "", () => rdEdit(r)));
    row.append(mkBtn("🗑", "", () => { if (RD.cur === r) rdStop(); if (r.mesh) RD.group.remove(r.mesh); RD.roads.splice(RD.roads.indexOf(r), 1); rdSave(); rdList(); }));
    box.append(row); });
  $("rdWalkRoad").innerHTML = RD.roads.filter(r => r.place === rdPlace()).map(r => `<option value="${r.id}">${r.id}-yo'l</option>`).join("") || `<option value="">— yo'l yo'q —</option>`;
  $("rdWalkWho").innerHTML = chars.map(c => `<option value="${c.letter}">${c.isMonster ? c.d.name : c.letter}</option>`).join("");
}
function rdSyncUi(){ const r = RD.cur; $("rdNew").textContent = RD.edit ? "✔ Tugatish" : "➕ Yangi yo'l chizish"; $("rdNew").classList.toggle("on", RD.edit);
  if (r){ $("rdW").value = r.w; $("rdWv").textContent = r.w.toFixed(1) + " m"; $("rdType").value = r.type; $("rdWalk").checked = !!r.walk; $("rdClosed").checked = !!r.closed; } }
function rdEdit(r){ RD.cur = r; RD.edit = true; RD.sel = -1; if (typeof setView === "function" && viewMode !== "free") setView("free"); rdHandles(); rdSyncUi(); rdList();
  setMsg("rdMsg", "Tahrir: yerga bosing — nuqta qo'shiladi (oxiriga; tanlangan nuqta bo'lsa — undan keyin). Nuqtani sichqoncha bilan torting. Tanlangan nuqta: X/Delete — o'chirish. Enter — tugatish.", "ok"); }
function rdStop(){ RD.edit = false; RD.sel = -1; RD.drag = null; const r = RD.cur; RD.cur = null;
  if (r && r.pts.length < 2){ if (r.mesh) RD.group.remove(r.mesh); RD.roads.splice(RD.roads.indexOf(r), 1); }
  rdHandles(); rdSave(); rdSyncUi(); rdList(); controls.enabled = viewMode === "free" && !opMode; setMsg("rdMsg", RD.roads.length ? "Yo'l saqlandi. Personajni yo'l bo'ylab yurgizish uchun pastdagi tugmadan yoki ssenariyda «A 1-yo'l bo'ylab yursin» deb yozing." : "", "ok"); }
$("rdNew").onclick = () => { if (RD.edit){ rdStop(); return; }
  const r = { id: ++RD.seq, place: rdPlace(), pts: [], w: +$("rdW").value, type: $("rdType").value, walk: $("rdWalk").checked, closed: $("rdClosed").checked, mesh: null };
  RD.roads.push(r); rdEdit(r); setMsg("rdMsg", "Yerga ketma-ket bosing — yo'l nuqtalari. Egri chiziq silliq o'tadi. Nuqtalarni keyin sudrab ko'chirasiz. Enter yoki «Tugatish».", "ok"); };
$("rdW").oninput = () => { $("rdWv").textContent = (+$("rdW").value).toFixed(1) + " m"; if (RD.cur){ RD.cur.w = +$("rdW").value; rdBuild(RD.cur); rdSave(); } };
$("rdType").onchange = () => { if (RD.cur){ RD.cur.type = $("rdType").value; rdBuild(RD.cur); rdSave(); rdList(); } };
$("rdWalk").onchange = () => { if (RD.cur){ RD.cur.walk = $("rdWalk").checked; rdBuild(RD.cur); rdSave(); } };
$("rdClosed").onchange = () => { if (RD.cur){ RD.cur.closed = $("rdClosed").checked; rdBuild(RD.cur); rdHandles(); rdSave(); } };
$("rdType").innerHTML = Object.entries(RD_TYPES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("");
canvas.addEventListener("pointerdown", e => {
  if (!RD.edit || !RD.cur || recording || opMode || e.button !== 0 || e.altKey) return;
  setNdc(e);
  const hh = ray.intersectObjects(RD.handles.children.filter(m => m.isMesh), false)[0];
  e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
  if (hh){ RD.sel = hh.object.userData.rdi; RD.drag = { id: e.pointerId }; canvas.setPointerCapture(e.pointerId); rdHandles(); return; }
  const p = rdGroundHit(); if (!p) { controls.enabled = true; return; }
  const r = RD.cur, at = RD.sel >= 0 ? RD.sel + 1 : r.pts.length;
  r.pts.splice(at, 0, [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]); RD.sel = at;
  RD.drag = { id: e.pointerId }; canvas.setPointerCapture(e.pointerId);
  rdBuild(r); rdHandles(); rdList();
}, true);
canvas.addEventListener("pointermove", e => {
  if (!RD.drag || !RD.cur || RD.sel < 0) return; setNdc(e); const p = rdGroundHit(); if (!p) return;
  RD.cur.pts[RD.sel] = [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; rdBuild(RD.cur); rdHandles();
}, true);
const rdUp = () => { if (!RD.drag) return; RD.drag = null; rdSave(); rdList(); controls.enabled = false; setTimeout(() => { if (RD.edit) controls.enabled = viewMode === "free" && !opMode; }, 0); };
canvas.addEventListener("pointerup", rdUp, true); canvas.addEventListener("pointercancel", rdUp, true);
window.addEventListener("keydown", e => {
  if (!RD.edit || typing()) return;
  if (e.key === "Enter"){ e.preventDefault(); rdStop(); return; }
  if ((e.key === "x" || e.key === "X" || e.key === "Delete") && RD.sel >= 0 && RD.cur){ e.preventDefault(); e.stopImmediatePropagation(); RD.cur.pts.splice(RD.sel, 1); RD.sel = Math.min(RD.sel, RD.cur.pts.length - 1); rdBuild(RD.cur); rdHandles(); rdSave(); rdList(); }
  if (e.key === "Escape"){ RD.sel = -1; rdHandles(); }
}, true);
/* personaj yo'l bo'ylab yuradi */
function actRoadWalk(r, run, back){
  const S = rdSamples(r); if (S.length < 2) return null;
  const pts = (back ? S.slice().reverse() : S).map(s => s.p), dists = [0]; for (let i = 1; i < pts.length; i++) dists.push(dists[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const L = dists[dists.length - 1], sp = run ? 4.2 : 1.7;
  return { done: false, ph: 0, s: 0, tag: run ? "run" : "walk", dur: L / sp + 0.6,
    start(c){ c.sitting = null; c.yawTarget = null; },
    update(c, dt){
      if (this.s === 0){ // first walk to the start of the road
        const dx = pts[0].x - c.pos.x, dz = pts[0].z - c.pos.z, d = Math.hypot(dx, dz);
        if (d > 0.25){ const st = Math.min(d, sp * dt); c.pos.x += dx / d * st; c.pos.z += dz / d * st; c.root.rotation.y = Math.atan2(dx, dz); this.ph += dt * (run ? 11.5 : 6.8); return cyclePose(this.tag, this.ph, false); }
      }
      this.s = Math.min(L, this.s + sp * dt); let i = 1; while (i < dists.length - 1 && dists[i] < this.s) i++;
      const a = pts[i - 1], b = pts[i], u = (this.s - dists[i - 1]) / Math.max(1e-6, dists[i] - dists[i - 1]);
      c.pos.x = a.x + (b.x - a.x) * u; c.pos.z = a.z + (b.z - a.z) * u;
      let yaw = Math.atan2(b.x - a.x, b.z - a.z), dy = yaw - c.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.root.rotation.y += dy * Math.min(1, dt * 10);
      this.ph += dt * (run ? 11.5 : 6.8); if (this.s >= L) this.done = true;
      return cyclePose(this.tag, this.ph, false);
    } };
}
function rdWalk(c, id, run){
  const r = RD.roads.find(x => x.id === id); if (!r || !c) return 0;
  if (!c.onStage) putOnStage(c);
  const back = r.pts.length && c.pos.distanceTo(V3(r.pts[r.pts.length - 1][0], c.pos.y, r.pts[r.pts.length - 1][2])) < c.pos.distanceTo(V3(r.pts[0][0], c.pos.y, r.pts[0][2]));
  const a = actRoadWalk(r, run, back); if (!a) return 0;
  c.queue.length = 0; c.action = a; a.start(c);
  const p0 = back ? r.pts[r.pts.length - 1] : r.pts[0];
  return a.dur + Math.hypot(p0[0] - c.pos.x, p0[2] - c.pos.z) / (run ? 4.2 : 1.7);
}
$("rdGo").onclick = () => { const c = chars.find(x => x.letter === $("rdWalkWho").value), id = +$("rdWalkRoad").value;
  if (!id){ setMsg("rdMsg", "Avval yo'l chizing.", "err"); return; } if (RD.edit) rdStop(); rdWalk(c, id, $("rdRun").checked); };

/* ================= 🎬 Harakatni yozib olish va takrorlash (BeamNG replay kabi) ================= */
const RP = { takes: [], seq: 0, rec: null, play: [], hz: 30 };
function rpSnap(c){
  const f = [+c.root.position.x.toFixed(3), +c.root.position.y.toFixed(3), +c.root.position.z.toFixed(3), +c.root.rotation.x.toFixed(4), +c.root.rotation.y.toFixed(4), +(c.cur.y || 0).toFixed(4), +(c.cur.rx || 0).toFixed(2)];
  for (const n of J){ const v = c.cur[n] || [0, 0, 0]; f.push(+v[0].toFixed(1), +v[1].toFixed(1), +v[2].toFixed(1)); }
  return f;
}
const RP_ACT = { done: false, exact: true, isReplay: true, tag: "", update(c){ return c.cur; } };
function rpApply(c, a, b, u){
  const L = (i) => a[i] + (b[i] - a[i]) * u;
  let dy = b[4] - a[4]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  const pose = Object.assign({}, c.cur); pose.y = L(5); pose.rx = L(6);
  J.forEach((n, k) => { const o = 7 + k * 3; pose[n] = [L(o), L(o + 1), L(o + 2)]; });
  // speed-dependent tag lets skins/sounds know the character is walking
  const sp = Math.hypot(b[0] - a[0], b[2] - a[2]) * RP.hz; RP_ACT.tag = sp > 3 ? "run" : sp > 0.4 ? "walk" : "";
  c.cur = pose; c.applyJoints();
  c.root.position.set(L(0), L(1), L(2)); c.root.rotation.x = L(3); c.root.rotation.y = a[4] + dy * u;
  c.gy = L(1) - (-pose.rx / 90) * 0.13; c.jumpY = 0; c.vy = 0; c.knock.set(0, 0, 0); c.yawTarget = null; c.queue.length = 0;
  c.action = Object.assign({}, RP_ACT);
}
function rpTick(dt){
  rdTick(dt);
  // playback first (so that recordings layered on top see the replayed characters move)
  for (let i = RP.play.length - 1; i >= 0; i--){ const P = RP.play[i]; P.t += dt * P.speed;
    if (P.t >= P.take.dur){ if (P.loop) P.t %= P.take.dur; else { for (const tr of P.take.tracks){ const c = P.map[tr.who]; if (c && c.action && c.action.isReplay) c.action = null; } RP.play.splice(i, 1); rpUi(); continue; } }
    const fi = P.t * RP.hz, k = Math.floor(fi), u = fi - k;
    for (const tr of P.take.tracks){ const c = P.map[tr.who]; if (!c || !c.onStage) continue; const F = tr.f; if (!F.length) continue;
      const a = F[Math.min(k, F.length - 1)], b = F[Math.min(k + 1, F.length - 1)]; rpApply(c, a, b, u); } }
  if (RP.rec){ const R = RP.rec; R.acc += dt; R.t += dt;
    while (R.acc >= 1 / RP.hz){ R.acc -= 1 / RP.hz;
      for (const c of cast){ if (RP.play.some(P => Object.values(P.map).includes(c))) continue;
        let tr = R.tracks.find(x => x.who === c.letter); const sn = rpSnap(c); if (!tr){ tr = { who: c.letter, f: [] }; R.tracks.push(tr); while (tr.f.length < R.frames) tr.f.push(sn); }
        tr.f.push(sn); }
      R.frames++; }
    $("rpRec").textContent = "■ To'xtatish (" + R.t.toFixed(1) + " s)"; }
  if (RP.play.length && $("rpScrub") && !RP.scrubbing){ const P = RP.play[0]; $("rpScrub").value = (P.t / P.take.dur).toFixed(3); $("rpTime").textContent = P.t.toFixed(1) + " / " + P.take.dur.toFixed(1) + " s"; }
}
function rpStartRec(){
  if (!cast.length){ setMsg("rpMsg", "Sahnada personaj yo'q. Avval personaj qo'shing.", "err"); return; }
  const layer = $("rpLayer").checked ? RP.takes.filter(t => t.layer) : [];
  RP.play.length = 0; for (const t of layer) rpPlay(t.id, true);
  RP.rec = { t: 0, acc: 0, frames: 0, tracks: [] };
  setMsg("rpMsg", "⏺ Yozilmoqda! Personajni 1/2/3-shaxs rejimida klaviatura bilan boshqaring (WASD, Shift, Space, J, K...). Ssenariy yoki jang ham yoziladi." + (layer.length ? " Belgilangan yozuvlar bir vaqtda ijro etilmoqda — ularning ustiga yangisini yozyapsiz." : ""), "ok");
  if (viewMode === "free" && cast.length){ setView("3"); }
  rpUi();
}
function rpStopRec(){
  const R = RP.rec; RP.rec = null; if (!R) return;
  R.tracks = R.tracks.filter(tr => tr.f.length > 2 && tr.f.some(f => Math.abs(f[0] - tr.f[0][0]) + Math.abs(f[2] - tr.f[0][2]) + Math.abs(f[4] - tr.f[0][4]) > 0.05 || f.slice(7).some((v, i) => Math.abs(v - tr.f[0][7 + i]) > 8)));
  if (!R.tracks.length || R.t < 0.3){ setMsg("rpMsg", "Hech kim harakat qilmadi — yozuv saqlanmadi.", "err"); RP.play.length = 0; rpUi(); return; }
  const take = { id: ++RP.seq, name: "Yozuv " + (RP.seq), dur: R.frames / RP.hz, tracks: R.tracks, layer: true };
  RP.takes.push(take); RP.play.length = 0; rpSave(); rpUi();
  setMsg("rpMsg", take.name + " saqlandi: " + take.dur.toFixed(1) + " s, " + take.tracks.map(t => t.who).join(", ") + ". ▶ bilan takrorlang yoki ssenariyda «yozuv " + take.id + "» deb yozing.", "ok");
}
function rpPlay(id, quiet, opts){
  const take = RP.takes.find(t => t.id === id); if (!take) return 0;
  const map = {}; for (const tr of take.tracks){ const w = (take.remap && take.remap[tr.who]) || tr.who; const c = chars.find(x => x.letter === w); if (!c) continue;
    if (!c.onStage) putOnStage(c); if (c.inCar && typeof ejectFromCar === "function") ejectFromCar(c); map[tr.who] = c; }
  RP.play = RP.play.filter(P => P.take !== take);
  RP.play.push({ take, t: 0, speed: +($("rpSpeed").value || 1), loop: !quiet && $("rpLoop").checked && !(opts && opts.script), map });
  if (!quiet) rpUi();
  return take.dur / +($("rpSpeed").value || 1);
}
function rpStopAll(){ for (const P of RP.play) for (const k in P.map){ const c = P.map[k]; if (c.action && c.action.isReplay) c.action = null; } RP.play.length = 0; rpUi(); }
function rpSave(){ try { localStorage.setItem("chizma_takes_v1", JSON.stringify({ seq: RP.seq, takes: RP.takes })); }
  catch (e){ setMsg("rpMsg", "Brauzer xotirasi to'ldi — eng eski yozuvlarni o'chiring yoki ⬇ bilan faylga saqlang.", "err"); } }
function rpLoad(){ try { const s = JSON.parse(localStorage.getItem("chizma_takes_v1") || "null"); if (s){ RP.seq = s.seq || 0; RP.takes.push(...s.takes); } } catch (e){} }
function rpUi(){
  const box = $("rpList"); if (!box) return; box.innerHTML = "";
  $("rpRec").textContent = RP.rec ? "■ To'xtatish" : "⏺ Yozishni boshlash"; $("rpRec").classList.toggle("on", !!RP.rec);
  $("rpPlayBar").hidden = !RP.play.length || !!RP.rec;
  for (const t of RP.takes){
    const row = document.createElement("div"); row.className = "rprow" + (RP.play.some(P => P.take === t) ? " on" : "");
    const top = document.createElement("div"); top.className = "row";
    const nm = document.createElement("input"); nm.value = t.name; nm.className = "rpname"; nm.onchange = () => { t.name = nm.value; rpSave(); };
    top.append(nm, document.createTextNode(" " + t.dur.toFixed(1) + " s "));
    top.append(mkBtn("▶", "primary", () => { rpPlay(t.id); }));
    const lb = document.createElement("label"); lb.className = "trk"; lb.title = "Yangi yozuv paytida bu ham ijro etilsin"; const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!t.layer; cb.onchange = () => { t.layer = cb.checked; rpSave(); }; lb.append(cb, " ustiga");
    top.append(lb);
    top.append(mkBtn("⬇", "", () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(t)], { type: "application/json" })); a.download = "harakat_" + t.id + ".json"; a.click(); }));
    top.append(mkBtn("🗑", "", () => { RP.play = RP.play.filter(P => P.take !== t); RP.takes.splice(RP.takes.indexOf(t), 1); rpSave(); rpUi(); }));
    row.append(top);
    const who = document.createElement("div"); who.className = "row rpwho";
    for (const tr of t.tracks){ const s = document.createElement("select"); s.title = tr.who + " harakatini kim takrorlasin";
      s.innerHTML = chars.map(c => `<option value="${c.letter}"${((t.remap && t.remap[tr.who]) || tr.who) === c.letter ? " selected" : ""}>${c.isMonster ? c.d.name : c.letter}</option>`).join("");
      s.onchange = () => { t.remap = t.remap || {}; t.remap[tr.who] = s.value; rpSave(); };
      const l = document.createElement("label"); l.append(tr.who + " → ", s); who.append(l); }
    row.append(who); box.append(row);
  }
  if (!RP.takes.length) box.innerHTML = '<div class="help">Hali yozuv yo\'q.</div>';
}
$("rpRec").onclick = () => { if (RP.rec) rpStopRec(); else rpStartRec(); };
$("rpStop").onclick = rpStopAll;
$("rpScrub").addEventListener("pointerdown", () => RP.scrubbing = true);
$("rpScrub").addEventListener("pointerup", () => RP.scrubbing = false);
$("rpScrub").oninput = () => { for (const P of RP.play) P.t = +$("rpScrub").value * P.take.dur; if (RP.play[0]) $("rpTime").textContent = RP.play[0].t.toFixed(1) + " / " + RP.play[0].take.dur.toFixed(1) + " s"; };
$("rpSpeed").onchange = () => { for (const P of RP.play) P.speed = +$("rpSpeed").value; };
$("rpLoop").onchange = () => { for (const P of RP.play) P.loop = $("rpLoop").checked; };
$("rpImport").onchange = async e => { for (const f of e.target.files){ try { const t = JSON.parse(await f.text()); if (!t.tracks) throw 0; t.id = ++RP.seq; RP.takes.push(t); } catch (er){ setMsg("rpMsg", f.name + " — harakat fayli emas.", "err"); } } e.target.value = ""; rpSave(); rpUi(); };
rdLoad(); rpLoad(); rpUi(); setTimeout(rdList, 0);
