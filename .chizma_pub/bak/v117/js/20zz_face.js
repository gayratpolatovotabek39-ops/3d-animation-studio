/* ================= 🧭 Model yuzi: yo'lda orqasi yoki yoni bilan yurmasin =================
   Sayt har bir maxluq/personaj modelining yuzi +Z tomonga qaragan deb hisoblaydi. Internetdan olingan
   (Sketchfab va h.k.) modellarning ko'pchiligi esa boshqa tomonga qaragan holda saqlangan — shuning uchun
   ular chizilgan yo'lda orqasi bilan (yoki yonlab) yurardi.
   • Yuklashda: suyaklari bo'lsa (oyoq → barmoq) yuz tomoni avtomatik aniqlanadi va to'g'rilanadi.
   • Qo'lda: «Traektoriya» bo'limida, yo'l egasi sifatida maxluq yoki o'z modeli bor personaj tanlanganda —
     «↻ 90°», «⟲ 180°», «↺ asl holi» tugmalari. Tanlov shu model fayli uchun eslab qolinadi.
   Burish modelning ichki «tutqichi»da (pivot) bo'ladi — yo'l, yurish, fizika, skelet o'zgarmaydi. */
const MF = { d: {} };
try { MF.d = JSON.parse(localStorage.getItem("chizma_monface_v1") || "{}") || {}; } catch (e){ MF.d = {}; }
const mfSave = () => { try { localStorage.setItem("chizma_monface_v1", JSON.stringify(MF.d)); } catch (e){} };
const mfRad = deg => (((+deg || 0) % 360) + 360) % 360 * Math.PI / 180;
// suyaklardan yuz tomoni (model ichida, gradus): oyoq → oyoq barmog'i yo'nalishi
function mfDetect(root){
  root.updateMatrixWorld(true);
  const B = []; root.traverse(o => { if (o.isBone) B.push(o); });
  const W = o => o.getWorldPosition(V3()), f = V3(); let n = 0;
  for (const t of B.filter(b => /toe/i.test(b.name) && !/end|tip|nub/i.test(b.name))){
    let p = t.parent; while (p && p.isBone && !/foot|ankle/i.test(p.name)) p = p.parent;
    if (!p || !p.isBone) continue; const d = W(t).sub(W(p)); d.y = 0; if (d.lengthSq() > 1e-10){ f.add(d.normalize()); n++; } }
  if (n < 1 || f.lengthSq() < 0.25 * n * n) return null;
  const a = Math.atan2(f.x, f.z) * 180 / Math.PI, s = Math.round(a / 90) * 90;
  return Math.abs(a - s) <= 30 ? ((-s % 360) + 360) % 360 : null;   // modelni shuncha burish kerak
}
// maxluq modeli: yuklanganda ichiga «tutqich» qo'yamiz (holder → piv → model)
{ const base = mymonLoad; mymonLoad = function(file){
    return base(file).then(M => {
      if (!M.mfPiv){ const root = M.holder.children[0], piv = new THREE.Group(); piv.userData.mfPiv = true;
        M.holder.remove(root); piv.add(root); M.holder.add(piv); M.mfPiv = piv;
        try { M.mfAuto = mfDetect(root); } catch (e){ M.mfAuto = null; }
        mfSetPiv(M, file, true); }
      return M; }); }; }
const mfDeg = (file, M) => MF.d[file] != null ? MF.d[file] : (M && M.mfAuto) || 0;
function mfSetPiv(M, file, first){
  const deg = mfDeg(file, M), q = ((deg % 360) + 360) % 360, side = q === 90 || q === 270;
  M.mfPiv.rotation.y = mfRad(deg);
  // o'lcham va «oyoq izi» ham buriladi (to'qnashuv qutisi to'g'ri kelsin)
  if (!M.mfSize0){ M.mfSize0 = M.size.clone(); M.mfFoot0 = M.foot ? Object.assign({}, M.foot) : null; }
  M.size.set(side ? M.mfSize0.z : M.mfSize0.x, M.mfSize0.y, side ? M.mfSize0.x : M.mfSize0.z);
  if (M.mfFoot0){ const F = M.mfFoot0, a = mfRad(deg), c = Math.cos(a), s = Math.sin(a);
    M.foot = { ox: F.ox * c + F.oz * s, oz: -F.ox * s + F.oz * c, sx: side ? F.sz : F.sx, sz: side ? F.sx : F.sz }; }
}
// sahnadagi nusxalar (klonlar) — ularning tutqichi ham buriladi
// skelet (suyak harakati) yangi yo'nalishga moslashishi uchun nusxa qaytadan olinadi
function mfReattach(th){
  const old = th._monInst;
  if (old){ th.mesh.remove(old); old.traverse(o => { const i = pickMeshes.indexOf(o); if (i >= 0) pickMeshes.splice(i, 1); }); }
  if (th._monA){ const k = MYMON.mixers.findIndex(x => x.th === th); if (k >= 0) MYMON.mixers.splice(k, 1); }
  th._monInst = null; th._monA = null; th._monRig = undefined; th.__walk = undefined;
  mymonAttach(th);
}
function mfApplyFile(file){
  const P = MYMON.cache[file]; if (!P) return;
  P.then(M => { if (!M.mfPiv) return; mfSetPiv(M, file);
    for (const th of things.slice()) if (th.k && th.k.mymon === file && th._monInst) mfReattach(th); }).catch(e => console.warn("mf", e));
}
// o'z modeli bor personajlar (SKINS.own): model holder ichida buriladi, kalibrovka qayta qilinadi
function mfOwnApply(letter){
  const R = SKINS.own && SKINS.own[letter]; if (!R || !R.ready || !R.model) return;
  const m = R.model.children[0]; if (!m) return;
  const key = "own:" + letter; if (R.mfAuto === undefined){ try { R.mfAuto = mfDetect(m); } catch (e){ R.mfAuto = null; } }
  m.rotation.y = mfRad(MF.d[key] != null ? MF.d[key] : R.mfAuto || 0); R.cal = null; R.calFor = null;
}
{ const base = updateSkins; updateSkins = function(){
    if (SKINS.own) for (const L in SKINS.own){ const R = SKINS.own[L]; if (R.ready && !R.mfDone){ R.mfDone = true; mfOwnApply(L); } }
    return base(); }; }

// ---- «Traektoriya» bo'limida tugmalar ----
function mfTarget(){
  const w = (TR.cur && TR.cur.who) || ($("trWho") && $("trWho").value) || "";
  const p = w.split(":");
  if (/^M[ON]$/.test(p[0]) && KINDS[p[1]] && KINDS[p[1]].mymon) return { key: KINDS[p[1]].mymon, name: trWhoName(w), mon: true };
  const c = chars.find(x => x.letter === w && !x.isSprProxy);
  if (c && c.d && c.d.own) return { key: "own:" + c.letter, name: c.letter, letter: c.letter };
  return null;
}
function mfUi(){
  const box = $("mfBox"); if (!box) return; const T = mfTarget(); box.hidden = !T; if (!T) return;
  let deg = MF.d[T.key]; let auto = false;
  if (deg == null){ const P = T.mon && MYMON.cache[T.key]; deg = 0; if (P) P.then(M => { if (MF.d[T.key] == null && M.mfAuto){ const l = $("mfLab"); if (l) l.textContent = `${T.name}: ${M.mfAuto}° (avtomatik)`; } }); auto = true; }
  $("mfLab").textContent = `${T.name}: ${deg}°` + (auto ? "" : " (qo'lda)");
}
function mfTurn(add){
  const T = mfTarget(); if (!T) return;
  const P = T.mon && MYMON.cache[T.key];
  const go = cur => { MF.d[T.key] = add == null ? 0 : (((cur + add) % 360) + 360) % 360; mfSave();
    if (T.mon) mfApplyFile(T.key); else mfOwnApply(T.letter);
    mfUi(); setMsg("trMsg", `🧭 ${T.name}: model ${MF.d[T.key]}° ga burildi. Yo'lda yuzi bilan oldinga yurishini ▶ bilan tekshiring.`, "ok"); };
  if (MF.d[T.key] != null) go(MF.d[T.key]);
  else if (P) P.then(M => go(M.mfAuto || 0)).catch(() => go(0));
  else { const R = T.letter && SKINS.own && SKINS.own[T.letter]; go((R && R.mfAuto) || 0); }
}
(function mfBuild(){
  const sel = $("trWho"), lab = sel && sel.closest("label"); if (!lab) return;
  const st = document.createElement("style");
  st.textContent = `#mfBox{display:flex;flex-wrap:wrap;align-items:center;gap:5px;width:100%;margin:6px 0 2px;padding:6px;border:1px dashed var(--line);border-radius:7px}
#mfBox[hidden]{display:none}#mfBox b{font-size:12.5px}#mfBox small{width:100%;color:var(--graphite)}#mfLab{flex:1;min-width:90px;font-size:12px}`;
  document.head.appendChild(st);
  const box = document.createElement("div"); box.id = "mfBox"; box.hidden = true;
  box.innerHTML = `<b>🧭 Model yuzi</b><span id="mfLab"></span>
    <button type="button" data-a="90" title="Modelni 90° burish (yonlab yursa)">↻ 90°</button>
    <button type="button" data-a="180" title="Modelni teskari burish (orqasi bilan yursa)">⟲ 180°</button>
    <button type="button" data-a="0" title="Asl holiga qaytarish">↺ asl holi</button>
    <small>Yo'lda orqasi yoki yoni bilan yursa — yuzi oldinga qaraguncha bosing. Har model uchun eslab qolinadi.</small>`;
  box.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; e.preventDefault(); e.stopPropagation();
    const a = +b.dataset.a; mfTurn(a === 0 ? null : a); });
  lab.style.flexWrap = "wrap"; lab.appendChild(box);
  sel.addEventListener("change", mfUi);
  setInterval(mfUi, 700); mfUi();
})();
