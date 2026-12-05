/* ================= 🎬 Rejissyor jadvali: Blender timeline'ida «kim, qachon, qayerga, nima qiladi» =================
   Timeline'ga yangi qatorlar:
   • 🧭 Traektoriya qatorlari — qaysi kadrda personaj (monster, mashina yoki kamera) o'z traektoriyasi bo'ylab yura boshlaydi.
     Ixtiyoriy «yetib borish kadri» — shu kadrda oxiriga yetib boradigan qilib tezlik o'zi moslanadi (personajlar uchun).
   • 🎭 Harakat qatorlari — qaysi kadrda kim nima qiladi: oddiy ssenariy gapi ("A B ga musht ursin", "A qo'l silkitsin",
     "oren sprunki 1 raqsga tushsin", "A Running"...). Har bir ega o'z qatorida.
   • 🎬 Kamera kesimlari (oldindan bor) — qaysi kadrdan qaysi kamera ko'rsatiladi. Kamera traektoriyasi qo'shilsa, kesim o'zi qo'yiladi.
   Kalitlarni sichqoncha bilan surib vaqtini o'zgartirasiz, ikki marta bosib tahrirlaysiz, Delete — o'chirish.
   ▶ (Blender), ssenariy ▶ va ⏺ video yozishda hammasi kadrma-kadr bir xil ishlaydi; ssenariy bo'sh bo'lsa ham video jadval oxirigacha yoziladi.
   Ma'lumot: BL.dir = [{k:"tr", f, f2, tid, run} | {k:"act", f, line}] — localStorage chizma_dir_v1. */
const DJ = { lastF: 0, play: false, runs: [] };
BL.dir = [];
function dirSave(){ try { localStorage.setItem("chizma_dir_v1", JSON.stringify(BL.dir)); } catch (e){} }
try { BL.dir = JSON.parse(localStorage.getItem("chizma_dir_v1") || "[]") || []; } catch (e){ BL.dir = []; }
const dirTraj = id => TR.list.find(t => t.id === id) || null;
const dirTrName = t => t ? (isCamWho(t.who) ? "🎥 " : "🧭 ") + t.id + "-traektoriya · " + trWhoName(t.who) : "⚠ o'chirilgan traektoriya";
function dirSubj(line){
  // ega: "A", "M1", "oren sprunki 1", "bloodfang 1" — bitta harf bo'lsa o'sha, aks holda birinchi 1–3 so'z (raqamgacha)
  const s = String(line || "").trim(), w = s.split(/\s+/);
  if (/^(m[1-9]|[a-z]|hamma|hammasi|barcha)$/i.test(w[0])) return w[0].toUpperCase();
  const m = s.match(/^(.+?\s\d+)(?=\s|$)/); return m && m[1].split(/\s+/).length <= 6 ? m[1] : w[0];
}
function dirExtendEnd(f){ if (f > BL.end){ BL.end = Math.ceil(f + BL.fps); const e = $("blEnd"); if (e) e.value = BL.end; blSave(); } }

/* ---- timeline qatorlari ---- */
{ const base = tlRows; tlRows = function(){
    const R = base(), pl = rdPlace();
    const trs = BL.dir.filter(e => e.k === "tr" && (!dirTraj(e.tid) || dirTraj(e.tid).place === pl));
    const byT = new Map(); for (const e of trs){ if (!byT.has(e.tid)) byT.set(e.tid, []); byT.get(e.tid).push(e); }
    for (const [tid, list] of byT){
      const t = dirTraj(tid), kf = [];
      for (const e of list){ const grp = { style: { fillColor: isCamWho(t && t.who) ? "rgba(217,108,79,.28)" : "rgba(79,163,217,.28)", strokeColor: "rgba(79,163,217,.7)", height: "56%", marginTop: "22%" } };
        kf.push({ val: e.f, kind: "dirS", ref: e, group: e.f2 > e.f ? grp : undefined, style: { shape: "rhomb", width: 12, height: 12, fillColor: "#4fa3d9", strokeColor: "#111", selectedFillColor: "#fff" } });
        if (e.f2 > e.f) kf.push({ val: e.f2, kind: "dirE", ref: e, group: grp, style: { shape: "rect", width: 6, height: 14, fillColor: "#2d6fa0", strokeColor: "#111", selectedFillColor: "#fff" } }); }
      R.rows.push({ min: 0, keyframes: kf }); R.names.push({ n: dirTrName(t), dir: { tid } });
    }
    const acts = BL.dir.filter(e => e.k === "act"), bySub = new Map();
    for (const e of acts){ const s = dirSubj(e.line); if (!bySub.has(s)) bySub.set(s, []); bySub.get(s).push(e); }
    for (const [s, list] of bySub){
      R.rows.push({ min: 0, keyframes: list.map(e => ({ val: e.f, kind: "dirA", ref: e, style: { shape: "circle", width: 11, height: 11, fillColor: "#6cc26a", strokeColor: "#111", selectedFillColor: "#fff" } })) });
      R.names.push({ n: "🎭 " + s + " — harakatlar", dir: { sub: s } });
    }
    return R; }; }
{ const base = tlSig; tlSig = function(){ return base() + JSON.stringify(BL.dir) + rdPlace() + TR.list.length; }; }
{ const base = tlCommit; tlCommit = function(){
    if (TL.model) for (const row of TL.model.rows) for (const k of row.keyframes || []){ const f = Math.max(0, Math.round(k.val));
      if (k.kind === "dirS" || k.kind === "dirA") k.ref.f = f; else if (k.kind === "dirE") k.ref.f2 = f; }
    for (const e of BL.dir) if (e.k === "tr" && e.f2 != null && e.f2 <= e.f) e.f2 = e.f + 1;
    BL.dir.sort((a, b) => a.f - b.f); dirSave(); return base(); }; }
{ const base = tlDeleteSel; tlDeleteSel = function(){
    const s = tlSelKeys().filter(k => /^dir/.test(k.kind));
    for (const k of s){ if (k.kind === "dirE") delete k.ref.f2; else { const i = BL.dir.indexOf(k.ref); if (i >= 0) BL.dir.splice(i, 1); } }
    if (s.length){ dirSave(); TL.sel = TL.sel.filter(k => !/^dir/.test(k.kind)); }
    const r = base(); if (s.length && !r){ TL.sig = ""; blUi(true); blHint(s.length + " ta jadval kaliti o'chirildi."); } return r || s.length > 0; }; }
{ const base = tlCreate; tlCreate = function(){ const had = !!TL.tl; base();
    if (!had && TL.tl) TL.tl.onDoubleClick(a => { const k = a.target && a.target.keyframe; if (!k || !/^dir/.test(k.kind)) return;
      if (k.kind === "dirA") dirActPop(k.ref, a.args); else dirTrPop(k.ref, a.args); }); }; }
// qator nomini bosish — o'sha qatorga yangi kalit
{ const base = tlSync; tlSync = function(force){ base(force);
    const ol = $("tlOutline"); if (!ol || !TL.names) return;
    const rows = [...ol.querySelectorAll(".r")];
    TL.names.forEach((r, i) => { const d = rows[i]; if (!d || !r.dir || d.dataset.dir) return; d.dataset.dir = "1"; d.title = r.n + " — bosing: hozirgi kadrga yangi kalit";
      d.onclick = () => r.dir.tid ? dirTrPop(null, null, r.dir.tid) : dirActPop(null, null, r.dir.sub + " "); }); }; }

/* ---- oynalar ---- */
function dirTrPop(e, ev, tid0){
  const pl = rdPlace(), list = TR.list.filter(t => t.place === pl && t.pts.length >= 2);
  if (!list.length){ blHint("Avval «🧭 Traektoriya» bo'limida yo'l chizing (personaj, monster, mashina yoki kamera uchun)."); return; }
  const isNew = !e, f0 = blFrame();
  e = e || { k: "tr", f: f0, f2: null, tid: tid0 || list[0].id, run: false };
  const p = tlPopAt(ev, `<b>🧭 Traektoriya bo'ylab harakat</b>
    <div class="row"><select id="dTr" style="max-width:250px">${list.map(t => `<option value="${t.id}"${t.id === e.tid ? " selected" : ""}>${dirTrName(t).replace(/</g, "&lt;")}</option>`).join("")}</select></div>
    <div class="row" style="align-items:center"><label>Boshlanish kadri <input type="number" id="dF" min="0" value="${e.f}" style="width:62px"></label>
      <label title="Bo'sh qoldirilsa — o'z tezligida yuradi. Yozilsa — shu kadrda oxiriga yetib boradigan qilib tezlik moslanadi">Yetib borish kadri <input type="number" id="dF2" min="0" value="${e.f2 || ""}" placeholder="—" style="width:62px"></label></div>
    <div class="row" style="align-items:center"><label><input type="checkbox" id="dRun"${e.run ? " checked" : ""}> Yugurib</label>
      <small style="color:#9a9a9a" id="dInfo"></small></div>
    <div class="row"><button id="dOk" style="background:#4772b3;color:#fff">${isNew ? "＋ Qo'shish" : "✔ Saqlash"}</button>${isNew ? "" : '<button id="dDel">🗑</button>'}<button id="dNow" title="Hozirgi kadrni boshlanish qilish">⏱ Hozirgi kadr</button></div>`);
  const info = () => { const t = dirTraj(+p.querySelector("#dTr").value); if (!t) return; let L = 0; for (let i = 1; i < t.pts.length; i++) L += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][2] - t.pts[i - 1][2]);
    const sp = isCamWho(t.who) ? 0 : p.querySelector("#dRun").checked ? 4.2 : 1.7;
    p.querySelector("#dInfo").textContent = "uzunligi " + L.toFixed(1) + " m" + (sp ? " · o'z tezligida ≈ " + Math.round(L / sp * BL.fps) + " kadr" : ""); };
  p.querySelector("#dTr").onchange = info; p.querySelector("#dRun").onchange = info; info();
  p.querySelector("#dNow").onclick = () => { p.querySelector("#dF").value = f0; };
  p.querySelector("#dOk").onclick = () => {
    e.tid = +p.querySelector("#dTr").value; e.f = Math.max(0, Math.round(+p.querySelector("#dF").value || 0));
    const f2 = Math.round(+p.querySelector("#dF2").value || 0); e.f2 = f2 > e.f ? f2 : null; e.run = p.querySelector("#dRun").checked;
    if (isNew) BL.dir.push(e); BL.dir.sort((a, b) => a.f - b.f);
    const t = dirTraj(e.tid);
    if (t && isCamWho(t.who)){ const ci = +t.who.split(":")[1]; if (!BL.cuts.some(c => c.f === e.f)){ BL.cuts.push({ f: e.f, c: ci }); BL.cuts.sort((a, b) => a.f - b.f); tlSave(); } }
    dirExtendEnd(Math.max(e.f, e.f2 || 0) + 2); dirSave(); TL.sig = ""; blUi(true); p.hidden = true;
    blHint(`🧭 ${dirTrName(t)}: ${e.f}-kadrda boshlanadi` + (e.f2 ? `, ${e.f2}-kadrda yetib boradi.` : ".") + (t && isCamWho(t.who) ? " Shu kadrdan o'sha kamera ko'rsatiladi (🎬 kesim)." : "")); };
  const del = p.querySelector("#dDel"); if (del) del.onclick = () => { BL.dir.splice(BL.dir.indexOf(e), 1); dirSave(); TL.sig = ""; blUi(true); p.hidden = true; };
}
const DJ_EX = ["A qo'l silkitsin", "A B ga musht ursin", "A B ga qarasin", "A yiqilsin", "A sakrasin", "A kulsin", "A qo'rqsin", "A 3 soniya kutsin",
  "A B ga yugursin", "A orqaga qarasin", "oren sprunki 1 raqsga tushsin 3 soniya", "bloodfang 1 A ga hujum qilsin", "kamera A ga yaqin", "tuman tushsin"];
function dirActPop(e, ev, pre){
  const isNew = !e, f0 = blFrame();
  e = e || { k: "act", f: f0, line: pre || "" };
  const onStage = cast.filter(c => c.onStage).map(c => c.letter).join(", ") || "yo'q";
  const p = tlPopAt(ev, `<b>🎭 ${e.f}-kadrda harakat</b> <small style="color:#9a9a9a">(sahnada: ${onStage})</small>
    <div class="row"><input type="text" id="dL" list="dirEx" style="width:250px" placeholder="masalan: A B ga musht ursin"><datalist id="dirEx">${DJ_EX.map(x => `<option value="${x}">`).join("")}</datalist></div>
    <div class="row" style="align-items:center"><label>Kadr <input type="number" id="dF" min="0" value="${e.f}" style="width:62px"></label>
      <button id="dOk" style="background:#4772b3;color:#fff">${isNew ? "＋ Qo'shish" : "✔ Saqlash"}</button>${isNew ? "" : '<button id="dDel">🗑</button>'}<button id="dTry" title="Hozir sinab ko'rish">▶ Sinash</button></div>
    <div id="dMsg" style="color:#9a9a9a;max-width:300px;margin-top:4px">Ssenariydagi kabi bitta gap yozing. Erkin gap bo'lsa — Claude buyruqqa aylantiradi.</div>`);
  const inp = p.querySelector("#dL"), msg = p.querySelector("#dMsg"); inp.value = e.line; inp.focus();
  const check = async () => {
    const txt = inp.value.trim(); if (!txt){ msg.textContent = "Gap yozing."; return null; }
    let r = parseScript(txt, { selected: null });
    if (r.pending.length){ msg.textContent = "Claude tushunmoqda…"; try { await aiUnderstand(r.pending.map(x => x.text)); } catch (er){} r = parseScript(txt, { selected: null }); }
    if (r.pending.length){ msg.style.color = "#e07a5f"; msg.textContent = "Tushunilmadi — oddiyroq yozing (masalan: «A B ga musht ursin»)."; return null; }
    if (r.errors.length){ msg.style.color = "#e07a5f"; msg.textContent = r.errors.join(" "); return null; }
    const strict = r.aiUsed && r.aiUsed.length ? r.aiUsed.map(u => u.out.join(" keyin ")).join(" keyin ") : txt;
    msg.style.color = "#8fcf8a"; msg.textContent = strict !== txt ? "→ " + strict : "✔ tushunildi"; return strict;
  };
  p.querySelector("#dOk").onclick = async () => { const s = await check(); if (!s) return;
    e.line = s; e.f = Math.max(0, Math.round(+p.querySelector("#dF").value || 0)); if (isNew) BL.dir.push(e); BL.dir.sort((a, b) => a.f - b.f);
    dirExtendEnd(e.f + 2); dirSave(); TL.sig = ""; blUi(true); p.hidden = true; blHint(`🎭 ${e.f}-kadr: «${e.line}»`); };
  p.querySelector("#dTry").onclick = async () => { const s = await check(); if (s) dirRun(s); };
  inp.onkeydown = ev2 => { if (ev2.key === "Enter") p.querySelector("#dOk").click(); if (ev2.key === "Escape") p.hidden = true; };
  const del = p.querySelector("#dDel"); if (del) del.onclick = () => { BL.dir.splice(BL.dir.indexOf(e), 1); dirSave(); TL.sig = ""; blUi(true); p.hidden = true; };
}
function dirHelp(ev){
  tlPopAt(ev, `<b>🎬 Rejissyor jadvali — qanday ishlaydi</b>
  <ol style="margin:6px 0 0 16px;padding:0;max-width:330px;line-height:1.45">
  <li><b>Yo'l chizing:</b> «🧭 Traektoriya» bo'limida personaj (yoki kamera) uchun yo'l.</li>
  <li><b>🧭 Yurish</b> — qaysi traektoriya, qaysi kadrda boshlanadi, xohlasangiz qaysi kadrda yetib boradi.</li>
  <li><b>🎭 Harakat</b> — kadrni tanlab (timeline'ni bosib), gap yozing: «A B ga musht ursin».</li>
  <li><b>🎬 Kesim</b> — «Kameralar»da kamerani tanlab, kadrni qo'yib bosing: shu kadrdan o'sha kamera ko'rinadi.</li>
  <li>Kalitlarni surib vaqtini o'zgartiring, ikki marta bosib tahrirlang, Delete — o'chirish.</li>
  <li>▶ — ko'rish. ⏺ Video yozish — jadval oxirigacha yoziladi (ssenariy bo'sh bo'lsa ham).</li></ol>
  <small style="color:#9a9a9a">${BL.fps} kadr = 1 soniya. Jadval oxiri: ${BL.end}-kadr.</small>`);
}
(function dirButtons(){
  const cut = $("tlCut"); if (!cut) return;
  const mk = (id, txt, title, fn) => { const b = document.createElement("button"); b.id = id; b.textContent = txt; b.title = title; b.onclick = fn; return b; };
  cut.after(mk("tlDirTr", "🧭 Yurish", "Hozirgi kadrdan traektoriya bo'ylab yurish (personaj, monster, mashina yoki kamera)", e => dirTrPop(null, e)),
    mk("tlDirAct", "🎭 Harakat", "Hozirgi kadrda kim nima qilishi (ssenariy gapi)", e => dirActPop(null, e)),
    mk("tlDirHelp", "❓", "Rejissyor jadvali — qanday ishlatiladi", e => dirHelp(e)));
})();
// 🎬 kesim oynasida kameralar haqida aniqroq
{ const base = tlAddCut; tlAddCut = function(){ base(); if (cams.length) blHint(blFrame() + "-kadrdan " + ((camSel >= 0 ? camSel : 0) + 1) + "-kamera ko'rsatiladi. Boshqa kamera uchun avval «Kameralar»da uni tanlang yoki kesimni ikki marta bosing."); }; }

/* ---- bajarish ---- */
function dirRun(line){
  const r = parseScript(line, { selected: null });
  if (r.pending.length || r.errors.length || !r.steps.length){ fx(V3(0, 0, 0), 1.5, "? " + line.slice(0, 30), 0xe07a5f); return; }
  const sub = dirSubj(line), who = chars.filter(c => c.letter.toUpperCase() === sub.toUpperCase());
  DJ.runs.push({ steps: r.steps, i: 0, cur: null, waitT: 0, who });
}
function dirRunTick(dt){
  for (const R of DJ.runs.slice()){
    if (R.cur){ R.waitT -= dt; if (R.waitT > 0 || R.who.some(c => c.busy())) continue; R.cur = null; }
    if (R.i >= R.steps.length){ DJ.runs.splice(DJ.runs.indexOf(R), 1); continue; }
    const st = R.steps[R.i++]; let res = null; try { res = launchStep(st); } catch (e){ console.warn("dir", e); }
    R.cur = st; R.waitT = res && res.waitT ? res.waitT : 0;
  }
}
function dirStart(f){
  DJ.runs = [];
  if (f > BL.start + 0.5) return;
  // boshida: har bir personaj birinchi traektoriyasining boshida turadi
  const seen = new Set();
  for (const e of BL.dir){ if (e.k !== "tr") continue; const t = dirTraj(e.tid); if (!t || t.place !== rdPlace() || seen.has(t.who)) continue; seen.add(t.who);
    const c = chars.find(x => x.letter === t.who); if (!c || c.busy()) continue;
    const p0 = t.pts[0], p1 = t.pts[1]; if (!c.onStage) putOnStage(c, V3(p0[0], 0, p0[2])); c.pos.x = p0[0]; c.pos.z = p0[2]; c.root.rotation.y = Math.atan2(p1[0] - p0[0], p1[2] - p0[2]); }
}
function dirFire(a, b){
  for (const e of BL.dir){ if (!(e.f > a && e.f <= b)) continue;
    if (e.k === "act"){ dirRun(e.line); continue; }
    const t = dirTraj(e.tid); if (!t || t.place !== rdPlace()) continue;
    let dur = 0; try { dur = trWalk(t, e.run); } catch (er){ console.warn("dir traj", er); }
    const c = chars.find(x => x.letter === t.who);
    if (c && e.f2 > e.f && dur > 0 && c.action && typeof c.action.update === "function"){
      const want = (e.f2 - e.f) / BL.fps, k = Math.max(0.25, Math.min(4, (dur - 0.6) / Math.max(0.1, want - 0.1))), act = c.action, u = act.update;
      act.update = function(cc, dt){ return u.call(this, cc, dt * k); }; }
  }
}
{ const base = blTick; blTick = function(dt){
    const was = DJ.play, f0 = BL.t; base(dt); const f = BL.t;
    if (BL.playing && (!was || f < DJ.lastF - 0.5)){ const from = !was ? f0 : Math.min(f0, f); dirStart(from); if (from <= BL.start + 0.5) dirFire(from - 0.001, from); DJ.lastF = from; }
    if ((BL.playing || was) && BL.dir.length) dirFire(DJ.lastF, f);
    DJ.lastF = f; DJ.play = BL.playing; dirRunTick(dt); }; }
// ssenariy ▶ / video yozish: jadval bo'lsa timeline o'zi boshlanadi va ssenariy tugasa ham oxirigacha kutiladi
{ const base = blScriptStart; blScriptStart = function(){ base();
    if (!BL.playing && BL.withScript && BL.dir.length){ BL.t = BL.start; BL.playing = true; BL.byScript = true; TL.cutIdx = -2; blApply(BL.t); } }; }
{ const base = runnerTick; runnerTick = function(dt){
    if (runner.active && !runner.cur && runner.i >= runner.steps.length && BL.byScript && BL.playing && (BL.dir.length || BL.cuts.length || Object.keys(BL.tracks).length)) return;
    if (runner.active && !runner.cur && runner.i >= runner.steps.length && DJ.runs.length) return;
    return base(dt); }; }
{ const base = stopRunner; stopRunner = function(){ DJ.runs = []; return base.apply(this, arguments); }; }
