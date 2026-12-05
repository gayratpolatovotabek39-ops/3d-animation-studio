/* ================= ⚠ Tuzoqlar: arralar, tikanlar, zanjirli to'qmoq / xoda / bolta (o'zimizning 3D dizayn) ================= */
// NB: "var" so the builders also work when the constructor draws a saved machine before this file has run
var TRP_M = null, TRP_HZCD = new Map();
function trpEnv(){
  // a small studio-like reflection so the steel reads as polished metal even without a sky
  if (trpEnv.t) return trpEnv.t;
  const es = new THREE.Scene(), geo = new THREE.SphereGeometry(10, 32, 16), col = [], p = geo.attributes.position;
  for (let i = 0; i < p.count; i++){ const y = p.getY(i) / 10, c = new THREE.Color().setHSL(0.58, 0.15, y > 0 ? 0.55 + y * 0.4 : 0.18 + (y + 1) * 0.2); col.push(c.r, c.g, c.b); }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  es.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const box = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 2), new THREE.MeshBasicMaterial({ color: 0xffffff })); box.position.set(0, 8, 3); es.add(box);
  const pm = new THREE.PMREMGenerator(renderer); trpEnv.t = pm.fromScene(es, 0.02).texture; pm.dispose(); return trpEnv.t;
}
function trpNoiseTex(base, amp, streak, w, h){
  const cv = document.createElement("canvas"); cv.width = w || 256; cv.height = h || 256; const g = cv.getContext("2d"), im = g.createImageData(cv.width, cv.height), d = im.data;
  for (let y = 0; y < cv.height; y++){ let row = (Math.random() - 0.5) * amp * 0.6;
    for (let x = 0; x < cv.width; x++){ const i = (y * cv.width + x) * 4; row = streak ? row * 0.97 + (Math.random() - 0.5) * amp * 0.25 : 0; const v = Math.max(0, Math.min(255, base + row + (Math.random() - 0.5) * amp)); d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function trpWoodTex(){
  // procedural wood grain: long streaks along the fibre (v), darker growth lines, a few knots
  const W = 256, H = 512, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d");
  g.fillStyle = "#8a5d36"; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 140; i++){ const x = Math.random() * W, w = 0.6 + Math.random() * 2.6, l = 0.25 + Math.random() * 0.45;
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? "60,34,16" : "170,120,74"},${0.12 + Math.random() * 0.3})`; g.lineWidth = w; g.beginPath(); let xx = x; g.moveTo(xx, 0);
    for (let y = 0; y <= H; y += 16){ xx += (Math.random() - 0.5) * 1.6; g.lineTo(xx, y); } g.globalAlpha = l * 2; g.stroke(); g.globalAlpha = 1; }
  for (let k = 0; k < 3; k++){ const x = 20 + Math.random() * (W - 40), y = 40 + Math.random() * (H - 80);
    for (let r = 14; r > 1; r -= 3){ g.strokeStyle = `rgba(55,30,14,${0.25 + (14 - r) * 0.04})`; g.lineWidth = 1.6; g.beginPath(); g.ellipse(x, y, r * 0.6, r * 1.6, 0, 0, Math.PI * 2); g.stroke(); } }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t;
}
function trpMats(){
  if (TRP_M) return TRP_M;
  const env = trpEnv(), brushed = trpNoiseTex(110, 70, true), rough = trpNoiseTex(150, 90, false);
  const wmap = trpWoodTex();
  TRP_M = {
    steel: new THREE.MeshStandardMaterial({ color: 0xd4d8de, metalness: 0.95, roughness: 0.28, roughnessMap: brushed, envMap: env, envMapIntensity: 1.1 }),
    edge: new THREE.MeshStandardMaterial({ color: 0xf2f4f7, metalness: 1, roughness: 0.12, envMap: env, envMapIntensity: 1.4 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x5d6168, metalness: 0.85, roughness: 0.5, roughnessMap: rough, envMap: env, envMapIntensity: 0.8 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.7, roughness: 0.55, envMap: env, envMapIntensity: 0.6 }),
    wood: new THREE.MeshStandardMaterial({ color: 0xb98a5e, map: wmap, roughness: 0.85, metalness: 0 }),
    woodEnd: new THREE.MeshStandardMaterial({ color: 0x8f6338, roughness: 0.9 }),
    warn: new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.6 })
  };
  return TRP_M;
}
function trpMesh(g, m, cast){ const o = new THREE.Mesh(g, m); o.castShadow = cast !== false; o.receiveShadow = true; return o; }
/* ---- parts ---- */
function trpSaw(R, teeth, style){
  // a circular blade with hooked teeth, a centre hub and a hex nut; spins around its local Z axis
  const M = trpMats(), sh = new THREE.Shape(), n = teeth || 16, st = Math.PI * 2 / n, r0 = R * (style === "star" ? 0.72 : 0.84);
  for (let i = 0; i < n; i++){ const a = i * st, tip = a + st * (style === "star" ? 0.5 : 0.18);
    const p0 = [Math.cos(a) * r0, Math.sin(a) * r0], pt = [Math.cos(tip) * R, Math.sin(tip) * R], p1 = [Math.cos(a + st) * r0, Math.sin(a + st) * r0];
    if (i === 0) sh.moveTo(p0[0], p0[1]);
    if (style === "star") sh.lineTo(pt[0], pt[1]); else { const c = a + st * 0.05; sh.quadraticCurveTo(Math.cos(c) * R * 0.98, Math.sin(c) * R * 0.98, pt[0], pt[1]); }
    const back = a + st * 0.75; sh.quadraticCurveTo(Math.cos(back) * (r0 + (R - r0) * 0.25), Math.sin(back) * (r0 + (R - r0) * 0.25), p1[0], p1[1]); }
  const hole = new THREE.Path(); hole.absarc(0, 0, R * 0.09, 0, Math.PI * 2, true); sh.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 2, curveSegments: 3 }); geo.translate(0, 0, -0.011);
  const g = new THREE.Group(); g.add(trpMesh(geo, M.steel));
  // ground ring on both faces (a darker band, like a real blade)
  const ring = new THREE.RingGeometry(R * 0.3, R * 0.62, 48); [0.0185, -0.0185].forEach((z, k) => { const m = trpMesh(ring, M.iron, false); m.position.z = z; if (k) m.rotation.y = Math.PI; g.add(m); });
  for (let k = 0; k < 6; k++){ const sl = trpMesh(new THREE.BoxGeometry(R * 0.2, 0.012, 0.046), M.dark, false); const a = k * Math.PI / 3; sl.position.set(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, 0); sl.rotation.z = a; g.add(sl); }
  const hub = trpMesh(new THREE.CylinderGeometry(R * 0.22, R * 0.22, 0.07, 28), M.iron); hub.rotation.x = Math.PI / 2; g.add(hub);
  const nut = trpMesh(new THREE.CylinderGeometry(R * 0.11, R * 0.11, 0.11, 6), M.dark); nut.rotation.x = Math.PI / 2; g.add(nut);
  return g;
}
function trpSpike(r, h, m){ const g = trpMesh(new THREE.ConeGeometry(r, h, 10, 1), m || trpMats().steel); g.position.y = h / 2; return g; }
function trpChain(len, thick){
  // alternating links (instanced): runs from y=0 down to y=-len
  const M = trpMats(), s = thick || 1, pitch = 0.105 * s, n = Math.max(2, Math.round(len / pitch));
  const geo = new THREE.TorusGeometry(0.042 * s, 0.013 * s, 8, 16); geo.scale(1, 1.55, 1);
  const im = new THREE.InstancedMesh(geo, M.iron, n), o = new THREE.Object3D();
  for (let i = 0; i < n; i++){ o.position.set(0, -i * pitch - pitch / 2, 0); o.rotation.set(0, i % 2 ? Math.PI / 2 : 0, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }
  im.castShadow = true; return im;
}
function trpLog(r, len, axis){ const M = trpMats(); const geo = new THREE.CylinderGeometry(r, r * 1.04, len, 20, 1); const m = new THREE.Mesh(geo, [M.wood, M.woodEnd, M.woodEnd]); m.castShadow = m.receiveShadow = true; if (axis === "x") m.rotation.z = Math.PI / 2; return m; }
function trpBand(r, w){ const m = trpMesh(new THREE.CylinderGeometry(r, r, w, 24, 1, true), trpMats().iron); m.material.side = THREE.DoubleSide; return m; }
function trpRivets(r, y, n, g){ const M = trpMats(), geo = new THREE.SphereGeometry(0.022, 8, 6); for (let i = 0; i < n; i++){ const a = i / n * Math.PI * 2, m = trpMesh(geo, M.steel, false); m.position.set(Math.cos(a) * r, y, Math.sin(a) * r); g.add(m); } }
function trpHz(g, r, x, y, z){ const o = new THREE.Object3D(); o.position.set(x || 0, y || 0, z || 0); o.userData.hz = r; g.add(o); return o; }
function trpFrame(H, W){
  // two posts + a crossbar the hanging traps swing from; a warning stripe on the posts
  const M = trpMats(), g = new THREE.Group();
  for (const x of [-W / 2, W / 2]){ const p = trpMesh(new THREE.BoxGeometry(0.24, H, 0.24), M.wood); p.position.set(x, H / 2, 0); g.add(p);
    const foot = trpMesh(new THREE.BoxGeometry(0.5, 0.08, 0.7), M.iron); foot.position.set(x, 0.04, 0); g.add(foot);
    const strut = trpMesh(new THREE.BoxGeometry(0.12, 1.2, 0.12), M.wood); strut.position.set(x + (x < 0 ? 0.35 : -0.35), H - 0.5, 0); strut.rotation.z = x < 0 ? -0.7 : 0.7; g.add(strut);
    const stripe = trpMesh(new THREE.BoxGeometry(0.25, 0.3, 0.25), M.warn, false); stripe.position.set(x, 0.6, 0); g.add(stripe); }
  const bar = trpMesh(new THREE.BoxGeometry(W + 0.5, 0.26, 0.28), M.wood); bar.position.y = H + 0.05; g.add(bar);
  return g;
}
/* ---- trap types ---- */
const TRP_T = {
  arra_yer:  { name: "Yer arrasi", icon: "🪚", help: "yerdagi ariqchada aylanib, oldinga-orqaga yuradi" },
  arra_ustun:{ name: "Arrali ustun", icon: "🪵", help: "yog'och ustunda uchta aylanuvchi arra" },
  tikan:     { name: "Tikan tuzog'i", icon: "📌", help: "tikanlar vaqti-vaqti bilan yerdan otilib chiqadi" },
  toqmoq:    { name: "Tikanli to'qmoq", icon: "🛢", help: "zanjirda tebranadigan temir halqali tikanli g'o'la" },
  xoda:      { name: "Tikanli xoda", icon: "🪓", help: "ikki zanjirda tebranadigan, uchlari nayzali xoda" },
  bolta:     { name: "Mayatnik bolta", icon: "🌗", help: "katta yarim oy tig'li tebranuvchi bolta" },
  osma_arra: { name: "Osma arra", icon: "⚙", help: "zanjirda tebranib aylanadigan katta arra" }
};
Object.assign(TRP_T, trp2Types());
function trpBuild(t){
  const M = trpMats(), g = new THREE.Group(), A = { spin: [], swing: null, slide: null, pop: null };
  if (trp2Types()[t.type]) trp2Build(t, g, A);
  else if (t.type === "arra_yer"){
    const slot = trpMesh(new THREE.BoxGeometry(0.34, 0.08, 3.4), M.dark); slot.position.y = 0.04; g.add(slot);
    for (const x of [-0.2, 0.2]){ const rail = trpMesh(new THREE.BoxGeometry(0.06, 0.1, 3.5), M.warn); rail.position.set(x, 0.05, 0); g.add(rail); }
    const car = new THREE.Group(), s = trpSaw(0.55, 22); s.rotation.y = Math.PI / 2; s.position.y = 0.12; car.add(s); trpHz(car, 0.5, 0, 0.35, 0); g.add(car);
    A.spin.push({ o: s, axis: "z", w: 24 }); A.slide = { o: car, amp: 1.35, w: 1.1 };
  } else if (t.type === "arra_ustun"){
    const post = trpMesh(new THREE.BoxGeometry(0.24, 2.3, 0.3), M.wood); post.position.y = 1.15; g.add(post);
    const cap = trpMesh(new THREE.BoxGeometry(0.36, 0.06, 0.32), M.iron); cap.position.y = 2.32; g.add(cap);
    const base = trpMesh(new THREE.BoxGeometry(0.8, 0.08, 0.7), M.iron); base.position.y = 0.04; g.add(base);
    [0.62, 1.3, 1.98].forEach((y, i) => { const s = trpSaw(0.34, 14, i === 1 ? "star" : ""); s.position.set(0, y, 0); // blade runs through a slot in the post g.add(s); A.spin.push({ o: s, axis: "z", w: i % 2 ? -18 : 18 });
      const bolt = trpMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 6), M.dark); bolt.rotation.x = Math.PI / 2; bolt.position.set(0, y, 0); g.add(bolt); trpHz(g, 0.38, 0, y, 0); });
  } else if (t.type === "tikan"){
    const plate = trpMesh(new THREE.BoxGeometry(2, 0.06, 2), M.iron); plate.position.y = 0.03; g.add(plate);
    const edge = trpMesh(new THREE.BoxGeometry(2.1, 0.05, 2.1), M.warn, false); edge.position.y = 0.012; g.add(edge);
    const sp = new THREE.Group(); const geo = new THREE.ConeGeometry(0.06, 0.5, 8);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++){ const m = trpMesh(geo, M.steel); m.position.set(-0.78 + i * 0.312, 0.25, -0.78 + j * 0.312); m.scale.y = 0.8 + ((i * 7 + j * 3) % 5) * 0.08; sp.add(m); }
    g.add(sp); [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0, 0]].forEach(([x, z]) => trpHz(sp, 0.45, x, 0.3, z)); A.pop = { o: sp, period: 2.6, up: 0.9 };
  } else {
    // hanging traps: frame + pivot that swings
    const H = 4.3, W = t.type === "xoda" ? 3.2 : 2.4; g.add(trpFrame(H, W));
    const piv = new THREE.Group(); piv.position.y = H - 0.08; g.add(piv); const L = t.type === "xoda" ? 2.6 : 2.7;
    if (t.type === "toqmoq"){
      const ch = trpChain(L - 0.55); piv.add(ch); const w = new THREE.Group(); w.position.y = -L; piv.add(w);
      const ring = trpMesh(new THREE.TorusGeometry(0.11, 0.025, 8, 18), M.iron); ring.position.y = 0.52; w.add(ring);
      const log = trpLog(0.32, 0.95); w.add(log);
      [-0.32, 0, 0.32].forEach(y => { const b = trpBand(0.335, 0.09); b.position.y = y; w.add(b); trpRivets(0.34, y, 10, w); });
      const geo = new THREE.ConeGeometry(0.055, 0.32, 8);
      for (const y of [-0.16, 0.16]) for (let i = 0; i < 7; i++){ const a = i / 7 * Math.PI * 2 + (y > 0 ? 0.45 : 0), m = trpMesh(geo, M.steel); m.position.set(Math.cos(a) * 0.46, y, Math.sin(a) * 0.46); m.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(Math.cos(a), 0, Math.sin(a))); w.add(m); }
      const tip = trpMesh(new THREE.ConeGeometry(0.07, 0.3, 8), M.steel); tip.position.y = -0.6; tip.rotation.x = Math.PI; w.add(tip);
      trpHz(w, 0.65, 0, 0, 0); A.swing = { o: piv, amp: 0.95, L, axis: "x" };
    } else if (t.type === "xoda"){
      const w = new THREE.Group(); w.position.y = -L; piv.add(w);
      for (const x of [-0.8, 0.8]){ const ch = trpChain(L - 0.12); ch.position.x = x; piv.add(ch); const col = trpBand(0.17, 0.12); col.rotation.z = Math.PI / 2; col.position.x = x; w.add(col); }
      w.add(trpLog(0.15, 2.3, "x"));
      for (const s of [-1, 1]){ const cap = trpMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.16, 16), M.iron); cap.rotation.z = Math.PI / 2; cap.position.x = s * 1.2; w.add(cap);
        const sp = trpMesh(new THREE.ConeGeometry(0.15, 0.6, 12), M.steel); sp.rotation.z = -s * Math.PI / 2; sp.position.x = s * 1.58; w.add(sp); trpHz(w, 0.4, s * 1.4, 0, 0); }
      trpHz(w, 0.4, 0, 0, 0); A.swing = { o: piv, amp: 1.0, L, axis: "x" };
    } else if (t.type === "bolta"){
      const ch = trpChain(L - 1.0); piv.add(ch);
      const w = new THREE.Group(); w.position.y = -L; piv.add(w);
      const sh = new THREE.Shape(), Ro = 1.0, Ri = 0.8, a0 = -Math.PI * 0.82, a1 = -Math.PI * 0.18;
      sh.absarc(0, 0.55, Ro, a0, a1, false); sh.absarc(0, 0.75, Ri, a1 + 0.08, a0 - 0.08, true);
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.03, bevelSegments: 3, curveSegments: 40 }); geo.translate(0, 0, -0.015);
      w.add(trpMesh(geo, M.edge));
      const hold = trpMesh(new THREE.BoxGeometry(0.42, 0.5, 0.2), M.wood); hold.position.y = -0.1; w.add(hold);
      for (const x of [-0.13, 0.13]){ const bolt = trpMesh(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 6), M.dark); bolt.rotation.x = Math.PI / 2; bolt.position.set(x, -0.18, 0); w.add(bolt); }
      const cap = trpMesh(new THREE.BoxGeometry(0.46, 0.08, 0.24), M.iron); cap.position.y = 0.17; w.add(cap);
      const handle = trpMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 10), M.iron); handle.position.y = 0.6; w.add(handle);
      [-0.75, -0.35, 0, 0.35, 0.75].forEach(x => trpHz(w, 0.28, x, -0.42 + Math.abs(x) * 0.25, 0)); A.swing = { o: piv, amp: 1.05, L, axis: "z" };
    } else if (t.type === "osma_arra"){
      const ch = trpChain(L - 0.75); piv.add(ch);
      const w = new THREE.Group(); w.position.y = -L; piv.add(w);
      const fork = trpMesh(new THREE.BoxGeometry(0.12, 0.5, 0.36), M.iron); fork.position.y = 0.42; w.add(fork);
      const s = trpSaw(0.68, 26); w.add(s); A.spin.push({ o: s, axis: "z", w: 20 });
      trpHz(w, 0.72, 0, 0, 0); A.swing = { o: piv, amp: 0.9, L, axis: "z" };
    }
  }
  g.traverse(o => { if (o.userData.hz) (A.hz || (A.hz = [])).push(o); });
  g.position.set(t.x, t.y || 0, t.z); g.rotation.y = t.yaw || 0; g.scale.setScalar(t.sc || 1); g.userData.trap = t;
  t.group = g; t.A = A; scene.add(g); g.visible = t.place === rdPlace();
}
/* ---- state, saving ---- */
const TRP = { list: [], seq: 0, moving: null };
function trpSave(){ try { localStorage.setItem("chizma_traps_v1", JSON.stringify({ seq: TRP.seq, list: TRP.list.map(t => ({ id: t.id, type: t.type, place: t.place, x: t.x, y: t.y, z: t.z, yaw: t.yaw, ph: t.ph, on: t.on, sc: t.sc, sp: t.sp, dmg: t.dmg })) })); } catch (e){} }
function trpRemove(t){ if (t.group) scene.remove(t.group); const i = TRP.list.indexOf(t); if (i >= 0) TRP.list.splice(i, 1); }
function trpAdd(type){
  if (typeof setView === "function" && viewMode !== "free") setView("free");
  const p = freeSpot(null), t = { id: ++TRP.seq, type, place: rdPlace(), x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: 0, yaw: 0, ph: Math.random() * 6, on: true };
  t.y = typeof plGroundY === "function" ? plGroundY(t.x, t.z, 0) : 0;
  TRP.list.push(t); trpBuild(t); trpSave(); trpList();
  setMsg("trpMsg", TRP_T[type].name + " qo'yildi. «📍» bilan joyini, «⟳» bilan yo'nalishini o'zgartiring.", "ok");
}
function trpList(){
  const box = $("trpList"); if (!box) return; box.innerHTML = "";
  TRP.list.filter(t => t.place === rdPlace() && TRP_T[t.type]).forEach(t => { const row = document.createElement("div"); row.className = "row rdrow" + (TRP.moving === t ? " on" : "");
    const s = document.createElement("span"); s.textContent = TRP_T[t.type].icon + " " + t.id + "-tuzoq · " + TRP_T[t.type].name; row.append(s);
    row.append(mkBtn(t.on ? "⏸" : "▶", "small", () => { t.on = !t.on; trpSave(); trpList(); }), mkBtn("📍", TRP.moving === t ? "on" : "small", () => { TRP.moving = TRP.moving === t ? null : t; trpList(); setMsg("trpMsg", TRP.moving ? "Sahnada yerga bosing — tuzoq o'sha joyga ko'chadi." : "", "ok"); }),
      mkBtn("⟳", "small", () => { t.yaw = ((t.yaw || 0) + Math.PI / 4) % (Math.PI * 2); t.group.rotation.y = t.yaw; trpSave(); }), mkBtn("⚙", t._cfg ? "on" : "small", () => { t._cfg = !t._cfg; trpList(); }), mkBtn("🗑", "small", () => { trpRemove(t); trpSave(); trpList(); }));
    box.append(row); if (t._cfg) box.append(trp2Cfg(t)); });
}
/* ---- animation + danger ---- */
function hzHit(p, r, src){
  // anything within reach of a blade/spike: characters are knocked down (cool-down per character)
  for (const c of cast){ if (!c.onStage || c.lying) continue;
    const y = Math.max(c.pos.y, Math.min(c.pos.y + (c.height || 1.7), p.y)), d = Math.hypot(c.pos.x - p.x, y - p.y, c.pos.z - p.z);
    if (d > r + (c.r || 0.3)) continue;
    const k = TRP_HZCD.get(c) || 0; if (now < k) continue; TRP_HZCD.set(c, now + 1.4);
    const dir = V3(c.pos.x - p.x, 0, c.pos.z - p.z); if (dir.lengthSq() < 1e-4) dir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    c.react({ pos: p.clone() }, "heavy", dir.normalize()); sfx("metal", 0.9); if (typeof fx === "function") fx(c.pos, c.height, "VAY!", 0xd8452f); }
}
const trpWP = V3();
function trpTick(dt){
  const pl = rdPlace();
  for (const t of TRP.list){ const g = t.group; if (!g) continue; g.visible = t.place === pl; if (!g.visible || !t.on) continue;
    const A = t.A, sp = t.sp || 1, T = (now + t.ph) * sp, dtt = dt * sp;
    for (const s of A.spin) s.o.rotation.z += s.w * dtt;
    if (A.swing){ const w = Math.sqrt(9.8 / A.swing.L), a = A.swing.amp * Math.sin(T * w); if (A.swing.axis === "x") A.swing.o.rotation.x = a; else A.swing.o.rotation.z = a; }
    if (A.slide){ A.slide.o.position.z = A.slide.amp * Math.sin(T * A.slide.w); }
    let armed = true;
    if (A.pop){ const u = (T % A.pop.period) / A.pop.period, up = u < 0.08 ? u / 0.08 : u < 0.4 ? 1 : u < 0.5 ? 1 - (u - 0.4) / 0.1 : 0; A.pop.o.position.y = -0.5 + up * 0.5; armed = up > 0.5;
      if (u < 0.02 && !t._pop){ t._pop = true; sfx("whoosh", 0.4); } if (u > 0.5) t._pop = false; }
    if (A.tick && A.tick(dtt, T, t) === false) armed = false;
    if (armed && A.hz) for (const h of A.hz){ if (h.userData.off) continue; h.getWorldPosition(trpWP); hzHit(trpWP, h.userData.hz * (t.sc || 1), t); } }
}
{ const base = simStep; simStep = function(dt){ base(dt); trpTick(dt); }; }
// move a trap: click on the ground
canvas.addEventListener("pointerdown", e => {
  if (!TRP.moving || e.button !== 0 || recording || opMode) return;
  setNdc(e); const g = TRP.moving.group; g.visible = false; const q = rdGroundHit(); g.visible = true; if (!q) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const t = TRP.moving; t.x = +q.x.toFixed(2); t.z = +q.z.toFixed(2); t.y = +q.y.toFixed(2); g.position.set(t.x, t.y, t.z); TRP.moving = null; trpSave(); trpList(); setMsg("trpMsg", "Ko'chirildi.", "ok");
}, true);
// box selection (Q) and Delete know about traps too
{ const cb = msCandidates; msCandidates = function(){ const out = cb(), pl = rdPlace(); for (const t of TRP.list) if (t.place === pl && t.group){ t.isTrap = true; out.push(t); } return out; }; }
{ const ob = msObj; msObj = it => it.isTrap ? it.group : ob(it); }
{ const ub = msUpdate; msUpdate = function(){ const keep = MS.items.filter(it => it.isTrap && TRP.list.includes(it)); MS.items = MS.items.filter(it => !it.isTrap); ub(); if (keep.length){ MS.items.push(...keep); msHelpersSync(); } }; }
{ const sb = msSet; msSet = function(list, quiet){ const tr = (list || []).filter(x => x && x.isTrap); if (!tr.length) return sb(list, quiet);
    const rest = list.filter(x => !x.isTrap); sb(rest.length > 1 ? rest : [], true); MS.items = [...(rest.length > 1 ? MS.items : rest), ...tr]; if (MS.tc) MS.tc.detach(); msHelpersSync(); msInfo(quiet);
    const el = $("msBadge"); el.hidden = false; el.innerHTML = `<b>${MS.items.length} ta belgilandi</b> <span>${tr.length} tuzoq${rest.length ? " va boshqalar" : ""}</span><span class="k">Delete — o'chirish · Esc — bekor</span>`; }; }
{ const db = selDeleteAll; selDeleteAll = function(){ const tr = MS.items.filter(x => x.isTrap); if (!tr.length) return db();
    tr.forEach(trpRemove); trpSave(); trpList(); MS.items = MS.items.filter(x => !x.isTrap); if (MS.items.length) db(); else { msSet([], true); setMsg("modMsg", tr.length + " ta tuzoq o'chirildi.", "ok"); } return true; }; }
/* ---- UI ---- */
$("trpPal").innerHTML = Object.entries(TRP_T).map(([k, T]) => `<button class="small" data-t="${k}" title="${T.help}">${T.icon} ${T.name}</button>`).join("");
$("trpPal").onclick = e => { const b = e.target.closest("button"); if (b) trpAdd(b.dataset.t); };
$("trpAllOn").onchange = () => { const on = $("trpAllOn").checked; TRP.list.forEach(t => t.on = on); trpSave(); trpList(); };
{ let pp = null; setInterval(() => { const pl = rdPlace(); if (pl !== pp){ pp = pl; trpList(); } }, 500); }
try { const s = JSON.parse(localStorage.getItem("chizma_traps_v1") || "null"); if (s){ TRP.seq = s.seq || 0; for (const t of s.list){ TRP.list.push(t); trpBuild(t); } } } catch (e){}
trpList();
