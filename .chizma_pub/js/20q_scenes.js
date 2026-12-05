/* ================= 💾 Sahnalarim: Ctrl+S bilan nomlab saqlash, keyin ochish ================= */
// Saqlanadi: joy, ob-havo, yer turi, yer shakli, sahnaga qo'yilgan barcha narsa/modellar (joyi, burilishi, o'lchami),
// personajlar, yo'llar, ekinlar, traektoriyalar, tuzoqlar va kamera ko'rinishi. Brauzer xotirasida + faylga eksport.
const SCN = { key: "chizma_scenes_v1", list: [], cur: null, busy: false };
function scnLoadAll(){ try { SCN.list = JSON.parse(localStorage.getItem(SCN.key) || "[]") || []; } catch (e){ SCN.list = []; } }
function scnStore(){
  try { localStorage.setItem(SCN.key, JSON.stringify(SCN.list)); return true; }
  catch (e){ setMsg("scnMsg", "Brauzer xotirasi to'ldi: eski sahnalarni o'chiring yoki «⬇ Faylga» bilan zaxiralab, keyin o'chiring.", "err"); return false; }
}
const scnPlaceName = id => (PLACES[id] && PLACES[id].name) || (id === "oddiy" ? "Oddiy maydon" : id);
const r3 = v => Math.round(v * 1000) / 1000;

// --- yer shakli: faqat o'zgargan to'rtburchak qismi saqlanadi ---
function scnTerPack(){
  const H = TER.cur; if (!H || !H.some(v => Math.abs(v) > 1e-3)) return null;
  let i0 = TR_N, i1 = -1, j0 = TR_N, j1 = -1;
  for (let j = 0; j < TR_N; j++) for (let i = 0; i < TR_N; i++) if (Math.abs(H[terIdx(i, j)]) > 1e-3){ i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
  const w = i1 - i0 + 1, h = j1 - j0 + 1, a = new Int16Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) a[j * w + i] = Math.round(H[terIdx(i + i0, j + j0)] * 100);
  const u8 = new Uint8Array(a.buffer); let s = ""; for (let k = 0; k < u8.length; k += 4096) s += String.fromCharCode.apply(null, u8.subarray(k, k + 4096));
  return { n: TR_N, i0, j0, w, h, d: btoa(s) };
}
function scnTerUnpack(T){
  if (!T) return null; const b = atob(T.d), a = new Int16Array(T.w * T.h), u8 = new Uint8Array(a.buffer); for (let k = 0; k < u8.length; k++) u8[k] = b.charCodeAt(k);
  const H = new Float32Array(TR_N * TR_N), o = Math.round((TR_N - (T.n || TR_N)) / 2);
  for (let j = 0; j < T.h; j++) for (let i = 0; i < T.w; i++){ const x = i + T.i0 + o, y = j + T.j0 + o; if (x >= 0 && y >= 0 && x < TR_N && y < TR_N) H[terIdx(x, y)] = a[j * T.w + i] / 100; }
  return H;
}
// --- joyga bog'liq to'plamlar (yo'l, ekin, traektoriya, tuzoq) ---
function scnCols(){
  const C = [];
  if (typeof RD !== "undefined") C.push({ k: "roads", list: () => RD.roads, ser: r => ({ id: r.id, place: r.place, pts: r.pts, w: r.w, type: r.type, walk: r.walk, closed: r.closed }),
    del: r => { if (RD.cur === r && typeof rdStop === "function") rdStop(); if (r.mesh) RD.group.remove(r.mesh); RD.roads.splice(RD.roads.indexOf(r), 1); },
    add: r => { r.id = ++RD.seq; RD.roads.push(r); rdBuild(r); }, done: () => { rdSave(); rdList(); } });
  if (typeof PL !== "undefined") C.push({ k: "plants", list: () => PL.list, ser: ({ mesh, bseq, count, ...r }) => JSON.parse(JSON.stringify(r)),
    del: p => { if (PL.cur === p && typeof plStop === "function") plStop(); if (p.mesh) PL.group.remove(p.mesh); PL.list.splice(PL.list.indexOf(p), 1); },
    add: p => { p.id = ++PL.seq; PL.list.push(p); plBuild(p); }, done: () => { plSave(); plList(); } });
  if (typeof TR !== "undefined") C.push({ k: "traj", list: () => TR.list, ser: t => ({ id: t.id, place: t.place, who: t.who, pts: t.pts, run: t.run, closed: false, camH: t.camH, camH2: t.camH2, camSpd: t.camSpd, camLook: t.camLook, camLoop: t.camLoop, camKeys: t.camKeys, camRec: t.camRec }),
    del: t => trRemove(t), add: t => { t.id = ++TR.seq; TR.list.push(t); trBuild(t); }, done: () => { trSave(); trList(); } });
  if (typeof TRP !== "undefined") C.push({ k: "traps", list: () => TRP.list, ser: t => ({ type: t.type, place: t.place, x: t.x, y: t.y, z: t.z, yaw: t.yaw, ph: t.ph, on: t.on, sc: t.sc, sp: t.sp, dmg: t.dmg }),
    del: t => trpRemove(t), add: t => { t.id = ++TRP.seq; TRP.list.push(t); trpBuild(t); }, done: () => { trpSave(); trpList(); } });
  return C;
}
// --- hozirgi sahnani yig'ib olish ---
function scnCapture(name){
  const pl = rdPlace(), S = { v: 1, name, t: Date.now(), place: pl, wx: baseWeather, ground: NAT.ground || null,
    cam: camera.position.toArray().map(r3), tgt: controls.target.toArray().map(r3), things: [], chars: [], ter: null, cols: {} };
  for (const t of things){
    if (t.env || t.scripted || t.state === "broken" || !KINDS[t.kind]) continue;
    const o = t.mesh, q = o.quaternion, e = new THREE.Euler().setFromQuaternion(q, "YXZ"), tilt = Math.abs(e.x) > 1e-3 || Math.abs(e.z) > 1e-3;
    S.things.push({ k: t.kind, x: r3(o.position.x), y: r3(o.position.y), z: r3(o.position.z), yaw: r3(e.y), q: tilt ? [q.x, q.y, q.z, q.w].map(v => +v.toFixed(5)) : null,
      lift: !!(t.home && t.home.lift), s: o.scale.toArray().map(r3) });
  }
  for (const c of cast) if (c.onStage) S.chars.push({ i: chars.indexOf(c), L: c.letter, x: r3(c.pos.x), z: r3(c.pos.z), yaw: r3(c.root.rotation.y) });
  try { S.ter = scnTerPack(); } catch (e){}
  for (const C of scnCols()) S.cols[C.k] = C.list().filter(x => x.place === pl).map(C.ser);
  return S;
}
function scnThumb(){
  return new Promise(res => requestAnimationFrame(() => { try { const src = renderer.domElement, cv = document.createElement("canvas"), w = 192, h = Math.round(w / Math.max(0.3, src.width / src.height));
    cv.width = w; cv.height = h; cv.getContext("2d").drawImage(src, 0, 0, w, h); res(cv.toDataURL("image/jpeg", 0.7)); } catch (e){ res(null); } }));
}
async function scnSave(asNew){
  if (recording) return setMsg("scnMsg", "Yozish paytida saqlab bo'lmaydi.", "err");
  const inp = $("scnName"); let name = (inp.value || "").trim();
  const cur = !asNew && SCN.cur ? SCN.list.find(s => s.id === SCN.cur) : null;
  if (!name) name = cur ? cur.name : "Sahna " + (SCN.list.length + 1);
  const S = scnCapture(name); S.thumb = await scnThumb();
  const same = !asNew && (cur && (cur.name === name) ? cur : SCN.list.find(s => s.name === name));
  if (same){ S.id = same.id; S.made = same.made || same.t; SCN.list[SCN.list.indexOf(same)] = S; }
  else { S.id = "s" + Date.now().toString(36); S.made = S.t; SCN.list.unshift(S); }
  SCN.cur = S.id; SCN.flash = S.id; inp.value = name; scnShow();
  if (scnStore()) setMsg("scnMsg", `💾 «${name}» saqlandi: ${S.things.length} ta narsa/model, ${S.chars.length} ta personaj${S.ter ? ", yer shakli" : ""} (${scnPlaceName(S.place)}).`, "ok");
  scnUi();
}
const scnWait = ms => new Promise(r => setTimeout(r, ms));
async function scnOpen(id){
  const S = SCN.list.find(s => s.id === id); if (!S || SCN.busy) return;
  if (recording || (typeof runner !== "undefined" && runner.active)) return setMsg("scnMsg", "Avval ssenariy yoki yozishni to'xtating.", "err");
  SCN.busy = true; setMsg("scnMsg", `«${S.name}» ochilmoqda…`);
  try {
    if (typeof stopRunner === "function") stopRunner();
    // 1) joy
    if (S.place !== rdPlace()){ const b = document.querySelector(`#placeRow [data-p="${S.place}"], #placeRowReal [data-p="${S.place}"], #placeRowWorld [data-p="${S.place}"]`);
      if (b){ b.click(); for (let k = 0; k < 40 && rdPlace() !== S.place; k++) await scnWait(100); await scnWait(700); } }
    const pl = rdPlace();
    // 2) tozalash
    if (typeof msSet === "function") msSet([], true); select(null);
    for (const t of things.slice()) if (!t.env) t.remove();
    for (const c of cast.slice()) takeOffStage(c);
    // 3) yer turi, yer shakli (narsalar yangi yer ustiga qo'yilishi uchun avval)
    if (S.ground && typeof setGround === "function" && GROUNDS[S.ground]) setGround(S.ground);
    if (typeof TER !== "undefined"){ TER.prev = null; TER.cur = TER.maps[pl] = scnTerUnpack(S.ter); terMesh(); terPhys(false); terSave(); }
    // 4) narsa va modellar
    let miss = 0;
    for (const d of S.things){
      if (!KINDS[d.k]){ miss++; continue; }
      const t = new Thing(d.k, d.x, d.z, d.yaw); t.home = { x: d.x, z: d.z, y: d.y, yaw: d.yaw, q: d.q, lift: d.lift };
      if (d.s) t.mesh.scale.fromArray(d.s);
      t.reset(); if (d.s && d.s.some(v => Math.abs(v - 1) > 1e-3) && typeof tfFixBody === "function") tfFixBody(t);
    }
    // 5) personajlar
    for (const d of S.chars){ let c = chars[d.i]; if (!c || c.letter !== d.L) c = chars.find(x => x.letter === d.L); if (!c) continue;
      putOnStage(c, V3(d.x, 0, d.z)); c.home.x = d.x; c.home.z = d.z; c.home.yaw = d.yaw; c.reset(); }
    // 6) yo'l, ekin, traektoriya, tuzoq
    for (const C of scnCols()){ const want = S.cols && S.cols[C.k]; if (!want) continue;
      for (const x of C.list().filter(x => x.place === pl)) C.del(x);
      for (const x of want){ const y = JSON.parse(JSON.stringify(x)); y.place = pl; try { C.add(y); } catch (e){ console.warn("scene", C.k, e); } }
      C.done(); }
    // 7) ob-havo va kamera
    if (S.wx && WX[S.wx]){ baseWeather = S.wx; setWeather(S.wx, true); }
    if (S.cam){ if (typeof setView === "function" && viewMode !== "free") setView("free"); camera.position.fromArray(S.cam); controls.target.fromArray(S.tgt); controls.update(); }
    SCN.cur = S.id; $("scnName").value = S.name; renderChips(); renderThingList();
    setMsg("scnMsg", `📂 «${S.name}» ochildi.` + (miss ? ` ${miss} ta model topilmadi (o'chirilgan bo'lishi mumkin).` : ""), miss ? "err" : "ok");
  } catch (e){ console.error(e); setMsg("scnMsg", "Ochishda xato: " + e.message, "err"); }
  SCN.busy = false; scnUi();
}
function scnDel(id){ const i = SCN.list.findIndex(s => s.id === id); if (i < 0) return; const n = SCN.list[i].name; SCN.list.splice(i, 1); if (SCN.cur === id) SCN.cur = null; scnStore(); scnUi(); setMsg("scnMsg", `«${n}» o'chirildi.`, "ok"); }
function scnRename(id, name){ const S = SCN.list.find(s => s.id === id); name = (name || "").trim(); if (!S || !name) return; S.name = name; if (SCN.cur === id) $("scnName").value = name; scnStore(); scnUi(); }
function scnExport(){
  if (!SCN.list.length) return setMsg("scnMsg", "Hali saqlangan sahna yo'q.", "err");
  const blob = new Blob([JSON.stringify({ app: "chizma-sahna", v: 1, scenes: SCN.list })], { type: "application/json" }), a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = "chizma-sahnalar-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  setMsg("scnMsg", `⬇ ${SCN.list.length} ta sahna faylga yozildi.`, "ok");
}
function scnImport(file){
  const fr = new FileReader(); fr.onload = () => { try { const d = JSON.parse(fr.result), arr = Array.isArray(d) ? d : d.scenes; if (!Array.isArray(arr)) throw new Error("fayl formati noto'g'ri");
      let n = 0; for (const S of arr){ if (!S || !S.things || !S.name) continue; if (SCN.list.some(x => x.id === S.id)) S.id = "s" + Date.now().toString(36) + n; SCN.list.push(S); n++; }
      scnStore(); scnUi(); setMsg("scnMsg", `⬆ ${n} ta sahna qo'shildi.`, "ok"); } catch (e){ setMsg("scnMsg", "Faylni o'qib bo'lmadi: " + e.message, "err"); } };
  fr.readAsText(file);
}
// --- UI ---
(function scnBuild(){
  const sec = document.createElement("section"); sec.className = "block"; sec.id = "scnBox"; sec.setAttribute("aria-labelledby", "h-scn");
  sec.innerHTML = `<h2 id="h-scn">💾 Sahnalarim <small>Ctrl+S — saqlash · Ctrl+Shift+S — yangi nom bilan</small></h2>
    <div class="row" style="gap:6px;flex-wrap:wrap"><input id="scnName" type="text" placeholder="Sahna nomi, masalan: Tungi shahar" style="flex:1;min-width:150px" maxlength="60">
      <button class="primary" id="scnSaveBtn" title="Ctrl+S">💾 Saqlash</button><button class="small" id="scnNewBtn" title="Ctrl+Shift+S — boshqa nom bilan yangi sahna">＋ Yangi nom bilan</button></div>
    <details class="cfold" id="scnFold"><summary>📁 Saqlangan sahnalar <small id="scnCount"></small></summary><div id="scnList" class="scnlist"></div></details>
    <div class="row" style="gap:6px"><button class="small" id="scnExp" title="Hamma sahnalarni bitta faylga yuklab olish (zaxira yoki boshqa kompyuterga ko'chirish)">⬇ Faylga</button>
      <button class="small" id="scnImpBtn" title="Avval saqlangan fayldan sahnalarni qo'shish">⬆ Fayldan</button><input type="file" id="scnImp" accept=".json,application/json" hidden></div>
    <div class="msg" id="scnMsg">Sahna (shahar, binolar, modellar, personajlar, kamera) brauzeringizda saqlanadi. Boshqa kompyuterga o'tkazish uchun «⬇ Faylga».</div>`;
  // panelning eng tepasida (sarlavhadan keyin) — doim ko'rinib tursin
  const hdr = document.querySelector("aside > header"); if (hdr) hdr.after(sec); else document.querySelector("aside").prepend(sec);
  const st = document.createElement("style");
  st.textContent = `.scnlist{display:flex;flex-direction:column;gap:6px;max-height:340px;overflow-y:auto}
  .scncard{display:grid;grid-template-columns:96px 1fr;gap:8px;align-items:center;border:1.5px solid var(--line);border-radius:8px;padding:5px;background:var(--sheet)}
  .scncard.cur{border-color:var(--blue);background:var(--blue-soft)}
  .scncard.flash{animation:scnFlash 1.8s ease-out}@keyframes scnFlash{0%,35%{box-shadow:0 0 0 4px rgba(47,99,201,.55)}100%{box-shadow:0 0 0 0 rgba(47,99,201,0)}}
  #scnFold{margin:8px 0}#scnFold>summary{font-size:15px}
  .scncard img,.scncard .noimg{width:96px;height:54px;object-fit:cover;border-radius:5px;background:var(--paper);display:block}
  .scncard b{display:block;font-size:14px;line-height:1.2;word-break:break-word}.scncard small{color:var(--graphite);font-size:11px;display:block}
  .scncard .acts{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px}.scncard .acts button{padding:1px 7px;font-size:12px}`;
  document.head.appendChild(st);
  $("scnSaveBtn").onclick = () => scnSave(false); $("scnNewBtn").onclick = () => scnSave(true);
  $("scnName").addEventListener("keydown", e => { if (e.key === "Enter"){ e.preventDefault(); scnSave(false); } });
  $("scnExp").onclick = scnExport; $("scnImpBtn").onclick = () => $("scnImp").click(); $("scnImp").onchange = e => { const f = e.target.files[0]; if (f) scnImport(f); e.target.value = ""; };
})();
function scnUi(){
  const box = $("scnList"); if (!box) return; box.innerHTML = "";
  if ($("scnCount")) $("scnCount").textContent = SCN.list.length ? `(${SCN.list.length})` : "(bo'sh)";
  if ($("scnTopBtn")) $("scnTopBtn").textContent = `📁 Sahnalarim (${SCN.list.length})`;
  if (!SCN.list.length){ box.innerHTML = `<small style="color:var(--graphite)">Hali saqlangan sahna yo'q. Sahnani tuzing va Ctrl+S ni bosing.</small>`; return; }
  for (const S of SCN.list){
    const c = document.createElement("div"); c.className = "scncard" + (S.id === SCN.cur ? " cur" : "");
    const d = new Date(S.t), when = d.toLocaleDateString() + " " + d.toTimeString().slice(0, 5);
    c.innerHTML = `${S.thumb ? `<img alt="" src="${S.thumb}">` : `<div class="noimg"></div>`}<div><b></b><small></small><div class="acts"></div></div>`;
    c.querySelector("b").textContent = (S.id === SCN.cur ? "▶ " : "") + S.name;
    c.querySelector("small").textContent = `${scnPlaceName(S.place)} · ${S.things.length} ta model · ${S.chars.length} personaj · ${when}`;
    const acts = c.querySelector(".acts");
    acts.append(mkBtn("📂 Ochish", "small", () => scnOpen(S.id)));
    acts.append(mkBtn("⟳ Ustiga yozish", "small", () => { SCN.cur = S.id; $("scnName").value = S.name; scnSave(false); }));
    acts.append(mkBtn("✎", "small", () => { const b = c.querySelector("b"), inp = document.createElement("input"); inp.value = S.name; inp.maxLength = 60; inp.style.width = "100%";
      b.replaceWith(inp); inp.focus(); inp.select(); const ok = () => scnRename(S.id, inp.value); inp.onkeydown = e => { if (e.key === "Enter") ok(); if (e.key === "Escape") scnUi(); }; inp.onblur = ok; }));
    const del = mkBtn("🗑", "small", () => { if (del.dataset.sure){ scnDel(S.id); return; } del.dataset.sure = 1; del.textContent = "Rostdan o'chirilsinmi?"; setTimeout(() => { if (del.isConnected){ delete del.dataset.sure; del.textContent = "🗑"; } }, 3000); });
    acts.append(del);
    c.querySelector("img, .noimg").ondblclick = () => scnOpen(S.id);
    box.append(c);
  }
  if (SCN.flash){ const i = SCN.list.findIndex(s => s.id === SCN.flash), card = box.children[i]; SCN.flash = null; if (card){ card.classList.add("flash"); card.scrollIntoView({ block: "nearest" }); } }
}
// papkani ko'rsatish: panel yopiq bo'lsa ochiladi, papka ochiladi va ko'rinadigan joyga suriladi
function scnShow(){ if (typeof WS !== "undefined" && !WS.side){ WS.side = true; wsSave(); wsApply(); }
  const f = $("scnFold"); if (f) f.open = true; const b = $("scnBox"); if (b) b.scrollIntoView({ block: "start", behavior: "smooth" }); }
window.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyS"){ e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    if (e.repeat) return; scnSave(e.shiftKey); }
}, true);
scnLoadAll(); scnUi();

/* ================= ⛶ Keng ish maydoni: to'liq maydon, yig'iladigan va kengligi o'zgaradigan panel ================= */
const WS = { fill: false, side: true, sideW: 400 };
try { Object.assign(WS, JSON.parse(localStorage.getItem("chizma_ws_v1") || "{}")); } catch (e){}
// «To'liq maydon» endi sukut bo'yicha yoqilgan (bir marta yoqiladi; keyin foydalanuvchi tanlovi saqlanadi)
try { if (!localStorage.getItem("chizma_ws_fill_on")){ WS.fill = true; localStorage.setItem("chizma_ws_fill_on", "1"); localStorage.setItem("chizma_ws_v1", JSON.stringify(WS)); } } catch (e){ WS.fill = true; }
const wsSave = () => { try { localStorage.setItem("chizma_ws_v1", JSON.stringify(WS)); } catch (e){} };
(function wsBuild(){
  const st = document.createElement("style");
  st.textContent = `#app{grid-template-columns:1fr var(--sideW,400px)}#app.noside{grid-template-columns:1fr 0}#app.noside aside{display:none}
  #stage{padding:8px}#toolbar{padding:7px 12px;gap:8px}
  #wsSplit{position:fixed;top:0;bottom:0;width:8px;cursor:col-resize;z-index:30;background:transparent}#wsSplit:hover,#wsSplit.on{background:rgba(47,99,201,.25)}
  #app.noside #wsSplit{display:none}
  #wsGuide{position:absolute;pointer-events:none;border:2px dashed rgba(217,65,43,.75);box-shadow:0 0 0 9999px rgba(20,24,32,.18);z-index:3;display:none}
  #wsGuide span{position:absolute;top:2px;left:6px;font:600 11px system-ui,sans-serif;color:#fff;background:rgba(217,65,43,.85);padding:0 6px;border-radius:4px}
  @media (max-width: 960px){#app,#app.noside{grid-template-columns:1fr}#wsSplit{display:none}}`;
  document.head.appendChild(st);
  // tugmalar: format guruhiga "To'liq maydon", o'ng tomonga "Panel"
  const seg = $("asp169").parentElement, fb = document.createElement("button"); fb.id = "aspFill"; fb.title = "Ish paytida sahna butun bo'sh joyni egallaydi. Qizil chiziq — videoga tushadigan qism. Yozishda tanlangan format ishlatiladi.";
  fb.textContent = "⛶ To'liq maydon"; seg.appendChild(fb); fb.onclick = () => { WS.fill = !WS.fill; wsSave(); wsApply(); };
  const pb = document.createElement("button"); pb.id = "sideBtn"; pb.title = "O'ng panelni yashirish / ko'rsatish (Ctrl+B)"; $("fsBtn").before(pb);
  pb.onclick = () => { WS.side = !WS.side; wsSave(); wsApply(); };
  const sp = document.createElement("div"); sp.id = "wsSplit"; sp.title = "Tortib panel kengligini o'zgartiring"; $("app").appendChild(sp);
  let drag = null;
  sp.addEventListener("pointerdown", e => { drag = { x: e.clientX, w: WS.sideW }; sp.classList.add("on"); sp.setPointerCapture(e.pointerId); e.preventDefault(); });
  sp.addEventListener("pointermove", e => { if (!drag) return; WS.sideW = Math.max(280, Math.min(Math.round(window.innerWidth * 0.6), drag.w - (e.clientX - drag.x))); wsApply(true); });
  const up = () => { if (!drag) return; drag = null; sp.classList.remove("on"); wsSave(); }; sp.addEventListener("pointerup", up); sp.addEventListener("pointercancel", up);
  const g = document.createElement("div"); g.id = "wsGuide"; g.innerHTML = "<span></span>"; $("frame").appendChild(g);
  window.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyB" && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")){ e.preventDefault(); pb.click(); } }, true);
})();
function wsApply(quick){
  const app = $("app"); app.style.setProperty("--sideW", WS.sideW + "px"); app.classList.toggle("noside", !WS.side);
  $("sideBtn").textContent = WS.side ? "◨ Panelni yig'ish" : "◧ Panelni ochish"; $("sideBtn").setAttribute("aria-pressed", WS.side ? "false" : "true");
  $("aspFill").setAttribute("aria-pressed", WS.fill ? "true" : "false");
  const sp = $("wsSplit"); if (sp){ const a = document.querySelector("aside"); if (a && WS.side){ const r = a.getBoundingClientRect(); sp.style.left = (r.left - 4) + "px"; } }
  if (!quick) layout(); else requestAnimationFrame(() => { layout(); const a = document.querySelector("aside"); if (a && sp) sp.style.left = (a.getBoundingClientRect().left - 4) + "px"; });
}
// layout: "To'liq maydon" yoqilganda kadr butun bo'sh joyni oladi (yozish paytida emas); video kadri qizil chiziq bilan ko'rsatiladi
{ const base = layout; layout = function(){
    base();
    const g = $("wsGuide"), fill = WS.fill && !recording && !recSize && !$("stageWrap").classList.contains("big") && !document.fullscreenElement;
    if (!fill){ if (g) g.style.display = "none"; if (camera.zoom !== 1){ camera.zoom = 1; camera.updateProjectionMatrix(); } return; }
    const r = stage.getBoundingClientRect(), w = Math.max(100, Math.floor(r.width - 16)), h = Math.max(100, Math.floor(r.height - 16));
    frame.style.width = w + "px"; frame.style.height = h + "px"; renderer.setSize(w, h, false);
    // joy videodan torroq bo'lsa, kamera biroz uzoqlashadi — video kadri doim to'liq ko'rinadi
    camera.aspect = w / h; camera.zoom = Math.min(1, (w / h) / aspect); camera.updateProjectionMatrix();
    const gw = camera.zoom < 1 ? w : h * aspect, gh = camera.zoom < 1 ? w / aspect : h;
    if (g){ g.style.display = "block"; g.style.width = Math.round(gw) + "px"; g.style.height = Math.round(gh) + "px"; g.style.left = Math.round((w - gw) / 2) + "px"; g.style.top = Math.round((h - gh) / 2) + "px";
      g.querySelector("span").textContent = (aspect > 1 ? "16:9" : "9:16") + " video kadri"; }
  }; }
window.addEventListener("resize", () => wsApply(true));
{ const b = document.createElement("button"); b.id = "scnTopBtn"; b.title = "Saqlangan sahnalar papkasini ochish (Ctrl+S — saqlash)"; b.onclick = scnShow; $("sideBtn").before(b); scnUi(); }
{ const base = simStep; simStep = function(dt){ if (recording && camera.zoom !== 1){ camera.zoom = 1; camera.updateProjectionMatrix(); } base(dt); }; }
if (window.ResizeObserver) new ResizeObserver(() => layout()).observe(stage);   // eski kuzatuvchi asl layout'ni chaqiradi — keyin biznikisi
wsApply();
