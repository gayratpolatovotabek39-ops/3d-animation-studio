/* ================= ↶ Ctrl+Z: oxirgi harakatni orqaga qaytarish =================
   Foydalanuvchi har gal sahnaga tegishidan (bosish, surish, tugma, klavisha, ssenariy) oldin sahna holati eslab qolinadi.
   Holat o'zgargan bo'lsa, u tarixga tushadi. Ctrl+Z eng oxirgisini tiklaydi: personajlar (sahnada/yo'q, joyi, yo'nalishi, joni),
   narsalar (bor/yo'q, joyi, burilishi, singan), monsterlar va tuzoqlar. */
const UNDO = { stack: [], pending: null, max: 40, busy: false };
function undoSnap(){
  const r = v => Math.round(v * 20) / 20;
  return {
    chars: chars.map(c => ({ c, on: c.onStage, x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: c.root.rotation.y, hp: c.hp, lying: !!c.lying })),
    things: things.map(t => ({ t, kind: t.kind, x: t.pos.x, y: t.pos.y, z: t.pos.z, q: t.mesh.quaternion.clone(), sc: t.mesh.scale.clone(), state: t.state, home: Object.assign({}, t.home), hp: t.mon ? t.mon.hp : null })),
    traps: typeof TRP !== "undefined" ? JSON.stringify(TRP.list.map(t => { const o = {}; for (const k in t) if (k !== "group" && k !== "isTrap" && typeof t[k] !== "object" && typeof t[k] !== "function") o[k] = t[k]; return o; })) : "[]",
    key: null, r };
}
function undoKey(s){
  if (s.key) return s.key; const r = s.r;
  return (s.key = s.chars.map(o => o.on ? [o.c.letter, r(o.x), r(o.y), r(o.z), r(o.yaw), o.hp, o.lying].join() : "").join("|") + "#" +
    s.things.map(o => [o.kind, r(o.x), r(o.y), r(o.z), r(o.q.x), r(o.q.y), r(o.q.z), r(o.sc.x), o.state === "broken" ? "b" : "", o.hp].join()).join("|") + "#" + s.traps);
}
function undoMark(){
  if (UNDO.busy || recording) return;
  const cur = undoSnap();
  if (UNDO.pending && undoKey(UNDO.pending) !== undoKey(cur)){ UNDO.stack.push(UNDO.pending); if (UNDO.stack.length > UNDO.max) UNDO.stack.shift(); }
  UNDO.pending = cur;
}
function undoRestore(s){
  UNDO.busy = true;
  try {
    if (runner.active) stopRunner();
    // personajlar
    for (const o of s.chars){ const c = o.c;
      if (!o.on){ if (c.onStage) takeOffStage(c); continue; }
      const h = Object.assign({}, c.home);
      if (!c.onStage) putOnStage(c, V3(o.x, 0, o.z));
      if (c.inCar && typeof ejectFromCar === "function") ejectFromCar(c);
      c.home.x = o.x; c.home.z = o.z; c.home.yaw = o.yaw; c.reset(); c.home.x = h.x; c.home.z = h.z; c.home.yaw = h.yaw;
      c.pos.y = o.y; c.gy = o.y; c.hp = o.hp; if (o.lying){ c.lying = true; c.cur = S.LIE; c.apply(); }
      if (c._hpBar) c._hpBar.s.visible = false; }
    // narsalar: keyin qo'shilganlarni olib tashlash, o'chirilganlarni qaytarish
    const keep = new Set(s.things.map(o => o.t));
    for (const t of things.slice()) if (!keep.has(t)) t.remove();
    for (const o of s.things){ let t = o.t;
      if (!things.includes(t)){ t = new Thing(o.kind, o.x, o.z, o.home.yaw); t.home = Object.assign({}, o.home); o.t = t;
        for (const st of UNDO.stack) for (const p of st.things) if (p.t === o.t0) p.t = t; }
      const h = Object.assign({}, o.home);
      t.home.x = o.x; t.home.z = o.z; t.home.y = o.y; t.home.yaw = new THREE.Euler().setFromQuaternion(o.q, "YXZ").y; t.home.q = Math.abs(o.q.x) + Math.abs(o.q.z) > 1e-3 ? [o.q.x, o.q.y, o.q.z, o.q.w] : null;
      if (t.holder){ t.holder.holding = null; t.holder = null; }
      t.reset(); t.mesh.scale.copy(o.sc);
      if (o.state === "broken" && typeof breakThing === "function"){ t.mesh.visible = false; physDrop(t); t.state = "broken"; }
      t.home = h;
      if (o.hp != null && typeof monInit === "function"){ monInit(t).hp = o.hp; }
    }
    // tuzoqlar
    if (typeof TRP !== "undefined"){ for (const t of TRP.list.slice()) trpRemove(t);
      for (const d of JSON.parse(s.traps)){ TRP.list.push(d); trpBuild(d); } trpSave(); trpList(); }
    if (typeof clearChunks === "function") clearChunks();
    if (typeof refreshThingNames === "function") refreshThingNames();
    renderChips();
  } finally { UNDO.busy = false; }
}
function undoLast(){
  if (recording) return false;
  const cur = undoSnap(); let s = null;
  if (UNDO.pending && undoKey(UNDO.pending) !== undoKey(cur)) s = UNDO.pending;
  else s = UNDO.stack.pop() || null;
  UNDO.pending = null;
  if (!s){ setMsg("cmdMsg", "Orqaga qaytariladigan harakat yo'q.", "err"); return false; }
  for (const o of s.things) o.t0 = o.t;
  undoRestore(s);
  UNDO.pending = undoSnap();
  setMsg("cmdMsg", "↶ Oxirgi harakat bekor qilindi" + (UNDO.stack.length ? " (yana " + UNDO.stack.length + " ta qaytarish mumkin)." : "."), "ok");
  return true;
}
// har bir foydalanuvchi harakatidan oldin holatni eslab qolish
window.addEventListener("pointerdown", e => { if (e.button === 0 || e.button === 2) undoMark(); }, true);
window.addEventListener("keydown", e => {
  const tp = kbText();
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === "KeyZ"){
    if (tp) return;   // matn maydonida — oddiy matn qaytarish
    if (typeof MOD !== "undefined" && MOD.sel && MOD.undo.length) return;   // model muharriri o'zinikini qaytaradi
    e.preventDefault(); e.stopImmediatePropagation(); undoLast(); return; }
  if (!tp && !e.repeat && !e.ctrlKey && !e.metaKey) undoMark();
}, true);
{ const base = runSteps; runSteps = function(steps, onDone){ undoMark(); return base(steps, onDone); }; }
setTimeout(() => { UNDO.pending = undoSnap(); }, 1500);
