/* ================= 🎥 Timeline'da kameralar: har bir kamera alohida qatorda =================
   «🎬 Kamera kesimlari» bitta qatori o'rniga har bir saqlangan kamera o'z qatoriga ega:
   rangli chiziq — o'sha kamera qaysi kadrdan qaysi kadrgacha ko'rsatiladi (videoga yoziladi).
   • 🎥 Kamera tugmasi (yoki kamera qatori nomini bosish): kamera, turi (qotgan / tepadan / yonidan / ko'zi bilan) va kimni
     kuzatishi, «kadrdan» va ixtiyoriy «kadrgacha» — keyin oldingi kameraga qaytadi. Kamera bo'lmasa — hozirgi ko'rinishdan yangisi yasaladi.
   • Chiziq boshini sudrab vaqtini surasiz, ikki marta bosib tahrirlaysiz, Delete — o'chirish.
   Ma'lumot o'zgarmagan: BL.cuts = [{f, c}] — kesim c-kamerani f-kadrdan keyingi kesimgacha ko'rsatadi. */
const CTL_COLS = ["#d96c4f", "#4fa3d9", "#6cc26a", "#e6a03c", "#b07cd8", "#d9c74f", "#4fd9c2", "#d94f9a"];
const ctlCol = i => CTL_COLS[i % CTL_COLS.length];
const ctlMode = k => ((CAM_MODES.find(m => m[0] === (k.mode || "fixed")) || [0, "Qotgan"])[1]);
const ctlName = i => { const k = cams[i]; if (!k) return "⚠ " + (i + 1) + "-kamera (o'chirilgan)";
  const w = k.mode && k.mode !== "fixed" && k.who ? " → " + k.who : ""; return "🎥 " + (i + 1) + "-kamera · " + ctlMode(k) + w; };

{ const base = tlRows; tlRows = function(){
    const R = base();
    const at = R.names.findIndex(n => n.sp && /Kamera kesimlari/.test(n.n));
    if (at < 0) return R;
    R.rows.splice(at, 1); R.names.splice(at, 1);
    const cuts = BL.cuts.slice().sort((a, b) => a.f - b.f), rows = [], names = [];
    const n = Math.max(cams.length, ...cuts.map(c => c.c + 1), 0);
    for (let i = 0; i < n; i++){
      const kf = [];
      cuts.forEach((c, j) => { if (c.c !== i) return;
        const end = j + 1 < cuts.length ? cuts[j + 1].f : Math.max(BL.end, c.f + 1);
        const grp = { style: { fillColor: ctlCol(i) + "55", strokeColor: ctlCol(i), height: "60%", marginTop: "20%" }, draggable: false };
        kf.push({ val: c.f, kind: "cut", ref: c, group: grp, style: { shape: "rhomb", width: 12, height: 12, fillColor: ctlCol(i), strokeColor: "#111", selectedFillColor: "#fff" } });
        kf.push({ val: end, kind: "camEnd", group: grp, draggable: false, selectable: false, style: { shape: "none", width: 1, height: 1 } }); });
      rows.push({ min: 0, keyframes: kf, groupsDraggable: false }); names.push({ n: ctlName(i), cam: { i } });
    }
    if (!n){ rows.push({ min: 0, keyframes: [] }); names.push({ n: "🎥 Kamera yo'q — 🎥 Kamera tugmasini bosing", cam: { i: -1 } }); }
    R.rows.splice(at, 0, ...rows); R.names.splice(at, 0, ...names);
    return R; }; }
{ const base = tlSig; tlSig = function(){ return base() + "|" + cams.map(k => (k.mode || "f") + (k.who || "")).join(",") + "|" + cams.length; }; }
{ const base = tlSync; tlSync = function(force){ base(force);
    const ol = $("tlOutline"); if (!ol || !TL.names) return; const rows = [...ol.querySelectorAll(".r")];
    TL.names.forEach((r, i) => { const d = rows[i]; if (!d || !r.cam || d.dataset.cam) return; d.dataset.cam = "1";
      if (r.cam.i >= 0){ d.style.borderLeft = "3px solid " + ctlCol(r.cam.i); }
      d.title = r.n + " — bosing: hozirgi kadrdan shu kamera"; d.onclick = () => ctlPop(null, null, r.cam.i); }); }; }
// renderCams o'zgarsa (yangi kamera, turi) — timeline qayta chizilsin
{ const base = renderCams; renderCams = function(){ const r = base.apply(this, arguments); if (typeof TL !== "undefined"){ TL.sig = ""; if (BL.on) try { blUi(true); } catch (e){} } return r; }; }

function ctlPop(cut, ev, i0){
  const isNew = !cut, f0 = blFrame();
  const ci = cut ? cut.c : (i0 != null && i0 >= 0 ? i0 : camSel >= 0 ? camSel : 0);
  const next = cut ? BL.cuts.filter(c => c.f > cut.f).sort((a, b) => a.f - b.f)[0] : null;
  const opts = cams.map((k, i) => `<option value="${i}"${i === ci ? " selected" : ""}>${i + 1}-kamera</option>`).join("") + `<option value="new"${cams.length ? "" : " selected"}>＋ Yangi: hozirgi ko'rinishdan</option>`;
  const p = tlPopAt(ev, `<b>🎥 Qaysi kamera qachon yozadi</b>
    <div class="row" style="align-items:center"><label>Kamera <select id="cK">${opts}</select></label><button id="cLook" title="Shu kamera orqali qarash">👁</button><button id="cHere" title="Kamerani hozirgi ko'rinish joyiga qo'yish">📍 Shu yerga</button></div>
    <div class="row" style="align-items:center"><label>Turi <select id="cM">${CAM_MODES.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></label>
      <label id="cWl">kimni <select id="cW">${chars.map(c => `<option value="${c.letter}">${c.isMonster ? c.d.tag + ": " + c.d.name : c.letter}</option>`).join("")}</select></label></div>
    <div class="row" style="align-items:center"><label>Kadrdan <input type="number" id="cF" min="0" value="${cut ? cut.f : f0}" style="width:62px"></label>
      <label title="Bo'sh qoldirsangiz — keyingi kesimgacha (yoki oxirigacha). Yozsangiz — shu kadrda oldingi kameraga qaytadi">gacha <input type="number" id="cF2" min="0" value="" placeholder="${next ? next.f : "oxiri"}" style="width:62px"></label></div>
    <div class="row"><button id="cOk" style="background:#4772b3;color:#fff">${isNew ? "＋ Qo'shish" : "✔ Saqlash"}</button>${isNew ? "" : '<button id="cDel">🗑</button>'}</div>
    <div id="cMsg" style="color:#9a9a9a;max-width:300px;margin-top:4px"></div>`);
  const sK = p.querySelector("#cK"), sM = p.querySelector("#cM"), sW = p.querySelector("#cW"), wl = p.querySelector("#cWl"), msg = p.querySelector("#cMsg");
  const load = () => { const k = cams[+sK.value]; sM.value = k ? (k.mode || "fixed") : "fixed"; if (k && k.who) sW.value = k.who; else if (cast[0]) sW.value = cast[0].letter;
    wl.hidden = sM.value === "fixed"; p.querySelector("#cLook").disabled = p.querySelector("#cHere").disabled = sK.value === "new";
    msg.textContent = sK.value === "new" ? "Yangi kamera hozir ko'rib turgan joyingizdan yasaladi." : (k ? "Qotgan — o'z joyida turadi; boshqalari tanlangan personajni kuzatib boradi." : ""); };
  sK.onchange = load; sM.onchange = () => { wl.hidden = sM.value === "fixed"; }; load();
  p.querySelector("#cLook").onclick = () => { if (sK.value !== "new") lookThrough(+sK.value); };
  p.querySelector("#cHere").onclick = () => { const k = cams[+sK.value]; if (!k) return; k.pos.copy(camera.position); k.tgt.copy(controls.target); k.fov = camera.fov; k._p = null; renderCams(); msg.textContent = "📍 Kamera hozirgi ko'rinish joyiga qo'yildi."; };
  p.querySelector("#cOk").onclick = () => {
    let i = sK.value === "new" ? -1 : +sK.value;
    if (i < 0){ addCam(camera.position, controls.target); i = cams.length - 1; }
    const k = cams[i]; k.mode = sM.value; k.who = k.mode === "fixed" ? (k.who || null) : sW.value; k._p = null;
    if (k.mode !== "fixed"){ const c = chars.find(x => x.letter === k.who); if (c && !c.onStage) putOnStage(c, freeSpot(null)); }
    const f = Math.max(0, Math.round(+p.querySelector("#cF").value || 0)), f2 = Math.round(+p.querySelector("#cF2").value || 0);
    if (cut){ cut.f = f; cut.c = i; } else { const ex = BL.cuts.find(c => c.f === f); if (ex) ex.c = i; else BL.cuts.push({ f, c: i }); }
    BL.cuts.sort((a, b) => a.f - b.f);
    let back = "";
    if (f2 > f){ const prev = BL.cuts.filter(c => c.f < f).pop(), ex = BL.cuts.find(c => c.f === f2);
      if (prev && prev.c !== i){ if (ex) ex.c = prev.c; else BL.cuts.push({ f: f2, c: prev.c }); back = `, ${f2}-kadrda ${prev.c + 1}-kameraga qaytadi`; }
      else if (!ex){ const other = cams.findIndex((x, j) => j !== i); if (other >= 0){ BL.cuts.push({ f: f2, c: other }); back = `, ${f2}-kadrdan ${other + 1}-kamera`; } }
      BL.cuts.sort((a, b) => a.f - b.f); }
    if (typeof dirExtendEnd === "function") dirExtendEnd(Math.max(f, f2) + 2);
    tlSave(); renderCams(); TL.sig = ""; blUi(true); p.hidden = true;
    blHint(`🎥 ${f}-kadrdan ${i + 1}-kamera (${ctlMode(k)}${k.mode !== "fixed" ? " → " + k.who : ""})${back}. ▶ bosing — kameralar o'zi almashadi; video ham shunday yoziladi.`); };
  const del = p.querySelector("#cDel"); if (del) del.onclick = () => { BL.cuts.splice(BL.cuts.indexOf(cut), 1); tlSave(); TL.sig = ""; blUi(true); p.hidden = true; };
}
// eski kesim oynasi va tugma — yangisiga
tlCutPop = function(c, ev){ ctlPop(c, ev); };
{ const b = $("tlCut"); if (b){ b.textContent = "🎥 Kamera"; b.title = "Hozirgi kadrdan qaysi kamera yozishi (kamera turi, kimni kuzatishi, qachongacha)"; b.onclick = e => ctlPop(null, e); } }
// yordam oynasida kamera bandi
{ const base = dirHelp; dirHelp = function(ev){ base(ev); const p = $("tlPop"), li = p && [...p.querySelectorAll("li")].find(x => /Kesim/.test(x.textContent));
    if (li) li.innerHTML = "<b>🎥 Kamera</b> — kadrni tanlab bosing: qaysi kamera, turi (qotgan, kuzatuvchi, ko'zi bilan), qachongacha. Har kamera o'z qatorida rangli chiziq bo'lib ko'rinadi."; }; }
