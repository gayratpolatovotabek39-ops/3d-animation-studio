/* ================= 🏔 Yer shakli: tepalik va chuqurlik yasash (har joyga alohida) ================= */
const TR_N = 321, TR_SZ = 160, TR_STEP = TR_SZ / (TR_N - 1); // 0.5 m grid over the 160×160 m ground
const TER = { maps: {}, cur: null, place: null, mode: "up", r: 3, k: 1, down: false, hit: null, field: null, plane0: null, ring: null, dirty: false };
// the ground mesh gets enough vertices to bend
(function(){ const g = new THREE.PlaneGeometry(TR_SZ, TR_SZ, TR_N - 1, TR_N - 1); GROUND.geometry.dispose(); GROUND.geometry = g;
  g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(TR_N * TR_N * 3).fill(1), 3)); })();
const terIdx = (i, j) => j * TR_N + i; // i along x (west→east), j along z (north→south) — same order as the plane's vertices
function terH(x, z){
  const H = TER.cur; if (!H) return 0;
  const fx = (x + TR_SZ / 2) / TR_STEP, fz = (z + TR_SZ / 2) / TR_STEP; if (fx < 0 || fz < 0 || fx > TR_N - 1 || fz > TR_N - 1) return 0;
  const i = Math.min(TR_N - 2, Math.floor(fx)), j = Math.min(TR_N - 2, Math.floor(fz)), u = fx - i, v = fz - j;
  return (H[terIdx(i, j)] * (1 - u) + H[terIdx(i + 1, j)] * u) * (1 - v) + (H[terIdx(i, j + 1)] * (1 - u) + H[terIdx(i + 1, j + 1)] * u) * v;
}
function terMesh(){
  const g = GROUND.geometry, p = g.attributes.position, c = g.attributes.color, H = TER.cur;
  // PlaneGeometry row 0 is +y (north after the -90° turn → z = -30): vertex k = row*N + col, x = col, z = row
  for (let k = 0; k < TR_N * TR_N; k++){ const h = H ? H[k] : 0; p.setZ(k, h);
    const d = h < 0 ? Math.max(0.55, 1 + h * 0.08) : 1 - Math.min(0.12, h * 0.015); c.setXYZ(k, h < 0 ? d * 0.98 : d, d * (h < 0 ? 0.93 : 1), d * (h < 0 ? 0.86 : 1)); }
  p.needsUpdate = true; c.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
  const m = GROUND.material; if (m && !m.vertexColors && H){ m.vertexColors = true; m.needsUpdate = true; }
}
// physics: a heightfield replaces the flat floor while the place has any bumps
function terPhys(settle){
  if (!PH) return;
  if (!TER.plane0) TER.plane0 = PH.w.bodies.find(b => b.mass === 0 && b.shapes[0] instanceof CANNON.Plane && Math.abs(b.quaternion.x) > 0.5) || null;
  if (TER.field){ PH.w.removeBody(TER.field); TER.field = null; }
  const H = TER.cur, flat = !H || !H.some(v => Math.abs(v) > 1e-3);
  if (TER.plane0) TER.plane0.position.y = flat ? 0 : -60;
  if (flat){ if (settle) terSettle(); return; }
  const data = []; for (let i = 0; i < TR_N; i++){ const col = []; for (let j = TR_N - 1; j >= 0; j--) col.push(H[terIdx(i, j)]); data.push(col); }
  const hf = new CANNON.Heightfield(data, { elementSize: TR_STEP }), b = new CANNON.Body({ mass: 0, material: PH.mGround });
  b.addShape(hf); b.quaternion.setFromEuler(-Math.PI / 2, 0, 0); b.position.set(-TR_SZ / 2, 0, TR_SZ / 2); PH.w.addBody(b); TER.field = b;
  if (settle) terSettle();
}
// resting things sit on the new surface (a buried ball pops out on top, one over a pit drops in)
function terSettle(){
  // only things that were standing on the ground before the edit (not ones stacked on a table)
  const P = TER.prev, ph = (x, z) => { if (!P) return 0; const c = TER.cur; TER.cur = P; const v = terH(x, z); TER.cur = c; return v; };
  for (const th of things){ if (th.state === "held" || th.state === "broken") continue; const x = th.mesh.position.x, z = th.mesh.position.z, h = terH(x, z), b = th.body;
    if (Math.abs(th.mesh.position.y - ph(x, z)) > 0.15) continue;
    if (th.isStatic || !b){ th.mesh.position.y = h; if (b){ b.position.y += h - (b._terH || 0); b._terH = h; } continue; }
    if (b.type === KIN) continue; b.position.y = h + (th.ph || 0.5) / 2 + 0.03; b.velocity.set(0, 0, 0); b.wakeUp(); th.mesh.position.y = h; }
}
function terKey(pl){ return "chizma_terrain_" + pl; }
function terLoad(pl){
  if (TER.maps[pl] !== undefined) return TER.maps[pl];
  let H = null; try { const s = localStorage.getItem(terKey(pl)); if (s){ const b = atob(s), n0 = Math.round(Math.sqrt(b.length / 2)), a = new Int16Array(n0 * n0); const u8 = new Uint8Array(a.buffer); for (let i = 0; i < u8.length; i++) u8[i] = b.charCodeAt(i); H = new Float32Array(TR_N * TR_N);
      // eski (kichik maydon) yer shakli yangi katta maydonning o'rtasiga joylanadi
      const o = Math.round((TR_N - n0) / 2); if (o >= 0) for (let j = 0; j < n0; j++) for (let i = 0; i < n0; i++) H[terIdx(i + o, j + o)] = a[j * n0 + i] / 100; } } catch (e){}
  return (TER.maps[pl] = H);
}
function terSave(){
  const pl = TER.place, H = TER.cur; if (!pl) return;
  try { if (!H || !H.some(v => Math.abs(v) > 1e-3)){ localStorage.removeItem(terKey(pl)); return; }
    const a = new Int16Array(H.length); for (let i = 0; i < H.length; i++) a[i] = Math.round(H[i] * 100); const u8 = new Uint8Array(a.buffer); let s = ""; for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096)); localStorage.setItem(terKey(pl), btoa(s)); } catch (e){}
}
function terUse(pl){ TER.place = pl; TER.cur = terLoad(pl); terMesh(); terPhys(); }
// brush
function terBrush(x, z, dt){
  if (!TER.cur) TER.cur = TER.maps[TER.place] = new Float32Array(TR_N * TR_N);
  const H = TER.cur, R = TER.r, rate = TER.k * 2.2 * dt, i0 = Math.max(0, Math.floor((x - R + TR_SZ / 2) / TR_STEP)), i1 = Math.min(TR_N - 1, Math.ceil((x + R + TR_SZ / 2) / TR_STEP)),
    j0 = Math.max(0, Math.floor((z - R + TR_SZ / 2) / TR_STEP)), j1 = Math.min(TR_N - 1, Math.ceil((z + R + TR_SZ / 2) / TR_STEP));
  const tgt = TER.flatH != null ? TER.flatH : 0;
  let avg = 0, n = 0; if (TER.mode === "smooth") for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++){ avg += H[terIdx(i, j)]; n++; } avg /= Math.max(1, n);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++){
    const vx = -TR_SZ / 2 + i * TR_STEP, vz = -TR_SZ / 2 + j * TR_STEP, d = Math.hypot(vx - x, vz - z); if (d > R) continue;
    const f = 0.5 + 0.5 * Math.cos(Math.PI * d / R), k = terIdx(i, j);
    if (TER.mode === "up") H[k] += rate * f; else if (TER.mode === "down") H[k] -= rate * f;
    else if (TER.mode === "smooth") H[k] += (avg - H[k]) * Math.min(1, rate * f * 1.5);
    else if (TER.mode === "flat") H[k] += (tgt - H[k]) * Math.min(1, rate * f * 2);
    H[k] = Math.max(-6, Math.min(10, H[k])); }
  // the outermost ring stays at 0 so the ground meets the horizon cleanly
  for (let q = 0; q < TR_N; q++){ H[terIdx(q, 0)] = H[terIdx(q, TR_N - 1)] = H[terIdx(0, q)] = H[terIdx(TR_N - 1, q)] = 0; }
  terMesh(); TER.dirty = true;
}
function terHit(e){ setNdc(e); const h = ray.intersectObject(GROUND, false)[0]; return h ? h.point : null; }
function terRing(){
  if (!TER.ring){ const pts = []; for (let i = 0; i <= 64; i++){ const a = i / 64 * Math.PI * 2; pts.push(V3(Math.cos(a), 0, Math.sin(a))); }
    TER.ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffa21a, depthTest: false })); TER.ring.renderOrder = 999; scene.add(TER.ring); }
  return TER.ring;
}
function terRingAt(p){ const r = terRing(); if (!p || !TER.on){ r.visible = false; return; } r.visible = !recording;
  const pa = r.geometry.attributes.position; for (let i = 0; i <= 64; i++){ const a = i / 64 * Math.PI * 2, x = p.x + Math.cos(a) * TER.r, z = p.z + Math.sin(a) * TER.r; pa.setXYZ(i, x, terH(x, z) + 0.06, z); } pa.needsUpdate = true; }
// characters (and anything using supportAt) stand on the shaped ground
{ const base = supportAt; supportAt = function(x, z, r, maxTop, who){ const b = base(x, z, r, maxTop, who); if (!TER.cur) return b; const h = terH(x, z); return b > 1e-4 ? Math.max(b, h) : h; }; }
{ const base = simStep; simStep = function(dt){ base(dt); if (TER.on && TER.down && TER.hit) terBrush(TER.hit.x, TER.hit.z, dt); }; }
// UI
function terUi(){ $("terOn").textContent = TER.on ? "✔ Tugatish" : "🏔 Yer shaklini o'zgartirish"; $("terOn").classList.toggle("on", !!TER.on); $("terTools").hidden = !TER.on;
  $("terMode").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === TER.mode ? "true" : "false"));
  $("terRv").textContent = TER.r.toFixed(1) + " m"; $("terKv").textContent = TER.k.toFixed(1) + "×"; }
$("terOn").onclick = () => {
  if (!TER.on && !GROUND.visible){ setMsg("terMsg", "Bu joyda o'zgartiriladigan tekis yer yo'q (masalan, kubik olam yoki kosmos). Oddiy joylardan birini tanlang.", "err"); return; }
  TER.on = !TER.on; if (TER.on){ if (typeof setView === "function" && viewMode !== "free") setView("free"); if (RD.edit) rdStop(); if (PL.edit) plStop(); if (TR.edit) trStop(); if (KN.mode === "build") knStopBuild(); }
  else { terRingAt(null); if (TER.dirty){ terPhys(true); terSave(); TER.dirty = false; } }
  terUi(); setMsg("terMsg", TER.on ? "Sichqoncha chap tugmasini bosib turib yer ustida yuring: tanlangan cho'tka bilan yer o'zgaradi. Alt + chap tugma — kamerani aylantirish." : "Saqlandi. Personajlar va narsalar yangi yer shakli bo'ylab yuradi.", "ok"); };
$("terMode").onclick = e => { const b = e.target.closest("button"); if (!b) return; TER.mode = b.dataset.m; TER.flatH = null; terUi(); };
$("terR").oninput = () => { TER.r = +$("terR").value; terUi(); };
$("terK").oninput = () => { TER.k = +$("terK").value; terUi(); };
$("terReset").onclick = () => { TER.prev = TER.cur ? TER.cur.slice() : null; TER.cur = TER.maps[TER.place] = null; terMesh(); terPhys(true); terSave(); setMsg("terMsg", "Bu joyning yeri yana tekis.", "ok"); };
canvas.addEventListener("pointerdown", e => {
  if (!TER.on || e.button !== 0 || e.altKey || recording || opMode || (typeof QSEL !== "undefined" && QSEL.down)) return;
  const p = terHit(e); if (!p) return; e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
  TER.prev = TER.cur ? TER.cur.slice() : null; TER.down = true; TER.hit = p; if (TER.mode === "flat") TER.flatH = terH(p.x, p.z); canvas.setPointerCapture(e.pointerId);
}, true);
canvas.addEventListener("pointermove", e => { if (!TER.on) return; const p = terHit(e); if (TER.down && p) TER.hit = p; terRingAt(p); }, true);
const terUp = () => { if (!TER.down) return; TER.down = false; TER.hit = null; terPhys(true); terSave(); TER.dirty = false; setTimeout(() => { controls.enabled = viewMode === "free" && !opMode; }, 0); };
canvas.addEventListener("pointerup", terUp, true); canvas.addEventListener("pointercancel", terUp, true);
// each place keeps its own landscape
setInterval(() => { const pl = rdPlace(); if (pl !== TER.place){ if (TER.on){ TER.on = false; terRingAt(null); terUi(); } terUse(pl); } }, 300);
terUse(rdPlace()); terUi();
