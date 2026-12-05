/* ================= ⏺ Boshqarishni eslab qolish → ▶ takrorlash (o'yin rejimidagi tez tugmalar) =================
   Mavjud RP yozuv tizimidan foydalanadi: R — yozishni boshlash/to'xtatish, T — oxirgi yozuvni takrorlash. */
const MR = { last: 0 };
function mrPlayer(){ return player && player.onStage ? player : (selected && selected.isChar && selected.onStage ? selected : cast[0]); }
// shu personaj ishtirok etgan oxirgi yozuv
function mrTakeFor(c){
  for (let i = RP.takes.length - 1; i >= 0; i--){ const t = RP.takes[i];
    if (!c || t.tracks.some(tr => ((t.remap && t.remap[tr.who]) || tr.who) === c.letter)) return t; }
  return null;
}
// yozuv boshidagi va oxiridagi "jim turish" kadrlarini qirqib tashlaymiz — takror darhol boshlanadi
function mrTrim(R){
  if (!R || !R.tracks.length || R.frames < 4) return;
  const moved = (f, g) => Math.abs(f[0] - g[0]) + Math.abs(f[1] - g[1]) + Math.abs(f[2] - g[2]) > 0.01 || Math.abs(f[4] - g[4]) > 0.01 || f.slice(7).some((v, i) => Math.abs(v - g[7 + i]) > 3);
  let a = R.frames, b = 0;
  for (const tr of R.tracks){ const F = tr.f;
    for (let i = 1; i < F.length; i++) if (moved(F[i], F[0])){ a = Math.min(a, i - 1); break; }
    for (let i = F.length - 2; i >= 0; i--) if (moved(F[i], F[F.length - 1])){ b = Math.max(b, i + 2); break; } }
  if (a >= b) return;
  a = Math.max(0, a - 2); b = Math.min(R.frames, b + 6);
  for (const tr of R.tracks) tr.f = tr.f.slice(a, b);
  R.frames = b - a; R.t = R.frames / RP.hz;
}
{ const base = rpStopRec;
  rpStopRec = function(){ mrTrim(RP.rec); const n = RP.takes.length; base(); if (RP.takes.length > n){ const t = RP.takes[RP.takes.length - 1]; MR.last = t.id; mrInfo("✔ Yozildi: " + t.dur.toFixed(1) + " s — ▶ Takrorla", 4); }
    else mrInfo("Harakat bo'lmadi — yozilmadi", 3); mrUi(); }; }
{ const base = rpStartRec;
  // boshqarilayotgan personajning eski yozuvi «ustiga» o'ynab, uni egallab qolmasin
  rpStartRec = function(){
    const c = mrPlayer(), off = [];
    if (c) for (const t of RP.takes) if (t.layer && t.tracks.some(tr => ((t.remap && t.remap[tr.who]) || tr.who) === c.letter)){ t.layer = false; off.push(t); }
    base(); for (const t of off) t.layer = true; mrUi(); }; }
function mrToggleRec(){
  if (RP.rec){ rpStopRec(); return; }
  if (RP.play.length) rpStopAll();
  if (!cast.length){ mrInfo("Sahnada personaj yo'q — avval «Personajlar» bo'limidan personaj qo'shing", 4); return; }
  if (viewMode === "free"){ const c = mrPlayer(); if (c && selected !== c) select(c); }
  rpStartRec();
  if (RP.rec) setMsg("rpMsg", "⏺ Yozilmoqda! Personajni boshqaring. Tugatish — Ctrl+Q (yoki R), keyin «▶ Takrorla» (yoki T).", "ok");
}
function mrReplay(){
  if (RP.rec) rpStopRec();
  const c = mrPlayer(), t = RP.takes.find(x => x.id === MR.last && (!c || x.tracks.some(tr => ((x.remap && x.remap[tr.who]) || tr.who) === c.letter))) || mrTakeFor(c) || RP.takes[RP.takes.length - 1];
  if (!t){ mrInfo("Hali yozilgan harakat yo'q — avval ⏺ ni bosing", 2.5); return; }
  if (RP.play.some(P => P.take === t)){ rpStopAll(); mrUi(); return; }   // ikkinchi bosish — to'xtatadi
  for (const k in keys) keys[k] = false;
  rpPlay(t.id); mrUi();
}
let mrMsgT = 0;
function mrInfo(txt, sec){ $("mrInfo").textContent = txt; mrMsgT = sec || 0; }
function mrUi(){
  const bar = $("mrBar"); if (!bar) return;
  const rec = !!RP.rec, playing = RP.play.length > 0 && !rec, has = RP.takes.length > 0;
  $("mrRec").classList.toggle("on", rec); $("mrPlay").classList.toggle("on", playing);
  $("mrRec").innerHTML = rec ? "■ Yozishni to'xtatish <kbd>Ctrl+Q</kbd>" : "⏺ Harakatni yozish <kbd>Ctrl+Q</kbd>";
  $("mrPlay").innerHTML = playing ? "■ Takrorni to'xtatish" : "▶ Takrorla";
  $("mrPlay").disabled = rec || !has;
}
$("mrRec").onclick = e => { e.currentTarget.blur(); mrToggleRec(); };
$("mrPlay").onclick = e => { e.currentTarget.blur(); mrReplay(); };
window.addEventListener("keydown", e => {   // Ctrl+Q — istalgan rejimda yozishni boshlash/to'xtatish
  if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && e.code === "KeyQ" && !e.repeat){ e.preventDefault(); e.stopImmediatePropagation(); mrToggleRec(); }
}, true);
window.addEventListener("keydown", e => {
  if (viewMode === "free" || typing() || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
  if (e.code === "KeyR"){ e.preventDefault(); e.stopImmediatePropagation(); mrToggleRec(); }
  else if (e.code === "KeyT"){ e.preventDefault(); e.stopImmediatePropagation(); mrReplay(); }
}, true);
{ const base = setView; setView = function(v){ base(v); mrUi(); }; }
document.querySelectorAll("#viewSeg button").forEach(b => b.onclick = () => setView(b.dataset.view));
{ const base = rpUi; rpUi = function(){ base(); mrUi(); }; }
{ const base = rpTick;
  rpTick = function(dt){ base(dt);
    if (RP.rec) $("mrInfo").textContent = "● Yozilmoqda " + RP.rec.t.toFixed(1) + " s";
    else if (RP.play.length){ const P = RP.play[0]; $("mrInfo").textContent = "▶ " + P.t.toFixed(1) + " / " + P.take.dur.toFixed(1) + " s"; }
    else if (mrMsgT > 0){ mrMsgT -= dt; if (mrMsgT <= 0){ mrMsgT = 0; $("mrInfo").textContent = ""; } }
    else if ($("mrInfo").textContent) $("mrInfo").textContent = "";
    if (MR.wasBusy !== (!!RP.rec || RP.play.length > 0)){ MR.wasBusy = !!RP.rec || RP.play.length > 0; mrUi(); }
  }; }
mrUi();
