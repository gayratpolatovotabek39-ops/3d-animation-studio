/* ================= 🚧 To'siq sinovi: tepalikdan tushadigan yo'l, tuzoqlar, mashinalar (cannon fizikasi) ================= */
const CRS = { on: false, group: null, bodies: [], veh: [], debris: [], trap: null, run: null, camMode: "auto", camShot: "front", camT: 0, saved: null, TZ: 6, recAuto: false };
const CRS_TOP = 8, CRS_Z0 = -62, CRS_Z1 = -32;   // tepalik: z=-62 da 8 m baland, z=-32 da yerga tushadi
function crsMat(hex, rough, metal){ return new THREE.MeshStandardMaterial({ color: hex, roughness: rough == null ? 0.7 : rough, metalness: metal || 0 }); }
function crsRoadTex(){
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 512; const g = cv.getContext("2d");
  g.fillStyle = "#55585c"; g.fillRect(0, 0, 256, 512); const R = seeded(5);
  for (let i = 0; i < 3500; i++){ const v = 70 + R() * 40; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(R() * 256, R() * 512, 2, 2); }
  g.fillStyle = "#f2f2ee"; g.fillRect(10, 0, 7, 512); g.fillRect(239, 0, 7, 512);
  g.fillStyle = "#f2c230"; g.fillRect(118, 0, 7, 512); g.fillRect(131, 0, 7, 512);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function crsStripeTex(base, stripe){
  const cv = document.createElement("canvas"); cv.width = 64; cv.height = 256; const g = cv.getContext("2d");
  g.fillStyle = base; g.fillRect(0, 0, 64, 256); g.fillStyle = stripe; for (const y of [40, 64, 180, 204]) g.fillRect(0, y, 64, 12);
  return new THREE.CanvasTexture(cv);
}
function crsStatic(shape, pos, quat){ const b = new CANNON.Body({ mass: 0, material: PH.mGround }); b.addShape(shape); b.position.set(pos.x, pos.y, pos.z); if (quat) b.quaternion.copy(quat); PH.w.addBody(b); CRS.bodies.push(b); return b; }
function crsEnter(){
  if (CRS.on) crsLeave(); if (!PH){ setMsg("envMsg", "Fizika kutubxonasi yuklanmadi — to'siq sinovi ishlamaydi.", "err"); return; }
  CRS.on = true; const G = new THREE.Group(); G.name = "crs_world"; CRS.group = G; scene.add(G);
  // sahnadagi personaj va narsalarni yo'ldan chetga suramiz (chiqishda qaytadi)
  CRS.saved = { chars: cast.map(c => [c, c.pos.x, c.pos.z, c.home.x, c.home.z]), things: things.map(t => [t, t.home.x, t.home.z]) };
  cast.forEach((c, i) => { const x = 14 + (i % 4) * 1.4, z = 46 + Math.floor(i / 4) * 1.6; c.pos.x = c.home.x = x; c.pos.z = c.home.z = z; });
  things.forEach((t, i) => { if (t.state === "broken") return; t.home.x = -16 - (i % 3) * 2.2; t.home.z = 46 + Math.floor(i / 3) * 2.2; t.mesh.position.set(t.home.x, t.mesh.position.y, t.home.z); physReset(t); });
  // yer, tepalik, yo'l
  const grass = crsMat(0x79ad55, 0.95), dirt = crsMat(0x8a9a5b, 0.95), road = new THREE.MeshStandardMaterial({ map: crsRoadTex(), roughness: 0.85 });
  const gnd = new THREE.Mesh(new THREE.CircleGeometry(320, 64), grass); gnd.rotation.x = -Math.PI / 2; gnd.receiveShadow = true; G.add(gnd);
  const W = 8.4, a = Math.atan(CRS_TOP / (CRS_Z1 - CRS_Z0)), L = Math.hypot(CRS_TOP, CRS_Z1 - CRS_Z0);
  const plat = new THREE.Mesh(new THREE.BoxGeometry(W + 10, CRS_TOP, 22), dirt); plat.position.set(0, CRS_TOP / 2, CRS_Z0 - 11); plat.castShadow = plat.receiveShadow = true; G.add(plat);
  crsStatic(new CANNON.Box(new CANNON.Vec3(W / 2 + 5, CRS_TOP / 2, 11)), V3(0, CRS_TOP / 2, CRS_Z0 - 11));
  const n = V3(0, Math.cos(a), Math.sin(a)), mid = V3(0, CRS_TOP / 2, (CRS_Z0 + CRS_Z1) / 2);
  const slope = new THREE.Mesh(new THREE.BoxGeometry(W + 10, 1, L + 0.6), dirt); slope.position.copy(mid).addScaledVector(n, -0.5); slope.rotation.x = a; slope.castShadow = slope.receiveShadow = true; G.add(slope);
  const sq = new CANNON.Quaternion(); sq.setFromEuler(a, 0, 0); crsStatic(new CANNON.Box(new CANNON.Vec3(W / 2 + 5, 0.5, L / 2 + 0.3)), mid.clone().addScaledVector(n, -0.5), sq);
  // tepalik yonbag'irlari (vizual)
  for (const sd of [-1, 1]){ const sh = new THREE.Shape(); sh.moveTo(CRS_Z0 - 22, 0); sh.lineTo(CRS_Z0 - 22, CRS_TOP); sh.lineTo(CRS_Z0, CRS_TOP); sh.lineTo(CRS_Z1, 0); sh.closePath();
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 12, bevelEnabled: false }), grass); m.rotation.y = -Math.PI / 2; m.position.x = sd > 0 ? W / 2 + 5 + 12 : -(W / 2 + 5); m.castShadow = m.receiveShadow = true; G.add(m); }
  const roadM = (len, z, y, rx) => { const t = road.clone(); t.map = road.map.clone(); t.map.needsUpdate = true; t.map.repeat.set(1, len / 12); const m = new THREE.Mesh(new THREE.PlaneGeometry(W, len), t); m.rotation.x = -Math.PI / 2 + (rx || 0); m.position.set(0, y, z); m.receiveShadow = true; G.add(m); return m; };
  roadM(22, CRS_Z0 - 11, CRS_TOP + 0.02); roadM(L, (CRS_Z0 + CRS_Z1) / 2, CRS_TOP / 2 + 0.03, a).position.addScaledVector(n, 0.0); roadM(110, CRS_Z1 + 55, 0.02);
  // bezak: daraxtlar va qizil-oq minora
  const R = seeded(12), trunk = crsMat(0x6b4a2e), leaf = crsMat(0x3f7f3a, 0.9);
  for (let i = 0; i < 26; i++){ const sd = R() < 0.5 ? -1 : 1, x = sd * (8 + R() * 30), z = -20 + R() * 70; const t = new THREE.Group(); const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 2, 6), trunk); tr.position.y = 1; const cr = new THREE.Mesh(new THREE.ConeGeometry(1.4 + R(), 3.5 + R() * 2, 7), leaf); cr.position.y = 3.6; tr.castShadow = cr.castShadow = true; t.add(tr, cr); t.position.set(x, 0, z); G.add(t); }
  const tower = new THREE.Group(); for (let i = 0; i < 8; i++){ const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.2, 6, 1, true), crsMat(i % 2 ? 0xffffff : 0xd8322b, 0.6)); seg.position.y = 1.1 + i * 2.2; tower.add(seg); } tower.position.set(-13, CRS_TOP, CRS_Z0 - 6); G.add(tower);
  baseWeather = "clear"; setWeather("clear", true);
  $("crsBox").hidden = false; crsBuildTrap($("crsTrap").value); crsCamSet("front", true);
}
function crsClearTrap(){ const T = CRS.trap; if (!T) return; for (const b of T.bodies) if (b.world) PH.w.removeBody(b); if (T.mesh && T.mesh.parent) T.mesh.parent.remove(T.mesh); CRS.trap = null; }
function crsBuildTrap(kind){
  crsClearTrap(); if (!CRS.on) return;
  const TZ = CRS.TZ, M = new THREE.Group(), T = { kind, mesh: M, bodies: [], kin: [] }; CRS.group.add(M); CRS.trap = T;
  const metal = new THREE.MeshStandardMaterial({ map: crsStripeTex("#c9ccd1", "#d8692a"), roughness: 0.35, metalness: 0.6 });
  const wood = crsMat(0x8a5a34, 0.85), dark = crsMat(0x3a3d42, 0.4, 0.5);
  const qx = new CANNON.Quaternion(); qx.setFromEuler(Math.PI / 2, 0, 0);
  const qy = new CANNON.Quaternion(); qy.setFromEuler(0, Math.PI / 2, 0);
  const mark = b => { b.isTrap = true; T.bodies.push(b); return b; };
  if (kind === "bollard"){
    for (const x of [-2.5, 0, 2.5]){ const m = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.6, 24), metal); m.position.set(x, 1.3, TZ); m.castShadow = true; M.add(m);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.12, 24), dark); cap.position.set(x, 2.62, TZ); M.add(cap);
      const b = mark(new CANNON.Body({ mass: 0, material: PH.mGround })); b.addShape(new CANNON.Cylinder(0.75, 0.75, 2.6, 12), new CANNON.Vec3(), qx); b.position.set(x, 1.3, TZ); PH.w.addBody(b); }
  } else if (kind === "log" || kind === "pipe"){
    const y = kind === "log" ? 1.35 : 2.4, r = kind === "log" ? 0.36 : 0.45;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 9.6, 20), kind === "log" ? wood : metal); bar.rotation.z = Math.PI / 2; bar.position.set(0, y, TZ); bar.castShadow = true; M.add(bar);
    for (const x of [-4.6, 4.6]){ const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, y + r + 0.3, 0.5), kind === "log" ? wood : dark); p.position.set(x, (y + r + 0.3) / 2, TZ); p.castShadow = true; M.add(p); }
    const b = mark(new CANNON.Body({ mass: 0, material: PH.mGround })); b.addShape(new CANNON.Cylinder(r, r, 9.6, 12), new CANNON.Vec3(), qy); b.position.set(0, y, TZ); PH.w.addBody(b);
    for (const x of [-4.6, 4.6]){ const pb = mark(new CANNON.Body({ mass: 0, material: PH.mGround })); pb.addShape(new CANNON.Box(new CANNON.Vec3(0.25, (y + r + 0.3) / 2, 0.25))); pb.position.set(x, (y + r + 0.3) / 2, TZ); PH.w.addBody(pb); }
  } else if (kind === "press"){
    for (const sd of [-1, 1]){ const g = new THREE.Group(); const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 3.2, 28), metal); cyl.rotation.z = Math.PI / 2; cyl.castShadow = true; g.add(cyl);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 6, 12), dark); rod.rotation.z = Math.PI / 2; rod.position.x = sd * 4.2; g.add(rod); M.add(g);
      const b = mark(new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: PH.mGround })); b.addShape(new CANNON.Cylinder(1.5, 1.5, 3.2, 14), new CANNON.Vec3(), qy); PH.w.addBody(b);
      T.kin.push({ b, g, sd }); }
    for (const sd of [-1, 1]){ const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3.6, 3.6), dark); base.position.set(sd * 9.0, 1.8, TZ); base.castShadow = true; M.add(base); }
  } else if (kind === "hammer"){
    const piv = V3(0, 10.5, TZ), frame = new THREE.Group();
    for (const sd of [-1, 1]){ const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 10.8, 0.5), dark); leg.position.set(sd * 6.5, 5.4, TZ); leg.castShadow = true; frame.add(leg); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.5, 0.5), dark); beam.position.set(0, 10.8, TZ); frame.add(beam); M.add(frame);
    const arm = new THREE.Group(); arm.position.copy(piv); M.add(arm);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 7.6, 10), dark); rod.position.y = -3.8; arm.add(rod);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 3.0, 24), metal); head.rotation.x = Math.PI / 2; head.position.y = -8.0; head.castShadow = true; arm.add(head);
    const b = mark(new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: PH.mGround })); b.addShape(new CANNON.Cylinder(1.0, 1.0, 3.0, 14)); PH.w.addBody(b);
    T.kin.push({ b, arm, piv, L: 8.0 });
  }
  T.t0 = now;
}
function crsTrapTick(dt){
  const T = CRS.trap; if (!T || !T.kin.length) return; const t = now - T.t0;
  if (T.kind === "press"){
    const per = 2.6, p = (t % per) / per; let open;
    if (p < 0.14) open = 1 - Math.pow(p / 0.14, 2); else if (p < 0.42) open = 0; else open = Math.min(1, (p - 0.42) / 0.5);
    const gap = 1.55 + open * 3.0;
    for (const k of T.kin){ const x = k.sd * (gap + 1.6), b = k.b; const nx = x; b.velocity.set((nx - b.position.x) / Math.max(dt, 1e-3), 0, 0); b.position.set(nx, 1.6, CRS.TZ); k.g.position.set(nx, 1.6, CRS.TZ); }
  } else if (T.kind === "hammer"){
    const k = T.kin[0], w = 1.75, th = 1.2 * Math.sin(t * w), dth = 1.2 * w * Math.cos(t * w);
    k.arm.rotation.z = th; const hx = k.piv.x + Math.sin(th) * k.L, hy = k.piv.y - Math.cos(th) * k.L;
    const b = k.b; b.position.set(hx, hy, k.piv.z); const q = new CANNON.Quaternion(); q.setFromEuler(0, 0, th); b.quaternion.copy(q);
    b.velocity.set(Math.cos(th) * k.L * dth, Math.sin(th) * k.L * dth, 0); b.angularVelocity.set(0, 0, dth);
  }
}
/* mashinalar: oddiy qutisimon tana + g'ildiraklar; ba'zi qismlari zarbada uchib ketadi */
const CRS_TYPES = {
  sedan: { w: 1.9, h: 1.35, l: 4.3, m: 260, sp: 15, col: [0xd8392f, 0x2f6fd8, 0xf2f2f2, 0x2a2a2e, 0x3aa35a, 0xf0b400] },
  bus:   { w: 2.5, h: 3.1, l: 10.5, m: 700, sp: 12, col: [0xf6c21c] },
  van:   { w: 2.1, h: 2.4, l: 5.2, m: 360, sp: 13.5, col: [0xffffff] },
  truck: { w: 2.5, h: 3.0, l: 7.5, m: 600, sp: 12.5, col: [0xd8322b, 0x2a62c9] },
  police:{ w: 1.9, h: 1.45, l: 4.6, m: 270, sp: 16, col: [0xffffff] },
  kub:   { w: 2.0, h: 2.0, l: 2.4, m: 220, sp: 13, col: [0] }
};
function crsFaceTex(K){
  const cv = document.createElement("canvas"); cv.width = cv.height = 256; const g = cv.getContext("2d"); g.fillStyle = K.col; g.fillRect(0, 0, 256, 256);
  for (const sx of [80, 176]){ g.fillStyle = "#fbf8f0"; g.beginPath(); g.arc(sx, 100, 34, 0, 7); g.fill(); g.fillStyle = K.iris; g.beginPath(); g.arc(sx + K.look[0] * 10, 102 - K.look[1] * 8, 17, 0, 7); g.fill(); g.fillStyle = "#111"; g.beginPath(); g.arc(sx + K.look[0] * 10, 102 - K.look[1] * 8, 8, 0, 7); g.fill();
    if (K.lid > 0.2){ g.fillStyle = K.col; g.fillRect(sx - 38, 60, 76, 76 * Math.min(0.9, K.lid)); } }
  g.strokeStyle = "#2b1612"; g.lineWidth = 9; g.lineCap = "round"; const t = K.mouth.t;
  if (t === "open" || t === "teeth"){ g.fillStyle = t === "teeth" ? "#fbf7ec" : "#4a1414"; g.beginPath(); g.moveTo(66, 170); g.quadraticCurveTo(128, 175, 190, 170); g.quadraticCurveTo(128, 238, 66, 170); g.fill(); g.stroke(); if (t === "open"){ g.fillStyle = "#fbf7ec"; g.fillRect(84, 170, 88, 12); } }
  else if (t === "frown"){ g.beginPath(); g.moveTo(90, 200); g.quadraticCurveTo(128, 175, 166, 200); g.stroke(); }
  else { g.beginPath(); g.moveTo(84, 182); g.quadraticCurveTo(128, 212, 172, 182); g.stroke(); }
  if (K.brow){ g.strokeStyle = K.brow.c; g.lineWidth = 11; g.beginPath(); g.moveTo(48, 54 - K.brow.t * 10); g.lineTo(108, 54 + K.brow.t * 14); g.moveTo(148, 54 + K.brow.t * 14); g.lineTo(208, 54 - K.brow.t * 10); g.stroke(); }
  return new THREE.CanvasTexture(cv);
}
function crsVehicle(type, idx){
  const D = CRS_TYPES[type], R = Math.random, col = D.col[Math.floor(R() * D.col.length)];
  const G = new THREE.Group(), parts = [], wheels = [];
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; G.add(m); parts.push(m); return m; };
  const body = crsMat(col, 0.45, 0.25), glass = crsMat(0x22303c, 0.2, 0.6), black = crsMat(0x1b1b1d, 0.8), lightM = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff2b0, emissiveIntensity: 0.6 });
  const { w, h, l } = D, wr = type === "bus" || type === "truck" ? 0.55 : 0.4, base = wr * 0.9;
  if (type === "kub"){
    const K = KUBS[idx % KUBS.length], tex = crsFaceTex(K), side = crsMat(new THREE.Color(K.col).getHex(), 0.8);
    const mats = [side, side, side, side, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), side];
    add(new THREE.BoxGeometry(w, h - base, l), mats, 0, base + (h - base) / 2 - h / 2, 0);
  } else {
    const lower = type === "sedan" || type === "police" ? h * 0.48 : h * 0.9;
    add(new THREE.BoxGeometry(w, lower - base * 0.5, l), body, 0, base + (lower - base * 0.5) / 2 - h / 2 - base * 0.25 + base * 0.25, 0);
    if (type === "sedan" || type === "police"){ add(new THREE.BoxGeometry(w * 0.86, h - lower, l * 0.5), glass, 0, lower + (h - lower) / 2 - h / 2, -l * 0.04); add(new THREE.BoxGeometry(w * 0.88, 0.08, l * 0.48), body, 0, h / 2 - 0.02, -l * 0.04); }
    else if (type === "bus"){ add(new THREE.BoxGeometry(w + 0.02, h * 0.22, l * 0.9), glass, 0, h * 0.18, -l * 0.02); add(new THREE.BoxGeometry(w + 0.03, 0.12, l), black, 0, -h * 0.08, 0); add(new THREE.BoxGeometry(w * 0.9, 0.5, 0.06), glass, 0, h * 0.18, l / 2); }
    else if (type === "van"){ add(new THREE.BoxGeometry(w * 0.98, h * 0.26, 1.2), glass, 0, h * 0.18, l / 2 - 0.62); add(new THREE.BoxGeometry(w + 0.02, 0.22, l * 0.98), crsMat(0xd8322b, 0.5), 0, -h * 0.05, 0);
      const cr = crsMat(0xd8322b, 0.5); add(new THREE.BoxGeometry(0.06, 0.6, 0.18), cr, w / 2 + 0.02, h * 0.2, -l * 0.15); add(new THREE.BoxGeometry(0.06, 0.18, 0.6), cr, w / 2 + 0.02, h * 0.2, -l * 0.15); }
    else if (type === "truck"){ add(new THREE.BoxGeometry(w * 0.98, h * 0.25, 0.06), glass, 0, h * 0.22, l / 2); add(new THREE.BoxGeometry(w + 0.04, h * 0.5, l * 0.62), crsMat(0xdadada, 0.5, 0.3), 0, h * 0.12, -l * 0.18); }
    if (type === "police"){ add(new THREE.BoxGeometry(w + 0.02, 0.3, l * 0.6), crsMat(0x1d3f8f, 0.5), 0, -h * 0.05, 0); add(new THREE.BoxGeometry(0.5, 0.12, 0.25), new THREE.MeshStandardMaterial({ color: 0x3060ff, emissive: 0x2040ff, emissiveIntensity: 1 }), 0, h / 2 + 0.06, -l * 0.04); }
    for (const sx of [-0.65, 0.65]) add(new THREE.BoxGeometry(0.32, 0.18, 0.05), lightM, sx * w / 2 * 1.1, -h / 2 + base + 0.3, l / 2 + 0.01);
  }
  const axles = type === "bus" ? [l * 0.36, -l * 0.33] : type === "truck" ? [l * 0.34, -l * 0.18, -l * 0.36] : [l * 0.32, -l * 0.32];
  for (const z of axles) for (const sx of [-1, 1]){ const wm = new THREE.Mesh(new THREE.CylinderGeometry(wr, wr, 0.32, 16), black); wm.rotation.z = Math.PI / 2; wm.position.set(sx * (w / 2 - 0.08), -h / 2 + wr, z); wm.castShadow = true; G.add(wm); wheels.push(wm); }
  CRS.group.add(G);
  if (!CRS.vmat){ CRS.vmat = new CANNON.Material("crsVeh"); PH.w.addContactMaterial(new CANNON.ContactMaterial(CRS.vmat, PH.mGround, { friction: 0.02, restitution: 0.05 })); PH.w.addContactMaterial(new CANNON.ContactMaterial(CRS.vmat, CRS.vmat, { friction: 0.3, restitution: 0.15 })); }
  const b = new CANNON.Body({ mass: D.m, material: CRS.vmat, linearDamping: 0.02, angularDamping: 0.25 }); b.allowSleep = false;
  b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, l / 2)));
  const v = { type, D, G, parts, wheels, b, state: "drive", t: 0, crashT: 0, lane: (R() - 0.5) * 1.2 };
  b.addEventListener("collide", e => { const o = e.body, rel = Math.abs(e.contact.getImpactVelocityAlongNormal()); if ((o.isTrap && rel > 1.5) || (o.isVeh && rel > 5) ) CRS.hits.push({ v, rel, trap: !!o.isTrap }); });
  b.isVeh = true; return v;
}
function crsSpawn(type, idx){
  const v = crsVehicle(type, idx), b = v.b; b.position.set(v.lane, CRS_TOP + v.D.h / 2 + 0.05, CRS_Z0 - 18); b.velocity.set(0, 0, 3); PH.w.addBody(b); CRS.veh.push(v); return v;
}
function crsCrash(v, rel, trap){
  if (v.state === "drive"){ v.state = "crash"; v.crashT = now; v.b.material = PH.mThing; fx(V3(v.b.position.x, v.b.position.y, v.b.position.z), v.D.h * 0.8, rel > 9 ? "BOOM!" : ["BAM!", "KRAK!", "WHAM!"][Math.floor(Math.random() * 3)], rel > 9 ? 0xff7a00 : undefined); sfx(rel > 9 ? "superhit" : "hit"); shake = Math.max(shake, Math.min(0.5, rel / 30));
    CRS.lastCrash = now; CRS.lastCrashV = v; }
  if (rel < 5 || v.lost > 3) return;
  // qismlar uchib ketadi: g'ildirak va kuzov bo'laklari
  const n = rel > 10 ? 3 : 1;
  for (let i = 0; i < n; i++){
    const src = i === 0 && v.wheels.length ? v.wheels.splice(Math.floor(Math.random() * v.wheels.length), 1)[0] : v.parts.length > 2 ? v.parts[1 + Math.floor(Math.random() * (v.parts.length - 1))] : null;
    if (!src || !src.parent) continue;
    const wp = V3(), wq = new THREE.Quaternion(); src.getWorldPosition(wp); src.getWorldQuaternion(wq);
    const isWheel = src.geometry.type === "CylinderGeometry", m = isWheel ? src : src.clone(); if (isWheel) src.parent.remove(src); else { src.scale.multiplyScalar(0.85); src.rotation.x += (Math.random() - 0.5) * 0.4; }
    m.position.copy(wp); m.quaternion.copy(wq); CRS.group.add(m);
    const bb = new CANNON.Body({ mass: isWheel ? 25 : 15, material: PH.mThing, angularDamping: 0.1 }); bb.allowSleep = true;
    if (isWheel) bb.addShape(new CANNON.Sphere(0.4)); else { const s = new THREE.Box3().setFromObject(m).getSize(V3()); bb.addShape(new CANNON.Box(new CANNON.Vec3(Math.max(0.08, s.x / 3), Math.max(0.08, s.y / 3), Math.max(0.08, s.z / 3)))); m.scale.multiplyScalar(0.6); }
    bb.position.set(wp.x, wp.y, wp.z); bb.quaternion.set(wq.x, wq.y, wq.z, wq.w);
    bb.velocity.set(v.b.velocity.x * 0.6 + (Math.random() - 0.5) * 8, 3 + Math.random() * 5, v.b.velocity.z * 0.6 + (Math.random() - 0.5) * 6); bb.angularVelocity.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
    PH.w.addBody(bb); CRS.debris.push({ m, b: bb, t: now }); v.lost = (v.lost || 0) + 1;
  }
}
function crsStart(record){
  if (!CRS.on || (recording && !record) || runner.active) return; crsStop(true);
  const set = $("crsSet").value, N = clampN(Math.round(+$("crsN").value || 4), 1, 12);
  const pick = i => set === "bus" ? "bus" : set === "kub" ? "kub" : set === "help" ? ["van", "police", "truck"][i % 3] : ["sedan", "bus", "van", "truck", "police", "kub", "sedan"][Math.floor(Math.random() * 7)];
  CRS.run = { list: Array.from({ length: N }, (_, i) => pick(i)), i: 0, nextT: now, gap: 2.4, endT: 0, record };
  CRS.hits = []; crsBuildTrap($("crsTrap").value); CRS.camMode = $("crsCam").value; CRS.camShot = "front"; CRS.camT = now; crsCamSet("front", true);
  setMsg("envMsg", `▶ ${N} ta mashina "${$("crsTrap").selectedOptions[0].textContent}" tuzog'iga yo'l oldi.`, "ok");
}
async function crsRecord(){
  if (!CRS.on || recording || runner.active) return;
  if (aspect > 1) setAspect(9 / 16);
  CRS.recAuto = true; await startRecording(true);   // jonli yozish — sinov tugagach o'zi to'xtaydi
  setTimeout(() => { if (recording) crsStart(true); }, 600);
}
function crsStop(silent){
  for (const v of CRS.veh){ if (v.b.world) PH.w.removeBody(v.b); if (v.G.parent) v.G.parent.remove(v.G); }
  for (const d of CRS.debris){ if (d.b.world) PH.w.removeBody(d.b); if (d.m.parent) d.m.parent.remove(d.m); }
  CRS.veh = []; CRS.debris = []; CRS.run = null; CRS.hits = [];
  if (!silent) setMsg("envMsg", "Sinov to'xtatildi.", "ok");
}
function crsTick(dt){
  crsTrapTick(dt);
  const R = CRS.run;
  if (R && R.i < R.list.length && now >= R.nextT && !CRS.veh.some(v => v.b.position.z < CRS_Z0 - 18 + 13 && v.b.position.y > CRS_TOP - 1)){ crsSpawn(R.list[R.i], R.i); R.i++; R.nextT = now + R.gap * (R.list[R.i - 1] === "bus" ? 1.4 : 1); }
  for (const v of CRS.veh){ const b = v.b;
    if (v.state === "drive"){
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
      if (up.y > 0.8){ const tgt = v.D.sp; b.velocity.z += (tgt - b.velocity.z) * Math.min(1, dt * 5); b.velocity.x += ((v.lane - b.position.x) * 0.8 - b.velocity.x) * Math.min(1, dt * 2.5);
        // g'ildirak o'rnini bosuvchi barqarorlik: haydab ketayotganda ag'darilmaydi (to'qnashuvgacha)
        const k = Math.exp(-dt * 12); b.angularVelocity.x *= k; b.angularVelocity.z *= k; b.angularVelocity.y *= 0.8;
        const e = new CANNON.Vec3(); b.quaternion.toEuler(e); const yaw = e.y * (1 - Math.min(1, dt * 4)); const slopeA = b.position.z > CRS_Z0 && b.position.z < CRS_Z1 ? Math.atan(CRS_TOP / (CRS_Z1 - CRS_Z0)) : 0;
        const q = new CANNON.Quaternion(); q.setFromEuler(e.x + (slopeA - e.x) * Math.min(1, dt * 6), yaw, e.z * (1 - Math.min(1, dt * 6))); b.quaternion.copy(q); }
      if (b.position.z > CRS.TZ + 30) v.state = "done";
    }
  }
  if (CRS.hits && CRS.hits.length){ const hs = CRS.hits; CRS.hits = []; for (const h of hs) crsCrash(h.v, h.rel, h.trap); }
  // eski bo'laklarni tozalash
  for (let i = CRS.debris.length - 1; i >= 0; i--){ const d = CRS.debris[i]; if (now - d.t > 14){ if (d.b.world) PH.w.removeBody(d.b); if (d.m.parent) d.m.parent.remove(d.m); CRS.debris.splice(i, 1); } }
  // tugash: hamma chiqib, oxirgi to'qnashuvdan 3,5 s o'tgach
  if (R && R.i >= R.list.length){ const moving = CRS.veh.some(v => v.state === "drive" && v.b.position.z < CRS.TZ + 12);
    if (!moving && !R.endT) R.endT = now + 3.5;
    if (R.endT && now > R.endT){ CRS.run = null; setMsg("envMsg", "✓ Sinov tugadi. Yana ▶ Boshlash yoki boshqa tuzoq tanlang.", "ok"); if (R.record && recording && CRS.recAuto){ CRS.recAuto = false; setTimeout(() => { if (recording) stopRecording(); }, 0); } } }
  crsCamTick(dt);
}
function crsSync(){
  for (const v of CRS.veh){ const b = v.b; v.G.position.set(b.position.x, b.position.y, b.position.z); v.G.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w); }
  for (const d of CRS.debris){ d.m.position.set(d.b.position.x, d.b.position.y, d.b.position.z); d.m.quaternion.set(d.b.quaternion.x, d.b.quaternion.y, d.b.quaternion.z, d.b.quaternion.w); }
}
function crsShot(name){
  const TZ = CRS.TZ, tall = (aspect || 1) < 1;
  const big = CRS.trap && CRS.trap.kind === "hammer";
  if (name === "side") return tall ? { p: V3(24, 6, TZ - 1), t: V3(0, big ? 4 : 1.8, TZ - 3), fov: 50 } : { p: V3(big ? 24 : 15, big ? 6 : 4.2, TZ - 4), t: V3(0, big ? 4 : 1.6, TZ - 6), fov: 42 };
  if (name === "top") return { p: V3(0.5, tall ? 26 : 20, TZ + 12), t: V3(0, 0, TZ - 8), fov: 42 };
  if (name === "crash"){ const v = CRS.lastCrashV, p = v ? V3(v.b.position.x, v.b.position.y, v.b.position.z) : V3(0, 1, TZ), d = (v ? v.D.l * 0.6 : 2) + (tall ? 9 : 6); return { p: V3(p.x + d * 0.75, 2.2 + d * 0.22, p.z + d * 0.66), t: p.clone().setY(1.2), fov: tall ? 50 : 40 }; }
  const wide = big || (CRS.trap && CRS.trap.kind === "press");
  if (tall) return wide ? { p: V3(1, 3, TZ + 26), t: V3(0, 4.5, TZ - 4), fov: 52 } : { p: V3(1.6, 1.8, TZ + 14), t: V3(0, 3, TZ - 18), fov: 50 };
  return { p: V3(3.4, wide ? 2.4 : 1.7, TZ + (wide ? 16 : 11)), t: V3(0, big ? 4.5 : 2.6, TZ - 18), fov: big ? 46 : 40 };
}
function crsCamSet(name, cut){
  if (CRS.camMode === "free" && !cut) return; const S = crsShot(name); CRS.camShot = name; CRS.camT = now;
  if (scriptCam || opMode) return;
  if (cut){ camera.position.copy(S.p); controls.target.copy(S.t); } CRS.camGoal = S; camera.fov = S.fov; camera.updateProjectionMatrix();
}
function crsCamTick(dt){
  if (!CRS.camGoal || CRS.camMode === "free" || scriptCam || opMode || viewMode !== "free") return;
  if (CRS.camMode === "auto" && CRS.run){
    const since = now - CRS.camT;
    if (CRS.lastCrash && CRS.lastCrash > CRS.camT && since > 0.4){ crsCamSet(Math.random() < 0.5 ? "side" : "crash", true); }
    else if (CRS.camShot !== "front" && since > 2.2){ crsCamSet(Math.random() < 0.25 ? "top" : "front", true); }
  } else if (CRS.camMode !== "auto" && CRS.camShot !== CRS.camMode) crsCamSet(CRS.camMode, true);
  const S = CRS.camShot === "crash" ? crsShot("crash") : CRS.camGoal;
  camera.position.lerp(S.p, 1 - Math.exp(-dt * 6)); controls.target.lerp(S.t, 1 - Math.exp(-dt * 6));
}
function crsLeave(){
  if (!CRS.on) return; crsStop(true); crsClearTrap();
  for (const b of CRS.bodies) if (b.world) PH.w.removeBody(b); CRS.bodies = [];
  if (CRS.group && CRS.group.parent) CRS.group.parent.remove(CRS.group); CRS.group = null; CRS.on = false; CRS.camGoal = null;
  if (CRS.saved){ for (const [c, x, z, hx, hz] of CRS.saved.chars){ c.pos.x = x; c.pos.z = z; c.home.x = hx; c.home.z = hz; } for (const [t, hx, hz] of CRS.saved.things){ if (t.state === "broken") continue; t.home.x = hx; t.home.z = hz; t.mesh.position.set(hx, t.mesh.position.y, hz); physReset(t); } CRS.saved = null; }
  $("crsBox").hidden = true; camera.fov = 38; camera.updateProjectionMatrix(); camera.position.set(0, 2.6, 11); controls.target.set(0, 0.9, 0);
}
$("crsTrap").onchange = () => { if (CRS.on){ crsStop(true); crsBuildTrap($("crsTrap").value); crsCamSet(CRS.camMode === "auto" || CRS.camMode === "free" ? "front" : CRS.camMode, true); } };
$("crsCam").onchange = () => { CRS.camMode = $("crsCam").value; if (CRS.camMode !== "auto" && CRS.camMode !== "free") crsCamSet(CRS.camMode, true); };
$("crsGo").onclick = () => crsStart(false);
$("crsRec").onclick = () => crsRecord();
$("crsStop").onclick = () => { crsStop(); if (recording && CRS.recAuto){ CRS.recAuto = false; stopRecording(); } };

