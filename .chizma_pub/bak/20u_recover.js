/* ================= 🤕 Zarba, yiqilish va o'rnidan turish — barcha odam va maxluqlar uchun =================
   • Odam/personaj-maxluq zarbadan, mashinadan yoki uloqtirilib yiqilsa — bir oz yotib, o'zi turadi (gandiraklab, "uff" deb).
     Ssenariyda «yiqilsin / uxlasin» deb atay yotqizilgan personaj esa o'zi turmaydi.
   • 3D maxluqlar (narsa sifatida qo'shilganlar): musht/tepki ularga ham tegadi, kuchli zarba (tepki, mashina, og'ir narsa) yiqitadi,
     keyin o'zlari turadi. */
const KD = { wake: [1.3, 2.4] };
const kdLater = (c, k) => { c._kdUntil = now + (KD.wake[0] + Math.random() * (KD.wake[1] - KD.wake[0])) * (k || 1) * (c.hp != null && c.hp < 35 ? 1.6 : 1); };

// 1) odam: zarbadan yiqilish va uchib kelib qo'nish — "taqillatib yiqitilgan" deb belgilanadi
{ const base = actFall; actFall = function(fromHit){ const a = base(fromHit); if (!fromHit) return a;
  const u0 = a.update; a.update = function(c, dt){ const p = u0.call(this, c, dt); if (this.done && !this._kd){ this._kd = true; kdLater(c); } return p; }; return a; }; }
{ const base = flyBody; flyBody = function(c, dt){ const was = !!c.flying; const r = base(c, dt); if (was && !c.flying && c.lying) kdLater(c, 1.15); return r; }; }
// buyruq bilan yotqizilgan (yiqilsin, uxlasin) yoki boshqa harakat boshlangan bo'lsa — belgi o'chadi
{ const base = Char.prototype.reset; Char.prototype.reset = function(){ this._kdUntil = 0; return base.apply(this, arguments); }; }
const KD_SAY = ["Uff…", "Voy…", "😵", "Oh-oh…", "Aaah…"];
function kdTick(){
  for (const c of cast){
    if (!c._kdUntil) continue;
    if (!c.onStage || !c.lying){ c._kdUntil = 0; continue; }
    if (c.carriedBy || c.flying || c.inCar || c.action || c.queue.length || now < c._kdUntil) continue;
    if (c.hp != null && c.hp <= 0) c.hp = 35;            // hushidan ketgan bo'lsa ham, bir ozdan keyin turadi
    c._kdUntil = 0;
    if (Math.random() < 0.7) fx(c.pos, (c.height || 1.7) * 0.5, KD_SAY[Math.floor(Math.random() * KD_SAY.length)], 0x6a6f78);
    const g = actGetup(); g.kind = "getup"; c.action = g; g.start(c);
    // turgandan keyin biroz gandiraklaydi (shikastlangan)
    c.queue.push(Object.assign(actHit(), { kind: "dizzy" }));
  }
}

// 2) 3D maxluqlar: oldidagi maxluqqa ham musht/tepki tegadi
{ const base = strike; strike = function(c, target, kind, reach){
  if (!target && typeof isMon === "function"){
    const f = c.forward(); let hasChar = false;
    for (const o of cast){ if (o === c || o.carriedBy || o.flying || !o.onStage) continue; if (c.dist(o) <= reach && o.pos.clone().sub(c.pos).setY(0).normalize().dot(f) > 0.5){ hasChar = true; break; } }
    if (!hasChar){ let best = null, bd = 1e9;
      for (const th of things){ if (!isMon(th) || th.state === "broken") continue; const v = th.pos.clone().sub(c.pos).setY(0), d = v.length() - (th.r || 0.5);
        if (d <= reach && d < bd && v.normalize().dot(f) > 0.35){ best = th; bd = d; } }
      if (best) target = best; } }
  const r = base(c, target, kind, reach);
  // tepki yoki kuchli zarba maxluqni ba'zan yiqitadi
  if (target && target.isThing && typeof isMon === "function" && isMon(target) && target.mon && target.mon.hp > 0 && !target.mon.down){
    const p = kind === "kick" ? 0.3 : kind === "heavy" || kind === "launch" ? 0.6 : 0.05;
    if (Math.random() < p) monFall(target, target.pos.clone().sub(c.pos), 1.6 + Math.random()); }
  return r; }; }
// mashina, uchib kelgan og'ir narsa — maxluq yiqiladi (tezlikka qarab uzoqroq yotadi), keyin o'zi turadi
{ const base = bump; bump = function(th, dir, speed, by){
  const r = base(th, dir, speed, by);
  if (typeof isMon === "function" && isMon(th) && th.mon && th.mon.hp > 0 && !th.mon.down && speed >= 9){
    const d = (dir ? dir.clone() : th.pos.clone().sub(by && by.pos ? by.pos : th.pos.clone().add(V3(0, 0, -1)))).setY(0);
    monFall(th, d.lengthSq() > 1e-6 ? d : null, Math.min(4.5, 1.5 + speed * 0.12)); fx(th.pos, th.h, "GURS!", 0x8a5a2b); }
  return r; }; }

{ const base = simStep; simStep = function(dt){ base(dt); if (dt > 0) kdTick(); }; }
