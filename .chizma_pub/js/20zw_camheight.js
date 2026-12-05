/* ================= 🎥↕ Kamera yo'li: har bir nuqtaning balandligini sichqoncha bilan sozlash =================
   Kamera yo'li endi havoda, kamera uchadigan balandlikda chiziladi; har nuqtadan yerga ingichka ustun tushadi.
   Nuqtani ushlab TEPAGA / PASTGA tortsangiz — o'sha joyda kamera ko'tariladi yoki pastlaydi
   («↕ Balandlik» rejimi yoki Shift bosib turib). Oddiy sudrash — nuqtani yer bo'ylab suradi.
   Nuqta balandligi p[3] da saqlanadi (boshlanish/oxir balandligiga qo'shiladigan metr); hisob — cpHAt (20t). */
const CH = { vert: false, drag: null };
const chIsCam = t => !!t && isCamWho(t.who);
function chSOf(t, i){ const P = t.pts; let L = 0, Li = 0;
  for (let k = 1; k < P.length; k++){ L += Math.hypot(P[k][0] - P[k - 1][0], P[k][2] - P[k - 1][2]); if (k === i) Li = L; }
  return L > 0 ? Li / L : 0; }
const chH = (t, i) => cpHAt(t, chSOf(t, i));
const chBase = (t, i) => { const s = chSOf(t, i); return +t.camH + (+t.camH2 - +t.camH) * s; };

// chiziq: havoda, haqiqiy balandlikda + yerga ustunlar
{ const base = trBuild; trBuild = function(t){ base(t);
    if (!t.line || !chIsCam(t)) return; cpSet(t);
    const g = t.line; g.position.y = 0;
    const cv = rdCurve(t); if (!cv) return;
    const S = cv.getSpacedPoints(60), sNear = p => { let b = 0, bd = Infinity; S.forEach((q, i) => { const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2; if (d < bd){ bd = d; b = i; } }); return b / (S.length - 1); };
    for (const o of g.children){
      if (o.isLine){ const a = o.geometry.attributes.position, n = a.count; for (let i = 0; i < n; i++) a.setY(i, a.getY(i) + cpHAt(t, n > 1 ? i / (n - 1) : 0)); a.needsUpdate = true; o.computeLineDistances(); }
      else if (o.isMesh) o.position.y += cpHAt(t, sNear(o.position)); }
    const pos = []; t.pts.forEach((p, i) => { pos.push(p[0], p[1], p[2], p[0], p[1] + chH(t, i), p[2]); });
    const st = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)),
      new THREE.LineBasicMaterial({ color: 0xd96c4f, transparent: true, opacity: 0.55, depthTest: false }));
    st.renderOrder = 996; g.add(st); }; }
// tutqichlar ham havoda — kamera turadigan joyda
{ const base = trHandles; trHandles = function(){ base(); const t = TR.cur; if (!chIsCam(t)) return;
    for (const m of TR.handles.children){ const i = m.userData.tri, p = t.pts[i]; if (p) m.position.y = p[1] + chH(t, i); } }; }

// sudrash (20d dan oldin ushlaymiz — window capture)
window.addEventListener("pointerdown", e => {
  const t = TR.cur; if (!TR.edit || !chIsCam(t) || recording || opMode || e.button !== 0 || e.altKey || e.target !== canvas) return;
  setNdc(e); const hh = ray.intersectObjects(TR.handles.children, false)[0]; if (!hh) return;
  e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
  const i = hh.object.userData.tri, p = t.pts[i]; TR.sel = i;
  CH.drag = { id: e.pointerId, i, v: CH.vert || e.shiftKey, y0: e.clientY, off0: +p[3] || 0, py: p[1] + chH(t, i),
    k: Math.max(0.01, camera.position.distanceTo(V3(p[0], p[1] + chH(t, i), p[2])) * 0.0035) };
  try { canvas.setPointerCapture(e.pointerId); } catch (er){}
  trHandles(); chShow(); }, true);
window.addEventListener("pointermove", e => {
  const D = CH.drag, t = TR.cur; if (!D || !t || !t.pts[D.i]) return;
  e.stopImmediatePropagation(); e.preventDefault();
  const p = t.pts[D.i];
  if (D.v){ const min = 0.3 - chBase(t, D.i); p[3] = +Math.max(min, Math.min(60, D.off0 + (D.y0 - e.clientY) * D.k)).toFixed(2); }
  else { setNdc(e); const hit = ray.ray.intersectPlane(new THREE.Plane(V3(0, 1, 0), -D.py), V3()); if (!hit) return; p[0] = +hit.x.toFixed(2); p[2] = +hit.z.toFixed(2); }
  trBuild(t); trHandles(); chShow(); }, true);
const chUp = e => { if (!CH.drag) return; e.stopImmediatePropagation(); CH.drag = null; trSave(); trList(); chShow();
  controls.enabled = false; setTimeout(() => { if (TR.edit) controls.enabled = viewMode === "free" && !opMode; }, 0); };
window.addEventListener("pointerup", chUp, true); window.addEventListener("pointercancel", chUp, true);
// Shift bosilganda rejim belgisi
window.addEventListener("keydown", e => { if (e.key === "Shift" && TR.edit && chIsCam(TR.cur)) chShow(true); });
window.addEventListener("keyup", e => { if (e.key === "Shift") chShow(); });

// panel: 🎥 Kamera yo'li sozlamalari ichida
function chShow(shift){
  const b = $("chVert"); if (!b) return; const t = TR.cur, on = TR.edit && chIsCam(t);
  b.setAttribute("aria-pressed", String(CH.vert || !!shift));
  const i = on ? TR.sel : -1, inp = $("chPtH"), lab = $("chPtLab");
  inp.disabled = !(i >= 0 && t.pts[i]); $("chClr").disabled = !on || !t.pts.some(p => p[3]);
  if (i >= 0 && t.pts[i]){ lab.textContent = (i + 1) + "-nuqta balandligi"; if (document.activeElement !== inp) inp.value = chH(t, i).toFixed(1); }
  else { lab.textContent = on ? "Nuqtani bosib tanlang" : "Yo'lni ✏ tahrirlashda ishlaydi"; inp.value = ""; }
}
(function chUi(){
  const cp = $("cpBox"); if (!cp) return;
  const st = document.createElement("style");
  st.textContent = `#chBox{border-top:1px solid var(--line);margin-top:4px;padding-top:6px;display:flex;flex-direction:column;gap:5px}
#chBox .r{display:flex;align-items:center;gap:6px;flex-wrap:wrap}#chBox input[type=number]{width:70px}#chBox small{color:var(--graphite)}`;
  document.head.appendChild(st);
  const box = document.createElement("div"); box.id = "chBox";
  box.innerHTML = `<b style="font-size:13px">↕ Nuqtalar balandligi</b>
    <div class="r"><button type="button" id="chVert" title="Yoqilganda nuqtani ushlab tepaga/pastga torting — kamera o'sha joyda ko'tariladi yoki pastlaydi. Shift bosib turib ham shunday bo'ladi">↕ Balandlik rejimi</button>
      <button type="button" id="chClr" title="Hamma nuqtalarni boshlanish/oxir balandligiga qaytarish">↺ Tekislash</button></div>
    <div class="r"><span id="chPtLab"></span><input type="number" id="chPtH" step="0.1" min="0.3" max="80"> m</div>
    <small>Nuqtani oddiy sudrash — yer bo'ylab suradi. «↕ Balandlik rejimi» yoki <b>Shift</b> bilan sudrash — tepaga/pastga. Har nuqtadan yerga tushgan ustun balandlikni ko'rsatadi.</small>`;
  cp.appendChild(box);
  $("chVert").onclick = () => { CH.vert = !CH.vert; chShow();
    setMsg("trMsg", CH.vert ? "↕ Balandlik rejimi: kamera yo'lidagi nuqtani ushlab tepaga yoki pastga torting." : "Nuqtalar yana yer bo'ylab suriladi (Shift bilan — balandlik).", ""); };
  $("chClr").onclick = () => { const t = TR.cur; if (!chIsCam(t)) return; t.pts.forEach(p => { if (p.length > 3) p.length = 3; }); trBuild(t); trHandles(); trSave(); chShow(); };
  $("chPtH").onchange = e => { const t = TR.cur, i = TR.sel; if (!chIsCam(t) || !t.pts[i]) return;
    const want = Math.max(0.3, Math.min(80, +e.target.value || 0)); t.pts[i][3] = +(want - chBase(t, i)).toFixed(2); trBuild(t); trHandles(); trSave(); chShow(); };
  { const b = trSyncUi; trSyncUi = function(){ b(); chShow(); }; }
  // boshlanish/oxir balandligi slayderlari o'zgarsa — chiziq va tutqichlar ham ko'tariladi
  ["cpH", "cpH2"].forEach(id => { const el = $(id); if (el) el.addEventListener("input", () => { if (chIsCam(TR.cur)){ trHandles(); chShow(); } }); });
  setInterval(() => { if (TR.edit && chIsCam(TR.cur) && !CH.drag) chShow(); }, 600);
  chShow();
})();
// mavjud yo'llarni yangi ko'rinishda qayta chizamiz
for (const t of TR.list) if (chIsCam(t)) try { trBuild(t); } catch (e){}
