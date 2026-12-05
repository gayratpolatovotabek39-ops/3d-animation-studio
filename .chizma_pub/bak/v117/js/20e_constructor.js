/* ================= 🔧 Konstruktor: bloklardan mashina yig'ish va fizikada boshqarish (o'zimizning tizim) ================= */
const KN_S = 0.5; // one grid cell, metres
const KN_T = {
  yadro:   { name: "Yadro", icon: "🟨", col: 0xe0a83a, mass: 6, block: true },
  yogoch:  { name: "Yog'och blok", icon: "🟫", col: 0xb07a45, mass: 1.5, block: true },
  tosh:    { name: "Tosh blok (og'ir)", icon: "⬛", col: 0x7b7e86, mass: 7, block: true },
  gildirak:{ name: "G'ildirak", icon: "⚙", col: 0x2b2b2e, mass: 2, wheel: 0.42, speed: 10, force: 14 },
  katta:   { name: "Katta g'ildirak", icon: "🛞", col: 0x2b2b2e, mass: 4, wheel: 0.7, speed: 6, force: 30 },
  sharnir: { name: "Sharnir (bo'g'in)", icon: "🔩", col: 0x4a78c9, mass: 1.5, block: true, joint: true },
  arra:    { name: "Arra (aylanadi)", icon: "🪚", col: 0xc9ccd2, mass: 2, wheel: 0.4, saw: true, speed: 26, force: 5 },
  yulduz:  { name: "Yulduz arra", icon: "✴", col: 0xc9ccd2, mass: 2, wheel: 0.45, saw: true, speed: 30, force: 5, teeth: 6, style: "star" },
  katta_arra:{ name: "Katta arra", icon: "⚙", col: 0xc9ccd2, mass: 3.5, wheel: 0.7, saw: true, speed: 20, force: 9, teeth: 28 },
  tikanli: { name: "Tikanli blok", icon: "📌", col: 0x6d6f75, mass: 3, block: true, spiky: true },
  raketa:  { name: "Raketa", icon: "🚀", col: 0xd8452f, mass: 1.2, rocket: 140 },
  ballon:  { name: "Ballon", icon: "🎈", col: 0xff7fb0, mass: 0.2, lift: 24 }
};
const KN_KEYS = { joint: [["KeyQ/KeyE", "Q / E"], ["KeyZ/KeyC", "Z / C"], ["Digit1/Digit2", "1 / 2"], ["KeyR/KeyF", "R / F"]],
  rocket: [["Space", "Probel"], ["KeyF", "F"], ["KeyG", "G"], ["KeyX", "X"]] };
const KN = { mode: "off", blocks: [], seq: 1, pick: "yogoch", group: new THREE.Group(), ghost: null, origin: V3(), test: null, keys: {} };
scene.add(KN.group); KN.group.visible = false;
const KN_BOX = new THREE.BoxGeometry(KN_S * 0.98, KN_S * 0.98, KN_S * 0.98);
const knMats = {};
function knMat(t){ return knMats[t] || (knMats[t] = new THREE.MeshStandardMaterial({ color: KN_T[t].col, roughness: t === "tosh" ? 0.95 : 0.75, transparent: t === "ballon", opacity: t === "ballon" ? 0.85 : 1 })); }
const knKeyOf = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const kV = a => V3(a[0], a[1], a[2]);
// one block's look (in machine space, origin = cell centre)
function knMesh(b){
  const T = KN_T[b.t], g = new THREE.Group(), n = kV(b.n || [0, 1, 0]);
  if (T.block){ const m = new THREE.Mesh(KN_BOX, T.spiky ? trpMats().iron : knMat(b.t)); m.castShadow = m.receiveShadow = true; g.add(m);
    if (T.spiky){ const sg = new THREE.ConeGeometry(0.045, 0.24, 8); for (const [a, b2] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13], [0, 0]]){ const sp = trpMesh(sg, trpMats().steel); const u = Math.abs(n.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0), v = V3().crossVectors(n, u);
        sp.position.copy(n).multiplyScalar(KN_S / 2 + 0.11).addScaledVector(u, a).addScaledVector(v, b2); sp.quaternion.setFromUnitVectors(V3(0, 1, 0), n); g.add(sp); } }
    if (b.t === "yadro"){ const a = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 3), new THREE.MeshBasicMaterial({ color: 0x222222 })); a.rotation.x = Math.PI / 2; a.position.set(0, KN_S / 2 + 0.01, 0.08); a.scale.set(1, 1, 0.3); g.add(a); }
    if (T.joint){ const ax = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, KN_S * 1.05, 10), new THREE.MeshStandardMaterial({ color: 0xd9dde4, metalness: 0.6, roughness: 0.3 })); ax.quaternion.setFromUnitVectors(V3(0, 1, 0), knJointAxis(n)); g.add(ax); } }
  else if (T.saw){ const w = new THREE.Group(), sw = trpSaw(T.wheel, T.teeth || 18, T.style); sw.quaternion.setFromUnitVectors(V3(0, 0, 1), V3(0, 1, 0)); w.add(sw);
    const ax = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), trpMats().dark); ax.position.y = -0.12; w.add(ax);
    w.quaternion.setFromUnitVectors(V3(0, 1, 0), n); g.add(w); g.userData.wheelOff = n.clone().multiplyScalar(0.11 - KN_S / 2); w.position.copy(g.userData.wheelOff); }
  else if (T.wheel){ const R = T.wheel, w = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.22, 24), knMat(b.t)); tire.castShadow = true; w.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.45, R * 0.45, 0.24, 12), new THREE.MeshStandardMaterial({ color: 0xc9ccd2, metalness: 0.5, roughness: 0.4 })); w.add(hub);
    for (let i = 0; i < 4; i++){ const sp = new THREE.Mesh(new THREE.BoxGeometry(R * 1.5, 0.05, 0.06), hub.material); sp.position.y = 0.12; sp.rotation.y = i * Math.PI / 4; w.add(sp); }
    w.quaternion.setFromUnitVectors(V3(0, 1, 0), n); g.add(w); g.userData.wheelOff = n.clone().multiplyScalar(0.11 - KN_S / 2); w.position.copy(g.userData.wheelOff); }
  else if (T.rocket){ const r = new THREE.Group(), body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.42, 14), knMat(b.t)); body.castShadow = true; r.add(body);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.2, 0.12, 14), new THREE.MeshStandardMaterial({ color: 0x333333 })); tip.position.y = 0.26; r.add(tip);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.5, 12), new THREE.MeshBasicMaterial({ color: 0xffa21a, transparent: true, opacity: 0.85 })); fl.position.y = 0.55; fl.rotation.x = Math.PI; fl.visible = false; r.add(fl); g.userData.flame = fl;
    r.quaternion.setFromUnitVectors(V3(0, 1, 0), n); r.position.copy(n).multiplyScalar(-0.04); g.add(r); }
  else if (T.lift){ const s = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 14), knMat(b.t)); s.position.copy(n).multiplyScalar(0.55); s.castShadow = true; g.add(s);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.5, 4), new THREE.MeshBasicMaterial({ color: 0xffffff })); str.position.copy(n).multiplyScalar(0.05); str.quaternion.setFromUnitVectors(V3(0, 1, 0), n); g.add(str); }
  g.position.copy(kV(b.p)).multiplyScalar(KN_S); g.userData.bid = b.id; return g;
}
function knJointAxis(n){ const a = V3().crossVectors(n, V3(0, 1, 0)); if (a.lengthSq() < 1e-6) a.set(1, 0, 0); return a.normalize(); }
function knRebuild(){
  KN.group.clear(); KN.group.position.copy(KN.origin);
  for (const b of KN.blocks){ const m = knMesh(b); KN.group.add(m); }
  if (KN.ghost) KN.group.add(KN.ghost);
  knInfo();
}
function knInfo(){ const el = $("knInfo"); if (!el) return; const c = {}; KN.blocks.forEach(b => c[b.t] = (c[b.t] || 0) + 1);
  const mass = KN.blocks.reduce((s, b) => s + KN_T[b.t].mass, 0);
  el.textContent = Object.entries(c).map(([t, n]) => KN_T[t].icon + " " + n).join("  ") + `  ·  ${mass.toFixed(1)} kg`; }
function knSave(){ try { localStorage.setItem("chizma_kn_cur", JSON.stringify(KN.blocks)); } catch (e){} }
function knReset(list){ KN.blocks = list && list.length ? JSON.parse(JSON.stringify(list)) : [{ id: 0, t: "yadro", p: [0, 0, 0], n: [0, 1, 0], parent: -1 }]; KN.seq = Math.max(...KN.blocks.map(b => b.id)) + 1; knRebuild(); knSave(); }
function knAt(p){ return KN.blocks.find(b => knKeyOf(b.p, p)); }
// what is under the mouse in build mode: block + face normal
function knHit(e){
  setNdc(e); const ms = []; KN.group.traverse(o => { if (o.isMesh && o !== KN.ghost && !(KN.ghost && KN.ghost.getObjectById(o.id))) ms.push(o); });
  const h = ray.intersectObjects(ms, false)[0]; if (!h) return null;
  let o = h.object; while (o && o.userData.bid == null) o = o.parent; if (!o) return null;
  const b = KN.blocks.find(x => x.id === o.userData.bid); if (!b) return null;
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); const a = [Math.round(n.x), Math.round(n.y), Math.round(n.z)];
  if (Math.abs(n.x) > 0.7) { a[0] = Math.sign(n.x); a[1] = a[2] = 0; } else if (Math.abs(n.y) > 0.7){ a[1] = Math.sign(n.y); a[0] = a[2] = 0; } else { a[2] = Math.sign(n.z); a[0] = a[1] = 0; }
  return { b, n: a };
}
function knCanAdd(hit){
  if (!hit) return "";
  if (!KN_T[hit.b.t].block) return "Bu qismga boshqa narsa ulanmaydi (faqat bloklarga ulanadi).";
  const p = hit.b.p.map((v, i) => v + hit.n[i]); if (knAt(p)) return "Bu joy band.";
  if (KN_T[KN.pick].wheel && !KN_T[KN.pick].saw && hit.n[0] === 0) return "G'ildirakni blokning chap yoki o'ng yoniga qo'ying (qora strelka — mashinaning oldi).";
  if (KN.blocks.length >= 160) return "Ko'pi bilan 160 qism.";
  return null;
}
function knAdd(hit){
  const p = hit.b.p.map((v, i) => v + hit.n[i]), T = KN_T[KN.pick];
  const b = { id: KN.seq++, t: KN.pick, p, n: hit.n, parent: hit.b.id };
  if (T.joint) b.key = $("knJointKey").value; if (T.rocket) b.key = $("knRocketKey").value;
  KN.blocks.push(b); knRebuild(); knSave();
}
function knRemove(b){
  if (b.t === "yadro") return;
  const gone = new Set([b.id]); let more = true; while (more){ more = false; for (const x of KN.blocks) if (!gone.has(x.id) && gone.has(x.parent)){ gone.add(x.id); more = true; } }
  KN.blocks = KN.blocks.filter(x => !gone.has(x.id)); knRebuild(); knSave();
  if (gone.size > 1) setMsg("knMsg", gone.size + " ta qism olib tashlandi (unga ulanganlari ham).", "ok");
}
function knGhostShow(hit){
  if (KN.ghost){ KN.group.remove(KN.ghost); KN.ghost = null; }
  const why = knCanAdd(hit); if (why !== null) { if (hit && why) setMsg("knMsg", why, "err"); return; }
  const g = knMesh({ id: -1, t: KN.pick, p: hit.b.p.map((v, i) => v + hit.n[i]), n: hit.n });
  g.traverse(o => { if (o.isMesh){ o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.45; o.material.depthWrite = false; o.castShadow = false; } });
  g.userData.bid = null; KN.ghost = g; KN.group.add(g);
}
function knStartBuild(){
  if (KN.mode === "test") knStopTest();
  KN.mode = "build"; if (typeof setView === "function" && viewMode !== "free") setView("free");
  // a clear spot near the view centre, away from characters and things (a machine needs room)
  const t0 = controls.target; let t = V3(t0.x, 0, t0.z);
  for (let i = 0; i < 60; i++){ const a = i * 2.4, r = i ? 1 + i * 0.25 : 0, q = V3(t0.x + Math.cos(a) * r, 0, t0.z + Math.sin(a) * r);
    if (cast.every(c => !c.onStage || Math.hypot(c.pos.x - q.x, c.pos.z - q.z) > 2.8) && things.every(th => Math.hypot(th.pos.x - q.x, th.pos.z - q.z) > (th.r || 0.5) + 2.5)){ t = q; break; } }
  KN.origin.set(Math.round(t.x * 2) / 2, (typeof PL !== "undefined" ? plGroundY(t.x, t.z, 0) : 0) + 1.2, Math.round(t.z * 2) / 2);
  KN.group.visible = true; knRebuild(); knUi();
  setMsg("knMsg", "Blok turini tanlang, keyin yasalayotgan mashinadagi blok yuzasiga chap tugma bilan bosing. O'ng tugma — qismni olib tashlash. Sariq yadro — mashinaning markazi, qora strelka — oldi.", "ok");
}
function knStopBuild(){ if (KN.ghost){ KN.group.remove(KN.ghost); KN.ghost = null; } KN.mode = "off"; KN.group.visible = false; knUi(); setMsg("knMsg", "", "ok"); }

/* ---------- sinov: mashina fizikada ---------- */
let KN_MAT = null;
function knPhysMat(){ if (KN_MAT || !PH) return KN_MAT;
  KN_MAT = { body: new CANNON.Material("knBody"), wheel: new CANNON.Material("knWheel") };
  PH.w.addContactMaterial(new CANNON.ContactMaterial(KN_MAT.wheel, PH.mGround, { friction: 1.1, restitution: 0.05 }));
  PH.w.addContactMaterial(new CANNON.ContactMaterial(KN_MAT.body, PH.mGround, { friction: 0.5, restitution: 0.05 }));
  PH.w.addContactMaterial(new CANNON.ContactMaterial(KN_MAT.wheel, PH.mThing, { friction: 0.8, restitution: 0.05 }));
  PH.w.addContactMaterial(new CANNON.ContactMaterial(KN_MAT.body, PH.mThing, { friction: 0.4, restitution: 0.05 }));
  return KN_MAT; }
const cV = v => new CANNON.Vec3(v.x, v.y, v.z);
function knStartTest(){
  if (!PH){ setMsg("knMsg", "Fizika yuklanmagan.", "err"); return; }
  if (KN.ghost){ KN.group.remove(KN.ghost); KN.ghost = null; }
  knPhysMat();
  // segments: a joint block starts a new rigid piece
  const byId = new Map(KN.blocks.map(b => [b.id, b])), seg = new Map();
  const segOf = b => { if (seg.has(b.id)) return seg.get(b.id); let s; if (b.parent < 0) s = 0; else if (KN_T[b.t].joint) s = b.id; else { const p = byId.get(b.parent); s = segOf(p); } seg.set(b.id, s); return s; };
  KN.blocks.forEach(segOf);
  // world placement: lowest point a little above the ground under the build spot
  let low = 1e9; for (const b of KN.blocks){ const T = KN_T[b.t]; low = Math.min(low, b.p[1] * KN_S - (T.wheel ? T.wheel : KN_S / 2)); }
  const gy = typeof PL !== "undefined" ? plGroundY(KN.origin.x, KN.origin.z, 0) : 0, O = V3(KN.origin.x, gy - low + 0.06, KN.origin.z);
  const T0 = { spikes: [], bodies: [], cons: [], wheels: [], joints: [], rockets: [], lifts: [], groups: [], core: null, O, t0: now };
  const W = b => kV(b.p).multiplyScalar(KN_S).add(O);
  const segIds = [...new Set(seg.values())], segBody = new Map();
  for (const s of segIds){
    const parts = KN.blocks.filter(b => seg.get(b.id) === s && (KN_T[b.t].block || KN_T[b.t].rocket || KN_T[b.t].lift));
    let m = 0; const c = V3(); parts.forEach(b => { const k = KN_T[b.t].mass; m += k; c.addScaledVector(W(b), k); }); c.multiplyScalar(1 / Math.max(m, 1e-3));
    const body = new CANNON.Body({ mass: Math.max(m, 0.5), material: KN_MAT.body, linearDamping: 0.02, angularDamping: 0.25 }); body.allowSleep = false;
    body.position.copy(cV(c));
    const g = new THREE.Group(); g.position.copy(c);
    for (const b of parts){ const off = W(b).sub(c), T = KN_T[b.t];
      if (T.block) body.addShape(new CANNON.Box(new CANNON.Vec3(KN_S / 2, KN_S / 2, KN_S / 2)), cV(off));
      const mesh = knMesh(b); mesh.position.copy(off); g.add(mesh);
      if (T.spiky) T0.spikes.push({ body, off: off.clone().add(kV(b.n).multiplyScalar(KN_S / 2 + 0.12)) });
      if (T.rocket) T0.rockets.push({ b, body, off, dir: kV(b.n).negate(), key: b.key || "Space", flame: mesh.userData.flame });
      if (T.lift) T0.lifts.push({ body, off: off.clone().add(kV(b.n).multiplyScalar(0.55)), f: T.lift }); }
    if (!body.shapes.length) body.addShape(new CANNON.Sphere(0.1));
    PH.w.addBody(body); scene.add(g); T0.bodies.push(body); T0.groups.push({ g, body }); segBody.set(s, { body, c });
    if (s === 0) T0.core = body;
  }
  // joints between pieces
  for (const b of KN.blocks) if (KN_T[b.t].joint){
    const A = segBody.get(seg.get(b.parent)), B = segBody.get(seg.get(b.id)), n = kV(b.n), axis = knJointAxis(n);
    const piv = W(b).sub(n.clone().multiplyScalar(KN_S / 2));
    const hc = new CANNON.HingeConstraint(A.body, B.body, { pivotA: cV(piv.clone().sub(A.c)), axisA: cV(axis), pivotB: cV(piv.clone().sub(B.c)), axisB: cV(axis), maxForce: 1e4 });
    hc.collideConnected = false; hc.enableMotor(); hc.setMotorSpeed(0); hc.setMotorMaxForce(400);
    PH.w.addConstraint(hc); T0.cons.push(hc); T0.joints.push({ hc, key: b.key || "KeyQ/KeyE", A: A.body, B: B.body });
  }
  // wheels: own body on a motor hinge
  for (const b of KN.blocks) if (KN_T[b.t].wheel){
    const T = KN_T[b.t], par = segBody.get(seg.get(b.parent)), n = kV(b.n), c = W(b).add(n.clone().multiplyScalar(0.11 - KN_S / 2));
    const wb = new CANNON.Body({ mass: T.mass, material: KN_MAT.wheel, angularDamping: T.saw ? 0.01 : 0.3, linearDamping: 0.02 }); wb.allowSleep = false;
    { const q = new CANNON.Quaternion(); q.setFromVectors(new CANNON.Vec3(0, 0, 1), cV(n)); wb.addShape(new CANNON.Cylinder(T.wheel, T.wheel, 0.22, 18), new CANNON.Vec3(0, 0, 0), q); } wb.position.copy(cV(c)); PH.w.addBody(wb); T0.bodies.push(wb);
    const hc = new CANNON.HingeConstraint(par.body, wb, { pivotA: cV(c.clone().sub(par.c)), axisA: cV(n), pivotB: new CANNON.Vec3(0, 0, 0), axisB: cV(n), maxForce: 1e4 });
    hc.collideConnected = false; hc.enableMotor(); hc.setMotorSpeed(0); hc.setMotorMaxForce(T.force);
    PH.w.addConstraint(hc); T0.cons.push(hc);
    const g = new THREE.Group(), mesh = knMesh(b); mesh.position.copy(mesh.userData.wheelOff).negate(); g.add(mesh); g.position.copy(c); scene.add(g); T0.groups.push({ g, body: wb });
    T0.wheels.push({ hc, T, side: Math.sign(n.x) || 1, axis: n.x, body: wb, par: par.body });
  }
  KN.test = T0; KN.mode = "test"; KN.group.visible = false; KN.keys = {}; knUi();
  // the camera follows the machine
  KN.camOff = camera.position.clone().sub(controls.target);
  setMsg("knMsg", "Boshqaruv: ↑/↓ — oldinga/orqaga, ←/→ — burilish" + (T0.joints.length ? ", sharnirlar — o'z tugmalari" : "") + (T0.rockets.length ? ", raketa — o'z tugmasi" : "") + ". ■ bilan qaytib tahrir qiling.", "ok");
}
function knStopTest(){
  const T = KN.test; if (!T) return;
  T.cons.forEach(c => PH.w.removeConstraint(c)); T.bodies.forEach(b => PH.w.removeBody(b)); T.groups.forEach(x => scene.remove(x.g));
  KN.test = null; KN.mode = "build"; KN.group.visible = true; knUi(); setMsg("knMsg", "Tahrir rejimi. O'zgartirib, yana ▶ Sinash bosing.", "ok");
}
const kDown = c => !!KN.keys[c];
function knTick(dt){
  const T = KN.test; if (!T) return;
  const fw = (kDown("ArrowUp") || kDown("KeyW") ? 1 : 0) - (kDown("ArrowDown") || kDown("KeyS") ? 1 : 0);
  const tr = (kDown("ArrowRight") || kDown("KeyD") ? 1 : 0) - (kDown("ArrowLeft") || kDown("KeyA") ? 1 : 0);
  for (const w of T.wheels) if (w.T.saw){ w.hc.setMotorSpeed(w.T.speed); if (!w.broken) hzHit(V3(w.body.position.x, w.body.position.y, w.body.position.z), w.T.wheel + 0.05); }
  for (const s of T.spikes){ const wp = s.body.pointToWorldFrame(cV(s.off)); hzHit(V3(wp.x, wp.y, wp.z), 0.3); }
  for (const w of T.wheels){ if (w.T.saw) continue; const sp = (fw + tr * w.side * -0.8) * w.T.speed; w.hc.setMotorSpeed(-sp * w.side); } // cannon drives A relative to B: minus = roll towards the arrow (+z)
  for (const j of T.joints){ const [a, b] = j.key.split("/"); const d = (kDown(a) ? 1 : 0) - (kDown(b) ? 1 : 0); j.hc.setMotorSpeed(d * 1.6); }
  for (const r of T.rockets){ const on = kDown(r.key); if (r.flame) r.flame.visible = on;
    if (on){ const q = r.body.quaternion, d = q.vmult(cV(r.dir)), wp = r.body.pointToWorldFrame(cV(r.off)); r.body.applyForce(d.scale(KN_T.raketa.rocket), wp); } }
  for (const l of T.lifts){ const wp = l.body.pointToWorldFrame(cV(l.off)); l.body.applyForce(new CANNON.Vec3(0, l.f, 0), wp); }
  // hard knocks tear wheels and joints off
  for (const w of T.wheels) if (!w.broken){ const dv = w.body.velocity.vsub(w.par.velocity).norm(); if (dv > 16 && now - T.t0 > 1){ PH.w.removeConstraint(w.hc); w.broken = true; } }
  for (const j of T.joints) if (!j.broken){ const dv = j.A.velocity.vsub(j.B.velocity).norm(); if (dv > 16 && now - T.t0 > 1){ PH.w.removeConstraint(j.hc); j.broken = true; } }
  // camera follow
  if (T.core && $("knFollow").checked && !opMode){ const p = T.core.position, tg = V3(p.x, p.y, p.z), d = tg.sub(controls.target).multiplyScalar(Math.min(1, dt * 4)); controls.target.add(d); camera.position.add(d); }
}
function knSync(){ const T = KN.test; if (!T) return; for (const x of T.groups){ x.g.position.copy(x.body.position); x.g.quaternion.copy(x.body.quaternion); } }
{ const base = simStep; simStep = function(dt){ knTick(dt); base(dt); knSync(); }; }

/* ---------- UI ---------- */
function knUi(){
  $("knBuild").textContent = KN.mode === "off" ? "🔧 Yasashni boshlash" : "✔ Yasashni tugatish"; $("knBuild").classList.toggle("on", KN.mode !== "off");
  $("knTest").textContent = KN.mode === "test" ? "■ Tahrirga qaytish" : "▶ Sinash"; $("knTest").disabled = KN.mode === "off";
  $("knTools").hidden = KN.mode === "off"; $("knRespawn").hidden = KN.mode !== "test";
}
function knLib(){ try { return JSON.parse(localStorage.getItem("chizma_machines") || "{}"); } catch (e){ return {}; } }
function knLibUi(){ const box = $("knLib"); box.innerHTML = ""; const L = knLib();
  Object.keys(L).forEach(name => { const row = document.createElement("div"); row.className = "row rdrow"; const s = document.createElement("span"); s.textContent = name + " · " + L[name].length + " qism"; row.append(s);
    row.append(mkBtn("📂 Ochish", "small", () => { if (KN.mode === "off") knStartBuild(); else if (KN.mode === "test") knStopTest(); knReset(L[name]); $("knName").value = name; setMsg("knMsg", "«" + name + "» ochildi.", "ok"); }),
      mkBtn("🗑", "small", () => { const l = knLib(); delete l[name]; try { localStorage.setItem("chizma_machines", JSON.stringify(l)); } catch (e){} knLibUi(); }));
    box.append(row); });
  if (!Object.keys(L).length) box.innerHTML = '<div class="muted">Hali saqlangan mashina yo\'q.</div>'; }
$("knPal").innerHTML = Object.entries(KN_T).filter(([k]) => k !== "yadro").map(([k, T]) => `<button class="small" data-t="${k}" aria-pressed="${k === KN.pick}">${T.icon} ${T.name}</button>`).join("");
$("knPal").onclick = e => { const b = e.target.closest("button"); if (!b) return; KN.pick = b.dataset.t; $("knPal").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b ? "true" : "false")); };
$("knJointKey").innerHTML = KN_KEYS.joint.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
$("knRocketKey").innerHTML = KN_KEYS.rocket.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
$("knBuild").onclick = () => KN.mode === "off" ? knStartBuild() : (KN.mode === "test" && knStopTest(), knStopBuild());
$("knTest").onclick = () => KN.mode === "test" ? knStopTest() : knStartTest();
$("knRespawn").onclick = () => { if (KN.mode !== "test") return; knStopTest(); knStartTest(); };
$("knClear").onclick = () => { if (KN.mode === "test") knStopTest(); knReset(null); setMsg("knMsg", "Yangi mashina: faqat yadro qoldi.", "ok"); };
$("knSaveBtn").onclick = () => { const name = $("knName").value.trim(); if (!name){ setMsg("knMsg", "Mashinaga nom bering.", "err"); return; }
  const l = knLib(); l[name] = KN.blocks; try { localStorage.setItem("chizma_machines", JSON.stringify(l)); } catch (e){} knLibUi(); setMsg("knMsg", "«" + name + "» saqlandi.", "ok"); };
canvas.addEventListener("pointerdown", e => {
  if (KN.mode !== "build" || recording || opMode || e.altKey || (typeof QSEL !== "undefined" && QSEL.down)) return;
  if (e.button !== 0 && e.button !== 2) return;
  const hit = knHit(e); if (!hit) return;
  e.stopImmediatePropagation(); e.preventDefault();
  if (e.button === 2){ knRemove(hit.b); return; }
  const why = knCanAdd(hit); if (why){ setMsg("knMsg", why, "err"); return; } knAdd(hit);
}, true);
canvas.addEventListener("contextmenu", e => { if (KN.mode === "build") e.preventDefault(); });
canvas.addEventListener("pointermove", e => { if (KN.mode !== "build" || e.buttons) return; const hit = knHit(e); knGhostShow(hit); });
const KN_CAPTURE = /^(Arrow|Key[WASDQEZCRFGX]$|Digit[12]$|Space$)/;
window.addEventListener("keydown", e => {
  if (KN.mode !== "test" || typing() || !KN_CAPTURE.test(e.code)) return;
  KN.keys[e.code] = true; e.preventDefault(); e.stopImmediatePropagation(); }, true);
window.addEventListener("keyup", e => { if (KN.keys[e.code]){ KN.keys[e.code] = false; } }, true);
window.addEventListener("blur", () => { KN.keys = {}; });
{ let s = null; try { s = JSON.parse(localStorage.getItem("chizma_kn_cur") || "null"); } catch (e){} knReset(s); }
knUi(); knLibUi();
