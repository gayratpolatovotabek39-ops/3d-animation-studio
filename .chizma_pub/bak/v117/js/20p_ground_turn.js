/* ================= ⤓ Modellar yerda tursin + ⟲ burish to'g'ri ishlasin ================= */
// 1) Yangi qo'shilgan yoki "Boshlang'ich holat"ga qaytgan narsa o'sha joydagi polga qo'yiladi (yer shakli, bloklar ham hisobga olinadi).
{ const r0 = Thing.prototype.reset; Thing.prototype.reset = function(){
    const h = this.home;
    if (h && !h.lift && typeof thFloorAt === "function") h.y = thFloorAt(this, h.x, h.z, (h.y || 0) + 1.3);
    return r0.call(this); }; }

// 2) Tinch turgan narsa ostida pol bo'lmasa (yer o'yilgan, ostidagi narsa olib ketilgan) — tushadi; yerga kirib qolgan bo'lsa — chiqadi.
function thSettle(){
  if (typeof recording !== "undefined" && recording) return;
  for (const th of things){
    if (!th.home || th.home.lift || th.home.q || th.__tfHold) continue;
    if (th.state !== "rest" || th.dragging || th.holder || (th.kin && now < th.kin)) continue;
    if (th.mon && (th.mon.act || th.mon.q.length || th.mon.air)) continue;            // yurayotgan maxluq o'zi yerga tushadi
    if (th.riders && th.riders.some(Boolean)) continue;
    const b = th.body, y = th.mesh.position.y, fl = thFloorAt(th, th.pos.x, th.pos.z, y + 0.3);
    if (Math.abs(y - fl) < 0.04) continue;
    const dyn = b && b.world && !th.isStatic && b.type !== KIN;
    if (dyn && y > fl){ if (b.sleepState === CANNON.Body.SLEEPING) b.wakeUp(); continue; }   // fizika o'zi tushiradi (boshqa narsa ustida bo'lsa — qoladi)
    th.mesh.position.y = fl; th.home.y = fl;
    if (b) physReset(th);
  }
}
setInterval(thSettle, 400);

// 3) ⟲ / ⟳ tugmalari: belgilangan hamma narsani o'z joyida buradi (fizika, maxluq yo'nalishi va "↶ Ortga" bilan birga).
//    Oddiy bosish — 45°, Shift bilan — 15°.
function turnSel(a){
  const list = typeof tfList === "function" && tfCanUse() ? tfList().filter(x => !x.isPart) : [];
  if (!list.length && selected) list.push(selected);
  if (!list.length) return setMsg("cmdMsg", "Avval personaj yoki narsani tanlang.", "err");
  if (tfCanUse() && tfList().length && !tfList().some(x => x.isPart) && tfStart("rot")){
    const rot = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), a);
    TF.items.forEach((it, i) => tfSetOne(it, TF.snap[i], V3(), rot, V3(1, 1, 1)));
    TF.line.visible = false; tfFinish(true); return; }
  for (const it of list){ // kamera rejimi yoki yozish paytida ham ishlasin
    const o = it.isChar ? it.root : it.mesh, q = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), a).multiply(o.quaternion);
    o.quaternion.copy(q); const e = new THREE.Euler().setFromQuaternion(q, "YXZ");
    if (it.isChar){ it.yawTarget = null; it.home.yaw = e.y; continue; }
    it.home.yaw = e.y; if (it.home.q) it.home.q = [q.x, q.y, q.z, q.w];
    if (it.mon){ it.mon.yaw = e.y; it.mon.lastQ = null; }
    if (typeof tfFixBody === "function") tfFixBody(it); else if (it.body) physReset(it);
  }
}
{ const step = e => (e && e.shiftKey ? 15 : 45) * DEG;
  $("rotL").onclick = e => turnSel(step(e)); $("rotR").onclick = e => turnSel(-step(e));
  $("rotL").title = "Tanlanganni chapga burish (45°, Shift bilan 15°)"; $("rotR").title = "Tanlanganni o'ngga burish (45°, Shift bilan 15°)"; }

// 4) Modelning to'qnashuv qutisi uning haqiqiy asosiga (oyoq iziga) siljitiladi — daraxtda tanasi, binoda poydevori.
{ const base = physShape; physShape = function(th, w, h, d){ base(th, w, h, d);
    const F = th && th.__foot, b = th && th.body; if (!F || !b || !b.shapeOffsets.length) return;
    const k = th.mesh ? th.mesh.scale.x : 1; b.shapeOffsets[0].set(F.ox * k, b.shapeOffsets[0].y, F.oz * k); b.updateBoundingRadius && b.updateBoundingRadius(); b.aabbNeedsUpdate = true; }; }

// 5) Personajlar va yurayotgan maxluqlar bino, daraxt, eshik kabi qo'zg'almas modellar ichidan o'tib ketmaydi.
function solidFoot(th){
  const F = th.__foot; if (!F || !th.isStatic || th.k.walkin || th.state === "broken" || th.state === "held" || !th.mesh.visible) return null;
  const k = th.mesh.scale.x, yaw = new THREE.Euler().setFromQuaternion(th.mesh.quaternion, "YXZ").y, c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: th.pos.x + (F.ox * c + F.oz * s) * k, z: th.pos.z + (-F.ox * s + F.oz * c) * k, hx: F.sx * k / 2, hz: F.sz * k / 2, c, s, y0: th.pos.y, y1: th.pos.y + th.h };
}
function pushOutOf(p, footY, r, B){
  if (footY > B.y1 - 0.3 || footY < B.y0 - 1) return false;
  const dx = p.x - B.x, dz = p.z - B.z, lx = dx * B.c - dz * B.s, lz = dx * B.s + dz * B.c, ex = B.hx + r, ez = B.hz + r;
  if (Math.abs(lx) >= ex || Math.abs(lz) >= ez) return false;
  let nx = lx, nz = lz; if (ex - Math.abs(lx) < ez - Math.abs(lz)) nx = Math.sign(lx || 1) * ex; else nz = Math.sign(lz || 1) * ez;
  p.x = B.x + nx * B.c + nz * B.s; p.z = B.z - nx * B.s + nz * B.c; return true;
}
function solidTick(){
  const solids = []; for (const th of things){ const B = solidFoot(th); if (B) solids.push([th, B]); }
  if (!solids.length) return;
  for (const c of cast){ if (!c.onStage || c.flying || c.carriedBy || c.inCar) continue;
    for (const [, B] of solids) pushOutOf(c.pos, c.pos.y, (c.r || 0.3) * 0.9, B); }
  for (const th of things){ if (!th.mon || th.isStatic || th.state === "held") continue; const r = Math.max(0.25, Math.min(th.r || 0.4, 1.2) * 0.8);
    for (const [o, B] of solids) if (o !== th) pushOutOf(th.mesh.position, th.mesh.position.y, r, B); }
}
// tik turadigan maxluqlar: zarbadan siljiydi, lekin aylanib-ag'darilmaydi (faqat o'z yo'nalishi saqlanadi)
function uprightTick(){ for (const th of things){ const b = th.body; if (!b || !b.fixedRotation || th.isStatic) continue;
  b.angularVelocity.set(0, 0, 0); const q = b.quaternion; if (Math.abs(q.x) > 1e-4 || Math.abs(q.z) > 1e-4){ const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w), "YXZ"); b.quaternion.setFromEuler(0, e.y, 0, "YXZ"); } } }
{ const base = simStep; simStep = function(dt){ uprightTick(); base(dt); if (dt > 0){ uprightTick(); solidTick(); } }; }

// 6) Uzun nomli model tugmalari panel chetidan chiqib ketmasin
{ const st = document.createElement("style"); st.textContent = ".palette button{max-width:100%;white-space:normal;overflow-wrap:anywhere;text-align:center}"; document.head.appendChild(st); }
