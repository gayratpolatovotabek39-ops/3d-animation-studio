/* ================= 🚗 Mashinani o'zingiz haydash (personaj kabi 1/2/3-shaxs rejimida) =================
   Mashinani tanlang (yoki mashinada o'tirgan personajni) → tepadan 1-, 2- yoki 3-shaxs.
   W — gaz, S — tormoz/orqaga, A/D — rul, Shift — turbo, Probel — qo'l tormozi. To'qnashuv va shikast — halokat tizimidan. */
const CD = { car: null, v: 0, steer: 0, hb: false, pov: null, hudHtml: null };
function cdCarOf(x){
  if (!x) return null;
  if (x.isThing && x.k && x.k.car && x.state !== "broken" && things.includes(x)) return x;
  if (x.isChar && x.inCar && x.inCar.car && things.includes(x.inCar.car)) return x.inCar.car;
  return null;
}
const CD_VIEW = { "1": "kapot ustidan", "2": "oldidan", "3": "orqasidan" };
function cdHudText(car){
  const top = document.querySelector("#gameHud .hudTop"); if (!top) return;
  if (car){ if (CD.hudHtml == null) CD.hudHtml = top.innerHTML;
    top.innerHTML = `<b id="hudWho"></b> <span id="hudMode"></span> · W gaz, S tormoz/orqaga, A/D rul, Shift turbo, Probel qo'l tormozi`;
    $("hudWho").textContent = "🚗 " + car.k.uz; }
  else if (CD.hudHtml != null){ top.innerHTML = CD.hudHtml; CD.hudHtml = null; }
  // pastdagi tugmalar: «Sakra» → qo'l tormozi
  const jb = document.querySelector('#gameHud .acts button[data-k=" "]'); if (jb) jb.textContent = car ? "Tormoz" : "Sakra";
  document.querySelectorAll('#gameHud .acts button:not([data-k=" "]):not([data-k="shift"])').forEach(b => b.hidden = !!car);
  const sb = document.querySelector('#gameHud .acts button[data-k="shift"]'); if (sb) sb.textContent = car ? "Turbo" : "Yugur";
}
{ const base = setView; setView = function(v){
    const car = v !== "free" ? (cdCarOf(selected) || (CD.car && cdCarOf(CD.car)) || cdCarOf(player)) : null;
    if (!car){ if (CD.car){ CD.car = null; CD.pov = null; cdHudText(null); } base(v); return; }
    if (opMode) setOp(false);
    viewMode = v;
    document.querySelectorAll("#viewSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === v ? "true" : "false"));
    for (const k in keys) keys[k] = false;
    if (CD.car !== car){ CD.v = 0; CD.steer = 0; }
    CD.car = car; CD.pov = { __car: car, onStage: true }; CD.hb = false;
    player = null; scriptPov = null; camFollow = null; camMove = null;
    $("gameHud").hidden = false; controls.enabled = false; cdHudText(car);
    if (typeof mrUi === "function") mrUi();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }; }
document.querySelectorAll("#viewSeg button").forEach(b => b.onclick = () => setView(b.dataset.view));
{ const base = gameTick; gameTick = function(){
    if (CD.car){ if (viewMode === "free") { CD.car = null; cdHudText(null); return; }
      if (!cdCarOf(CD.car)) setView("free"); return; }
    base(); }; }
{ const base = activePov; activePov = function(){ if (CD.car && viewMode !== "free") return { c: CD.pov, mode: viewMode }; return base(); }; }
{ const base = povPose; povPose = function(c, mode){ if (!c || !c.__car) return base(c, mode);
    const car = c.__car, S = car.car ? car.car.size : V3(1.9, 1.4, 4.4), yaw = car.mesh.rotation.y, f = V3(Math.sin(yaw), 0, Math.cos(yaw)), p = car.mesh.position;
    if (mode === "1"){ // kapot ustidan (oyna ichidan qaraganda modelning qora shishasi ko'rinishni to'sadi)
      const pos = p.clone().addScaledVector(f, S.z * 0.22).add(V3(0, S.y * 0.98 + 0.08, 0)); return { pos, tgt: pos.clone().addScaledVector(f, 10).add(V3(0, -0.55, 0)) }; }
    if (mode === "2") return { pos: p.clone().addScaledVector(f, S.z / 2 + 3.6).add(V3(0, S.y * 0.95, 0)), tgt: p.clone().add(V3(0, S.y * 0.5, 0)) };
    // orqadan: tezlik oshgani sari biroz uzoqlashadi
    const back = S.z / 2 + 4.2 + Math.min(2.5, Math.abs(CD.v) * 0.08);
    return { pos: p.clone().addScaledVector(f, -back).add(V3(0, S.y + 1.15, 0)), tgt: p.clone().addScaledVector(f, 3).add(V3(0, S.y * 0.6, 0)) }; }; }
// qo'l tormozi: Probel (o'yin rejimidagi sakrash o'rniga)
window.addEventListener("keydown", e => { if (!CD.car || viewMode === "free" || typing()) return; if (e.code === "Space"){ e.preventDefault(); e.stopImmediatePropagation(); CD.hb = true; } }, true);
window.addEventListener("keyup", e => { if (e.code === "Space") CD.hb = false; });
{ const jb = document.querySelector('#gameHud .acts button[data-k=" "]');
  if (jb){ jb.addEventListener("pointerdown", e => { if (CD.car){ CD.hb = true; e.stopImmediatePropagation(); } }, true);
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) jb.addEventListener(ev, () => { CD.hb = false; }); } }
function cdTick(dt){
  const car = CD.car; if (!car || viewMode === "free" || dt <= 0) return;
  if (car.state !== "rest"){ CD.v = 0; return; }                       // urilib uchib ketgan — yerga tushguncha kutamiz
  const S = car.car ? car.car.size : V3(1.9, 1.4, 4.4), dead = car.dmg && car.dmg.dead;
  const fw = dead ? 0 : (keys.w ? 1 : 0) - (keys.s ? 1 : 0), tr = (keys.a ? 1 : 0) - (keys.d ? 1 : 0), turbo = keys.shift || runLock;
  const vmax = turbo ? 38 : 22, acc = turbo ? 10 : 7, sgn = Math.sign(CD.v);
  if (fw > 0){ if (CD.v < -0.1) CD.v = Math.min(0, CD.v + 14 * dt); else if (CD.v < vmax) CD.v = Math.min(vmax, CD.v + acc * dt * (1 - 0.6 * CD.v / vmax)); else CD.v = Math.max(vmax, CD.v - 6 * dt); }
  else if (fw < 0){ if (CD.v > 0.1) CD.v = Math.max(0, CD.v - 14 * dt); else CD.v = Math.max(-7, CD.v - 5 * dt); }
  else CD.v -= sgn * Math.min(Math.abs(CD.v), 2.5 * dt);
  if (CD.hb) CD.v -= Math.sign(CD.v) * Math.min(Math.abs(CD.v), 16 * dt);
  const want = tr * 0.55 / (1 + Math.abs(CD.v) / 18); CD.steer += (want - CD.steer) * Math.min(1, dt * 5);
  const wb = Math.max(1.5, S.z * 0.6); car.mesh.rotation.y += CD.v / wb * Math.tan(CD.steer) * dt * (CD.hb && Math.abs(CD.v) > 6 ? 1.6 : 1);
  if (Math.abs(CD.v) < 0.01){ CD.v = 0; }
  const yaw = car.mesh.rotation.y, f = V3(Math.sin(yaw), 0, Math.cos(yaw)), step = CD.v * dt;
  if (CD.v !== 0 || Math.abs(CD.steer) > 0.01){ car.pos.addScaledVector(f, step); car.kin = now + 0.25; }
  car.pos.x = Math.max(-LIM, Math.min(LIM, car.pos.x)); car.pos.z = Math.max(-LIM, Math.min(LIM, car.pos.z));
  // oldidagi odam va buyumlar
  if (Math.abs(CD.v) > 1.5){
    const dir = f.clone().multiplyScalar(Math.sign(CD.v)), front = car.pos.clone().addScaledVector(dir, S.z / 2 - 0.2), side = V3(f.z, 0, -f.x), driver = (car.riders || []).find(Boolean) || car;
    for (const o of cast){ if ((car.riders || []).includes(o) || o.flying || o.carriedBy || o.inCar) continue;
      const rel = o.pos.clone().sub(front), ahead = rel.dot(dir), lat = Math.abs(rel.dot(side));
      if (ahead > -S.z * 0.5 && ahead < 0.5 && lat < S.x / 2 + 0.25 && now - (o.__crHit || -9) > 0.6){ o.__crHit = now; o.react(driver, "heavy", dir.clone()); fx(o.pos, o.height, "BUM!"); shake = Math.max(shake, 0.25); } }
    for (const th of things){ if (th === car || th.car || th.isStatic || th.state === "broken" || th.state === "held") continue;
      if (Math.hypot(th.pos.x - front.x, th.pos.z - front.z) < th.r + 0.45) bump(th, dir.clone(), Math.abs(CD.v) * 1.2, car); }
  }
  const hm = $("hudMode"); if (hm) hm.textContent = (CD_VIEW[viewMode] || "") + " · " + Math.round(Math.abs(CD.v) * 3.6) + " km/soat" + (CD.v < -0.3 ? " (orqaga)" : "") + (dead ? " · dvigatel ishlamayapti" : "");
}
{ const base = simStep; simStep = function(dt){ base(dt); cdTick(dt); }; }
// mashina tanlanganda — qanday haydashni eslatamiz
{ const base = select; select = function(x){ base(x);
    if (x && viewMode === "free" && cdCarOf(x) === x) setMsg("cmdMsg", "🚗 " + x.k.uz + " tanlandi. O'zingiz haydash uchun tepadagi «3-shaxs» (orqadan) yoki «1-shaxs» (kapot ustidan) ni bosing: W gaz, S tormoz, A/D rul, Shift turbo, Probel qo'l tormozi.", "ok"); }; }
