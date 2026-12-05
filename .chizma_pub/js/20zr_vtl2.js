/* ================= 🎞 Timeline 2: erkin dorojkalar (video montaj kabi) =================
   • Sahnada qilingan hamma narsa timeline'ga o'zi tushadi:
       👤 personaj sahnaga qo'yilsa — kulrang klip (klipni sursangiz — personaj o'sha vaqtda paydo bo'ladi,
          o'ng chetini tortsangiz — o'sha vaqtda yo'qoladi);
       🧭 chizilgan har bir traektoriya — ko'k klip (kamera yo'li — to'q sariq);
       ⌨ «Buyruq» qatoridan bajarilgan buyruq — SARIQ klip (o'sha kadrda takrorlanadi).
   • Har klipni sichqoncha bilan chapga-o'ngga (vaqt) va tepaga-pastga (boshqa dorojka/pog'ona) bemalol surasiz.
   • 📂 Harakat fayli (.fbx / .glb, Mixamo) — tugma orqali yoki faylni timeline ustiga sudrab tashlang:
     sichqoncha qo'yilgan joydagi kadr va dorojkaga binafsha harakat klipi tushadi («Kim» tanlagan personajga).
   • Timeline'da personaj nomlari yozilmaydi: kim ekanini klipning chap chetidagi rang chizig'i va
     sichqonchani ustiga olib borganda chiqadigan izoh ko'rsatadi. «Kim» ro'yxati — yangi narsa kimga qo'shilishi. */
const VT2 = { rowH: 30, skip: new Set(), pend: [], who: "" };
try { (JSON.parse(localStorage.getItem("chizma_vtskip_v1") || "[]")).forEach(x => VT2.skip.add(x)); } catch (e){}
const vt2SkipSave = () => { try { localStorage.setItem("chizma_vtskip_v1", JSON.stringify([...VT2.skip])); } catch (e){} };
const VT2_COL = ["#e6c84f", "#4fc3e6", "#e67a4f", "#8fe64f", "#c44fe6", "#4fe6a8", "#e64f8a", "#4f6fe6", "#e6a84f", "#a8e64f"];
const vt2Col = w => { let h = 0; for (const ch of String(w)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return VT2_COL[h % VT2_COL.length]; };
const vt2Who = e => e.k === "ob" ? e.key : e.k === "tr" ? (dirTraj(e.tid) || {}).who : e.k === "ch" ? e.who : dirSubj(e.line);
const vt2End = e => e.k === "tr" ? (e.f2 > e.f ? e.f2 : e.f + vtEst(dirTraj(e.tid))) : (e.k === "ch" || e.k === "ob") ? (e.f2 > e.f ? e.f2 : BL.end) : e.f + Math.round((e.dur || 1.5) * BL.fps);
const vt2Vis = e => e.k === "tr" ? !!dirTraj(e.tid) && dirTraj(e.tid).place === rdPlace() : (e.k === "ch" || e.k === "ob") ? !e.place || e.place === rdPlace() : true;
// bo'sh dorojka topish (shu vaqt oralig'ida klip yo'q)
function vt2Lane(e, from){
  const a = e.f, b = vt2End(e);
  for (let ln = from || 0; ln < 60; ln++){
    if (!BL.dir.some(x => x !== e && x.ln === ln && vt2Vis(x) && x.f < b && vt2End(x) > a)) return ln; }
  return 0;
}
// eski yozuvlarga dorojka berish
function vt2Fix(){ let ch = false;
  for (const e of BL.dir) if (e.ln == null){ e.ln = vt2Lane(e, (e.k === "ch" || e.k === "ob") ? 0 : e.k === "tr" ? 1 : 2); ch = true; }
  return ch; }

/* ---- sahnadagi amallarni avtomatik yig'ish ---- */
function vt2Auto(){
  if (VT.drag) return; let ch = false; const pl = rdPlace();
  // 👤 personajlar
  for (const c of chars){ if (c.isSprProxy) continue; const has = BL.dir.find(e => e.k === "ch" && e.who === c.letter && (!e.place || e.place === pl));
    if (c.onStage && !has && !VT2.skip.has("ch:" + c.letter)){ const e = { k: "ch", who: c.letter, f: BL.start, place: pl }; e.ln = vt2Lane(e, 0); BL.dir.push(e); ch = true; }
    if (!c.onStage){ if (has && !BL.playing){ BL.dir.splice(BL.dir.indexOf(has), 1); ch = true; } if (VT2.skip.delete("ch:" + c.letter)) vt2SkipSave(); } }
  // 🧭 traektoriyalar
  if (!TR.edit && !VT.wait) for (const t of TR.list){ if (t.place !== pl || !t.pts || t.pts.length < 2 || VT2.skip.has("tr:" + t.id)) continue;
    if (BL.dir.some(e => e.k === "tr" && e.tid === t.id)) continue;
    const e = { k: "tr", f: Math.round(blFrame()), tid: t.id, run: !!t.run }; e.f2 = e.f + vtEst(t); e.ln = vt2Lane(e, 1); BL.dir.push(e); dirExtendEnd(e.f2 + BL.fps); ch = true;
    vtMsg(`🧭 ${t.id}-yo'l timeline'ga tushdi (${((e.f - BL.start) / BL.fps).toFixed(1)} s). Sudrab joyini o'zgartiring.`); }
  // o'chirilgan traektoriyalar — kliplari ham
  for (let i = BL.dir.length - 1; i >= 0; i--){ const e = BL.dir[i]; if (e.k === "tr" && !TR.list.some(t => t.id === e.tid)){ BL.dir.splice(i, 1); ch = true; } }
  if (vt2Fix()) ch = true;
  if (ch){ BL.dir.sort((a, b) => a.f - b.f); dirSave(); VT.sig = ""; }
}
setInterval(() => { try { vt2Auto(); } catch (e){ console.warn("vt2", e); } }, 400);

// ⌨ «Buyruq» qatori → sariq klip
$("cmdForm").addEventListener("submit", () => { const v = $("cmd").value.trim(); if (v) VT2.pend.push({ v, f: Math.round(blFrame()), t: performance.now() }); }, true);
setInterval(() => {
  if (!VT2.pend.length) return; const P = VT2.pend[0];
  if (performance.now() - P.t > 30000){ VT2.pend.shift(); return; }
  if ($("cmd").value.trim() === P.v) { if (/err/.test($("cmdMsg").className)) VT2.pend.shift(); return; }
  if (!/ok/.test($("cmdMsg").className)) return; VT2.pend.shift();
  const e = { k: "act", f: P.f, line: P.v, cmd: true }; e.ln = vt2Lane(e, 2); BL.dir.push(e); BL.dir.sort((a, b) => a.f - b.f);
  dirExtendEnd(e.f + 2 * BL.fps); dirSave(); VT.sig = ""; vtMsg(`⌨ Buyruq timeline'ga sariq klip bo'lib tushdi: ${((e.f - BL.start) / BL.fps).toFixed(1)} s.`);
}, 300);

/* ---- 👤 klip: personaj o'z vaqtida paydo bo'ladi / yo'qoladi ---- */
function vt2Hide(){
  for (const c of chars){ if (c.isSprProxy || !c.onStage) continue;
    const e = BL.dir.find(x => x.k === "ch" && x.who === c.letter && (!x.place || x.place === rdPlace()));
    const hide = !!e && (BL.t < e.f - 0.01 || (e.f2 > e.f && BL.t > e.f2));
    if (hide){ if (!c._vtHid){ c._vtHid = { v: c.root.visible }; } c.root.visible = false; const R = typeof activeSkin === "function" && activeSkin(c); if (R && R.model) R.model.visible = false;
      const F = typeof SHD !== "undefined" && SHD.fx.get(c.letter); if (F) F.g.visible = false; }
    else if (c._vtHid){ c.root.visible = c._vtHid.v; c._vtHid = null; } }
}
{ const base = simStep; simStep = function(dt){ base(dt); try { vt2Hide(); } catch (e){} }; }

/* ---- 📂 harakat fayli → binafsha klip ---- */
async function vt2Motion(files, f, ln){
  const who = vt2CurWho(); if (!who || /^CAM:/.test(who)){ vtMsg("Avval «Kim» ro'yxatidan personajni tanlang."); return; }
  vtMsg("📥 harakat fayli o'qilmoqda…");
  let ok; VT2.imp = true; try { ok = await fbxImport(files); } finally { VT2.imp = false; } if (!ok || !ok.length){ vtMsg("✖ Harakat o'qilmadi (faqat .fbx / .glb, ichida animatsiya bo'lsin)."); return; }
  let ff = f == null ? Math.round(blFrame()) : f;
  for (const k of ok){ const e = { k: "act", f: ff, line: who + " " + k.file, file: true, dur: k.dur }; e.ln = ln == null ? vt2Lane(e, 2) : ln;
    if (ln != null && BL.dir.some(x => x !== e && x.ln === ln && vt2Vis(x) && x.f < vt2End(e) && vt2End(x) > e.f)) e.ln = vt2Lane(e, ln);
    BL.dir.push(e); ff = vt2End(e); dirExtendEnd(ff + BL.fps); }
  BL.dir.sort((a, b) => a.f - b.f); dirSave(); VT.sig = ""; vtMsg(`🕺 ${ok.length} ta harakat fayli timeline'ga qo'shildi. Sudrab joyini o'zgartiring.`);
}

/* Timeline'ga qo'shilgan harakat fayli darhol o'ynab ketmasin va kamera personajga yopishib
   (u ulkan bo'lib) ketmasin: timeline o'zi kerakli vaqtda ijro etadi, kamera rejissyorda qoladi. */
{ const base = startClip; startClip = function(id, who){
    if (VT2.imp) return 0;
    const clip = clips.find(k => k.id === id), cc = $("clipCam");
    const onTl = clip && clip.file && BL.dir.some(e => e.file && String(e.line).toLowerCase().endsWith(" " + String(clip.file).toLowerCase()));
    if (!onTl || !cc || !cc.checked) return base(id, who);
    cc.checked = false; try { return base(id, who); } finally { cc.checked = true; } }; }

/* ---- yangi panel ---- */
function vt2CurWho(){ const s = $("vt2Who"); return s ? s.value : ""; }
function vt2WhoFill(){
  const s = $("vt2Who"); if (!s) return; const v = s.value;
  const L = chars.filter(c => c.onStage && !c.isSprProxy).map(c => [c.letter, (c.isMonster ? (c.d.tag || "👹") + " " + c.d.name : "👤 " + c.letter)]).concat(cams.map((k, i) => ["CAM:" + (i + 1), "🎥 Kamera " + (i + 1)]));
  const sig = L.map(x => x[0]).join(); if (s.dataset.sig === sig) return; s.dataset.sig = sig;
  s.innerHTML = L.length ? L.map(([k, n]) => `<option value="${k}">${n}</option>`).join("") : `<option value="">— avval personaj qo'ying —</option>`;
  if (v && L.some(x => x[0] === v)) s.value = v;
}
(function vt2Build(){
  const bar = $("vtBar"); if (!bar) return;
  const st = document.createElement("style");
  st.textContent = `#vtBox .vtRow{height:${VT2.rowH}px}#vtBox .vtRow.rul{height:22px}
#vtBox .vtLab{width:26px!important;justify-content:center;color:#b5bac0;font:10px monospace;padding:0}
#vtBox .vtClip{top:3px!important;height:${VT2.rowH - 6}px;border-left:5px solid var(--wc,#888)}
#vtBox .vtClip.act{background:linear-gradient(#4f9a45,#3a7633)}#vtBox .vtClip.cmd{background:linear-gradient(#e8c23a,#c49b17);color:#1b1500}
#vtBox .vtClip.file{background:linear-gradient(#9a5fd0,#7440a6)}#vtBox .vtClip.ch{background:linear-gradient(#5d636b,#454a50)}
#vtBox .vtClip.drag{opacity:.85;z-index:6;box-shadow:0 3px 10px #000}#vtBox.drop{outline:2px dashed #b58cff;outline-offset:-2px}
#vt2Tools{display:flex;align-items:center;gap:5px;flex-wrap:wrap;padding:3px 8px;background:#222}#vt2Tools .on{background:#5a3a8a!important;color:#fff}
#vtBox .vtPast{position:absolute;top:0;bottom:0;right:0;background:rgba(0,0,0,.32);border-left:1px dashed #666;pointer-events:none;z-index:0}
#vtMsg{flex:1 1 120px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#vt2Lg{font-size:11px;color:#999}#vt2Lg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 2px 0 7px;vertical-align:-1px}`;
  document.head.appendChild(st);
  const tb = document.createElement("div"); tb.id = "vt2Tools";
  tb.innerHTML = `<label>Kim <select id="vt2Who" title="Yangi yo'l, harakat va effekt shu personaj/kameraga qo'shiladi"></select></label>
    <button id="vt2Draw" title="Tanlangan uchun yerga yo'l chizish — timeline'ga ko'k klip bo'lib tushadi">✏ Yo'l</button>
    <select id="vt2Act" title="Kursor turgan kadrga harakat"><option value="">＋ Harakat</option></select>
    <button id="vt2File" title="Mixamo .fbx / .glb harakat faylini qo'shish (yoki faylni timeline ustiga sudrab tashlang)">📂 Harakat fayli</button>
    <input type="file" id="vt2In" accept=".fbx,.glb,.gltf" multiple hidden>
    <span id="vt2Lg"><i style="background:#5d636b"></i>personaj<i style="background:#3f7fc4"></i>yo'l<i style="background:#4f9a45"></i>harakat<i style="background:#e8c23a"></i>buyruq<i style="background:#9a5fd0"></i>fayl</span>`;
  bar.after(tb);
  $("vt2Act").innerHTML += SQ_ACTS.map((a, i) => `<option value="${i}">${a[0]}</option>`).join("");
  ["focus", "pointerdown"].forEach(ev => $("vt2Who").addEventListener(ev, vt2WhoFill));
  $("vt2Draw").onclick = () => { const w = vt2CurWho(); if (!w && !VT.wait){ vtMsg("Avval personajni sahnaga qo'ying."); return; } vtDraw(VT.wait ? VT.wait.who : w); };
  $("vt2Act").onchange = () => { const i = $("vt2Act").value; $("vt2Act").value = ""; const w = vt2CurWho(); if (i === "") return;
    const c = chars.find(x => x.letter === w && !x.isSprProxy); if (!c){ vtMsg("Harakat uchun personajni tanlang (kamera emas)."); return; }
    vtAddAct({ who: w, ch: c }, +i); };
  $("vt2File").onclick = () => $("vt2In").click();
  $("vt2In").onchange = e => { const F = [...e.target.files]; e.target.value = ""; if (F.length) vt2Motion(F); };
  setInterval(() => { vt2WhoFill(); const w = vt2CurWho(); $("vt2Draw").textContent = VT.wait ? "✔ Tugatish" : "✏ Yo'l"; }, 400);
  // faylni timeline ustiga tashlash
  const box = $("vtBox");
  box.addEventListener("dragover", e => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")){ e.preventDefault(); e.stopPropagation(); box.classList.add("drop"); } }, true);
  box.addEventListener("dragleave", e => { if (!box.contains(e.relatedTarget)) box.classList.remove("drop"); });
  box.addEventListener("drop", e => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); e.stopPropagation(); box.classList.remove("drop");
    const r = $("vtIn").getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top - 22;
    vt2Motion([...e.dataTransfer.files], x > VT.lab ? vtF(x) : null, y >= 0 ? Math.floor(y / VT2.rowH) : null); }, true);
})();
VT.lab = 26;

/* ---- chizish: dorojkalar ---- */
vtRender = function(){
  // bo'sh joy qolmasin: dorojkalar ko'rinib turgan balandlikni, chiziqlar esa butun kenglikni to'ldiradi
  const sc = $("vtScroll"), vw = sc ? sc.clientWidth : 0, vh = sc ? sc.clientHeight : 0;
  const pl = rdPlace(), L = BL.dir.filter(vt2Vis), lanes = Math.max(3, Math.floor((vh - 22) / (VT2.rowH + 1)), ...L.map(e => (e.ln || 0) + 2));
  const sig = JSON.stringify([L, VT.ppf, BL.start, BL.end, BL.fps, VT.sel && BL.dir.indexOf(VT.sel), pl, lanes, TR.list.length, vw]);
  if (sig === VT.sig) return; VT.sig = sig;
  const inn = $("vtIn"), head = $("vtHead"), W = Math.max((BL.end - BL.start + BL.fps * 2) * VT.ppf, vw - VT.lab);
  inn.innerHTML = ""; inn.appendChild(head); inn.style.width = (VT.lab + W) + "px"; $("vtLen").value = Math.round((BL.end - BL.start) / BL.fps);
  const endX = (BL.end - BL.start) * VT.ppf;
  const lane = () => { const l = document.createElement("div"); l.className = "vtLane"; l.style.width = W + "px"; l.style.setProperty("--sec", (BL.fps * VT.ppf) + "px");
    const sh = document.createElement("div"); sh.className = "vtPast"; sh.style.left = endX + "px"; l.appendChild(sh); return l; };
  const ru = document.createElement("div"); ru.className = "vtRow rul"; const rl = document.createElement("div"); rl.className = "vtLab"; rl.textContent = "s"; const rL = lane();
  const step = VT.ppf * BL.fps < 40 ? 5 : VT.ppf * BL.fps < 70 ? 2 : 1;
  for (let s = 0; s * BL.fps * VT.ppf < W - 20; s += step){ const t = document.createElement("div"); t.className = "vtTick"; t.style.left = (s * BL.fps * VT.ppf) + "px"; t.textContent = s + "s"; rL.appendChild(t); }
  ru.append(rl, rL); inn.appendChild(ru);
  for (let ln = 0; ln < lanes; ln++){
    const row = document.createElement("div"); row.className = "vtRow"; const lab = document.createElement("div"); lab.className = "vtLab"; lab.textContent = ln + 1; const La = lane();
    for (const e of L.filter(x => (x.ln || 0) === ln)){
      const w = vt2Who(e) || "?", cam = /^CAM:/.test(w) && e.k !== "ob", d = document.createElement("div"), f2 = vt2End(e);
      const cls = e.k === "ob" ? "ob ob" + e.key.split(":")[0] : e.k === "ch" ? "ch" : e.k === "tr" ? (cam ? "cam" : "tr") : e.cmd ? "cmd" : e.file ? "file" : "act";
      d.className = "vtClip " + cls + (VT.sel === e ? " sel" : ""); d.style.setProperty("--wc", vt2Col(w));
      d.style.left = ((e.f - BL.start) * VT.ppf) + "px"; d.style.width = Math.max(14, (f2 - e.f) * VT.ppf) + "px";
      const sub = new RegExp("^\\s*" + String(e.line ? dirSubj(e.line) || "" : "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+");
      d.textContent = e.k === "ob" ? obLabel(e) : e.k === "ch" ? "👤 sahnada" : e.k === "tr" ? (cam ? "🎥 " : "🧭 ") + "yo'l · " + ((f2 - e.f) / BL.fps).toFixed(1) + " s"
        : (e.cmd ? "⌨ " : e.file ? "🕺 " : "🎭 ") + String(e.line).replace(sub, "");
      d.title = (e.k === "ob" ? obName(e) : trWhoName(w)) + " — " + ((e.k === "ch" || e.k === "ob") ? "sahnada turgan vaqti (sudrang — paydo bo'lish, o'ng chet — yo'qolish)" : e.k === "tr" ? "yo'l (sudrang — qachon yuradi, o'ng chet — qancha vaqtda yetadi)" : e.line + " (sudrang; ikki marta bosing — o'zgartirish)")
        + ". Tepaga/pastga sursangiz — boshqa dorojkaga o'tadi.";
      if (e.k !== "act"){ const rs = document.createElement("div"); rs.className = "rs"; d.appendChild(rs); }
      d.addEventListener("pointerdown", ev => vt2Down(ev, e, ev.target.classList.contains("rs") ? "rs" : "mv", f2, d));
      if (e.k === "act") d.addEventListener("dblclick", () => vtEditAct(e));
      d._e = e; La.appendChild(d); }
    row.append(lab, La); inn.appendChild(row); }
};
function vt2Down(ev, e, mode, f2, el){
  if (ev.button !== 0) return; ev.stopPropagation(); ev.preventDefault(); VT.sel = e;
  const sc = $("vtScroll"); VT.drag = { e, mode, x: ev.clientX, y: ev.clientY, f: e.f, f2, of2: e.f2, ln: e.ln || 0, el, st: sc.scrollTop };
  el.classList.add("drag", "sel");
  const mv = ev2 => { const D = VT.drag; if (!D) return; if (Math.abs(ev2.clientX - D.x) + Math.abs(ev2.clientY - D.y) > 4) D.moved = true; const df = Math.round((ev2.clientX - D.x) / VT.ppf);
    if (D.mode === "mv"){ D.e.f = Math.max(BL.start, D.f + df); if (D.e.f2 > 0) D.e.f2 = D.e.f + (D.f2 - D.f);
      const dl = Math.round((ev2.clientY - D.y + sc.scrollTop - D.st) / VT2.rowH); D.e.ln = Math.max(0, Math.min(40, D.ln + dl));
      D.el.style.left = ((D.e.f - BL.start) * VT.ppf) + "px"; D.el.style.transform = `translateY(${(D.e.ln - D.ln) * VT2.rowH}px)`; }
    else { D.e.f2 = Math.max(D.e.f + Math.round(BL.fps * 0.3), D.f2 + df); D.el.style.width = Math.max(14, (D.e.f2 - D.e.f) * VT.ppf) + "px"; }
    vtMsg(`${((D.e.f - BL.start) / BL.fps).toFixed(1)} s` + (D.e.f2 > D.e.f ? ` → ${((D.e.f2 - BL.start) / BL.fps).toFixed(1)} s` : "") + ` · ${(D.e.ln || 0) + 1}-dorojka`); };
  const up = ev3 => { window.removeEventListener("pointermove", mv); const D = VT.drag; VT.drag = null; if (!D) return; if (D.moved && D.mode === "mv" && vt2LinkDrop(D, ev3)) return; if (!D.moved){ D.el.style.transform = ""; D.el.classList.remove("drag"); vt2Open(D.e); VT.sig = ""; return; }
    if (D.e.k === "tr" && !(D.e.f2 > D.e.f)) D.e.f2 = null;
    BL.dir.sort((a, b) => a.f - b.f); dirExtendEnd(vt2End(D.e) + BL.fps); dirSave(); VT.sig = ""; };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up, { once: true });
}
// o'chirish: avtomatik qaytib kelmasin
{ const base = vtDelSel; vtDelSel = function(){ const e = VT.sel;
    if (e && e.k === "ch"){ VT2.skip.add("ch:" + e.who); vt2SkipSave(); }
    if (e && e.k === "tr"){ VT2.skip.add("tr:" + e.tid); vt2SkipSave(); }
    if (e && e.k === "ob"){ VT2.skip.add("ob:" + e.key); vt2SkipSave(); }
    return base(); }; }
// yo'l chizilgach (✏ orqali) va harakat qo'shilganda — bo'sh dorojkaga
{ const base = vtAddAct; vtAddAct = async function(R, i){ await base(R, i); vt2Fix(); dirSave(); VT.sig = ""; }; }
setInterval(() => { if (!VT.drag) VT.sig = ""; }, 1000);

/* ---- ✨ Effektlar bo'limi (o'ng panel): 👻 Soya-siyoh effekti shu yerda ---- */
(function fxSecBuild(){
  const ib = $("vt2Ink"); if (ib) ib.remove();
  const sec = document.createElement("section"); sec.className = "block"; sec.id = "fxSec"; sec.setAttribute("aria-labelledby", "h-fx");
  sec.innerHTML = `<h2 id="h-fx">✨ Effektlar <small>personajga effekt biriktirish</small></h2>
    <div style="font-weight:600;margin:2px 0 4px">👻 Soya-siyoh</div>
    <div class="msg" style="margin:0 0 6px">Qop-qora tana, oq nur bilan yonuvchi ko'zlar, tanadan uzilib tepaga uchadigan siyoh tomchilari va qora tuman. Videoga ham yoziladi.</div>
    <div id="fxList" class="row" style="gap:6px;flex-wrap:wrap"></div>
    <div class="msg" id="fxMsg">Personajni sahnaga qo'ying, keyin uning tugmasini bosing — effekt biriktiriladi (yana bosing — olinadi).</div>`;
  const after = $("cmdMsg") && $("cmdMsg").closest("section"); if (after) after.after(sec); else document.querySelector("aside").appendChild(sec);
  if (typeof foldSection === "function") foldSection(sec);
  const nm = c => c.isMonster ? (c.d.tag || "👹") + " " + c.d.name : c.letter;
  function fill(){
    const el = $("fxList"), L = chars.filter(c => c.onStage && !c.isSprProxy), sig = L.map(c => c.letter + (SHD.on.has(c.letter) ? 1 : 0)).join();
    if (el.dataset.sig === sig) return; el.dataset.sig = sig; el.innerHTML = L.length ? "" : `<span style="color:#888">sahnada personaj yo'q</span>`;
    for (const c of L){ const b = document.createElement("button"); const on = SHD.on.has(c.letter);
      b.className = on ? "primary" : "small"; b.textContent = (on ? "👻 ✔ " : "👻 ") + nm(c);
      b.title = on ? "Effektni olib tashlash" : "Soya-siyoh effektini biriktirish";
      b.onclick = () => { inkSet(c.letter, !SHD.on.has(c.letter)); setMsg("fxMsg", SHD.on.has(c.letter) ? `👻 ${nm(c)}: soya-siyoh effekti biriktirildi.` : `${nm(c)}: effekt olib tashlandi.`, "ok"); fill(); };
      el.appendChild(b); }
  }
  fill(); setInterval(fill, 700);
})();

/* ---- klipni bosish → boshqaruv panelida tegishli papka ochiladi ---- */
function vt2Open(e){
  if (e.k === "ob"){ obOpen(e); return; }
  const w = vt2Who(e) || "", cam = /^CAM:/.test(w);
  const id = e.k === "ch" ? "h-chars" : e.k === "tr" ? (cam ? "h-cam" : "h-traj") : e.file ? "h-vid" : "h-cmd";
  const h = $(id), sec = h && h.closest("section"); if (!sec) return;
  if (sec.closest("aside") && typeof WS !== "undefined" && !WS.side){ WS.side = true; wsSave(); wsApply(); }
  sec.open = true; sec.scrollIntoView({ block: "start", behavior: "smooth" });
  sec.classList.remove("vtFlash"); void sec.offsetWidth; sec.classList.add("vtFlash");
  if (cam){ const i = +w.slice(4) - 1; try { if (typeof selectCam === "function" && cams[i]) selectCam(i); } catch (er){} }
  else { const c = chars.find(x => x.letter === w && !x.isSprProxy); if (c && c.onStage) try { select(c); } catch (er){}
    if (e.k === "tr"){ const tw = $("trWho"); if (tw && [...tw.options].some(o => o.value === w)) tw.value = w; } }
  const nm = { "h-chars": "Personajlar", "h-cam": "Kameralar", "h-traj": "Traektoriya", "h-vid": "Harakat o'rgatish", "h-cmd": "Buyruq" }[id];
  vtMsg("📂 Panelda «" + nm + "» ochildi" + (w && !cam ? " — " + trWhoName(w) + " tanlandi." : "."));
}
(function vt2Misc(){
  const st = document.createElement("style");
  st.textContent = "@keyframes vtFl{0%{box-shadow:0 0 0 2px #e8c23a}100%{box-shadow:0 0 0 2px transparent}}section.vtFlash{animation:vtFl 1.4s ease-out}#jlBox .r:has(#jlChars),#jlMsg{display:none!important}";
  document.head.appendChild(st);
  const r = $("jlChars") && $("jlChars").closest(".r"); if (r) r.style.setProperty("display", "none", "important");
})();
