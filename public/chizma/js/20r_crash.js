/* ================= 💥 Halokat fizikasi (BeamNG uslubida, brauzerga moslab) =================
   Mashina urilgan joyida kuzov eziladi (uchlar haqiqatan siljiydi), oyna yoriladi, g'ildirak qiyshayadi, siniqlar uchadi,
   kuchli zarbadan keyin tutun chiqadi va dvigatel o'chadi. Personajlar tezlikka qarab uchib ketadi, atrofdagilar qo'rqadi.
   «Boshlang'ich holat» yoki 🔧 tugmasi mashinani butunlay tuzatadi. */
const CR = { on: true, soft: 1, q: [], runs: [], pairs: new Map(), smoke: [], smokeGeo: null };
try { const s = JSON.parse(localStorage.getItem("chizma_crash_v1") || "{}"); if (s.on === false) CR.on = false; if (s.soft) CR.soft = s.soft; } catch (e){}
const crSave = () => { try { localStorage.setItem("chizma_crash_v1", JSON.stringify({ on: CR.on, soft: CR.soft })); } catch (e){} };

// --- shikast holati: mashina birinchi marta urilganda geometriyasi shu nusxa uchun alohida qilinadi ---
function crInit(th){
  if (th.dmg) return th.dmg; const C = th.car; if (!C) return null;
  const meshes = [];
  C.bodyG.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const g = o.geometry.clone(), p = g.attributes.position, a = new Float32Array(p.count * 3);
    // siqilgan (normallashtirilgan butun son) koordinatalar — haqiqiy songa o'giriladi
    const arr = p.isInterleavedBufferAttribute ? p.data.array : p.array, k = !p.normalized ? 1 : arr instanceof Int8Array ? 1 / 127 : arr instanceof Uint8Array ? 1 / 255 : arr instanceof Int16Array ? 1 / 32767 : arr instanceof Uint16Array ? 1 / 65535 : 1;
    for (let i = 0; i < p.count; i++){ a[i * 3] = Math.max(-1e4, p.getX(i) * k); a[i * 3 + 1] = p.getY(i) * k; a[i * 3 + 2] = p.getZ(i) * k; if (k !== 1){ a[i * 3] = Math.max(-1, a[i * 3]); a[i * 3 + 1] = Math.max(-1, a[i * 3 + 1]); a[i * 3 + 2] = Math.max(-1, a[i * 3 + 2]); } }
    g.setAttribute("position", new THREE.BufferAttribute(a, 3)); if (g.attributes.normal) g.deleteAttribute("normal"); g.computeVertexNormals();
    g.computeBoundingSphere(); o.geometry = g;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const glass = mats.some(m => m && (m.transparent || m.opacity < 0.95 || /glass|window|windshield|oyna|shisha|lens/i.test((m.name || "") + " " + o.name)));
    meshes.push({ m: o, orig: a.slice(), mat0: o.material, glass, broken: false }); });
  return (th.dmg = { hp: 100, meshes, bent: false, smokeT: 0, dead: false, hits: 0 });
}
function crRepair(th){
  const D = th.dmg; if (!D) return;
  for (const M of D.meshes){ const p = M.m.geometry.attributes.position; p.array.set(M.orig); p.needsUpdate = true; M.m.geometry.computeVertexNormals(); M.m.geometry.computeBoundingSphere();
    if (M.broken){ M.m.material = M.mat0; M.broken = false; } }
  if (th.car) for (const w of th.car.ws){ w.piv.rotation.z = 0; if (w.y0 != null) w.piv.position.y = w.y0; }
  D.hp = 100; D.bent = false; D.dead = false; D.hits = 0; D.smokeT = 0;
}
const crHash = i => { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
// p — urilgan nuqta (dunyo), dir — mashina ichiga qarab yo'nalish, s — kuch (≈1 = 55 km/soat)
function crDent(th, p, dir, s){
  const D = crInit(th); if (!D) return; s *= CR.soft;
  const R = 0.45 + 0.55 * Math.min(1.6, s), depth = Math.min(0.5, 0.05 + 0.26 * s), inv = new THREE.Matrix4(), lp = V3(), ld = V3(), v = V3(), ws = new THREE.Sphere();
  for (const M of D.meshes){
    const m = M.m; m.updateMatrixWorld(true); ws.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
    if (ws.distanceToPoint(p) > R) continue;
    const sc = m.matrixWorld.getMaxScaleOnAxis() || 1, Rl = R / sc, Dl = depth / sc, maxL = 0.6 / sc;
    inv.copy(m.matrixWorld).invert(); lp.copy(p).applyMatrix4(inv); ld.copy(dir).transformDirection(inv);
    const pos = m.geometry.attributes.position, a = pos.array, o = M.orig; let moved = 0;
    for (let i = 0, n = pos.count; i < n; i++){
      const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2], dx = x - lp.x, dy = y - lp.y, dz = z - lp.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= Rl) continue;
      const f = 0.5 * (1 + Math.cos(Math.PI * d / Rl)), wob = 0.75 + 0.5 * crHash(i), k = Dl * f * wob;
      // asosan ichkariga, ozgina markazga tortilish (g'ijimlanish) va tasodifiy burmalar
      let nx = x + ld.x * k - dx * f * 0.12 + (crHash(i + 7) - 0.5) * k * 0.35, ny = y + ld.y * k - dy * f * 0.12 + (crHash(i + 13) - 0.5) * k * 0.35, nz = z + ld.z * k - dz * f * 0.12 + (crHash(i + 29) - 0.5) * k * 0.35;
      const ox = nx - o[i * 3], oy = ny - o[i * 3 + 1], oz = nz - o[i * 3 + 2], ol = Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (ol > maxL){ const r = maxL / ol; nx = o[i * 3] + ox * r; ny = o[i * 3 + 1] + oy * r; nz = o[i * 3 + 2] + oz * r; }
      a[i * 3] = nx; a[i * 3 + 1] = ny; a[i * 3 + 2] = nz; moved++;
    }
    if (moved){ pos.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere(); }
    // oyna: kuchli zarbada yoriladi (oq-xira bo'lib qoladi) va siniqlar sochiladi
    if (M.glass && !M.broken && s > 0.45 && ws.distanceToPoint(p) < R * 0.8){
      M.broken = true; const mk = mm => { const c = mm.clone(); c.transparent = true; c.opacity = 0.82; if (c.color) c.color.setHex(0xdfe7ee); c.roughness = 1; c.metalness = 0; c.needsUpdate = true; return c; };
      m.material = Array.isArray(M.mat0) ? M.mat0.map(mk) : mk(M.mat0);
      spawnChunks(ws.center.clone(), 0xd6ecff, 10, dir.clone().negate(), 2.5 + s * 2, 0.05); sfx("crash", 0.7); }
  }
  // g'ildirak yaqinidan kuchli zarba — g'ildirak qiyshayadi, mashina bir tomonga cho'kadi
  if (s > 0.5 && th.car) for (const w of th.car.ws){ const wp = w.piv.getWorldPosition(V3()); if (wp.distanceTo(p) > 1.0) continue;
    if (w.y0 == null) w.y0 = w.piv.position.y; const side = Math.sign(w.piv.position.x || 1);
    w.piv.rotation.z = Math.max(-0.35, Math.min(0.35, w.piv.rotation.z + side * 0.1 * s)); w.piv.position.y = w.y0 - Math.min(0.08, 0.03 * s); D.bent = true; }
  // siniqlar (kuzov bo'lakchalari) va uchqunlar
  spawnChunks(p.clone(), th.k.color || 0x9a9fa6, Math.round(4 + 8 * Math.min(1.5, s)), dir.clone().negate(), 2 + s * 3, 0.07);
  D.hits++; D.hp = Math.max(0, D.hp - 34 * s);
  if (D.hp <= 18 && !D.dead){ D.dead = true; fx(th.pos, th.h + 0.6, "Dvigatel o'chdi!", 0x555555); }
}

// --- tutun: shikastlangan dvigateldan ---
function crSmokeTick(dt){
  if (!CR.smokeGeo) CR.smokeGeo = new THREE.SphereGeometry(0.22, 7, 5);
  for (const th of things){ const D = th.dmg; if (!D || D.hp > 60 || !th.car || th.state === "broken") continue;
    D.smokeT -= dt; if (D.smokeT > 0) continue;
    const heavy = D.hp < 30; D.smokeT = heavy ? 0.09 : 0.25;
    const C = th.car, yaw = th.mesh.rotation.y, f = V3(Math.sin(yaw), 0, Math.cos(yaw)), at = th.pos.clone().addScaledVector(f, C.size.z * 0.33); at.y += C.size.y * 0.75;
    const m = new THREE.Mesh(CR.smokeGeo, new THREE.MeshLambertMaterial({ color: heavy ? 0x3a3a3c : 0x9a9a9a, transparent: true, opacity: heavy ? 0.6 : 0.4, depthWrite: false }));
    m.position.copy(at); scene.add(m); CR.smoke.push({ m, t: 0, life: heavy ? 2.6 : 1.8, v: V3((Math.random() - 0.5) * 0.4, 1.2 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4) }); }
  for (let i = CR.smoke.length - 1; i >= 0; i--){ const S = CR.smoke[i]; S.t += dt; const k = S.t / S.life;
    S.m.position.addScaledVector(S.v, dt); S.m.scale.setScalar(1 + k * 3.5); S.m.material.opacity *= (1 - dt * 0.9);
    if (k >= 1){ scene.remove(S.m); S.m.material.dispose(); CR.smoke.splice(i, 1); } }
}

// --- zarba: ikkala tomonga ham shikast, his-tuyg'u va ovoz ---
function crImpact(th, p, inward, speed, other){
  if (!CR.on || !th.car) return;
  const id = o => o ? (o.isChar ? "c" + o.letter : o.kind + "#" + o.n) : "w", key = id(th) + ">" + id(other);
  if (now - (CR.pairs.get(key) || -9) < 0.45) return; CR.pairs.set(key, now);
  const s = Math.max(0, (speed - 2.5) / 13);   // 2.5 m/s dan sekin — tirnalish ham yo'q; 15.5 m/s (≈55 km/soat) ≈ 1
  if (s <= 0.02) return;
  // tagidan tekkan zarba (yerga qo'nish) faqat juda kuchli bo'lsa eziydi
  const up = V3(0, 1, 0).applyQuaternion(th.mesh.quaternion); if (inward.dot(up) > 0.7 && speed < 9) return;
  crDent(th, p, inward, s);
  if (s > 0.15){ sfx(s > 0.6 ? "crash" : "metal", Math.min(1, 0.4 + s)); shake = Math.max(shake, Math.min(0.6, 0.12 + s * 0.35)); }
  if (s > 0.35) fx(p, 0.6, s > 0.9 ? "TARAQ!" : "CRASH!");
  crFeel(th, s);
}
function crFeel(th, s){
  // haydovchi va yo'lovchilar
  (th.riders || []).forEach((c, i) => { if (!c) return; if (s > 0.5) fx(c.pos, c.height + 0.9 + i * 0.2, s > 1.1 ? "😵 Voy-voy!" : "😨 Uff!", 0x2f63c9); });
  // atrofdagilar qo'rqib, o'sha tomonga qaraydi
  if (s < 0.4) return;
  for (const c of cast){ if (c.inCar || c.flying || c.lying || c.carriedBy) continue; const d = Math.hypot(c.pos.x - th.pos.x, c.pos.z - th.pos.z);
    if (d > 12 || d < 1.2) continue; if (!c.action && !(c.queue && c.queue.length)) c.faceTo(th);
    if (Math.random() < 0.7) fx(c.pos, c.height + 0.5, ["😱 Voy!", "😲 Ehtiyot bo'ling!", "😨 Nima bo'ldi?!"][Math.floor(Math.random() * 3)], 0x8a3fb8); }
}
// fizik to'qnashuvlar (uchgan, itarilgan, yiqilgan, boshqa mashina bilan urilgan mashinalar)
{ const base = physHit; physHit = function(th, e){ base(th, e);
  if (!CR.on || !th.car) return; const rel = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (rel < 3) return;
  const c = e.contact, mine = c.bi === th.body, b = mine ? c.bi : c.bj, r = mine ? c.ri : c.rj;
  const p = V3(b.position.x + r.x, b.position.y + r.y, b.position.z + r.z), n = V3(c.ni.x, c.ni.y, c.ni.z); if (mine) n.negate();
  const ob = e.body, other = things.find(t => t.body === ob) || null;
  CR.q.push({ th, p, n, rel, other }); }; }
function crAfterPhysics(){
  const q = CR.q; CR.q = [];
  for (const h of q){ if (!things.includes(h.th)) continue; crImpact(h.th, h.p, h.n, h.rel, h.other);
    if (h.th.kin && now < h.th.kin && h.rel > 4) crToDyn(h.th, null, 0.35); }
}
// boshqarilayotgan (kinematik) mashinani fizikaga topshirish: inersiya bilan davom etib, to'xtaydi
function crToDyn(car, vel, keep){
  car.crashStop = now; car.kin = 0; car.wasLed = false; const b = car.body; if (!b) return;
  physDynamic(car); const C = car.car, yaw = car.mesh.rotation.y, f = V3(Math.sin(yaw), 0, Math.cos(yaw));
  const v = vel || f.multiplyScalar((C ? C.v : 0) * (keep == null ? 0.4 : keep)); b.velocity.set(v.x, Math.max(0, v.y), v.z); car.state = "flying"; car.airT = now;
}
// --- boshqarilayotgan mashina: qo'zg'almas narsalar (bino, daraxt, ustun) va maydon chetiga urilish ---
function crKinTick(){
  if (!CR.on) return;
  const solids = []; for (const th of things){ const B = typeof solidFoot === "function" ? solidFoot(th) : null; if (B) solids.push([th, B]); else if (th.k.tree && th.state === "rest") solids.push([th, { x: th.pos.x, z: th.pos.z, hx: 0.3, hz: 0.3, c: 1, s: 0, y0: 0, y1: th.h }]); }
  for (const car of things){ const C = car.car; if (!C || !(car.kin && now < car.kin) || Math.abs(C.v) < 2.5) continue;
    const yaw = car.mesh.rotation.y, sgn = Math.sign(C.v), f = V3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(sgn), side = V3(f.z, 0, -f.x);
    const tip = car.pos.clone().addScaledVector(f, C.size.z / 2), pts = [tip, tip.clone().addScaledVector(side, C.size.x * 0.42), tip.clone().addScaledVector(side, -C.size.x * 0.42)];
    let hit = null;
    for (const [o, B] of solids){ if (o === car) continue; for (const q of pts){ const dx = q.x - B.x, dz = q.z - B.z, lx = dx * B.c - dz * B.s, lz = dx * B.s + dz * B.c;
        if (Math.abs(lx) < B.hx + 0.05 && Math.abs(lz) < B.hz + 0.05){ hit = { o, q }; break; } } if (hit) break; }
    // yurish xaritasi bor modellar (bino, diorama): mashina faqat haqiqiy devor/qattiq qismga uriladi, yo'lakda yuraveradi
    if (!hit && typeof walkReady === "function") for (const o of things){ if (o === car || !walkReady(o) || !walkNear(o, tip.x, tip.z)) continue;
      for (const q of pts) if (walkBlocked(o, q.x, q.z, car.pos.y, 0.45, Math.min(1.3, C.size.y))){ hit = { o, q }; break; } if (hit) break; }
    if (!hit && (Math.abs(tip.x) > LIM - 0.2 || Math.abs(tip.z) > LIM - 0.2)) hit = { o: null, q: tip };
    if (!hit) continue;
    const sp = Math.abs(C.v), p = hit.q.clone(); p.y = C.size.y * 0.45;
    crImpact(car, p, f.clone().negate(), sp, hit.o);
    if (hit.o && hit.o.k.tree && sp > 8 && typeof topple === "function") topple(hit.o, f.clone());
    crToDyn(car, f.clone().multiplyScalar(-Math.min(3, sp * 0.15)), 0);
  }
  // boshqarilayotgan mashina boshqa mashinaga (turgan, yurayotgan yoki boshqarilayotgan) — aylangan qutilar kesishuvi
  const cars = things.filter(t => t.car && t.state !== "broken");
  for (const A of cars){ if (!(A.kin && now < A.kin) || Math.abs(A.car.v) < 2) continue;
    for (const B of cars){ if (B === A) continue; const hit = crObb(A, B); if (!hit) continue;
      const fa = V3(Math.sin(A.mesh.rotation.y), 0, Math.cos(A.mesh.rotation.y)), va = fa.clone().multiplyScalar(A.car.v);
      const vb = B.kin && now < B.kin ? V3(Math.sin(B.mesh.rotation.y), 0, Math.cos(B.mesh.rotation.y)).multiplyScalar(B.car.v) : (B.body ? V3(B.body.velocity.x, 0, B.body.velocity.z) : V3());
      const close = va.clone().sub(vb).dot(hit.n); if (close < 1) continue;
      crImpact(A, hit.pa, hit.n.clone().negate(), close, B); crImpact(B, hit.pb, hit.n.clone(), close, A);
      // impuls: urilgan mashina itariladi va aylanadi, uruvchi sekinlaydi
      const lever = hit.pb.clone().sub(B.pos).setY(0), spin = (lever.x * hit.n.z - lever.z * hit.n.x) * close * 0.35;
      const pushB = vb.clone().addScaledVector(hit.n, close * 0.75).add(V3(0, Math.min(2.5, close * 0.08), 0));
      crToDyn(B, pushB, 0); if (B.body) B.body.angularVelocity.set(0, Math.max(-4, Math.min(4, spin)), 0);
      crToDyn(A, va.clone().addScaledVector(hit.n, -close * 0.55), 0);
      break; } }
}
// ikki aylangan to'g'ri to'rtburchak (yuqoridan) kesishadimi: n — A dan B ga, pa/pb — har biridagi tegish nuqtasi
function crObb(A, B){
  const box = t => { const y = t.mesh.rotation.y, C = t.car; return { c: V3(t.pos.x, 0, t.pos.z), u: V3(Math.cos(y), 0, -Math.sin(y)), w: V3(Math.sin(y), 0, Math.cos(y)), hx: C.size.x / 2, hz: C.size.z / 2 }; };
  const a = box(A), b = box(B), d = b.c.clone().sub(a.c); if (d.length() > Math.hypot(a.hx, a.hz) + Math.hypot(b.hx, b.hz)) return null;
  let best = 1e9, n = null;
  for (const ax of [a.u, a.w, b.u, b.w]){
    const ra = a.hx * Math.abs(ax.dot(a.u)) + a.hz * Math.abs(ax.dot(a.w)), rb = b.hx * Math.abs(ax.dot(b.u)) + b.hz * Math.abs(ax.dot(b.w)), dd = d.dot(ax), ov = ra + rb - Math.abs(dd);
    if (ov <= 0) return null; if (ov < best){ best = ov; n = ax.clone().multiplyScalar(Math.sign(dd) || 1); } }
  const clampTo = (o, p) => { const q = p.clone().sub(o.c), x = Math.max(-o.hx, Math.min(o.hx, q.dot(o.u))), z = Math.max(-o.hz, Math.min(o.hz, q.dot(o.w))); return o.c.clone().addScaledVector(o.u, x).addScaledVector(o.w, z); };
  const pa = clampTo(a, b.c), pb = clampTo(b, a.c); pa.y = A.car.size.y * 0.45; pb.y = B.car.size.y * 0.45;
  return { n, pa, pb, depth: best };
}
{ const base = simStep; simStep = function(dt){ base(dt); if (dt > 0){ crAfterPhysics(); crKinTick(); crRunsTick(dt); crSmokeTick(dt); } }; }
// og'ir mashinani uchib kelgan odam yoki yengil narsa havoga otib yubormasin (haydovchi ham tushib qolmasin)
{ const base = bump; bump = function(th, dir, speed, by){ if (th && th.car && speed < 12 && !(by && by.car)) return; return base(th, dir, speed, by); }; }
// tuzatish: «Boshlang'ich holat» va 🔧
{ const r0 = Thing.prototype.reset; Thing.prototype.reset = function(){ if (this.dmg) crRepair(this); this.crashStop = 0; return r0.call(this); }; }
// dvigateli o'chgan mashina yurmaydi; urilgan zahoti haydash to'xtaydi
{ const base = actDrive; actDrive = function(car, target, dist, back){ const a = base(car, target, dist, back), st = a.start ? a.start.bind(a) : null, up = a.update.bind(a); let t0 = 0;
  a.start = function(c){ t0 = now; if (car.dmg && car.dmg.dead){ fx(car.pos, car.h + 0.6, "Dvigatel ishlamayapti", 0x555555); this.done = true; return; } if (st) st(c); };
  a.update = function(c, dt){ if (car.crashStop && car.crashStop >= t0){ this.done = true; return null; } return up(c, dt); }; return a; }; }
// personaj: mashina tezligiga qarab kuchliroq uloqtiriladi (tez bo'lsa havoga uchadi), keyin o'zi turadi
{ const R0 = Char.prototype.react; Char.prototype.react = function(from, kind, dirIn){
  const car = from && from.inCar && from.inCar.car && from.inCar.car.car ? from.inCar.car : (from && from.car ? from : null), sp = car ? Math.abs(car.car.v) : 0;
  const r = R0.call(this, from, kind, dirIn); if (r === false || !car || sp < 3) return r;
  const dir = (dirIn ? dirIn.clone() : this.pos.clone().sub(car.pos)).setY(0).normalize();
  if (sp > 8 && !this.flying && !this.inCar){ this.action = null; this.queue = []; this.flying = { v: dir.multiplyScalar(sp * 0.55).add(V3(0, 2.5 + sp * 0.25, 0)), by: null, yaw: Math.random() * 6.28, t: 0 }; fx(this.pos, this.height + 0.4, "😵 Aaa!", 0x2f63c9); }
  else this.knock.multiplyScalar(Math.min(2.5, Math.max(1, sp / 5)));
  if (CR.on && car.car){ const f = V3(Math.sin(car.mesh.rotation.y), 0, Math.cos(car.mesh.rotation.y)), p = car.pos.clone().addScaledVector(f, car.car.size.z / 2); p.y = 0.7; crImpact(car, p, f.negate(), Math.min(9, sp * 0.3), this); }
  return r; }; }

/* ---------- 💥 halokat sinovi: mashinani nishonga tez haydab urish (haydovchisiz ham) ---------- */
function crRun(car, target, kmh, driver){
  if (!car || !car.car) return null; if (car.dmg && car.dmg.dead){ fx(car.pos, car.h + 0.6, "Dvigatel ishlamayapti", 0x555555); return null; }
  CR.runs = CR.runs.filter(r => r.car !== car);
  const R = { car, target, vmax: Math.max(3, kmh / 3.6), v: 0, t: 0, t0: now, driver, moved: 0, ended: false,
    aim: target && target.pos ? target.pos.clone() : car.pos.clone().add(V3(Math.sin(car.mesh.rotation.y), 0, Math.cos(car.mesh.rotation.y)).multiplyScalar(40)) };
  car.state = "rest"; car.crashStop = 0; CR.runs.push(R); return R;
}
function crRunsTick(dt){
  for (let i = CR.runs.length - 1; i >= 0; i--){ const R = CR.runs[i], car = R.car; R.t += dt;
    const stop = () => { R.ended = true; CR.runs.splice(i, 1); };
    if (!things.includes(car) || (car.crashStop && car.crashStop >= R.t0) || car.state === "broken"){ stop(); continue; }
    if (R.t > 25){ crToDyn(car, null, 0.5); stop(); continue; }
    if (R.target && R.target.pos && (R.target.isChar ? R.target.onStage : things.includes(R.target))) R.aim.copy(R.target.pos);
    const dx = R.aim.x - car.pos.x, dz = R.aim.z - car.pos.z, dist = Math.hypot(dx, dz);
    if (dist > 3){ let dy = Math.atan2(dx, dz) - car.mesh.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); car.mesh.rotation.y += Math.max(-1, Math.min(1, dy * 2.5)) * dt * Math.min(1.6, 0.4 + R.v * 0.12); }
    R.v = Math.min(R.vmax, R.v + dt * Math.max(8, R.vmax / 2.2));   // ~2 soniyada belgilangan tezlikka chiqadi
    const f = V3(Math.sin(car.mesh.rotation.y), 0, Math.cos(car.mesh.rotation.y)), step = R.v * dt;
    car.pos.addScaledVector(f, step); R.moved += step; car.kin = now + 0.25;
    car.pos.x = Math.max(-LIM, Math.min(LIM, car.pos.x)); car.pos.z = Math.max(-LIM, Math.min(LIM, car.pos.z));
    const front = car.pos.clone().addScaledVector(f, car.car.size.z / 2 - 0.2), side = V3(f.z, 0, -f.x);
    for (const o of cast){ if ((car.riders || []).includes(o) || o.flying || o.carriedBy || o.inCar) continue;
      const rel = o.pos.clone().sub(front), ahead = rel.dot(f), lat = Math.abs(rel.dot(side));
      if (ahead > -car.car.size.z * 0.5 && ahead < 0.5 && lat < car.car.size.x / 2 + 0.25 && R.v > 1.5 && now - (o.__crHit || -9) > 0.6){ o.__crHit = now;
        o.react(R.driver || car, "heavy", f.clone()); fx(o.pos, o.height, "BUM!");
        if (o === R.target){ R.hitTarget = true; } } }
    if (R.hitTarget){ crToDyn(car, null, 0.45); stop(); continue; }   // nishondagi odamni urdi — tormoz bosadi, quvib ketmaydi
    for (const th of things){ if (th === car || th.car || th.isStatic || th.state === "broken" || th.state === "held") continue;
      if (Math.hypot(th.pos.x - front.x, th.pos.z - front.z) < th.r + 0.45) bump(th, f.clone(), R.v * 1.2, car); }
    // nishondan o'tib ketsa — sekinlab to'xtaydi
    if (R.target && dist < 0.5 && !R.target.car){ crToDyn(car, null, 0.6); stop(); continue; }
  }
}
// ssenariy: «A mashinani B ga tez haydab ursin», «A mashinani daraxtga 80 km tezlikda urib yuborsin»
{ const base = parseLine; parseLine = function(l, no, ctx){ const r = base(l, no, ctx);
  const crashy = /(ursin|urib|urilsin|uril|to['‘’`]?qnash|halokat|crash|\bram\b|smash)/i.test(l), carWord = /mashina|avtomobil|\bcar\b/i.test(l) || Object.values(KINDS).some(k => k.car && k.al && k.al.some(a => a.length > 2 && l.toLowerCase().includes(a)));
  if (r && r.steps && crashy && (/hayda|drive/i.test(l) || carWord)){
    const km = l.match(/(\d{2,3})\s*(km|км)/i), kmh = km ? +km[1] : /juda\s+tez|very fast/i.test(l) ? 95 : 60;
    for (const st of r.steps) for (const c of (st.cmds || [])){
      if (c.verb !== "drive" && carWord && ["punch", "kick", "attack", "smash", "push", "throw"].includes(c.verb)) c.verb = "drive";   // «mashinani B ga urib yuborsin»
      if (c.verb === "drive"){ c.crash = true; c.kmh = kmh; } } }
  return r; }; }
{ const base = actionsFor; actionsFor = function(c, cmd){ const a = base(c, cmd);
  if (!cmd || cmd.verb !== "drive" || !cmd.crash || !a || !a.length) return a;
  const drv = a[a.length - 1], car = c.inCar ? c.inCar.car : null, kmh = cmd.kmh;
  a[a.length - 1] = { done: false, run: null, update(ch, dt){
      if (!this.run){ const cr = ch.inCar && ch.inCar.car;
        this.run = crRun(cr, crTargetOf(cmd, ch, cr), kmh, ch); if (!this.run){ this.done = true; return null; } }
      if (this.run.ended) this.done = true; return null; } };
  return a; }; }
function crTargetOf(cmd, c, car){ for (const ref of [cmd.dest, cmd.obj]){ if (!ref) continue; let r = null; try { r = resolve(ref, c); } catch (e){} if (r && r !== car && r !== c) return r; } return null; }
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
  const add = `💥 Halokat: "A mashinani B ga tez haydab ursin", "A mashinani daraxtga 80 km tezlikda haydab urib yuborsin", "A mashinani bmw m4 1 ga haydab ursin" — mashina eziladi, oyna yoriladi; qatorda "mashina"/"hayda" va "ur" bo'lsin, tezlik "N km".\n\n`;
  return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }

/* ---------- panel ---------- */
(function crUiBuild(){
  const sec = document.createElement("section"); sec.className = "block"; sec.setAttribute("aria-labelledby", "h-crash");
  sec.innerHTML = `<h2 id="h-crash">💥 Halokat va shikast <small>mashinalar eziladi, oyna yoriladi</small></h2>
    <label class="row" style="gap:6px"><input type="checkbox" id="crOn"> Shikastlanish yoqilgan</label>
    <div class="row" style="gap:6px;align-items:center"><span>Kuzov:</span><select id="crSoft"><option value="1.7">yumshoq — ko'p eziladi</option><option value="1">oddiy</option><option value="0.55">mustahkam</option></select></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px"><span>Halokat sinovi:</span><select id="crCar" style="min-width:130px"></select><span>→</span><select id="crTgt" style="min-width:130px"></select></div>
    <div class="row" style="gap:6px;align-items:center"><span>Tezlik</span><input type="range" id="crKmh" min="20" max="140" step="5" value="60" style="flex:1"><b id="crKmhV">60 km/soat</b></div>
    <div class="row" style="gap:6px;flex-wrap:wrap"><button class="primary" id="crGo">💥 Urish</button><button class="small" id="crFix">🔧 Tanlanganni tuzatish</button><button class="small" id="crFixAll">🔧 Hammasini tuzatish</button></div>
    <div class="msg" id="crMsg">Ssenariyda: «A mashinani B ga tez haydab ursin» yoki «… 90 km tezlikda urib yuborsin». «Boshlang'ich holat» hamma mashinani tuzatadi.</div>`;
  const after = $("scnBox") || ($("cmdMsg") && $("cmdMsg").closest("section")); if (after) after.after(sec); else document.querySelector("aside").appendChild(sec);
  $("crOn").checked = CR.on; $("crOn").onchange = e => { CR.on = e.target.checked; crSave(); };
  $("crSoft").value = String(CR.soft); if (!$("crSoft").value) $("crSoft").value = "1"; $("crSoft").onchange = e => { CR.soft = +e.target.value; crSave(); };
  $("crKmh").oninput = () => $("crKmhV").textContent = $("crKmh").value + " km/soat";
  const lists = () => { const cars = things.filter(t => t.car && t.state !== "broken"), cv = $("crCar").value, tv = $("crTgt").value;
    $("crCar").innerHTML = cars.length ? cars.map(t => `<option value="${t.kind}:${t.n}">${t.k.uz} ${t.n}</option>`).join("") : `<option value="">— sahnada mashina yo'q —</option>`;
    const tg = [`<option value="">to'g'ri oldinga (maydon chetigacha)</option>`].concat(things.filter(t => t.state !== "broken" && !t.env).map(t => `<option value="T:${t.kind}:${t.n}">${t.k.uz} ${t.n}</option>`), cast.filter(c => c.onStage).map(c => `<option value="C:${c.letter}">${c.letter} (personaj)</option>`));
    $("crTgt").innerHTML = tg.join(""); if ([...$("crCar").options].some(o => o.value === cv)) $("crCar").value = cv; if ([...$("crTgt").options].some(o => o.value === tv)) $("crTgt").value = tv; };
  $("crCar").onfocus = lists; $("crTgt").onfocus = lists; $("crCar").onpointerdown = lists; $("crTgt").onpointerdown = lists; setInterval(() => { if (document.activeElement !== $("crCar") && document.activeElement !== $("crTgt")) lists(); }, 1500); lists();
  const byVal = v => { if (!v) return null; if (v.startsWith("C:")) return cast.find(c => c.letter === v.slice(2)) || null; const [, k, n] = v.match(/^T?:?([^:]+):(\d+)$/) || []; return things.find(t => t.kind === k && String(t.n) === n) || null; };
  $("crGo").onclick = () => { const car = byVal(":" + $("crCar").value) || (selected && selected.car ? selected : null);
    if (!car) return setMsg("crMsg", "Avval 🏎 Mashinalar papkasidan mashina qo'shing.", "err");
    if (car.state === "flying"){ car.state = "rest"; }
    const tgt = byVal($("crTgt").value); if (tgt === car) return setMsg("crMsg", "Nishon mashinaning o'zi bo'lmasin.", "err");
    const R = crRun(car, tgt, +$("crKmh").value, null); setMsg("crMsg", R ? `💥 ${car.k.uz} ${car.n} → ${tgt ? (tgt.isChar ? tgt.letter : tgt.k.uz + " " + tgt.n) : "oldinga"}, ${$("crKmh").value} km/soat` : "Bu mashina yura olmaydi (dvigatel o'chgan) — 🔧 bilan tuzating.", R ? "ok" : "err"); };
  $("crFix").onclick = () => { const t = selected && selected.car ? selected : byVal(":" + $("crCar").value); if (!t) return setMsg("crMsg", "Mashinani tanlang.", "err"); t.reset(); setMsg("crMsg", `🔧 ${t.k.uz} ${t.n} tuzatildi.`, "ok"); };
  $("crFixAll").onclick = () => { let n = 0; for (const t of things) if (t.dmg){ t.reset(); n++; } setMsg("crMsg", n ? `🔧 ${n} ta mashina tuzatildi.` : "Shikastlangan mashina yo'q.", "ok"); };
})();
