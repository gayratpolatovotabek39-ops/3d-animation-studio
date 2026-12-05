/* ================= 🖌 Daraxt yasash: mo'yqalam bilan ekish =================
   «🌳 Daraxt yasash» bo'limidagi sozlamalar (shakl, urug', bo'y, barg rangi…) bilan yer ustiga mo'yqalam yurgizib daraxt ekiladi.
   • 🌱 Ekish — sichqonchani bosib turib yurgizasiz: aylana ichida, «Oraliq»dan yaqin bo'lmagan joylarga daraxt o'sadi.
   • 🧽 O'chirish — aylana ichidagi yasalgan (🌳) daraxtlarni olib tashlaydi.
   • «Har xil shakl» — 4 xil urug' aralashadi; «Bo'yi har xil» — ±20%. Har bir chiziq Ctrl+Z bilan qaytariladi.
   Ekilgan daraxtlar oddiy narsa (Thing): «💾 Sahnalarim»da saqlanadi, shamol/yiqilish fizikasi ishlaydi. */
const EZB = { on: false, mode: "plant", r: 4, gap: 3, rate: 6, vary: true, size: true, down: false, hit: null, ring: null, kinds: [], acc: 0, n: 0, MAX: 600 };
try { const s = JSON.parse(localStorage.getItem("chizma_ezbrush_v1") || "null"); if (s) Object.assign(EZB, { r: +s.r || 4, gap: +s.gap || 3, rate: +s.rate || 6, vary: s.vary !== false, size: s.size !== false }); } catch (e){}
function ezbSave(){ try { localStorage.setItem("chizma_ezbrush_v1", JSON.stringify({ r: EZB.r, gap: EZB.gap, rate: EZB.rate, vary: EZB.vary, size: EZB.size })); } catch (e){} }

// panel sozlamalaridan daraxt turlari (bir xil sozlama bo'lsa — ro'yxatdagi eskisi ishlatiladi)
function ezbKinds(){
  const pre = $("ezPre").value, seed = +$("ezSeed").value | 0, h = +$("ezH").value, dens = +$("ezDen").value;
  const tint0 = $("ezTint").value.toLowerCase(), bark0 = $("ezBark").value.toLowerCase();
  const tint = tint0 === "#ffffff" ? null : tint0, bark = bark0 === "#ffffff" ? null : bark0;
  const base = $("ezName").value.trim() || (EZ_PRESETS.find(p => p[0] === pre) || [0, "Daraxt"])[1];
  const out = [];
  for (let i = 0; i < (EZB.vary ? 4 : 1); i++){
    const sd = seed + i * 7;
    let d = EZ.list.find(x => x.preset === pre && (x.seed | 0) === sd && x.h === h && (x.tint || null) === tint && (x.bark || null) === bark && (x.dens == null ? 1 : x.dens) === dens);
    if (!d){ d = { preset: pre, seed: sd, h, tint, bark, dens, name: base + " #" + sd, key: "ez_" + Date.now().toString(36) + i }; EZ.list.push(d); }
    ezRegister(d); out.push(d.key);
  }
  ezSaveList(); ezListUi(); return out;
}
// aylana
function ezbRing(){
  if (!EZB.ring){ const pts = []; for (let i = 0; i <= 64; i++) pts.push(V3(0, 0, 0));
    EZB.ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x4fd46a, depthTest: false }));
    EZB.ring.renderOrder = 999; EZB.ring.userData.noPick = true; EZB.ring.frustumCulled = false; EZB.ring.visible = false; scene.add(EZB.ring); }
  return EZB.ring;
}
function ezbGy(x, z, fb){ try { if (typeof terH === "function" && TER.cur){ const y = terH(x, z); if (isFinite(y)) return y; } } catch (e){} return fb || 0; }
function ezbRingAt(p){
  const r = ezbRing(); if (!p || !EZB.on){ r.visible = false; return; }
  r.visible = !recording; r.material.color.setHex(EZB.mode === "erase" ? 0xff5a4a : 0x4fd46a);
  const pa = r.geometry.attributes.position;
  for (let i = 0; i <= 64; i++){ const a = i / 64 * Math.PI * 2, x = p.x + Math.cos(a) * EZB.r, z = p.z + Math.sin(a) * EZB.r; pa.setXYZ(i, x, ezbGy(x, z, p.y) + 0.06, z); }
  pa.needsUpdate = true;
}
function ezbHit(e){ setNdc(e); const vis = EZB.ring ? EZB.ring.visible : false; if (EZB.ring) EZB.ring.visible = false; const q = rdGroundHit(); if (EZB.ring) EZB.ring.visible = vis; return q; }
const ezbIsTree = t => t.k && (t.k.ez || t.k.tree);
// bir qadam: aylana ichida tasodifiy joy, boshqa daraxtlardan «Oraliq»cha uzoq bo'lsa — ekiladi
function ezbPlant(p, tries){
  let placed = 0;
  const trees = things.filter(ezbIsTree);
  for (let k = 0; k < tries; k++){
    if (EZB.n >= EZB.MAX){ setMsg("ezMsg", `Bitta chiziqda ${EZB.MAX} tadan ko'p daraxt ekilmaydi (kompyuter og'irlashmasin).`, "err"); return placed; }
    const a = Math.random() * Math.PI * 2, rr = EZB.r * Math.sqrt(Math.random()), x = p.x + Math.cos(a) * rr, z = p.z + Math.sin(a) * rr;
    if (trees.some(t => Math.hypot(t.pos.x - x, t.pos.z - z) < EZB.gap)) continue;
    if (chars.some(c => c.onStage && Math.hypot(c.pos.x - x, c.pos.z - z) < 1.2)) continue;
    const key = EZB.kinds[Math.floor(Math.random() * EZB.kinds.length)];
    const th = new Thing(key, x, z, Math.random() * Math.PI * 2);
    if (EZB.size){ const s = 0.8 + Math.random() * 0.4; th.mesh.scale.multiplyScalar(s); }
    trees.push(th); placed++; EZB.n++;
  }
  return placed;
}
function ezbErase(p){
  let n = 0;
  for (const t of things.slice()) if (t.k && t.k.ez && Math.hypot(t.pos.x - p.x, t.pos.z - p.z) <= EZB.r){ if (selected === t) select(null); t.remove(); n++; }
  EZB.n += n; return n;
}
{ const base = simStep; simStep = function(dt){ base(dt);
  if (!EZB.on || !EZB.down || !EZB.hit) return;
  if (EZB.mode === "erase"){ ezbErase(EZB.hit); return; }
  // tezlik: soniyasiga «Zichlik» × (aylana yuzasi / 12 m²) urinish
  EZB.acc += dt * EZB.rate * Math.max(1, (Math.PI * EZB.r * EZB.r) / 12);
  const k = Math.min(12, Math.floor(EZB.acc)); EZB.acc -= k;
  if (k > 0) ezbPlant(EZB.hit, k);
}; }

/* ---- panel ---- */
(function ezbPanel(){
  const msg = $("ezMsg"); if (!msg) return;
  const box = document.createElement("div"); box.id = "ezbBox"; box.style.cssText = "margin-top:6px;border-top:1px dashed var(--line,#ccc);padding-top:6px";
  box.innerHTML = `<div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
      <button id="ezbOn" title="Yuqoridagi sozlamalardagi daraxtni yer ustiga mo'yqalam bilan eking">🖌 Mo'yqalam bilan ekish</button>
      <small style="opacity:.75">daraxt qayerda o'sishini yerga chizib belgilang</small></div>
    <div id="ezbTools" hidden style="margin-top:4px">
      <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
        <span class="seg" id="ezbMode" role="group" aria-label="Mo'yqalam turi"><button class="small" data-m="plant">🌱 Ekish</button><button class="small" data-m="erase">🧽 O'chirish</button></span>
        <label title="Mo'yqalam aylanasining radiusi">Kattaligi <input type="range" id="ezbR" min="1" max="15" step="0.5" style="width:80px"> <b id="ezbRv"></b></label>
        <label title="Ikki daraxt orasidagi eng kam masofa">Oraliq <input type="range" id="ezbGap" min="0.8" max="12" step="0.2" style="width:80px"> <b id="ezbGv"></b></label>
        <label title="Qanchalik tez o'sadi">Zichlik <input type="range" id="ezbRate" min="1" max="20" step="1" style="width:70px"> <b id="ezbRtv"></b></label></div>
      <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center;margin-top:4px">
        <label><input type="checkbox" id="ezbVary"> Har xil shakl (4 urug')</label>
        <label><input type="checkbox" id="ezbSize"> Bo'yi har xil (±20%)</label>
        <button class="small" id="ezbClear" title="Sahnadagi barcha yasalgan (🌳) daraxtlarni olib tashlash">🗑 Hammasini o'chirish</button></div></div>`;
  msg.before(box);
  const ui = () => {
    $("ezbOn").textContent = EZB.on ? "✔ Tugatish" : "🖌 Mo'yqalam bilan ekish"; $("ezbOn").classList.toggle("on", EZB.on); $("ezbOn").classList.toggle("primary", EZB.on);
    $("ezbTools").hidden = !EZB.on;
    $("ezbMode").querySelectorAll("button").forEach(b => { const on = b.dataset.m === EZB.mode; b.setAttribute("aria-pressed", on ? "true" : "false"); b.classList.toggle("on", on); });
    $("ezbR").value = EZB.r; $("ezbRv").textContent = (+EZB.r).toFixed(1) + " m";
    $("ezbGap").value = EZB.gap; $("ezbGv").textContent = (+EZB.gap).toFixed(1) + " m";
    $("ezbRate").value = EZB.rate; $("ezbRtv").textContent = EZB.rate;
    $("ezbVary").checked = EZB.vary; $("ezbSize").checked = EZB.size;
  };
  EZB.ui = ui;
  $("ezbOn").onclick = async () => {
    if (!EZB.on){
      if (typeof TER !== "undefined" && TER.on) $("terOn").click();
      if (typeof RD !== "undefined" && RD.edit) rdStop(); if (typeof PL !== "undefined" && PL.edit) plStop(); if (typeof TR !== "undefined" && TR.edit) trStop();
      if (typeof KN !== "undefined" && KN.mode === "build") knStopBuild();
      if (typeof setView === "function" && viewMode !== "free") setView("free");
      setMsg("ezMsg", "Daraxt kutubxonasi yuklanmoqda…", ""); $("ezbOn").disabled = true;
      try { await ezLoad(); } catch (e){ $("ezbOn").disabled = false; setMsg("ezMsg", "Daraxt kutubxonasini yuklab bo'lmadi: " + (e.message || e), "err"); return; }
      $("ezbOn").disabled = false; EZB.on = true; select(null);
      setMsg("ezMsg", "🖌 Sichqoncha chap tugmasini bosib turib yer ustida yuring — aylana ichida daraxt o'sadi. Alt + chap tugma — kamerani aylantirish. Ctrl+Z — oxirgi chiziqni qaytarish.", "ok");
    } else { EZB.on = false; EZB.down = false; ezbRingAt(null); setMsg("ezMsg", "Tayyor. Sahnada " + things.filter(t => t.k && t.k.ez).length + " ta yasalgan daraxt bor.", "ok"); }
    ui();
  };
  $("ezbMode").onclick = e => { const b = e.target.closest("button"); if (!b) return; EZB.mode = b.dataset.m; ui(); ezbRingAt(EZB.last); };
  $("ezbR").oninput = () => { EZB.r = +$("ezbR").value; ui(); ezbRingAt(EZB.last); ezbSave(); };
  $("ezbGap").oninput = () => { EZB.gap = +$("ezbGap").value; ui(); ezbSave(); };
  $("ezbRate").oninput = () => { EZB.rate = +$("ezbRate").value; ui(); ezbSave(); };
  $("ezbVary").onchange = () => { EZB.vary = $("ezbVary").checked; ezbSave(); };
  $("ezbSize").onchange = () => { EZB.size = $("ezbSize").checked; ezbSave(); };
  $("ezbClear").onclick = () => { const l = things.filter(t => t.k && t.k.ez); if (!l.length){ setMsg("ezMsg", "Sahnada yasalgan daraxt yo'q.", ""); return; }
    if (typeof undoMark === "function") undoMark(); select(null); l.forEach(t => t.remove()); if (typeof undoMark === "function") undoMark();
    setMsg("ezMsg", l.length + " ta daraxt o'chirildi (Ctrl+Z — qaytarish).", "ok"); };
  ui();
})();

canvas.addEventListener("pointerdown", e => {
  if (!EZB.on || e.button !== 0 || e.altKey || recording || opMode || (typeof QSEL !== "undefined" && QSEL.down)) return;
  const p = ezbHit(e); if (!p) return;
  e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
  if (EZB.mode === "plant"){ EZB.kinds = ezbKinds(); if (!EZB.kinds.length) return; }
  EZB.down = true; EZB.hit = p; EZB.last = p; EZB.n = 0; EZB.acc = 1;   // bosilgan zahoti bitta daraxt
  if (EZB.mode === "plant") ezbPlant(p, 2);
  canvas.setPointerCapture(e.pointerId);
}, true);
canvas.addEventListener("pointermove", e => { if (!EZB.on) return; const p = ezbHit(e); if (p){ EZB.last = p; if (EZB.down) EZB.hit = p; } ezbRingAt(p); }, true);
const ezbUp = () => { if (!EZB.down) return; EZB.down = false; EZB.hit = null;
  if (EZB.n) setMsg("ezMsg", EZB.mode === "erase" ? `🧽 ${EZB.n} ta daraxt o'chirildi.` : `🌱 ${EZB.n} ta daraxt ekildi. Yana chizing yoki «✔ Tugatish».`, "ok");
  if (typeof WIND !== "undefined") WIND.scanT = 0;
  setTimeout(() => { controls.enabled = viewMode === "free" && !opMode; }, 0); };
canvas.addEventListener("pointerup", ezbUp, true); canvas.addEventListener("pointercancel", ezbUp, true);
window.addEventListener("keydown", e => { if (EZB.on && e.key === "Escape" && !typing()){ $("ezbOn").click(); } });
