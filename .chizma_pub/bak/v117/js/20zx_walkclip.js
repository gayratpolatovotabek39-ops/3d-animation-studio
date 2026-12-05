/* ================= 🧭+🕺 Yo'l bo'ylab yurish + harakat klipi birga =================
   Avval timeline'da personajning yo'l klipi va harakat (masalan yuklangan «Running») klipi bir vaqtga
   to'g'ri kelsa, harakat yo'lda yurishni bekor qilib qo'yardi: personaj yo'ldan chiqib, harakat tugagach
   to'xtab qolardi. Endi ikkalasi qo'shiladi: personaj chizilgan yo'l bo'ylab yuradi (joyi va burilishi —
   yo'ldan), tanasi esa harakat klipini bajaradi. Harakat tugasa — yo'lni oddiy yurish bilan davom ettiradi. */
{ const base = actRoadWalk; actRoadWalk = function(){ const a = base.apply(this, arguments); if (a) a.roadWalk = true; return a; }; }
const wcLive = a => a && !a.done;
function wcMix(walk, clip){
  return { done: false, isClip: true, exact: clip.exact, ownArms: clip.ownArms, walkMix: true, walk, clip, tag: walk.tag,
    start(){},
    update(c, dt){
      if (clip.done){ if (wcLive(walk)){ c.action = walk; return walk.update(c, dt); } this.done = true; return null; }
      const px = c.pos.x, pz = c.pos.z, ry = c.root.rotation.y;
      const pose = clip.update(c, dt), jy = c.jumpY;          // tana harakati klipdan
      c.pos.x = px; c.pos.z = pz; c.root.rotation.y = ry;     // klipning o'z siljishi bekor — joyni yo'l beradi
      if (wcLive(walk)) walk.update(c, dt);
      c.jumpY = jy;
      return pose; } };
}
// harakat klipi yo'lda ketayotgan personajga tushsa
{ const base = startClip; startClip = function(id, who){
    const W = new Map();
    for (const c of chars){ const a = c.action; if (!a) continue; const w = a.walkMix ? a.walk : a.roadWalk ? a : null; if (wcLive(w)) W.set(c, w); }
    const r = base(id, who);
    for (const [c, w] of W){ const a = c.action; if (a && a.isClip && !a.walkMix && a !== w) c.action = wcMix(w, a); }
    return r; }; }
// yo'l klipi harakat o'ynayotgan personajga tushsa — keyingi kadrda birlashtiramiz
// (shu orada director yo'l tezligini o'z vaqtiga moslab oladi)
{ const base = trWalk; trWalk = function(t, run){
    const c = t && chars.find(x => x.letter === t.who), a = c && c.action, clip = a && (a.walkMix ? a.clip : a.isClip ? a : null);
    const r = base(t, run);
    if (c && wcLive(clip) && c.action && c.action.roadWalk) c.__wcClip = clip;
    return r; }; }
{ const base = simStep; simStep = function(dt){
    for (const c of chars) if (c.__wcClip){ const k = c.__wcClip; c.__wcClip = null; if (wcLive(k) && c.action && c.action.roadWalk) c.action = wcMix(c.action, k); }
    base(dt); }; }
