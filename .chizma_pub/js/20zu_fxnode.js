/* ================= 👻 Effekt timeline'da + 🔗 Tugunlar (Blender node editori kabi bog'lash) =================
   • 👻 Soya-siyoh effekti personajga biriktirilsa — timeline'ga binafsha klip bo'lib tushadi.
     Klipni sursangiz — effekt o'sha vaqtda boshlanadi, o'ng chetini tortsangiz — o'sha vaqtda tugaydi.
     Klipni boshqa personajning 👤 klipi ustiga tashlasangiz — effekt o'sha personajga o'tadi. Delete — effekt olinadi.
   • 🔗 Tugunlar oynasi (timeline asboblar qatorida yoki ✨ Effektlar bo'limida): chapda 🧭 yo'llar va 👻 effekt,
     o'ngda 👤 personajlar va 🎥 kameralar. Chiqish nuqtasidan (●) sim tortib, kirish nuqtasiga tashlaysiz —
     yo'l o'sha personajga (kameraga) bog'lanadi. Kirishdagi simni sudrab olib, boshqasiga tashlash — qayta bog'lash,
     bo'sh joyga tashlash — uzish (effekt uchun). Tugunlarni sarlavhasidan sudrab joyini o'zgartirasiz. */
const FXT = { NAME: { ink: "👻 soya-siyoh" } };
// effektlar ro'yxati (20zy'da 💠 Ko'k olov va 🤍 Oq alanga qo'shiladi)
const FXK = { ink: { on: SHD.on, set: (l, o) => inkSet(l, o), name: "👻 Soya-siyoh", ic: "👻" } };
const fxK = e => (e && FXK[e.fx]) ? e.fx : "ink";
const fxClip = (l, k = "ink") => BL.dir.find(e => e.k === "fx" && e.who === l && fxK(e) === k && (!e.place || e.place === rdPlace()));
const fxGate = (l, k) => { const e = fxClip(l, k); if (!e) return true; const b = e.f2 > e.f ? e.f2 : Infinity; return BL.t >= e.f - 0.01 && BL.t <= b + 0.01; };
SHD.gate = l => fxGate(l, "ink");
function fxAuto(){
  if (VT.drag) return; let ch = false; const pl = rdPlace();
  for (const k in FXK) for (const l of FXK[k].on){ const c = chars.find(x => x.letter === l && !x.isSprProxy && x.onStage); if (!c || fxClip(l, k)) continue;
    const e = { k: "fx", fx: k, who: l, f: BL.start, f2: BL.end, place: pl }; e.dur = (e.f2 - e.f) / BL.fps; e.ln = vt2Lane(e, 1); BL.dir.push(e); ch = true; }
  for (let i = BL.dir.length - 1; i >= 0; i--){ const e = BL.dir[i]; if (e.k === "fx" && (!e.place || e.place === pl) && !FXK[fxK(e)].on.has(e.who)){ BL.dir.splice(i, 1); ch = true; } }
  if (ch){ BL.dir.sort((a, b) => a.f - b.f); dirSave(); VT.sig = ""; }
}
setInterval(() => { try { fxAuto(); } catch (er){ console.warn("fx", er); } }, 450);
// timeline'da ko'rinishi
{ const base = vtRender; vtRender = function(){
    for (const e of BL.dir) if (e.k === "fx"){ if (!(e.f2 > e.f)) e.f2 = e.f + Math.round(BL.fps); e.dur = (e.f2 - e.f) / BL.fps; }
    const was = VT.sig; base(); if (VT.sig === was) return;
    for (const d of document.querySelectorAll("#vtIn .vtClip")){ const e = d._e; if (!e || e.k !== "fx") continue;
      d.className = "vtClip fx fx-" + fxK(e) + (VT.sel === e ? " sel" : ""); d.style.setProperty("--wc", vt2Col(e.who));
      if (d.firstChild && d.firstChild.nodeType === 3) d.firstChild.nodeValue = (FXT.NAME[e.fx] || "✨ effekt") + " · " + trWhoName(e.who);
      d.title = trWhoName(e.who) + " — effekt vaqti (sudrang — qachon boshlanadi, o'ng chet — qachon tugaydi). 👤 klip ustiga tashlasangiz — effekt o'sha personajga o'tadi. Delete — effektni olish."; } }; }
{ const base = vtDelSel; vtDelSel = function(){ const e = VT.sel; if (e && e.k === "fx"){ const K = FXK[fxK(e)]; K.set(e.who, false); vtMsg(K.ic + " Effekt olib tashlandi."); } return base(); }; }
{ const base = vt2Open; vt2Open = function(e){
    if (e.k !== "fx") return base(e);
    const sec = $("fxSec"); if (sec){ if (typeof WS !== "undefined" && !WS.side){ WS.side = true; wsSave(); wsApply(); } sec.open = true; sec.scrollIntoView({ block: "start", behavior: "smooth" }); sec.classList.remove("vtFlash"); void sec.offsetWidth; sec.classList.add("vtFlash"); }
    const c = chars.find(x => x.letter === e.who && !x.isSprProxy); if (c && c.onStage) try { select(c); } catch (er){}
    vtMsg(FXK[fxK(e)].ic + " " + trWhoName(e.who) + ": effekt " + ((e.f - BL.start) / BL.fps).toFixed(1) + " s dan " + ((e.f2 - BL.start) / BL.fps).toFixed(1) + " s gacha."); }; }
// effekt klipini boshqa personaj klipiga tashlash
{ const base = vt2LinkDrop; vt2LinkDrop = function(D, ev){
    if (D.e.k !== "fx") return base(D, ev);
    const el = document.elementsFromPoint(ev.clientX, ev.clientY).map(x => x.closest && x.closest(".vtClip")).find(x => x && x._e && x._e !== D.e);
    const b = el && el._e, to = b && (b.k === "ch" ? b.who : b.k === "fx" ? b.who : null);
    if (!to || to === D.e.who) return false;
    D.e.f = D.f; D.e.ln = D.ln; D.e.f2 = D.of2; fxMove(D.e.who, to, fxK(D.e)); return true; }; }
function fxMove(from, to, k = "ink"){
  const K = FXK[k], e = fxClip(from, k); K.set(from, false); K.set(to, true);
  if (e && !fxClip(to, k)){ const i = BL.dir.indexOf(e); if (i >= 0) BL.dir.splice(i, 1); e.who = to; BL.dir.push(e); BL.dir.sort((a, b) => a.f - b.f); dirSave(); }
  VT.sig = ""; vtMsg(`🔗 ${K.ic} Effekt endi ${trWhoName(to)} da.`); NE.dirty = true;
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
// timeline'dagi qolgan kliplar ham tugun bo'ladi: 🎭/⌨/🕺 harakatlar va 📦/💡/☀ narsalar
const neActs = () => BL.dir.filter(e => e.k === "act" && vt2Vis(e)).map(e => { if (!e.nid){ e.nid = "a" + Math.random().toString(36).slice(2, 8); NE.idNew = true; } return e; });
const neObs = () => BL.dir.filter(e => e.k === "ob" && vt2Vis(e) && !/^CAM:/.test(e.key));
const neSec = f => ((f - BL.start) / BL.fps).toFixed(1);
const neTime = e => e ? "⏱ " + neSec(e.f) + "–" + neSec(vt2End(e)) + " s" : "⏱ timeline'da yo'q";
const neActTxt = e => { const s = String(e.line || ""), sub = dirSubj(s) || ""; let r = s.trim().slice(sub.length).trim() || s; if (r.length > 26) r = r.slice(0, 25) + "…"; return r; };
// tugun id → timeline klipi
function neClip(id){
  if (id.startsWith("tr:")){ const t = id.slice(3); return BL.dir.find(e => e.k === "tr" && String(e.tid) === t) || null; }
  if (id.startsWith("act:")) return BL.dir.find(e => e.k === "act" && e.nid === id.slice(4)) || null;
  if (id.startsWith("ob:")) return BL.dir.find(e => e.k === "ob" && e.key === id.slice(3) && vt2Vis(e)) || null;
  if (id.startsWith("own:CAM:")) return BL.dir.find(e => e.k === "ob" && e.key === id.slice(4) && vt2Vis(e)) || null;
  if (id.startsWith("own:")) return BL.dir.find(e => e.k === "ch" && e.who === id.slice(4) && vt2Vis(e)) || null;
  return null;
}
function neLinks(){
  const L = [], own = new Set(neOwners().map(o => o.key));
  for (const t of neTrs()) if (own.has(t.who)) L.push(["tr:" + t.id + ":o", "own:" + t.who + ":tr", "tr"]);
  for (const k in FXK) for (const l of FXK[k].on) if (own.has(l)) L.push(["fx:" + k + ":o", "own:" + l + ":fx", "fx"]);
  for (const e of neActs()){ const w = dirSubj(e.line); if (own.has(w) && !/^CAM:/.test(w)) L.push(["act:" + e.nid + ":o", "own:" + w + ":act", "act"]); }
  return L;
}
function neBuild(){
  const st = document.createElement("style");
  st.textContent = `#neBox{position:absolute;left:0;right:0;bottom:0;height:56%;min-height:220px;z-index:30;display:none;flex-direction:column;background:#1d1d1d;border-top:2px solid #111;box-shadow:0 -4px 14px rgba(0,0,0,.5);font:12px system-ui;color:#ddd}
#neBox.on{display:flex}#stageWrap{position:relative}
#neBar{display:flex;align-items:center;gap:8px;padding:4px 8px;background:#2b2b2e;border-bottom:1px solid #111}#neBar b{font-weight:600}#neBar .h{color:#9aa1aa;font-size:11px;flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#neBar button{padding:2px 8px}
#neView{position:relative;flex:1;overflow:auto;background:#1d1d1d radial-gradient(#353535 1px,transparent 1.4px) 0 0/22px 22px;touch-action:none}
#neSvg{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:visible}
#neSvg path{fill:none;stroke-width:2.4}#neSvg path.tr{stroke:#62c462}#neSvg path.act{stroke:#e8c23a}#neSvg path.fx{stroke:#b07cf0}#neSvg path.tmp{stroke:#ddd;stroke-dasharray:6 4}
.neNode{position:absolute;min-width:150px;background:#303030;border:1px solid #161616;border-radius:6px;box-shadow:0 3px 8px rgba(0,0,0,.45);user-select:none}
.neNode.sel{border-color:#e8a33c}
.neNode .nh{padding:4px 8px;border-radius:5px 5px 0 0;font-weight:600;color:#fff;cursor:grab;white-space:nowrap;display:flex;gap:6px;align-items:center}
.neNode .nh i{width:9px;height:9px;border-radius:2px;display:inline-block}
.neNode.tr .nh{background:#2f6a3a}.neNode.cam .nh{background:#8a4b28}.neNode.fx .nh{background:#5a3a8a}.neNode.own .nh{background:#3d4652}.neNode.act .nh{background:#3f7a36}.neNode.cmd .nh{background:#a8861a}.neNode.file .nh{background:#6a3f9a}.neNode.obTH .nh{background:#2a7470}.neNode.obLG .nh{background:#8f7718}.neNode.obSUN .nh{background:#b06a14}
.neNode .nh{max-width:230px;overflow:hidden;text-overflow:ellipsis}.neNode.ocam .nh{background:#6e4a2e}
.neNode .nr{position:relative;padding:3px 12px;color:#cfcfcf;line-height:16px;white-space:nowrap}.neNode .nr.out{text-align:right}.neNode .nr.dim{color:#8b8b8b;font-size:11px}
.neNode .sock{position:absolute;top:50%;width:11px;height:11px;margin-top:-6px;border-radius:50%;border:1.5px solid #111;cursor:crosshair}
.neNode .out .sock{right:-7px}.neNode .in .sock{left:-7px}
.neNode .sock.tr{background:#62c462}.neNode .sock.act{background:#e8c23a}.neNode .sock.fx{background:#b07cf0}.neNode .sock:hover,.neNode .sock.hot{transform:scale(1.45);box-shadow:0 0 0 2px #fff6}
#neEmpty[hidden]{display:none}#neEmpty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#888;pointer-events:none;text-align:center;padding:20px}`;
  document.head.appendChild(st);
  const box = document.createElement("div"); box.id = "neBox";
  box.innerHTML = `<div id="neBar"><b>🔗 Tugunlar</b><span class="h">Timeline'dagi hamma narsa shu yerda: yo'llar, harakatlar, buyruqlar, effekt, narsalar, personaj va kameralar. Chiqish nuqtasidan (●) sim tortib, personaj/kameraning kirish nuqtasiga tashlang. Kirishdagi simni sudrab olib — boshqasiga ulang yoki bo'sh joyga tashlab uzing.</span>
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
  const trs = neTrs(), acts = neActs(), obs = neObs(), own = neOwners(), P = {}; let y = 14, x = 24;
  for (const t of trs){ P["tr:" + t.id] = [x, y]; y += 100; }
  for (const k in FXK){ P["fx:" + k] = [x, y]; y += 80; }
  if (acts.length){ x += 200; let ya = 14; for (const e of acts){ P["act:" + e.nid] = [x, ya]; ya += 84; } }
  if (obs.length){ x += 200; let yo = 14; for (const e of obs){ P["ob:" + e.key] = [x, yo]; yo += 66; } }
  let y2 = 14; for (const o of own){ P[o.id] = [Math.max(x + 230, W - 200), y2]; y2 += o.ch ? 124 : 84; }
  return P;
}
const NE_OB = { TH: "obTH", LG: "obLG", SUN: "obSUN" };
function neRender(){
  const view = $("neView"); if (!view) return; const W = view.clientWidth, H = view.clientHeight;
  const trs = neTrs(), own = neOwners(), acts = neActs(), obs = neObs();
  const sig = JSON.stringify([trs.map(t => t.id + (isCamWho(t.who) ? "c" : "")), own.map(o => o.id), acts.map(e => e.nid + (e.cmd ? "c" : e.file ? "f" : "") + neActTxt(e)), obs.map(e => e.key), W > 0, Object.keys(FXK).map(k => FXK[k].on.size > 0 ? k : "").join()]);
  if (NE.idNew){ NE.idNew = false; dirSave(); }
  if (sig !== NE.sig || NE.dirty){ NE.sig = sig; NE.dirty = false;
    view.querySelectorAll(".neNode").forEach(n => n.remove());
    const tm = id => `<div class="nr dim" data-tm="${id}"></div>`;
    const D = neDefPos(W, H), at = (id, el) => { const p = NE.pos[id] || D[id] || [20, 20]; el.style.left = p[0] + "px"; el.style.top = p[1] + "px"; el.dataset.id = id; view.appendChild(el); };
    for (const t of trs){ const cam = isCamWho(t.who), n = document.createElement("div"); n.className = "neNode " + (cam ? "cam" : "tr");
      n.innerHTML = `<div class="nh">${cam ? "🎥" : "🧭"} ${t.id}-yo'l</div><div class="nr dim">${neTrLen(t).toFixed(1)} m · ${t.pts.length} nuqta</div>${tm("tr:" + t.id)}<div class="nr out">Yo'l<span class="sock tr" data-s="tr:${t.id}:o" data-t="tr"></span></div>`;
      at("tr:" + t.id, n); }
    // 👻 effekt tuguni faqat effekt yoqilganda chiqadi (har doim turib qolmaydi)
    for (const k in FXK){ const K = FXK[k]; if (!K.on.size) continue; const n = document.createElement("div"); n.className = "neNode fx fx-" + k;
      n.innerHTML = `<div class="nh">${K.name}</div><div class="nr dim">effekt · bir nechta personajga</div><div class="nr out">Effekt<span class="sock fx" data-s="fx:${k}:o" data-t="fx"></span></div>`; at("fx:" + k, n); }
    for (const e of acts){ const n = document.createElement("div"), c = e.cmd ? "cmd" : e.file ? "file" : "act", id = "act:" + e.nid; n.className = "neNode " + c;
      n.title = e.line;
      n.innerHTML = `<div class="nh">${e.cmd ? "⌨" : e.file ? "🕺" : "🎭"} ${neEsc(neActTxt(e))}</div>${tm(id)}<div class="nr out">Harakat<span class="sock act" data-s="${id}:o" data-t="act"></span></div>`;
      at(id, n); }
    for (const e of obs){ const n = document.createElement("div"), id = "ob:" + e.key; n.className = "neNode " + (NE_OB[e.key.split(":")[0]] || "obTH");
      n.innerHTML = `<div class="nh">${neEsc(obName(e))}</div>${tm(id)}`; at(id, n); }
    for (const o of own){ const n = document.createElement("div"); n.className = "neNode " + (o.ch ? "own" : "ocam");
      n.innerHTML = `<div class="nh"><i style="background:${vt2Col(o.key)}"></i>${o.name}</div>${tm(o.id)}<div class="nr in"><span class="sock tr" data-s="${o.id}:tr" data-t="tr"></span>Yo'l</div>` +
        (o.ch ? `<div class="nr in"><span class="sock act" data-s="${o.id}:act" data-t="act"></span>Harakat</div><div class="nr in"><span class="sock fx" data-s="${o.id}:fx" data-t="fx"></span>Effekt</div>` : "");
      at(o.id, n); }
    view.querySelectorAll(".neNode .nh").forEach(h => h.addEventListener("pointerdown", neNodeDown));
    view.querySelectorAll(".neNode .sock").forEach(s => s.addEventListener("pointerdown", neSockDown));
    const em = $("neEmpty"); em.hidden = !!(trs.length || own.length || acts.length || obs.length);
    em.textContent = "Sahnaga personaj qo'ying va ✏ Yo'l bilan traektoriya chizing — timeline'dagi hamma narsa shu yerda tugun bo'lib chiqadi.";
  }
  // vaqtlar (timeline'da klip surilsa — shu yerda ham yangilanadi)
  for (const r of view.querySelectorAll("[data-tm]")){ const t = neTime(neClip(r.dataset.tm)); if (r.textContent !== t) r.textContent = t; }
  neWires();
}
const neEsc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function neSockXY(id){
  const view = $("neView"), s = view && view.querySelector(`.sock[data-s="${CSS.escape(id)}"]`); if (!s) return null;
  const r = s.getBoundingClientRect(), v = view.getBoundingClientRect(); return [r.left + r.width / 2 - v.left + view.scrollLeft, r.top + r.height / 2 - v.top + view.scrollTop];
}
const neXY = ev => { const view = $("neView"), v = view.getBoundingClientRect(); return [ev.clientX - v.left + view.scrollLeft, ev.clientY - v.top + view.scrollTop]; };
const neCurve = (a, b) => { const dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5); return `M${a[0]},${a[1]} C${a[0] + dx},${a[1]} ${b[0] - dx},${b[1]} ${b[0]},${b[1]}`; };
function neWires(){
  const svg = $("neSvg"); if (!svg) return; let h = "";
  const view = $("neView"); let mw = view.clientWidth, mh = view.clientHeight;
  for (const n of view.querySelectorAll(".neNode")){ mw = Math.max(mw, n.offsetLeft + n.offsetWidth + 20); mh = Math.max(mh, n.offsetTop + n.offsetHeight + 20); }
  svg.style.width = mw + "px"; svg.style.height = mh + "px";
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
      else if (id.startsWith("own:CAM:")){ try { selectCam(+id.slice(8) - 1); } catch (er){} }
      else if (id.startsWith("fx:")){ const sec = $("fxSec"); if (sec){ sec.open = true; sec.scrollIntoView({ block: "start", behavior: "smooth" }); } }
      else { const e = neClip(id); if (e) try { VT.sel = e; VT.sig = ""; vt2Open(e); } catch (er){} } } };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up, { once: true });
}
function neSockDown(ev){
  if (ev.button !== 0) return; ev.preventDefault(); ev.stopPropagation();
  const s = ev.currentTarget, id = s.dataset.s, t = s.dataset.t;
  let from = null, hide = null;
  if (id.endsWith(":o")) from = id;
  else { const L = neLinks().filter(l => l[1] === id); if (!L.length){ vtMsg("Bu kirish. Simni chap tugunning chiqish nuqtasidan (●) torting."); return; }
    const l = L[L.length - 1]; from = l[0]; hide = l[1] + "|" + l[0]; }
  NE.drag = { from, t, hide, old: hide ? id : null, wire: true, xy: neXY(ev) }; neWires();
  const hot = e => { document.querySelectorAll(".sock.hot").forEach(x => x.classList.remove("hot")); const el = document.elementFromPoint(e.clientX, e.clientY);
    const k = el && el.closest && el.closest(".sock"); if (k && k.dataset.t === t && !k.dataset.s.endsWith(":o")){ k.classList.add("hot"); return k; } return null; };
  const mv = e => { NE.drag.xy = neXY(e); hot(e); neWires(); };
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
  if (D.t === "act"){
    const e = neClip(D.from.slice(0, -2)); if (!e) return;
    if (!to){ if (D.old) vtMsg("🎭 Harakat egasiz qolmaydi — simni boshqa personajga ulang (o'chirish — timeline'da klipni tanlab Delete)."); return; }
    const own = ownOf(to), sub = dirSubj(e.line) || "", rest = String(e.line).trim().slice(sub.length).trim(); if (sub === own) return;
    e.line = own + " " + rest; dirSave(); VT.sig = "";
    vtMsg(`🔗 🎭 «${rest}» endi ${trWhoName(own)} bajaradi.`); return; }
  if (D.t === "fx"){
    const k = FXK[D.from.split(":")[1]] ? D.from.split(":")[1] : "ink", K = FXK[k], was = D.old ? ownOf(D.old) : null;
    if (!to){ if (was){ K.set(was, false); VT.sig = ""; vtMsg(`✂ ${K.ic} Effekt ${trWhoName(was)} dan uzildi.`); } return; }
    const own = ownOf(to); if (was === own) return;
    if (was) fxMove(was, own, k); else { K.set(own, true); fxAuto(); VT.sig = ""; vtMsg(`🔗 ${K.name} effekti ${trWhoName(own)} ga ulandi — timeline'da effekt klipi paydo bo'ldi.`); } }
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
