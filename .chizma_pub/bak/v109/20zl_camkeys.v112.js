/* ================= 🎥 Kamera harakati timeline'da: yo'l (traektoriya) + 🎯 qayerga qarash kalitlari =================
   (3D Animation Studio'dagi kabi.) Har bir kamera qatorida:
   • 🛤 Yo'l chizig'i — kamera tanlangan traektoriya bo'ylab «kadrdan» → «kadrgacha» uchadi (boshlanishi/oxirini sudrab surasiz).
     Yo'l oldidan kamera boshida, keyin oxirida turadi. «Silliq» — yumshoq boshlanib, yumshoq to'xtaydi.
   • 🎯 Qarash kalitlari (doiracha) — «shu kadrdan boshlab … ga qarasin»: personajga (u yursa ham kuzatadi), hozirgi ko'rinish
     nuqtasiga yoki yo'l bo'yicha oldinga. Ikki kalit orasida kamera silliq buriladi.
   • Hammasi timeline kadri (BL.t) bilan ishlaydi: ▶ o'ynatishda, sudrab ko'rishda (👁 Kamera ko'zi) va videoga yozishda bir xil.
   Ikki marta bosish — tahrirlash, Delete — o'chirish. Ma'lumot: localStorage chizma_camkeys_v1 = [{path:{tr,f0,f1,ease}, aims:[{f,who,p,ease}]}] (kamera tartibi bo'yicha). */
const CK = { d: [], view: false };
try { CK.d = JSON.parse(localStorage.getItem("chizma_camkeys_v1") || "[]") || []; } catch (e){ CK.d = []; }
function ckSave(){ try { localStorage.setItem("chizma_camkeys_v1", JSON.stringify(CK.d)); } catch (e){} }
function ckGet(i){ return CK.d[i] || (CK.d[i] = { path: null, aims: [] }); }
function ckHas(i){ const d = CK.d[i]; return !!(d && cams[i] && (d.path || (d.aims && d.aims.length))); }
const ckSmooth = s => s * s * (3 - 2 * s);
const ckWho = w => { const c = chars.find(x => x.letter === w); return c ? (c.isMonster ? c.d.name : c.letter) : w; };

/* ---- kalit qayerga qaraydi: personaj (yursa ham), narsa (surilsa ham), qotgan nuqta yoki yo'l bo'yicha oldinga ---- */
const ckThKey = t => t.kind + "#" + t.n;
function ckAimPt(a, fwd, k){
  if (a.who){ const c = chars.find(x => x.letter === a.who && x.onStage); if (c) return c.pos.clone().add(V3(0, (c.height || 1.7) * 0.72, 0)); }
  if (a.th){ const t = things.find(x => ckThKey(x) === a.th && x.mesh && x.mesh.parent); if (t) return t.mesh.position.clone().add(V3(0, Math.max(0.3, (t.h || 1) * 0.5), 0)); }
  if (a.p) return V3(a.p[0], a.p[1], a.p[2]);
  return fwd ? fwd.clone() : k.tgt.clone();
}
/* ---- kadr bo'yicha kamera holati ---- */
function ckPose(i, F){
  const k = cams[i], d = ckGet(i);
  let pos = k.pos.clone(), fwd = null;
  const t = d.path ? TR.list.find(x => x.id === d.path.tr) : null, cv = t ? rdCurve(t) : null;
  if (cv){
    let s = clamp((F - d.path.f0) / Math.max(1, d.path.f1 - d.path.f0), 0, 1); if (d.path.ease !== false) s = ckSmooth(s);
    pos = cv.getPointAt(s);
    const h = isCamWho(t.who) ? +t.camH + ((+t.camH2) - (+t.camH)) * s : 1.7; pos.y += h;
    const tg = cv.getTangentAt(clamp(s, 0.001, 0.999)); tg.y *= 0.5; if (tg.lengthSq() < 1e-6) tg.set(0, 0, 1); tg.normalize();
    fwd = pos.clone().addScaledVector(tg, 6); fwd.y -= Math.min(2, h * 0.3);
  }
  const aimPt = a => ckAimPt(a, fwd, k);
  const A = (d.aims || []).slice().sort((a, b) => a.f - b.f);
  let tgt;
  if (!A.length) tgt = fwd || k.tgt.clone();
  else { let prev = null, next = null; for (const a of A){ if (a.f <= F) prev = a; else { next = a; break; } }
    if (!prev) tgt = aimPt(A[0]); else if (!next) tgt = aimPt(prev);
    else { let w = (F - prev.f) / Math.max(1, next.f - prev.f); if (next.ease !== false) w = ckSmooth(w); tgt = aimPt(prev).lerp(aimPt(next), w); } }
  return { pos, tgt, fov: k.fov || 38 };
}
{ const base = camPose; camPose = function(k, dt){ const i = cams.indexOf(k); if (i >= 0 && ckHas(i)) return ckPose(i, BL.t); return base(k, dt); }; }
// kesim shu kameraga o'tganda: kamera timeline bo'yicha boshqariladi (qotgan bo'lsa ham)
{ const base = cameraCommand; cameraCommand = function(cmd){
    if (cmd && cmd.cam === "cut" && ckHas(cmd.idx) && !opMode && !camLock){ scriptPov = null; camFollow = null; camMove = null; scriptCam = cams[cmd.idx]; return; }
    return base(cmd); }; }
// 👁 Kamera ko'zi: to'xtab turganda ham kadrni sursangiz kamera ko'rinishi yangilanadi
function ckActive(){ const c = tlCutAt(blFrame()); if (c && ckHas(c.c)) return c.c; if (camSel >= 0 && ckHas(camSel)) return camSel; return CK.d.findIndex((d, i) => ckHas(i)); }
{ const base = blApply; blApply = function(f){ base(f);
    if (!CK.view || BL.playing || offRec) return; const i = ckActive(); if (i < 0) return;
    const p = ckPose(i, f); camera.position.copy(p.pos); controls.target.copy(p.tgt); if (camera.fov !== p.fov){ camera.fov = p.fov; camera.updateProjectionMatrix(); } }; }
// o'ynatish boshlanganda ham kesim bo'lmasa, tanlangan harakatli kamera ishlasin
{ const base = blScriptStart; blScriptStart = function(){ if (!BL.cuts.length && CK.d.some((d, i) => ckHas(i))) BL.cuts.push({ f: BL.start, c: Math.max(0, ckActive()) }); return base(); }; }

/* ---- timeline qatorlari: kamera qatoriga yo'l chizig'i va qarash kalitlari ---- */
{ const base = tlRows; tlRows = function(){
    const R = base();
    R.names.forEach((n, r) => { if (!n.cam || n.cam.i < 0) return; const i = n.cam.i, d = CK.d[i]; if (!d || !cams[i]) return;
      const row = R.rows[r]; row.keyframes = row.keyframes || [];
      if (d.path){ const grp = { style: { fillColor: "rgba(127,209,255,.18)", strokeColor: "#7fd1ff", height: "30%", marginTop: "35%" }, draggable: true };
        const st = { shape: "rect", width: 6, height: 16, fillColor: "#7fd1ff", strokeColor: "#111", selectedFillColor: "#fff" };
        row.keyframes.push({ val: d.path.f0, kind: "ckA", ref: d.path, ci: i, group: grp, style: st }, { val: d.path.f1, kind: "ckB", ref: d.path, ci: i, group: grp, style: st }); }
      (d.aims || []).forEach(a => row.keyframes.push({ val: a.f, kind: "ckAim", ref: a, ci: i,
        style: { shape: "circle", width: 11, height: 11, fillColor: a.who ? "#f29d49" : a.th ? "#d98cf2" : a.p ? "#e6d34f" : "#9ad48a", strokeColor: "#111", selectedFillColor: "#fff" } }));
      n.n = n.n + (d.path ? " · 🛤" : "") + (d.aims && d.aims.length ? " · 🎯" + d.aims.length : ""); });
    return R; }; }
{ const base = tlSig; tlSig = function(){ return base() + "|ck" + JSON.stringify(CK.d); }; }
// sudrab surilganda — saqlash (asl tlCommit qatorlarni qayta quradi, shuning uchun avval o'qiymiz)
{ const base = tlCommit; tlCommit = function(){
    if (TL.model){ let ch = false;
      for (const row of TL.model.rows) for (const k of row.keyframes || []){ const f = Math.max(0, Math.round(k.val));
        if (k.kind === "ckA"){ k.ref.f0 = f; ch = true; } else if (k.kind === "ckB"){ k.ref.f1 = f; ch = true; } else if (k.kind === "ckAim"){ k.ref.f = f; ch = true; } }
      CK.d.forEach(d => { if (d && d.path && d.path.f1 < d.path.f0){ const x = d.path.f0; d.path.f0 = d.path.f1; d.path.f1 = x; } if (d && d.aims) d.aims.sort((a, b) => a.f - b.f); });
      if (ch) ckSave(); }
    return base(); }; }
{ const base = tlDeleteSel; tlDeleteSel = function(){
    let n = 0;
    for (const k of tlSelKeys()){ const d = CK.d[k.ci]; if (!d) continue;
      if (k.kind === "ckAim"){ const j = d.aims.indexOf(k.ref); if (j >= 0){ d.aims.splice(j, 1); n++; } }
      else if (k.kind === "ckA" || k.kind === "ckB"){ if (d.path){ d.path = null; n++; } } }
    if (n){ ckSave(); TL.sig = ""; }
    return base() || n > 0; }; }
function ckDbl(a){ const k = a.target && a.target.keyframe; if (!k) return;
  if (k.kind === "ckAim") ckAimPop(k.ci, k.ref, a.args); else if (k.kind === "ckA" || k.kind === "ckB") ckPathPop(k.ci, a.args); }
{ if (TL.tl) TL.tl.onDoubleClick(ckDbl);
  else { const base = tlCreate; tlCreate = function(){ const had = !!TL.tl; base(); if (!had && TL.tl) TL.tl.onDoubleClick(ckDbl); }; } }

/* ---- kichik oynalar ---- */
const ckCamOpts = sel => cams.map((k, i) => `<option value="${i}"${i === sel ? " selected" : ""}>${i + 1}-kamera</option>`).join("");
function ckDefaultCam(){ const c = tlCutAt(blFrame()); return c && cams[c.c] ? c.c : camSel >= 0 ? camSel : 0; }
function ckNeedCam(){ if (cams.length) return false; blHint("Avval «Kameralar» bo'limida kamera saqlang (C tugmasi) yoki timeline'da 🎥 Kamera tugmasini bosing."); return true; }
function ckDone(msg){ ckSave(); TL.sig = ""; blUi(true); blApply(BL.t); blHint(msg); }

function ckPathPop(i0, ev){
  if (ckNeedCam()) return;
  const ci = i0 != null ? i0 : ckDefaultCam(), d = ckGet(ci), f = blFrame();
  const trs = TR.list.filter(t => t.place === rdPlace() && t.pts && t.pts.length > 1);
  const p = tlPopAt(ev, `<b>🛤 Kamera yo'li (traektoriya bo'ylab uchish)</b>
    <div class="row" style="align-items:center"><label>Kamera <select id="ckC">${ckCamOpts(ci)}</select></label>
      <label>Yo'l <select id="ckT">${trs.map(t => `<option value="${t.id}">${t.id}-traektoriya (${trWhoName(t.who)})</option>`).join("") || '<option value="">— yo\'q —</option>'}</select></label></div>
    <div class="row" style="align-items:center"><label>Kadrdan <input type="number" id="ckF0" min="0" style="width:62px"></label>
      <label>gacha <input type="number" id="ckF1" min="0" style="width:62px"></label>
      <label><input type="checkbox" id="ckE"> Silliq</label></div>
    <div class="row"><button id="ckOk" style="background:#4772b3;color:#fff">✔ Saqlash</button><button id="ckDel">🗑 Yo'lni olib tashlash</button></div>
    <div style="color:#9a9a9a;max-width:320px;margin-top:4px">${trs.length ? "Kamera yo'l bo'ylab shu kadrlar orasida uchadi. Balandlik — «Traektoriya» bo'limidagi 🎥 kamera yo'li sozlamalaridan." : "Avval «Traektoriya» bo'limida yo'l chizing (egasi: 🎥 kamera)."}</div>`);
  const load = () => { const dd = ckGet(+p.querySelector("#ckC").value), pa = dd.path;
    p.querySelector("#ckF0").value = pa ? pa.f0 : f; p.querySelector("#ckF1").value = pa ? pa.f1 : Math.min(BL.end, f + 5 * BL.fps); p.querySelector("#ckE").checked = pa ? pa.ease !== false : true;
    if (pa && trs.some(t => t.id === pa.tr)) p.querySelector("#ckT").value = pa.tr;
    else { const own = trs.find(t => t.who === "CAM:" + (+p.querySelector("#ckC").value + 1)); if (own) p.querySelector("#ckT").value = own.id; } };
  p.querySelector("#ckC").onchange = load; load();
  p.querySelector("#ckOk").onclick = () => { const i = +p.querySelector("#ckC").value, tr = +p.querySelector("#ckT").value; if (!tr){ blHint("Avval traektoriya chizing."); return; }
    let f0 = Math.max(0, Math.round(+p.querySelector("#ckF0").value || 0)), f1 = Math.max(0, Math.round(+p.querySelector("#ckF1").value || 0)); if (f1 < f0){ const x = f0; f0 = f1; f1 = x; } if (f1 === f0) f1 = f0 + BL.fps;
    ckGet(i).path = { tr, f0, f1, ease: p.querySelector("#ckE").checked };
    if (typeof dirExtendEnd === "function") dirExtendEnd(f1 + 2); else if (BL.end < f1) BL.end = f1;
    p.hidden = true; ckDone(`🛤 ${i + 1}-kamera ${f0}–${f1}-kadrlarda ${tr}-traektoriya bo'ylab uchadi. ▶ bosing yoki 👁 Kamera ko'zi bilan kadrni suring.`); };
  p.querySelector("#ckDel").onclick = () => { ckGet(+p.querySelector("#ckC").value).path = null; p.hidden = true; ckDone("🛤 Kamera yo'li olib tashlandi."); };
}

function ckAimPop(i0, aim, ev){
  if (ckNeedCam()) return;
  const ci = i0 != null ? i0 : ckDefaultCam(), f = aim ? aim.f : blFrame();
  const who = chars.filter(c => c.onStage);
  const p = tlPopAt(ev, `<b>🎯 Kamera shu kadrdan qayerga qarasin</b>
    <div class="row" style="align-items:center"><label>Kamera <select id="caC" ${aim ? "disabled" : ""}>${ckCamOpts(ci)}</select></label>
      <label>Kadr <input type="number" id="caF" min="0" value="${f}" style="width:62px"></label></div>
    <div class="row" style="align-items:center"><label>Qaraydi <select id="caW">
      ${who.map(c => `<option value="c:${c.letter}">👤 ${ckWho(c.letter)} ga (yursa ham kuzatadi)</option>`).join("")}
      ${aim && aim.th ? `<option value="th">📦 ${aim.th.replace("#", " ")} ga (surilsa ham kuzatadi)</option>` : ""}
      <option value="pt">📍 hozirgi ko'rinish nuqtasiga (qotgan nuqta)</option>
      <option value="fwd">➡ yo'l bo'yicha oldinga</option></select></label></div>
    <div class="row"><label><input type="checkbox" id="caE" checked> Silliq burilsin</label></div>
    <div class="row"><button id="caOk" style="background:#4772b3;color:#fff">${aim ? "✔ Saqlash" : "＋ Qo'shish"}</button>${aim ? '<button id="caDel">🗑</button>' : ""}</div>
    <div style="color:#9a9a9a;max-width:320px;margin-top:4px">Ikki 🎯 kalit orasida kamera silliq buriladi. «Hozirgi ko'rinish nuqtasi» — sahnani aylantirib kerakli joyga qarang, keyin qo'shing.</div>`);
  const sW = p.querySelector("#caW");
  if (aim){ sW.value = aim.who ? "c:" + aim.who : aim.th ? "th" : aim.p ? "pt" : "fwd"; p.querySelector("#caE").checked = aim.ease !== false; }
  p.querySelector("#caOk").onclick = () => { const i = +p.querySelector("#caC").value, d = ckGet(i), fr = Math.max(0, Math.round(+p.querySelector("#caF").value || 0)), v = sW.value;
    const a = aim || d.aims.find(x => x.f === fr) || (d.aims.push({ f: fr }), d.aims[d.aims.length - 1]);
    a.f = fr; a.ease = p.querySelector("#caE").checked; a.who = v.startsWith("c:") ? v.slice(2) : null; a.th = v === "th" ? a.th : null;
    a.p = v === "pt" ? (aim && aim.p && !a.who ? aim.p : [controls.target.x, controls.target.y, controls.target.z].map(n => +n.toFixed(3))) : null;
    d.aims.sort((x, y) => x.f - y.f);
    p.hidden = true; ckDone(`🎯 ${i + 1}-kamera ${fr}-kadrdan ${a.who ? ckWho(a.who) + " ga" : a.th ? a.th.replace("#", " ") + " ga" : a.p ? "belgilangan nuqtaga" : "yo'l bo'yicha oldinga"} qaraydi.`); };
  const del = p.querySelector("#caDel"); if (del) del.onclick = () => { const d = ckGet(ci), j = d.aims.indexOf(aim); if (j >= 0) d.aims.splice(j, 1); p.hidden = true; ckDone("🎯 Qarash kaliti o'chirildi."); };
}

/* ---- tugmalar: 🛤 Yo'l, 🎯 Qarash, 👁 Kamera ko'zi ---- */
(function ckButtons(){
  const cut = $("tlCut"); if (!cut) return;
  const mk = (id, txt, title) => { const b = document.createElement("button"); b.id = id; b.textContent = txt; b.title = title; return b; };
  const bP = mk("ckPathBtn", "🛤 Yo'l", "Kamera traektoriya bo'ylab qaysi kadrdan qaysi kadrgacha uchishi");
  const bA = mk("ckAimBtn", "🎯 Qarash", "Hozirgi kadrdan kamera qayerga qarashi (personaj, nuqta yoki oldinga) — kalitlar orasida silliq buriladi");
  const bV = mk("ckViewBtn", "👁 Kamera ko'zi", "Yoqilsa: kadrni sursangiz harakatli kamera nimani ko'rishi darhol ko'rinadi");
  bV.setAttribute("aria-pressed", "false");
  cut.after(bP, bA, bV);
  bP.onclick = e => ckPathPop(null, e); bA.onclick = e => ckAimPop(null, null, e);
  bV.onclick = () => { CK.view = !CK.view; bV.setAttribute("aria-pressed", String(CK.view)); bV.style.background = CK.view ? "#4772b3" : ""; bV.style.color = CK.view ? "#fff" : "";
    if (CK.view){ if (ckActive() < 0) blHint("Hali harakatli kamera yo'q: 🛤 Yo'l yoki 🎯 Qarash qo'shing."); else blApply(BL.t); } };
})();
// kamera o'chirilsa ma'lumot ham siljisin (indeks bo'yicha saqlangan): o'chirilgan kameraning kalitlari olib tashlanadi, keyingilari bir pog'ona suriladi
{ const base = blShiftIds; blShiftIds = function(prefix, removed){ if (prefix === "k:" && removed < CK.d.length){ CK.d.splice(removed, 1); ckSave(); } return base.apply(this, arguments); }; }
// sahifa bo'sh sahna bilan ochiladi (kameralar yo'q) — eski kalitlar yangi kameralarga yopishib qolmasin
if (!cams.length && CK.d.length){ CK.d = []; ckSave(); }
// yordam oynasiga
if (typeof dirHelp === "function"){ const base = dirHelp; dirHelp = function(ev){ base(ev); const p = $("tlPop"), ul = p && p.querySelector("ul");
    if (ul){ const li = document.createElement("li"); li.innerHTML = "<b>🛤 Yo'l / 🎯 Qarash</b> — kamera qatorida: ko'k chiziq — kamera traektoriya bo'ylab uchadigan vaqt; doirachalar — shu kadrdan qayerga qarashi. Sudrab surasiz, ikki marta bosib tahrirlaysiz. <b>👁 Kamera ko'zi</b> — kadrni sursangiz kamera ko'rinishi."; ul.appendChild(li); } }; }
