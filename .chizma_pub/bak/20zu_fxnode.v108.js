/* ================= 👻 Effekt timeline'da + 🔗 Tugunlar (Blender node editori kabi bog'lash) =================
   • 👻 Soya-siyoh effekti personajga biriktirilsa — timeline'ga binafsha klip bo'lib tushadi.
     Klipni sursangiz — effekt o'sha vaqtda boshlanadi, o'ng chetini tortsangiz — o'sha vaqtda tugaydi.
     Klipni boshqa personajning 👤 klipi ustiga tashlasangiz — effekt o'sha personajga o'tadi. Delete — effekt olinadi.
   • 🔗 Tugunlar oynasi (timeline asboblar qatorida yoki ✨ Effektlar bo'limida): chapda 🧭 yo'llar va 👻 effekt,
     o'ngda 👤 personajlar va 🎥 kameralar. Chiqish nuqtasidan (●) sim tortib, kirish nuqtasiga tashlaysiz —
     yo'l o'sha personajga (kameraga) bog'lanadi. Kirishdagi simni sudrab olib, boshqasiga tashlash — qayta bog'lash,
     bo'sh joyga tashlash — uzish (effekt uchun). Tugunlarni sarlavhasidan sudrab joyini o'zgartirasiz. */
const FXT = { NAME: { ink: "👻 soya-siyoh" } };
const fxClip = l => BL.dir.find(e => e.k === "fx" && e.who === l && (!e.place || e.place === rdPlace()));
SHD.gate = l => { const e = fxClip(l); if (!e) return true; const b = e.f2 > e.f ? e.f2 : Infinity; return BL.t >= e.f - 0.01 && BL.t <= b + 0.01; };
function fxAuto(){
  if (VT.drag) return; let ch = false; const pl = rdPlace();
  for (const l of SHD.on){ const c = chars.find(x => x.letter === l && !x.isSprProxy && x.onStage); if (!c || fxClip(l)) continue;
    const e = { k: "fx", fx: "ink", who: l, f: BL.start, f2: BL.end, place: pl }; e.dur = (e.f2 - e.f) / BL.fps; e.ln = vt2Lane(e, 1); BL.dir.push(e); ch = true; }
  for (let i = BL.dir.length - 1; i >= 0; i--){ const e = BL.dir[i]; if (e.k === "fx" && (!e.place || e.place === pl) && !SHD.on.has(e.who)){ BL.dir.splice(i, 1); ch = true; } }
  if (ch){ BL.dir.sort((a, b) => a.f - b.f); dirSave(); VT.sig = ""; }
}
setInterval(() => { try { fxAuto(); } catch (er){ console.warn("fx", er); } }, 450);
// timeline'da ko'rinishi
{ const base = vtRender; vtRender = function(){
    for (const e of BL.dir) if (e.k === "fx"){ if (!(e.f2 > e.f)) e.f2 = e.f + Math.round(BL.fps); e.dur = (e.f2 - e.f) / BL.fps; }
    const was = VT.sig; base(); if (VT.sig === was) return;
    for (const d of document.querySelectorAll("#vtIn .vtClip")){ const e = d._e; if (!e || e.k !== "fx") continue;
      d.className = "vtClip fx" + (VT.sel === e ? " sel" : ""); d.style.setProperty("--wc", vt2Col(e.who));
      if (d.firstChild && d.firstChild.nodeType === 3) d.firstChild.nodeValue = (FXT.NAME[e.fx] || "✨ effekt") + " · " + trWhoName(e.who);
      d.title = trWhoName(e.who) + " — effekt vaqti (sudrang — qachon boshlanadi, o'ng chet — qachon tugaydi). 👤 klip ustiga tashlasangiz — effekt o'sha personajga o'tadi. Delete — effektni olish."; } }; }
{ const base = vtDelSel; vtDelSel = function(){ const e = VT.sel; if (e && e.k === "fx"){ inkSet(e.who, false); vtMsg("👻 Effekt olib tashlandi."); } return base(); }; }
{ const base = vt2Open; vt2Open = function(e){
    if (e.k !== "fx") return base(e);
    const sec = $("fxSec"); if (sec){ if (typeof WS !== "undefined" && !WS.side){ WS.side = true; wsSave(); wsApply(); } sec.open = true; sec.scrollIntoView({ block: "start", behavior: "smooth" }); sec.classList.remove("vtFlash"); void sec.offsetWidth; sec.classList.add("vtFlash"); }
    const c = chars.find(x => x.letter === e.who && !x.isSprProxy); if (c && c.onStage) try { select(c); } catch (er){}
    vtMsg("👻 " + trWhoName(e.who) + ": effekt " + ((e.f - BL.start) / BL.fps).toFixed(1) + " s dan " + ((e.f2 - BL.start) / BL.fps).toFixed(1) + " s gacha."); }; }
// effekt klipini boshqa personaj klipiga tashlash
{ const base = vt2LinkDrop; vt2LinkDrop = function(D, ev){
    if (D.e.k !== "fx") return base(D, ev);
    const el = document.elementsFromPoint(ev.clientX, ev.clientY).map(x => x.closest && x.closest(".vtClip")).find(x => x && x._e && x._e !== D.e);
    const b = el && el._e, to = b && (b.k === "ch" ? b.who : b.k === "fx" ? b.who : null);
    if (!to || to === D.e.who) return false;
    D.e.f = D.f; D.e.ln = D.ln; D.e.f2 = D.of2; fxMove(D.e.who, to); return true; }; }
function fxMove(from, to){
  const e = fxClip(from); inkSet(from, false); inkSet(to, true);
  if (e && !fxClip(to)){ const i = BL.dir.indexOf(e); if (i >= 0) BL.dir.splice(i, 1); e.who = to; BL.dir.push(e); BL.dir.sort((a, b) => a.f - b.f); dirSave(); }
  VT.sig = ""; vtMsg(`🔗 👻 Effekt endi ${trWhoName(to)} da.`); NE.dirty = true;
}

/* ======================= 🔗 TUGUNLAR (node editor) ======================= */
const NE = { open: false, pos: {}, dirty: true, sig: "", drag: null };
try { NE.pos = JSON.parse(localStorage.getItem("chizma_nodes_v1") || "{}") || {}; } catch (e){}
const neSave = () => { try { localStorage.setItem("chizma_nodes_v1", JSON.stringify(NE.pos)); } catch (e){} };
const neOwners = () => chars.filter(c => c.onStage && !c.isSprProxy).map(c => ({ id: "own:" + c.letter, key: c.letter, name: (c.isMonster ? (c.d.tag || "👹") + " " + c.d.name : "👤 " + c.letter), ch: true }))
  .concat(cams.map((k, i) => ({ id: "own:CAM:" + (i + 1), key: "CAM:" + (i + 1), name: "🎥 Kamera " + (i + 1), ch: false })));
const neTrs = () => TR.list.filter(t => t.place === rdPlace() && t.pts && t.pts.length >= 2);
function neTrLen(t){ let L = 0; for (let i = 1; i < t.pts.length; i++) L += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][2] - t.pts[i - 1][2]); return L; }
// bog'lanishlar: [chiqish soketi id, kirish soketi id, tur]
function neLinks(){
  const L = [], own = new Set(neOwners().map(o => o.key));
  for (const t of neTrs()) if (own.has(t.who)) L.push(["tr:" + t.id + ":o", "own:" + t.who + ":tr", "tr"]);
  for (const l of SHD.on) if (own.has(l)) L.push(["fx:ink:o", "own:" + l + ":fx", "fx"]);
  return L;
}
function neBuild(){
  const st = document.createElement("style");
  st.textContent = `#neBox{position:absolute;left:0;right:0;bottom:0;height:56%;min-height:220px;z-index:30;display:none;flex-direction:column;background:#1d1d1d;border-top:2px solid #111;box-shadow:0 -4px 14px rgba(0,0,0,.5);font:12px system-ui;color:#ddd}
#neBox.on{display:flex}#stageWrap{position:relative}
#neBar{display:flex;align-items:center;gap:8px;padding:4px 8px;background:#2b2b2e;border-bottom:1px solid #111}#neBar b{font-weight:600}#neBar .h{color:#9aa1aa;font-size:11px;flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#neBar button{padding:2px 8px}
#neView{position:relative;flex:1;overflow:hidden;background:#1d1d1d radial-gradient(#353535 1px,transparent 1.4px) 0 0/22px 22px;touch-action:none}
#neSvg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
#neSvg path{fill:none;stroke-width:2.4}#neSvg path.tr{stroke:#62c462}#neSvg path.fx{stroke:#b07cf0}#neSvg path.tmp{stroke:#ddd;stroke-dasharray:6 4}
.neNode{position:absolute;min-width:150px;background:#303030;border:1px solid #161616;border-radius:6px;box-shadow:0 3px 8px rgba(0,0,0,.45);user-select:none}
.neNode.sel{border-color:#e8a33c}
.neNode .nh{padding:4px 8px;border-radius:5px 5px 0 0;font-weight:600;color:#fff;cursor:grab;white-space:nowrap;display:flex;gap:6px;align-items:center}
.neNode .nh i{width:9px;height:9px;border-radius:2px;display:inline-block}
.neNode.tr .nh{background:#2f6a3a}.neNode.cam .nh{background:#8a4b28}.neNode.fx .nh{background:#5a3a8a}.neNode.own .nh{background:#3d4652}.neNode.ocam .nh{background:#6e4a2e}
.neNode .nr{position:relative;padding:3px 12px;color:#cfcfcf;line-height:16px;white-space:nowrap}.neNode .nr.out{text-align:right}.neNode .nr.dim{color:#8b8b8b;font-size:11px}
.neNode .sock{position:absolute;top:50%;width:11px;height:11px;margin-top:-6px;border-radius:50%;border:1.5px solid #111;cursor:crosshair}
.neNode .out .sock{right:-7px}.neNode .in .sock{left:-7px}
.neNode .sock.tr{background:#62c462}.neNode .sock.fx{background:#b07cf0}.neNode .sock:hover,.neNode .sock.hot{transform:scale(1.45);box-shadow:0 0 0 2px #fff6}
#neEmpty[hidden]{display:none}#neEmpty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#888;pointer-events:none;text-align:center;padding:20px}`;
  document.head.appendChild(st);
  const box = document.createElement("div"); box.id = "neBox";
  box.innerHTML = `<div id="neBar"><b>🔗 Tugunlar</b><span class="h">Chiqish nuqtasidan (●) sim tortib, personaj/kameraning kirish nuqtasiga tashlang. Kirishdagi simni sudrab olib — boshqasiga ulang yoki bo'sh joyga tashlab uzing.</span>
    <button id="neAuto" title="Tugunlarni qaytadan tartiblab joylash">⟲ Tartiblash</button><button id="neX" title="Yopish (Esc)">✕</button></div>
    <div id="neView"><svg id="neSvg"></svg><div id="neEmpty" hidden></div></div>`;
  ($("stageWrap") || document.body).appendChild(box);
  $("neX").onclick = () => neShow(false);
  $("neAuto").onclick = () => { NE.pos = {}; neSave(); NE.dirty = true; neRender(); };
  ["pointerdown", "wheel", "keydown", "contextmenu"].forEach(ev => box.addEventListener(ev, e => e.stopPropagation()));
  window.addEventListener("keydown", e => { if (NE.open && e.key === "Escape" && !NE.drag){ neShow(false); e.stopPropagation(); } }, true);
  window.addEventListener("resize", () => NE.open && neWires());
  // tugmalar
  const mk = () => { const b = document.createElement("button"); b.textContent = "🔗 Tugunlar"; b.title = "Yo'l va effektlarni kimga ulashni Blender tugunlari kabi simlar bilan belgilash"; b.onclick = () => neShow(!NE.open); return b; };
  const tb = $("vt2File"); if (tb){ const b = mk(); b.id = "neBtn"; tb.after(b); }
  const fl = $("fxList"); if (fl){ const b = mk(); b.className = "small"; b.style.marginTop = "6px"; fl.after(b); }
  setInterval(() => { if (NE.open) neRender(); const b = $("neBtn"); if (b) b.setAttribute("aria-pressed", NE.open ? "true" : "false"); }, 500);
}
function neShow(on){ NE.open = on; $("neBox").classList.toggle("on", on); if (on){ NE.dirty = true; neRender(); } }
function neDefPos(W, H){
  const trs = neTrs(), own = neOwners(), P = {}; let y = 14;
  for (const t of trs){ P["tr:" + t.id] = [24, y]; y += 86; }
  P["fx:ink"] = [24 + (trs.length > 3 ? 200 : 0), trs.length > 3 ? 14 : y];
  let y2 = 14; for (const o of own){ P[o.id] = [Math.max(260, W - 200), y2]; y2 += o.ch ? 92 : 70; }
  return P;
}
function neRender(){
  const view = $("neView"); if (!view) return; const W = view.clientWidth, H = view.clientHeight;
  const trs = neTrs(), own = neOwners(), sig = JSON.stringify([trs.map(t => t.id + (isCamWho(t.who) ? "c" : "")), own.map(o => o.id), W > 0]);
  if (sig !== NE.sig || NE.dirty){ NE.sig = sig; NE.dirty = false;
    view.querySelectorAll(".neNode").forEach(n => n.remove());
    const D = neDefPos(W, H), at = (id, el) => { const p = NE.pos[id] || D[id] || [20, 20]; el.style.left = p[0] + "px"; el.style.top = p[1] + "px"; el.dataset.id = id; view.appendChild(el); };
    for (const t of trs){ const cam = isCamWho(t.who), n = document.createElement("div"); n.className = "neNode " + (cam ? "cam" : "tr");
      n.innerHTML = `<div class="nh">${cam ? "🎥" : "🧭"} ${t.id}-yo'l</div><div class="nr dim">${neTrLen(t).toFixed(1)} m · ${t.pts.length} nuqta</div><div class="nr out">Yo'l<span class="sock tr" data-s="tr:${t.id}:o" data-t="tr"></span></div>`;
      at("tr:" + t.id, n); }
    { const n = document.createElement("div"); n.className = "neNode fx";
      n.innerHTML = `<div class="nh">👻 Soya-siyoh</div><div class="nr dim">effekt · bir nechta personajga</div><div class="nr out">Effekt<span class="sock fx" data-s="fx:ink:o" data-t="fx"></span></div>`; at("fx:ink", n); }
    for (const o of own){ const n = document.createElement("div"); n.className = "neNode " + (o.ch ? "own" : "ocam");
      n.innerHTML = `<div class="nh"><i style="background:${vt2Col(o.key)}"></i>${o.name}</div><div class="nr in"><span class="sock tr" data-s="${o.id}:tr" data-t="tr"></span>Yo'l</div>` +
        (o.ch ? `<div class="nr in"><span class="sock fx" data-s="${o.id}:fx" data-t="fx"></span>Effekt</div>` : "");
      at(o.id, n); }
    view.querySelectorAll(".neNode .nh").forEach(h => h.addEventListener("pointerdown", neNodeDown));
    view.querySelectorAll(".neNode .sock").forEach(s => s.addEventListener("pointerdown", neSockDown));
    const em = $("neEmpty"); em.hidden = !!(trs.length || own.length);
    em.textContent = "Sahnaga personaj qo'ying va ✏ Yo'l bilan traektoriya chizing — ular shu yerda tugun bo'lib chiqadi.";
  }
  neWires();
}
function neSockXY(id){
  const view = $("neView"), s = view && view.querySelector(`.sock[data-s="${CSS.escape(id)}"]`); if (!s) return null;
  const r = s.getBoundingClientRect(), v = view.getBoundingClientRect(); return [r.left + r.width / 2 - v.left, r.top + r.height / 2 - v.top];
}
const neCurve = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; };
function neWires(){
  const svg = $("neSvg"); if (!svg) return; let h = "";
  for (const [o, i, t] of neLinks()){ if (NE.drag && NE.drag.hide === i + "|" + o) continue; const a = neSockXY(o), b = neSockXY(i); if (a && b) h += `<path class="${t}" d="${neCurve(a, b)}"/>`; }
  if (NE.drag && NE.drag.wire){ const D = NE.drag, a = neSockXY(D.from); if (a) h += `<path class="${D.t} tmp" d="${neCurve(a, D.xy)}"/>`; }
  svg.innerHTML = h;
}
function neNodeDown(ev){
  if (ev.button !== 0) return; ev.preventDefault(); const n = ev.currentTarget.parentNode, x0 = ev.clientX, y0 = ev.clientY, l0 = n.offsetLeft, t0 = n.offsetTop; let moved = false;
  document.querySelectorAll(".neNode.sel").forEach(x => x.classList.remove("sel")); n.classList.add("sel");
  const mv = e => { if (Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 3) moved = true; n.style.left = Math.max(0, l0 + e.clientX - x0) + "px"; n.style.top = Math.max(0, t0 + e.clientY - y0) + "px"; neWires(); };
  const up = () => { window.removeEventListener("pointermove", mv); if (moved){ NE.pos[n.dataset.id] = [n.offsetLeft, n.offsetTop]; neSave(); }
    else { const id = n.dataset.id; if (id.startsWith("own:") && !id.startsWith("own:CAM:")){ const c = chars.find(x => x.letter === id.slice(4)); if (c) try { select(c); } catch (er){} }
      else if (id.startsWith("own:CAM:")){ try { selectCam(+id.slice(8) - 1); } catch (er){} } } };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up, { once: true });
}
function neSockDown(ev){
  if (ev.button !== 0) return; ev.preventDefault(); ev.stopPropagation();
  const s = ev.currentTarget, id = s.dataset.s, t = s.dataset.t, v = $("neView").getBoundingClientRect();
  let from = null, hide = null;
  if (id.endsWith(":o")) from = id;
  else { const L = neLinks().filter(l => l[1] === id); if (!L.length){ vtMsg("Bu kirish. Simni chap tugunning chiqish nuqtasidan (●) torting."); return; }
    const l = L[L.length - 1]; from = l[0]; hide = l[1] + "|" + l[0]; }
  NE.drag = { from, t, hide, old: hide ? id : null, wire: true, xy: [ev.clientX - v.left, ev.clientY - v.top] }; neWires();
  const hot = e => { document.querySelectorAll(".sock.hot").forEach(x => x.classList.remove("hot")); const el = document.elementFromPoint(e.clientX, e.clientY);
    const k = el && el.closest && el.closest(".sock"); if (k && k.dataset.t === t && !k.dataset.s.endsWith(":o")){ k.classList.add("hot"); return k; } return null; };
  const mv = e => { NE.drag.xy = [e.clientX - v.left, e.clientY - v.top]; hot(e); neWires(); };
  const up = e => { window.removeEventListener("pointermove", mv); const D = NE.drag, k = hot(e); NE.drag = null; document.querySelectorAll(".sock.hot").forEach(x => x.classList.remove("hot"));
    try { neConnect(D, k ? k.dataset.s : null); } catch (er){ console.warn("ne", er); } NE.dirty = true; neRender(); };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up, { once: true });
}
// to — kirish soketi ("own:A:tr") yoki null (bo'sh joy)
function neConnect(D, to){
  const ownOf = s => s.slice(4, s.lastIndexOf(":"));
  if (D.t === "tr"){
    const tid = +D.from.split(":")[1], t = TR.list.find(x => String(x.id) === D.from.split(":")[1]) || TR.list.find(x => x.id === tid); if (!t) return;
    if (!to){ if (D.old) vtMsg("🧭 Yo'l egasiz qolmaydi — simni boshqa personaj yoki kameraga ulang."); return; }
    const own = ownOf(to); if (t.who === own){ return; }
    const e = BL.dir.find(x => x.k === "tr" && x.tid === t.id);
    if (e) vt2Link(e, own); else { t.who = own; try { trBuild(t); trSave(); trList(); } catch (er){} vtMsg(`🔗 Bog'landi: ${t.id}-yo'l → ${trWhoName(own)}.`); }
    return; }
  if (D.t === "fx"){
    const was = D.old ? ownOf(D.old) : null;
    if (!to){ if (was){ inkSet(was, false); VT.sig = ""; vtMsg(`✂ 👻 Effekt ${trWhoName(was)} dan uzildi.`); } return; }
    const own = ownOf(to); if (was === own) return;
    if (was) fxMove(was, own); else { inkSet(own, true); fxAuto(); VT.sig = ""; vtMsg(`🔗 👻 Soya-siyoh effekti ${trWhoName(own)} ga ulandi — timeline'da binafsha klip paydo bo'ldi.`); } }
}
(function fxtStyle(){
  const st = document.createElement("style");
  st.textContent = `#vtBox .vtClip.fx{background:linear-gradient(#6a45a3,#4c2f7a);color:#fff}`;
  document.head.appendChild(st);
  const lg = $("vt2Lg"); if (lg) lg.insertAdjacentHTML("beforeend", `<i style="background:#6a45a3"></i>effekt`);
  neBuild();
})();

/* ======================= ⏸ Pauza: hamma narsa joyida to'xtaydi =======================
   Timeline o'ynayotganda ⏸ bosilsa — faqat timeline vaqti emas, personajlarning yurishi, harakatlari,
   ssenariy qadamlari, fizika va effektlar ham shu joyda qotadi. ▶ bosilsa — aynan shu joydan davom etadi.
   ⏮ (boshiga), ⏹ yoki «Buyruq» qatoridan yangi buyruq — pauzani bekor qiladi. */
const PZ = { on: false, f: 0, was: false };
function pzOff(){ PZ.on = false; PZ.was = false; SHD.frozen = false; }
{ const base = simStep; simStep = function(dt){
    if (BL.playing) PZ.on = false;
    else if (PZ.was && BL.t < BL.end - 0.5 && !recording && !offRec){ PZ.on = true; PZ.f = BL.t; }
    PZ.was = BL.playing; SHD.frozen = PZ.on;
    base(PZ.on ? 0 : dt); }; }
{ const base = blPlay; blPlay = function(on){
    const res = PZ.on && !BL.playing && Math.abs(BL.t - PZ.f) < 0.5; base(on);
    // pauzadan davom: rejissyor qaytadan boshlamasin (ssenariy qadamlari va yurishlar o'chib ketmasin)
    if (res && BL.playing){ DJ.play = true; DJ.lastF = BL.t; PZ.on = false; SHD.frozen = false; }
  }; }
(function pzUi(){
  const f = $("vtFirst"); if (f) f.addEventListener("click", pzOff);
  ["stopBtn"].forEach(i => $(i) && $(i).addEventListener("click", pzOff));
  const cf = $("cmdForm"); if (cf) cf.addEventListener("submit", pzOff, true);
  setInterval(() => { const p = $("vtPlay"); if (p) p.title = PZ.on ? "Pauzada — ▶ bosing, shu joydan davom etadi (Probel)" : "O'ynatish / to'xtatish (Probel)"; }, 500);
})();
