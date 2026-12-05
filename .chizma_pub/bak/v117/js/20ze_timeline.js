/* ================= 🎞 Yangi Timeline (ochiq manba: animation-timeline-js, bezier-easing, wavesurfer.js) =================
   Blender panelining pastki qismi — har bir animatsiyali obyekt alohida qatorda («Dope Sheet» kabi):
   • kalitlarni sichqoncha bilan sudrab vaqtini surish, bir nechtasini belgilab (to'rtburchak yoki Ctrl+bosish) birga surish;
     g'ildirak + Ctrl — yaqinlashtirish/uzoqlashtirish;
   • 〰 Egri chiziq: tanlangan kalitdan keyingi harakat tezlanishini tutqichlarni tortib chizish (Blender Graph Editor kabi) yoki tayyor
     shakllar: silliq, chiziqli, sekin boshlanish, sekin to'xtash, sakrab o'tish (overshoot), keskin, zinapoya;
   • 📍 Markerlar (M): kadrga nom qo'yish («portlash», «qo'rqish»…); ikki marta bosib nomini o'zgartirish;
   • ⟦ ⟧ Takror bo'lagi: faqat shu oraliqni qayta-qayta o'ynatish;
   • 🎬 Kamera kesimlari: shu kadrdan boshlab qaysi kamera ko'rsatilishi (o'ynatishda va videoda o'zi almashadi);
   • ⧉ Ctrl+C / 📋 Ctrl+V — kalitlarni nusxalab, hozirgi kadrga qo'yish; Delete — tanlangan kalitlarni o'chirish;
   • 🎵 Musiqa: fayl yuklanadi, to'lqini timeline ostida chiziladi (harakatni zarbaga moslash uchun),
     o'ynatishda eshitiladi va videoga (ovoz effektlari bilan birga) qo'shiladi.
   Ma'lumot: kalitlar BL.tracks (egri chiziq — key.e), markerlar/kesimlar/takror — localStorage chizma_tl_v1. */
const TL = { tl: null, model: null, sig: "", sel: [], clip: null, focus: false, bz: new Map(), rowH: 22, ws: null, music: null, musT0: null, musStop: null, wsPlaying: false, lastPlay: false, cutIdx: -2 };
BL.markers = []; BL.cuts = []; BL.loopA = null; BL.loopB = null;
function tlSave(){ try { localStorage.setItem("chizma_tl_v1", JSON.stringify({ markers: BL.markers, cuts: BL.cuts, loopA: BL.loopA, loopB: BL.loopB })); } catch (e){} }
try { const s = JSON.parse(localStorage.getItem("chizma_tl_v1") || "null"); if (s){ BL.markers = s.markers || []; BL.cuts = s.cuts || []; BL.loopA = s.loopA ?? null; BL.loopB = s.loopB ?? null; } } catch (e){}

/* ---- egri chiziqli silliqlik (har bir kalitdan keyingi oraliq uchun) ---- */
const TL_EASE = { smooth: ["Silliq", [0.42, 0, 0.58, 1]], linear: ["Chiziqli", [0, 0, 1, 1]], in: ["Sekin boshlanish", [0.5, 0, 1, 1]], out: ["Sekin to'xtash", [0, 0, 0.5, 1]],
  back: ["Sakrab o'tish", [0.34, 1.56, 0.64, 1]], sharp: ["Keskin", [0.8, 0, 0.2, 1]], step: ["Zinapoya (sakrash)", "step"] };
function tlEaseFn(e){
  if (!e) return null; if (e === "step") return () => 0;
  const k = e.join(","); let f = TL.bz.get(k);
  if (!f){ try { f = window.BezierEasing ? BezierEasing(clamp(e[0], 0, 1), e[1], clamp(e[2], 0, 1), e[3]) : null; } catch (er){ f = null; } f = f || (u => u * u * (3 - 2 * u)); TL.bz.set(k, f); }
  return f;
}
blSample = function(tr, f){
  const K = tr.keys; if (!K.length) return null; if (f <= K[0].f) return K[0].v; if (f >= K[K.length - 1].f) return K[K.length - 1].v;
  let i = 0; while (K[i + 1].f < f) i++; const a = K[i], b = K[i + 1], u0 = (f - a.f) / (b.f - a.f), ef = tlEaseFn(a.e), u = ef ? ef(u0) : blEase(u0);
  return a.v.map((x, j) => x + (b.v[j] - x) * u);
};

/* ---- panel ---- */
(function tlPanel(){
  const time = $("blTime"); if (!time) return;
  const box = document.createElement("div"); box.id = "tlBox";
  box.innerHTML = `<div id="tlTools">
      <button id="tlMark" title="Hozirgi kadrga marker (M). Ikki marta bosib nomini o'zgartiring">📍 Marker</button>
      <button id="tlLoopA" title="Takror bo'lagining boshi — hozirgi kadr">⟦</button><button id="tlLoopB" title="Takror bo'lagining oxiri — hozirgi kadr">⟧</button><button id="tlLoopX" title="Takror bo'lagini olib tashlash">✕</button>
      <button id="tlCut" title="Shu kadrdan boshlab tanlangan kamera ko'rinsin (kamera kesimi)">🎬 Kesim</button>
      <button id="tlCurve" class="kd" title="Tanlangan kalitdan keyingi harakat egri chizig'i (tezlanish)">〰 Egri chiziq</button>
      <button id="tlCopy" title="Tanlangan kalitlarni nusxalash (Ctrl+C)">⧉</button><button id="tlPaste" title="Hozirgi kadrga qo'yish (Ctrl+V)">📋</button><button id="tlDel" title="Tanlangan kalitlarni o'chirish (Delete)">🗑</button>
      <span class="sp"></span>
      <label title="Musiqa yoki ovoz fayli: to'lqini timeline ostida chiqadi, o'ynatishda eshitiladi va videoga qo'shiladi">🎵 <input type="file" id="tlMusicIn" accept="audio/*" hidden><button id="tlMusicBtn">Musiqa…</button></label>
      <label id="tlMusOffL" hidden title="Musiqaning nechanchi soniyasidan boshlansin">dan <input type="number" id="tlMusOff" min="0" step="0.1" value="0"> s</label>
      <label id="tlMusVolL" hidden title="Videodagi musiqa balandligi">🔊 <input type="range" id="tlMusVol" min="0" max="1.5" step="0.05" value="0.8" style="width:60px"></label>
      <button id="tlMusX" hidden title="Musiqani olib tashlash">✕</button>
      <button id="tlZo" title="Uzoqlashtirish (Ctrl + g'ildirak)">−</button><button id="tlZi" title="Yaqinlashtirish">＋</button>
    </div>
    <div id="tlRows"><div id="tlOutline"></div><div id="tlTimeline"></div></div>
    <div id="tlWaveRow" hidden><div class="lab" id="tlWaveLab">🎵</div><div id="tlWaveClip"><div id="tlWave"></div></div></div>
    <div id="tlPop" hidden></div>`;
  $("blRuler").after(box); $("blRuler").style.display = "none";
  const st = document.createElement("style");
  st.textContent = `#tlBox{display:flex;flex-direction:column;background:var(--b1);--ol:150px}
#tlTools{display:flex;align-items:center;gap:4px;padding:3px 8px;flex-wrap:wrap;border-top:1px solid #1a1a1a}
#tlTools .sp{flex:1}#tlTools label{display:flex;align-items:center;gap:3px;color:var(--bm)}#tlTools input[type=number]{width:52px}
#tlRows{display:flex;height:150px;min-height:70px;resize:vertical;overflow:hidden}
#tlOutline{width:var(--ol);flex:none;overflow:hidden;background:#262626;border-right:1px solid #1a1a1a}
#tlOutline .h{height:22px;background:#232323;border-bottom:1px solid #1a1a1a}
#tlOutline .r{height:22px;margin-bottom:1px;display:flex;align-items:center;gap:4px;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;color:var(--bt);font-size:11.5px}
#tlOutline .r.on{background:#4772b3;color:#fff}#tlOutline .r.sp{color:var(--bm);cursor:default}
#tlTimeline{flex:1;min-width:0;height:100%}
#tlWaveRow{display:flex;height:46px;border-top:1px solid #1a1a1a}
#tlWaveRow .lab{width:var(--ol);flex:none;padding:4px 6px;color:var(--bm);font-size:11px;overflow:hidden;background:#262626;border-right:1px solid #1a1a1a}
#tlWaveClip{flex:1;min-width:0;overflow:hidden;position:relative;background:#1d1d1d}
#tlWave{position:absolute;top:0;height:46px}
#tlPop{position:absolute;z-index:30;background:#2b2b2b;border:1px solid #111;border-radius:6px;padding:8px;color:var(--bt);box-shadow:0 6px 18px rgba(0,0,0,.45);font:12px var(--body)}
#tlPop .row{display:flex;gap:4px;flex-wrap:wrap;margin-top:6px}#tlPop canvas{display:block;background:#1d1d1d;border-radius:4px;cursor:crosshair;touch-action:none}
#tlPop input[type=text]{background:#545454;color:#fff;border:1px solid #111;border-radius:4px;padding:3px 6px;width:160px}`;
  document.head.appendChild(st);
  time.style.position = "relative";
})();

/* ---- timeline'ni yaratish ---- */
function tlCreate(){
  if (TL.tl || !window.timelineModule) return;
  const M = window.timelineModule;
  TL.tl = new M.Timeline({ id: "tlTimeline", headerHeight: 22, leftMargin: 14, stepVal: Math.max(1, BL.fps), stepPx: 90, stepSmallPx: 18, snapStep: 1, snapEnabled: true,
    headerFillColor: "#232323", fillColor: "#1f1f1f", labelsColor: "#a8a8a8", tickColor: "#555", selectionColor: "#e8892c", zoom: 1, zoomMin: 0.08, zoomMax: 12,
    font: "10px sans-serif",
    timelineStyle: { width: 2, strokeColor: "#4772b3", fillColor: "#4772b3", capStyle: { width: 10, height: 8, fillColor: "#4772b3", strokeColor: "#4772b3", capType: "triangle" } },
    rowsStyle: { height: TL.rowH, marginBottom: 1, fillColor: "#2b2b2b",
      keyframesStyle: { shape: "rhomb", width: 10, height: 10, fillColor: "#f0c542", strokeColor: "#111", selectedFillColor: "#ffffff", selectedStrokeColor: "#e8892c" },
      groupsStyle: { fillColor: "rgba(232,137,44,.16)", strokeColor: "rgba(232,137,44,.35)", height: "60%", marginTop: "20%" } } }, { rows: [] });
  TL.tl._formatUnitsText = v => String(Math.round(v));
  { const r = TL.tl._redrawInternal; if (typeof r === "function") TL.tl._redrawInternal = function(){ r.apply(this, arguments); tlDrawLabels(); }; }
  TL.tl.onTimeChanged(a => { if (a.source !== "user") return; BL.playing = false; BL.byScript = false; blSetFrame(Math.round(a.val)); });
  TL.tl.onDragFinished(() => tlCommit());
  TL.tl.onDragStarted(() => { TL.dragging = true; }); TL.tl.onDragFinished(() => { TL.dragging = false; });
  TL.tl.onSelected(a => { TL.sel = (a.selected || []).slice(); });
  TL.tl.onScroll(a => { $("tlOutline").scrollTop = a.scrollTop; tlWaveSync(); });
  TL.tl.onDoubleClick(a => { const k = a.target && a.target.keyframe; if (!k) return; const ev = a.args;
    if (k.kind === "key"){ TL.tl.select(k); TL.sel = [k]; tlCurvePop(ev); }
    else if (k.kind === "mark") tlMarkPop(k.ref, ev); else if (k.kind === "cut") tlCutPop(k.ref, ev); });
  const el = $("tlTimeline");
  el.addEventListener("pointerdown", () => { TL.focus = true; }, true);
  document.addEventListener("pointerdown", e => { if (!e.target.closest || !e.target.closest("#tlBox")) TL.focus = false; }, true);
  el.addEventListener("wheel", () => setTimeout(tlWaveSync, 0), { passive: true });
  TL.sig = ""; tlSync(true);
}

/* ---- model: qatorlar ---- */
function tlRows(){
  const rows = [], names = [], aid = blIdOf(BL.act), frs = { min: 0 };
  const sp = (n) => names.push({ n, sp: true });
  rows.push({ ...frs, keyframes: BL.markers.map(m => ({ val: m.f, kind: "mark", ref: m, style: { shape: "rect", width: 7, height: 14, fillColor: "#5fa35a", strokeColor: "#111", selectedFillColor: "#fff" } })) }); sp("📍 Markerlar");
  rows.push({ ...frs, keyframes: BL.loopA != null && BL.loopB != null ? [{ val: BL.loopA, kind: "loopA", group: "loop" }, { val: BL.loopB, kind: "loopB", group: "loop" }].map(k => Object.assign(k, { style: { shape: "rect", width: 5, height: 16, fillColor: "#4fa3d9", strokeColor: "#111" } })) : [],
    groupsStyle: { fillColor: "rgba(79,163,217,.22)", strokeColor: "rgba(79,163,217,.6)" } }); sp("🔁 Takror bo'lagi");
  rows.push({ ...frs, keyframes: BL.cuts.map(c => ({ val: c.f, kind: "cut", ref: c, style: { shape: "circle", width: 11, height: 11, fillColor: "#d96c4f", strokeColor: "#111", selectedFillColor: "#fff" } })) }); sp("🎬 Kamera kesimlari");
  for (const id of Object.keys(BL.tracks)){
    const o = blResolve(id), K = BL.tracks[id].keys;
    const grp = { style: { fillColor: id === aid ? "rgba(71,114,179,.35)" : "rgba(232,137,44,.14)", strokeColor: id === aid ? "#4772b3" : "rgba(232,137,44,.35)", height: "60%", marginTop: "20%" } };
    rows.push({ ...frs, keyframes: K.map(k => ({ val: k.f, kind: "key", ref: k, tid: id, group: grp,
      style: k.e ? { shape: "rhomb", width: 10, height: 10, fillColor: k.e === "step" ? "#9a9a9a" : "#e6a03c", strokeColor: "#111", selectedFillColor: "#fff", selectedStrokeColor: "#e8892c" } : undefined })) });
    names.push({ n: (o ? BL_T[o.type].icon + " " + BL_T[o.type].name(o.ref) : "⚠ " + id), id, on: id === aid, o });
  }
  return { rows, names };
}
function tlSig(){ return JSON.stringify([BL.fps, blIdOf(BL.act), BL.markers, BL.cuts, BL.loopA, BL.loopB, Object.keys(BL.tracks).map(id => [id, BL.tracks[id].keys.map(k => [k.f, k.e || 0])])]); }
function tlSync(force){
  if (!TL.tl){ tlCreate(); if (!TL.tl) return; }
  const sig = tlSig();
  if (force || sig !== TL.sig){
    TL.sig = sig; const { rows, names } = tlRows(); TL.model = { rows }; TL.names = names;
    const ss = TL.tl.getOptions().stepVal; if (ss !== Math.max(1, BL.fps)) TL.tl.setOptions({ stepVal: Math.max(1, BL.fps) });
    TL.tl.setModel(TL.model); TL.sel = [];
    const ol = $("tlOutline"); ol.innerHTML = "<div class='h'></div>";
    for (const r of names){ const d = document.createElement("div"); d.className = "r" + (r.sp ? " sp" : "") + (r.on ? " on" : ""); d.textContent = r.n; d.title = r.n;
      if (r.o) d.onclick = () => blPick(r.o); ol.appendChild(d); }
    const pad = document.createElement("div"); pad.style.height = "40px"; ol.appendChild(pad);
  }
  if (!TL.dragging) TL.tl.setTime(BL.t);
  tlWaveSync();
}
blRuler = function(){ if (BL.on) tlSync(); };
{ const base = blUi; blUi = function(force){ base(force); if (BL.on){ tlSync(force); if (force) setTimeout(() => TL.tl && TL.tl.rescale(), 0); } }; }
window.addEventListener("resize", () => { if (TL.tl && BL.on){ TL.tl.rescale(); tlWaveSync(); } });

/* ---- sudrashdan keyin qiymatlarni BL ga qaytarish ---- */
function tlCommit(){
  if (!TL.model) return; const touched = new Set();
  for (const row of TL.model.rows) for (const k of row.keyframes || []){ const f = Math.max(0, Math.round(k.val));
    if (k.kind === "key"){ k.ref.f = f; touched.add(k.tid); } else if (k.kind === "mark" || k.kind === "cut") k.ref.f = f;
    else if (k.kind === "loopA") BL.loopA = f; else if (k.kind === "loopB") BL.loopB = f; }
  for (const id of touched){ const K = BL.tracks[id] && BL.tracks[id].keys; if (!K) continue; K.sort((a, b) => a.f - b.f); for (let i = K.length - 1; i > 0; i--) if (K[i].f === K[i - 1].f) K.splice(i - 1, 1); }
  if (BL.loopA != null && BL.loopB != null && BL.loopA > BL.loopB){ const t = BL.loopA; BL.loopA = BL.loopB; BL.loopB = t; }
  BL.markers.sort((a, b) => a.f - b.f); BL.cuts.sort((a, b) => a.f - b.f);
  blSave(); tlSave(); TL.sig = ""; blApply(BL.t); BL.outSig = ""; blUi(true);
}

/* ---- tanlanganlar: o'chirish, nusxalash, qo'yish ---- */
function tlSelKeys(){ return TL.sel.filter(k => k && k.kind); }
function tlDeleteSel(){
  const s = tlSelKeys(); if (!s.length) return false;
  for (const k of s){
    if (k.kind === "key"){ const tr = BL.tracks[k.tid]; if (tr){ const i = tr.keys.indexOf(k.ref); if (i >= 0) tr.keys.splice(i, 1); if (!tr.keys.length) delete BL.tracks[k.tid]; } }
    else if (k.kind === "mark"){ const i = BL.markers.indexOf(k.ref); if (i >= 0) BL.markers.splice(i, 1); }
    else if (k.kind === "cut"){ const i = BL.cuts.indexOf(k.ref); if (i >= 0) BL.cuts.splice(i, 1); }
    else if (k.kind === "loopA" || k.kind === "loopB"){ BL.loopA = BL.loopB = null; } }
  TL.sel = []; blSave(); tlSave(); TL.sig = ""; BL.outSig = ""; blUi(true); blHint(s.length + " ta kalit o'chirildi."); return true;
}
function tlCopy(){
  const s = tlSelKeys().filter(k => k.kind === "key"); if (!s.length){ blHint("Avval timeline'da kalitlarni belgilang (bosing yoki to'rtburchak bilan o'rang)."); return; }
  const f0 = Math.min(...s.map(k => k.ref.f));
  TL.clip = s.map(k => ({ id: k.tid, df: k.ref.f - f0, v: k.ref.v.slice(), e: k.ref.e || null }));
  blHint("⧉ " + s.length + " ta kalit nusxalandi. Kadrni tanlab 📋 (Ctrl+V) bosing — kerak bo'lsa boshqa obyektni tanlab qo'ying.");
}
function tlPaste(){
  if (!TL.clip || !TL.clip.length){ blHint("Avval kalitlarni ⧉ bilan nusxalang."); return; }
  const f0 = blFrame(), ids = [...new Set(TL.clip.map(c => c.id))];
  // bitta obyektdan nusxalangan va boshqa (shu turdagi) obyekt tanlangan bo'lsa — o'shanga qo'yiladi
  let map = {}; const act = BL.act && blAlive(BL.act) ? blIdOf(BL.act) : null;
  if (ids.length === 1 && act && act !== ids[0] && act[0] === ids[0][0]) map[ids[0]] = act;
  let n = 0;
  for (const c of TL.clip){ const id = map[c.id] || c.id; const tr = BL.tracks[id] || (BL.tracks[id] = { keys: [] }); const f = f0 + c.df;
    const i = tr.keys.findIndex(k => k.f === f), key = { f, v: c.v.slice() }; if (c.e) key.e = c.e;
    if (i >= 0) tr.keys[i] = key; else tr.keys.push(key); tr.keys.sort((a, b) => a.f - b.f); n++; }
  blSave(); TL.sig = ""; BL.outSig = ""; blApply(BL.t); blUi(true); blHint("📋 " + n + " ta kalit " + f0 + "-kadrdan boshlab qo'yildi.");
}
// Delete: timeline'da kalit tanlangan bo'lsa — sahnadagi narsalar emas, kalitlar o'chadi
{ const base = selDeleteAll; selDeleteAll = function(){ if (TL.focus && tlSelKeys().length) return tlDeleteSel(); return base.apply(this, arguments); }; }
window.addEventListener("keydown", e => {
  if (!BL.on || typing() || recording) return;
  const k = e.code;
  if (TL.focus && (e.ctrlKey || e.metaKey) && k === "KeyC"){ e.preventDefault(); tlCopy(); return; }
  if (TL.focus && (e.ctrlKey || e.metaKey) && k === "KeyV"){ e.preventDefault(); tlPaste(); return; }
  if (TL.focus && (k === "Delete" || k === "Backspace") && tlSelKeys().length){ e.preventDefault(); e.stopImmediatePropagation(); tlDeleteSel(); return; }
  if (k === "KeyM" && !e.ctrlKey && !e.metaKey && !e.altKey && viewMode === "free" && !opMode){ e.preventDefault(); tlAddMark(); }
}, true);

/* ---- markerlar, takror, kesimlar ---- */
function tlAddMark(){ const f = blFrame(); if (BL.markers.some(m => m.f === f)){ blHint("Bu kadrda marker bor — ikki marta bosib nomini o'zgartiring."); return; }
  BL.markers.push({ f, n: "M" + (BL.markers.length + 1) }); BL.markers.sort((a, b) => a.f - b.f); tlSave(); TL.sig = ""; blUi(true); blHint("📍 " + f + "-kadrga marker qo'yildi. Ikki marta bosib nom bering."); }
function tlLoop(which){ const f = blFrame();
  if (which === "x"){ BL.loopA = BL.loopB = null; }
  else { if (which === "a") BL.loopA = f; else BL.loopB = f; if (BL.loopA == null) BL.loopA = BL.start; if (BL.loopB == null) BL.loopB = BL.end;
    if (BL.loopA > BL.loopB){ const t = BL.loopA; BL.loopA = BL.loopB; BL.loopB = t; } }
  tlSave(); TL.sig = ""; blUi(true);
  blHint(BL.loopA == null ? "Takror bo'lagi olib tashlandi." : "🔁 Takror: " + BL.loopA + "–" + BL.loopB + " kadr. ▶ bosilganda faqat shu bo'lak takrorlanadi."); }
function tlAddCut(){
  if (!cams.length){ blHint("Avval «Kameralar» bo'limida kamera saqlang (C tugmasi), keyin kesim qo'ying."); return; }
  const f = blFrame(), idx = camSel >= 0 ? camSel : 0, ex = BL.cuts.find(c => c.f === f);
  if (ex) ex.c = idx; else BL.cuts.push({ f, c: idx }); BL.cuts.sort((a, b) => a.f - b.f); tlSave(); TL.sig = ""; blUi(true);
  blHint("🎬 " + f + "-kadrdan " + (idx + 1) + "-kamera. Ikki marta bosib kamerani almashtiring.");
}
function tlCutAt(f){ let c = null; for (const x of BL.cuts) if (x.f <= f) c = x; return c; }
// o'ynatilayotganda kesim kamerasiga o'tish
{ const base = blApply; blApply = function(f){ base(f);
    if (!BL.cuts.length || !(BL.playing || offRec)) { TL.cutIdx = -2; return; }
    const c = tlCutAt(f), i = c ? c.c : -1;
    if (i !== TL.cutIdx){ TL.cutIdx = i; if (i >= 0 && cams[i]) try { cameraCommand({ cam: "cut", idx: i }); } catch (e){} } }; }
// takror bo'lagi va musiqa o'ynatish
{ const base = blTick; blTick = function(dt){
    const lp = BL.loopA != null && BL.loopB != null && BL.loopB > BL.loopA && !recording && !offRec && !BL.byScript;
    if (lp && BL.playing && (BL.t < BL.loopA - 0.5 || BL.t > BL.loopB)){ BL.t = BL.loopA; blApply(BL.t); }
    base(dt);
    if (lp && BL.playing && BL.t >= BL.loopB){ BL.t = BL.loopA; blApply(BL.t); }
    tlMusicTick(); }; }
{ const base = blPlay; blPlay = function(on){ const lp = BL.loopA != null && BL.loopB != null && BL.loopB > BL.loopA; const was = BL.playing; base(on);
    if (BL.playing && !was && lp && (BL.t < BL.loopA || BL.t >= BL.loopB)){ BL.t = BL.loopA; blApply(BL.t); } }; }
// ssenariy bilan: kalit bo'lmasa ham musiqa yoki kesim bo'lsa timeline o'ynasin
blScriptStart = function(){ if (!BL.withScript || !(Object.keys(BL.tracks).length || BL.cuts.length || TL.music)) return; BL.t = BL.start; BL.playing = true; BL.byScript = true; TL.cutIdx = -2; blApply(BL.t); };

/* ---- kichik oynalar: egri chiziq, marker nomi, kesim kamerasi ---- */
function tlPopAt(ev, html){
  const p = $("tlPop"), host = $("blTime").getBoundingClientRect(); p.innerHTML = html; p.hidden = false;
  const x = ev && ev.clientX != null ? ev.clientX - host.left : 120, y = ev && ev.clientY != null ? ev.clientY - host.top : 40;
  p.style.left = Math.max(4, Math.min(host.width - 280, x - 40)) + "px"; p.style.bottom = Math.max(4, host.height - y + 10) + "px"; p.style.top = "auto";
  setTimeout(() => { const off = e => { if (!p.contains(e.target)){ p.hidden = true; document.removeEventListener("pointerdown", off, true); } }; document.addEventListener("pointerdown", off, true); }, 0);
  return p;
}
function tlCurvePop(ev){
  const s = tlSelKeys().filter(k => k.kind === "key");
  if (!s.length){ blHint("Timeline'da kalitni bosib tanlang (yoki ikki marta bosing), keyin 〰 Egri chiziq."); return; }
  const cur = s[0].ref.e && s[0].ref.e !== "step" ? s[0].ref.e.slice() : (s[0].ref.e === "step" ? [0, 0, 1, 1] : (TL_EASE[BL.ease] || TL_EASE.smooth)[1].slice());
  const p = tlPopAt(ev, `<b>〰 Harakat egri chizig'i</b> <small style="color:#9a9a9a">(${s.length} ta kalitdan keyingi oraliq)</small>
    <div class="row" style="align-items:flex-start;gap:8px"><canvas id="tlCv" width="180" height="150"></canvas>
    <div style="display:flex;flex-direction:column;gap:3px">${Object.entries(TL_EASE).map(([k, [n]]) => `<button data-e="${k}">${n}</button>`).join("")}<button data-e="global">Umumiy (panel)</button></div></div>
    <small style="color:#9a9a9a">Ikki tutqichni torting: chap — boshlanish, o'ng — tugash. Yuqoriga chiqsa — «sakrab o'tadi».</small>`);
  const cv = p.querySelector("#tlCv"), x = cv.getContext("2d"), W = 180, H = 150, P = 18, sx = v => P + v * (W - 2 * P), sy = v => H - P - v * (H - 2 * P) * 0.72 - (H - 2 * P) * 0.14;
  let e = cur, drag = -1;
  const draw = () => { x.clearRect(0, 0, W, H); x.strokeStyle = "#333"; x.strokeRect(sx(0), sy(1), sx(1) - sx(0), sy(0) - sy(1));
    x.strokeStyle = "#666"; x.beginPath(); x.moveTo(sx(0), sy(0)); x.lineTo(sx(e[0]), sy(e[1])); x.moveTo(sx(1), sy(1)); x.lineTo(sx(e[2]), sy(e[3])); x.stroke();
    const f = tlEaseFn(e); x.strokeStyle = "#f0c542"; x.lineWidth = 2; x.beginPath(); for (let i = 0; i <= 60; i++){ const u = i / 60, X = sx(u), Y = sy(f(u)); i ? x.lineTo(X, Y) : x.moveTo(X, Y); } x.stroke(); x.lineWidth = 1;
    [[e[0], e[1]], [e[2], e[3]]].forEach(([a, b]) => { x.fillStyle = "#e8892c"; x.beginPath(); x.arc(sx(a), sy(b), 5, 0, 7); x.fill(); }); };
  const apply = v => { for (const k of s){ if (v === null) delete k.ref.e; else k.ref.e = v === "step" ? "step" : v.map(n => +n.toFixed(3)); } blSave(); TL.sig = ""; blApply(BL.t); blUi(true); };
  const pt = ev2 => { const r = cv.getBoundingClientRect(); return [clamp((ev2.clientX - r.left - P) / (W - 2 * P), 0, 1), clamp((H - P - (ev2.clientY - r.top) - (H - 2 * P) * 0.14) / ((H - 2 * P) * 0.72), -0.6, 1.6)]; };
  cv.onpointerdown = ev2 => { const [u, v] = pt(ev2); drag = Math.hypot(u - e[0], v - e[1]) < Math.hypot(u - e[2], v - e[3]) ? 0 : 1; cv.setPointerCapture(ev2.pointerId); cv.onpointermove(ev2); };
  cv.onpointermove = ev2 => { if (drag < 0) return; const [u, v] = pt(ev2); e = e.slice(); e[drag * 2] = u; e[drag * 2 + 1] = v; TL.bz.delete(e.join(",")); draw(); apply(e); };
  cv.onpointerup = () => { drag = -1; };
  p.querySelectorAll("[data-e]").forEach(b => b.onclick = () => { const k = b.dataset.e; if (k === "global"){ apply(null); e = (TL_EASE[BL.ease] || TL_EASE.smooth)[1]; if (e === "step") e = [0, 0, 1, 1]; }
    else if (k === "step"){ apply("step"); } else { e = TL_EASE[k][1].slice(); apply(e); } draw(); });
  draw();
}
function tlMarkPop(m, ev){
  const p = tlPopAt(ev, `<b>📍 Marker (${m.f}-kadr)</b><div class="row"><input type="text" id="tlMn" maxlength="40"><button id="tlMok">OK</button><button id="tlMdel">🗑</button></div>`);
  const i = p.querySelector("#tlMn"); i.value = m.n || ""; i.focus(); i.select();
  const ok = () => { m.n = i.value.trim() || m.n; tlSave(); TL.sig = ""; blUi(true); p.hidden = true; };
  p.querySelector("#tlMok").onclick = ok; i.onkeydown = e => { if (e.key === "Enter") ok(); if (e.key === "Escape") p.hidden = true; };
  p.querySelector("#tlMdel").onclick = () => { BL.markers.splice(BL.markers.indexOf(m), 1); tlSave(); TL.sig = ""; blUi(true); p.hidden = true; };
}
function tlCutPop(c, ev){
  const p = tlPopAt(ev, `<b>🎬 ${c.f}-kadrdan qaysi kamera</b><div class="row">${cams.map((k, i) => `<button data-c="${i}"${i === c.c ? ' style="background:#e8892c;color:#111"' : ""}>${i + 1}-kamera</button>`).join("")}<button data-c="x">🗑</button></div>`);
  p.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { if (b.dataset.c === "x") BL.cuts.splice(BL.cuts.indexOf(c), 1); else c.c = +b.dataset.c; tlSave(); TL.sig = ""; blUi(true); p.hidden = true; });
}
// timeline ustida marker nomlarini chizish (kutubxona chizgandan keyin)
function tlDrawLabels(){
  const t = TL.tl; if (!t || !t._ctx || !BL.markers.length) return; const x = t._ctx;
  x.save(); x.font = "10px sans-serif"; x.fillStyle = "#bfe3b8"; x.textBaseline = "middle";
  for (const m of BL.markers){ const X = t.valToPx(m.f) - t.scrollLeft + 6, Y = 22 + TL.rowH / 2 - t.scrollTop; if (Y > 18) x.fillText(m.n || "", X, Y); }
  x.restore();
}

/* ---- 🎵 musiqa: yuklash, to'lqin, o'ynatish, videoga qo'shish ---- */
async function tlLoadMusic(file){
  try {
    const ab = await file.arrayBuffer(), oc = new OfflineAudioContext(2, 48000, 48000), buf = await oc.decodeAudioData(ab.slice(0));
    TL.music = { name: file.name, buf, off: 0, vol: +$("tlMusVol").value || 0.8, url: URL.createObjectURL(file) };
    $("tlWaveRow").hidden = false; $("tlWaveLab").textContent = "🎵 " + file.name; ["tlMusOffL", "tlMusVolL", "tlMusX"].forEach(i => $(i).hidden = false); $("tlMusOff").value = 0;
    if (window.WaveSurfer){
      if (TL.ws) try { TL.ws.destroy(); } catch (e){}
      TL.ws = WaveSurfer.create({ container: "#tlWave", height: 44, waveColor: "#6f8fb8", progressColor: "#4772b3", cursorColor: "#e8892c", cursorWidth: 1, interact: true, hideScrollbar: true, autoScroll: false, autoCenter: false, fillParent: false, minPxPerSec: 50, normalize: true, url: TL.music.url });
      TL.ws.on("interaction", s => { BL.playing = false; blSetFrame(BL.start + (s - TL.music.off) * BL.fps); });
      TL.ws.on("ready", () => tlWaveSync(true));
    }
    const dur = buf.duration, need = Math.ceil(BL.start + dur * BL.fps);
    blHint("🎵 «" + file.name + "» (" + dur.toFixed(1) + " s) yuklandi. ▶ bosing — musiqa bilan birga o'ynaydi; video yozilganda ham qo'shiladi." + (need > BL.end ? " Oxiri kadr: " + BL.end + " — butun musiqa uchun " + need + " qiling." : ""));
  } catch (e){ blHint("Musiqani o'qib bo'lmadi: " + (e.message || e)); }
}
function tlWaveSync(force){
  const ws = TL.ws, t = TL.tl; if (!ws || !t || !TL.music) return;
  const ppf = t.valToPx(1) - t.valToPx(0), pps = Math.max(1, ppf * BL.fps);
  if (force || Math.abs((TL.pps || 0) - pps) > 0.5){ TL.pps = pps; try { ws.zoom(pps); } catch (e){} }
  const X0 = t.valToPx(BL.start) - t.scrollLeft - TL.music.off * pps;
  const w = $("tlWave"); w.style.left = X0 + "px"; w.style.width = Math.ceil(TL.music.buf.duration * pps + 2) + "px";
}
function tlMusicTick(){
  if (!TL.music){ TL.lastPlay = BL.playing; return; }
  const act = BL.playing, preview = !offRec && (!recording || !!liveMC);
  if (act && !TL.lastPlay){ TL.musT0 = now - (BL.t - BL.start) / BL.fps; TL.musStop = null;
    if (preview){ const s = TL.music.off + (BL.t - BL.start) / BL.fps; if (TL.ws && s >= 0 && s < TL.music.buf.duration){ try { TL.ws.setTime(s); TL.ws.setVolume(Math.min(1, TL.music.vol)); TL.ws.play(); TL.wsPlaying = true; } catch (e){} } } }
  if (!act && TL.lastPlay){ TL.musStop = now; if (TL.wsPlaying && TL.ws){ try { TL.ws.pause(); } catch (e){} TL.wsPlaying = false; } }
  // takror bo'lagi yoki qo'lda sakrash bo'lsa — ovozni ham shu joyga
  if (act && TL.wsPlaying && TL.ws){ const want = TL.music.off + (BL.t - BL.start) / BL.fps, have = TL.ws.getCurrentTime();
    if (Math.abs(want - have) > 0.25) try { TL.ws.setTime(Math.max(0, want)); } catch (e){} }
  TL.lastPlay = act;
}
// video ovoziga qo'shish: effektlar ovozi ustiga musiqa namunalari aralashtiriladi
{ const base = renderAudio; renderAudio = async function(events, t0, dur){
    const out = await base(events, t0, dur);
    try { const M = TL.music; if (M && TL.musT0 != null){
      const sr = out.sampleRate, end = TL.musStop != null && TL.musStop > TL.musT0 ? TL.musStop : t0 + dur + 0.5;
      const a = Math.max(0, Math.round((TL.musT0 - t0) * sr)), b = Math.min(out.length, Math.round((end - t0) * sr));
      const shift = Math.round((t0 - TL.musT0 + M.off) * sr), vol = M.vol;
      for (let ch = 0; ch < out.numberOfChannels; ch++){ const o = out.getChannelData(ch), m = M.buf.getChannelData(Math.min(ch, M.buf.numberOfChannels - 1));
        for (let i = a; i < b; i++){ const j = i + shift; if (j >= 0 && j < m.length) o[i] += m[j] * vol; } } } } catch (e){ console.warn("music mix", e); }
    return out; }; }

/* ---- tugmalar ---- */
(function tlButtons(){
  if (!$("tlBox")) return;
  $("tlMark").onclick = tlAddMark; $("tlLoopA").onclick = () => tlLoop("a"); $("tlLoopB").onclick = () => tlLoop("b"); $("tlLoopX").onclick = () => tlLoop("x");
  $("tlCut").onclick = tlAddCut; $("tlCurve").onclick = e => tlCurvePop(e); $("tlCopy").onclick = tlCopy; $("tlPaste").onclick = tlPaste; $("tlDel").onclick = () => { if (!tlDeleteSel()) blHint("Avval timeline'da kalitlarni belgilang."); };
  $("tlZi").onclick = () => { if (TL.tl){ TL.tl.setZoom(TL.tl.getZoom() * 1.4); tlWaveSync(); } }; $("tlZo").onclick = () => { if (TL.tl){ TL.tl.setZoom(TL.tl.getZoom() / 1.4); tlWaveSync(); } };
  $("tlMusicBtn").onclick = () => $("tlMusicIn").click(); $("tlMusicIn").onchange = e => { const f = e.target.files[0]; if (f) tlLoadMusic(f); e.target.value = ""; };
  $("tlMusOff").onchange = e => { if (TL.music){ TL.music.off = Math.max(0, +e.target.value || 0); tlWaveSync(true); } };
  $("tlMusVol").oninput = e => { if (TL.music){ TL.music.vol = +e.target.value; if (TL.ws) try { TL.ws.setVolume(Math.min(1, TL.music.vol)); } catch (er){} } };
  $("tlMusX").onclick = () => { if (TL.ws) try { TL.ws.destroy(); } catch (e){} TL.ws = null; if (TL.music) URL.revokeObjectURL(TL.music.url); TL.music = null; TL.musT0 = null;
    $("tlWaveRow").hidden = true; ["tlMusOffL", "tlMusVolL", "tlMusX"].forEach(i => $(i).hidden = true); blHint("Musiqa olib tashlandi."); };
  if (BL.on) setTimeout(() => blUi(true), 0);
})();
