/* ================= 🎞 Timeline'da sahnadagi hamma narsa + 🎥 kamera kimga qaraydi =================
   • Sahnaga qo'shilgan har narsa timeline'ga o'zi tushadi: 🎥 kameralar, 📦 narsalar, 💡 chiroqlar, ☀ quyosh (ob-havo).
     Klipni sursangiz — o'sha vaqtda paydo bo'ladi, o'ng chetini tortsangiz — o'sha vaqtda yo'qoladi (narsa va chiroqda).
     Klipni bosish — panelda tegishli papka ochiladi (Kameralar / Narsalar / Chiroqlar / Atrof-muhit) va o'sha narsa tanlanadi.
     Kamera tanlanganda sahnada uning strelkalari chiqadi: G — ko'chirish, R — burish (qaysi tarafga qarashi).
   • 👁 Qaraydi (timeline tepasida, «Kim» = kamera bo'lsa): kamera turganda ham, o'z yo'li bo'ylab uchganda ham
     tanlangan personajga qarab turadi va u yursa — kuzatib boradi. «oldinga» — yo'l bo'yicha, «o'z holicha» — qanday qo'yilgan bo'lsa. */
const OB = { cam: new Map() };
function obList(){
  const pl = rdPlace(), L = [];
  cams.forEach((k, i) => L.push({ key: "CAM:" + (i + 1), place: pl }));
  for (const th of things) if (th && th.mesh && th.mesh.parent) L.push({ key: "TH:" + th.kind + "#" + th.n, place: pl });
  if (typeof LG !== "undefined") for (const l of LG.list) if (l.place === pl) L.push({ key: "LG:" + l.id, place: pl });
  L.push({ key: "SUN", place: null });
  return L;
}
function obFind(key){
  const [t, r] = [key.split(":")[0], key.slice(key.indexOf(":") + 1)];
  if (t === "CAM") return cams[+r - 1] || null;
  if (t === "TH") return things.find(th => th.kind + "#" + th.n === r) || null;
  if (t === "LG") return typeof LG !== "undefined" ? LG.list.find(l => String(l.id) === r) || null : null;
  if (key === "SUN") return {}; return null;
}
const OB_ICON = { CAM: "🎥", TH: "📦", LG: "💡", SUN: "☀" };
function obName(e){ const t = e.key.split(":")[0], o = obFind(e.key);
  if (t === "CAM") return "🎥 Kamera " + e.key.slice(4);
  if (t === "TH"){ const k = o && o.k || {}; return "📦 " + String(k.name || k.label || (o && o.kind) || "narsa").replace(/^[^\wА-яʻ'’]+/u, "").trim(); }
  if (t === "LG") return "💡 " + (o ? o.type : "chiroq");
  return "☀ Quyosh / ob-havo"; }
function obLabel(e){ const t = e.key.split(":")[0]; return t === "CAM" ? "🎥 kamera " + e.key.slice(4) : t === "SUN" ? "☀ quyosh" : obName(e); }
function obAuto(){
  if (VT.drag) return; let ch = false; const have = obList();
  for (const o of have){ if (VT2.skip.has("ob:" + o.key)) continue;
    if (!BL.dir.some(e => e.k === "ob" && e.key === o.key && (!e.place || e.place === o.place))){
      const e = { k: "ob", key: o.key, f: o.key.startsWith("CAM") ? Math.round(blFrame()) : BL.start, place: o.place }; e.ln = vt2Lane(e, 0); BL.dir.push(e); ch = true; } }
  if (!BL.playing) for (let i = BL.dir.length - 1; i >= 0; i--){ const e = BL.dir[i];
    if (e.k === "ob" && (!e.place || e.place === rdPlace()) && !have.some(o => o.key === e.key)){ BL.dir.splice(i, 1); VT2.skip.delete("ob:" + e.key); ch = true; } }
  if (ch){ BL.dir.sort((a, b) => a.f - b.f); dirSave(); VT.sig = ""; }
}
setInterval(() => { try { obAuto(); } catch (er){ console.warn("ob", er); } }, 500);
// paydo bo'lish / yo'qolish vaqti: narsa va chiroq
function obHide(){
  for (const e of BL.dir){ if (e.k !== "ob" || (e.place && e.place !== rdPlace())) continue; const t = e.key.split(":")[0]; if (t !== "TH" && t !== "LG") continue;
    const o = obFind(e.key), node = o && (t === "TH" ? o.mesh : o._g); if (!node) continue;
    const hide = BL.t < e.f - 0.01 || (e.f2 > e.f && BL.t > e.f2);
    if (hide){ if (!o._vtHid) o._vtHid = { v: node.visible }; node.visible = false; }
    else if (o._vtHid){ node.visible = o._vtHid.v; o._vtHid = null; } }
}
{ const base = simStep; simStep = function(dt){ base(dt); try { obHide(); } catch (er){} }; }
// klipni bosish → panel
function obOpen(e){
  const t = e.key.split(":")[0], o = obFind(e.key), id = { CAM: "h-cam", TH: "h-things", LG: "h-lg", SUN: "h-env" }[t];
  const h = $(id), sec = h && h.closest("section");
  if (sec){ if (sec.closest("aside") && typeof WS !== "undefined" && !WS.side){ WS.side = true; wsSave(); wsApply(); }
    sec.open = true; sec.scrollIntoView({ block: "start", behavior: "smooth" }); sec.classList.remove("vtFlash"); void sec.offsetWidth; sec.classList.add("vtFlash"); }
  try {
    if (t === "CAM"){ const i = +e.key.slice(4) - 1; selectCam(i); const s = $("vt2Who"); vt2WhoFill(); if (s) s.value = e.key; obLookUi(); }
    if (t === "TH" && o) select(o);
    if (t === "LG" && o){ LG.sel = o; if (typeof lgUi === "function") lgUi(); if (typeof lgHandles === "function") lgHandles(); }
  } catch (er){}
  vtMsg("📂 " + obName(e) + (t === "CAM" ? " tanlandi — sahnada strelkalarni torting: G ko'chirish, R burish. «👁 Qaraydi» — kimga qarashi." : " — panelda ochildi."));
}

/* ---- 🎥 kamera kimga qaraydi va kuzatadi ---- */
{ const base = camGoal; camGoal = function(k){
    if (k && k.look && k.look !== "fwd" && (!k.mode || k.mode === "fixed")){ const c = chars.find(x => x.letter === k.look && x.onStage);
      if (c){ const g = base(k); return Object.assign({}, g, { tgt: c.pos.clone().add(V3(0, (c.height || 1.7) * 0.75, 0)) }); } }
    return base(k); }; }
function obLookSet(i, v){
  const k = cams[i]; if (!k) return; k.look = v || null; OB.cam.set(i, v);
  for (const t of TR.list) if (t.who === "CAM:" + (i + 1)) t.camLook = v || "fwd";
  try { trSave(); } catch (er){}
  if (v && v !== "fwd"){ k.mode = "fixed"; }
  try { renderCams(); } catch (er){}
}
function obLookUi(){
  const w = vt2CurWho(), lab = $("vt2LookL"), s = $("vt2Look"); if (!lab) return;
  const cam = /^CAM:/.test(w); lab.hidden = !cam; if (!cam) return;
  const i = +w.slice(4) - 1, k = cams[i]; if (!k) return;
  const L = chars.filter(c => c.onStage && !c.isSprProxy), sig = w + L.map(c => c.letter).join();
  if (s.dataset.sig !== sig){ s.dataset.sig = sig;
    s.innerHTML = `<option value="">o'z holicha (qanday qo'yilgan)</option><option value="fwd">yo'l bo'yicha oldinga</option>` +
      L.map(c => `<option value="${c.letter}">👤 ${c.isMonster ? c.d.name : c.letter} ga — kuzatadi</option>`).join(""); }
  const cur = k.look || ((TR.list.find(t => t.who === w) || {}).camLook !== "fwd" && (TR.list.find(t => t.who === w) || {}).camLook) || "";
  if (document.activeElement !== s) s.value = [...s.options].some(o => o.value === cur) ? cur : "";
}
(function obBuild(){
  const st = document.createElement("style");
  st.textContent = `#vtBox .vtClip.obCAM{background:linear-gradient(#c4703f,#99512c)}#vtBox .vtClip.obTH{background:linear-gradient(#3a9a95,#2a7470)}
#vtBox .vtClip.obLG{background:linear-gradient(#b89a2c,#8f7718);color:#fff}#vtBox .vtClip.obSUN{background:linear-gradient(#d98a2b,#b06a14)}
#vt2LookL[hidden]{display:none!important}`;
  document.head.appendChild(st);
  const anchor = $("vt2Draw"); if (!anchor) return;
  const lab = document.createElement("label"); lab.id = "vt2LookL"; lab.hidden = true; lab.title = "Kamera turganda ham, yo'li bo'ylab uchganda ham shu personajga qaraydi va uni kuzatadi";
  lab.innerHTML = `👁 Qaraydi <select id="vt2Look"></select>`; anchor.after(lab);
  $("vt2Look").onchange = e => { const w = vt2CurWho(); if (!/^CAM:/.test(w)) return; obLookSet(+w.slice(4) - 1, e.target.value);
    vtMsg(e.target.value && e.target.value !== "fwd" ? `🎥 ${w.replace("CAM:", "Kamera ")} endi ${e.target.value} ga qaraydi va uni kuzatadi.` : "🎥 Kamera yo'nalishi o'zgartirildi."); };
  $("vt2Who").addEventListener("change", obLookUi);
  setInterval(obLookUi, 600);
  // yangi qo'shilgan kamera — «Kim»da darhol tanlansin
  let n = cams.length; setInterval(() => { if (cams.length > n){ vt2WhoFill(); const s = $("vt2Who"); if (s) s.value = "CAM:" + cams.length; obLookUi(); } n = cams.length; }, 500);
})();

/* ---- 🔗 kliplarni bir-biriga bog'lash: yo'l klipini kamera/personaj klipi ustiga (yoki aksincha) sudrab tashlang ----
   Shunda o'sha yo'l bo'ylab kim yurishi (yoki qaysi kamera uchishi) belgilanadi. */
function vt2Owner(e){ if (!e) return null; if (e.k === "ch") return e.who; if (e.k === "ob" && /^CAM:/.test(e.key)) return e.key; return null; }
function vt2LinkDrop(D, ev){
  if (!ev) return false; const a = D.e;
  const tgt = document.elementsFromPoint(ev.clientX, ev.clientY).map(x => x.closest && x.closest(".vtClip")).find(x => x && x._e && x._e !== a);
  const b = tgt && tgt._e; if (!b) return false;
  const tr = a.k === "tr" ? a : b.k === "tr" ? b : null, own = vt2Owner(a.k === "tr" ? b : a);
  if (!tr || !own) return false;
  // sudralgan klip joyiga qaytadi
  a.f = D.f; a.ln = D.ln; if (a.k === "tr" || a.k === "ch" || a.k === "ob") a.f2 = D.of2;
  vt2Link(tr, own); return true;
}
function vt2Link(e, own){
  const t = dirTraj(e.tid); if (!t) return;
  t.who = own;
  if (/^CAM:/.test(own)){ const k = cams[+own.slice(4) - 1]; if (k){ if (t.camH == null) t.camH = +k.pos.y.toFixed(2); if (t.camH2 == null) t.camH2 = t.camH; if (t.camSpd == null) t.camSpd = 3; if (!t.camLook) t.camLook = k.look || "fwd"; } }
  try { trBuild(t); trSave(); trList(); } catch (er){}
  // egasining ostidagi dorojkaga
  const o = BL.dir.find(x => vt2Owner(x) === own && vt2Vis(x)); if (o){ e.ln = vt2Lane(e, (o.ln || 0) + 1); }
  e.f2 = e.f + vtEst(t); BL.dir.sort((x, y) => x.f - y.f); dirSave(); VT.sig = "";
  vtMsg(`🔗 Bog'landi: shu yo'l bo'ylab endi ${/^CAM:/.test(own) ? own.replace("CAM:", "🎥 Kamera ") + " uchadi" : trWhoName(own) + " yuradi"}.`);
}
// bog'langan yo'l klipi «🔗» bilan ko'rinadi
{ const base = vtRender; vtRender = function(){ const was = VT.sig; base();
    if (VT.sig === was) return;
    for (const d of document.querySelectorAll("#vtIn .vtClip.tr, #vtIn .vtClip.cam")){ const e = d._e, w = e && vt2Who(e);
      if (w && BL.dir.some(x => vt2Owner(x) === w && vt2Vis(x)) && !d.dataset.lk){ d.dataset.lk = 1; d.insertBefore(document.createTextNode("🔗 "), d.firstChild); } } }; }

/* ---- 🎥 kamera yo'li kameraning o'zi turgan joydan boshlanadi ---- */
{ const base = vtDraw; vtDraw = function(who){ const was = TR.edit; base(who);
    if (was || !TR.edit || !TR.cur || !/^CAM:/.test(who)) return;
    const k = cams[+who.slice(4) - 1], t = TR.cur; if (!k || t.pts.length) return;
    t.pts.push([+k.pos.x.toFixed(2), 0, +k.pos.z.toFixed(2)]); t.camH = t.camH2 = +k.pos.y.toFixed(2); if (k.look) t.camLook = k.look;
    TR.sel = 0; try { trBuild(t); trHandles(); trList(); } catch (er){}
    vtMsg(`✏ ${who.replace("CAM:", "🎥 Kamera ")}: yo'l kamera turgan joydan boshlandi — endi u qayerga uchishini yerga bosib belgilang. Tugatish — ✔ yoki Enter.`); }; }
