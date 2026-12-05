/* ================= 🧹 Soddalashtirish + 📍 Joylash paneli (Timeline o'rnida) =================
   Olib tashlandi (ko'rinmaydi): 🔧 Konstruktor, 🎬 Harakatni yozish (bo'lim va tepadagi ⏺ tugma), Ssenariy bo'limi,
   🎞 Timeline va uning tugmasi; 🧭 Traektoriya bo'limida faqat chizish qoladi (➕ Yangi traektoriya, Kim, ro'yxat).
   Kod o'chirilmadi — boshqa qismlar unga tayanadi, faqat ekrandan olindi.
   📍 Joylash paneli (sahna ostida):
   • 👤 Personajlar — tugmani bosing, keyin sahnada joyni bosing: personaj o'sha yerga qo'yiladi (sahnada bo'lsa — ko'chadi).
     Yonidagi ✕ — sahnadan olish.
   • 🧭 Traektoriya — «Kim» (personaj yoki 🎥 kamera) → ✏ Chizish: yerga ketma-ket nuqta qo'yasiz, tugatish — yana ✏ (yoki Enter).
     🎥 Kamera yo'li — kamera bo'lmasa hozirgi ko'rinishdan yasaladi va uning yo'li chiziladi. ▶ Ko'rish — hammasi birga yuradi/uchadi. */
const SIMP = { arm: null };
(function simpHide(){
  const st = document.createElement("style");
  st.textContent = `#blTime,#blSide,#blBtn,#mrBar,#cpBox,#cpxBox,#cprBox,#taBox{display:none!important}
#stageWrap.bl #blTime,#stageWrap.bl #blSide{display:none!important}
#jlBox{display:flex;flex-direction:column;gap:5px;padding:6px 10px;background:#1f2420;color:#e6e6e6;border-top:1px solid #111;font:12.5px system-ui,sans-serif}
#jlBox .r{display:flex;align-items:center;gap:6px;flex-wrap:wrap}#jlBox b{color:#9fe08f;min-width:108px}
#jlBox button,#jlBox select{background:#3d3d3d;color:#e6e6e6;border:1px solid #111;border-radius:5px;padding:3px 9px;font:12.5px system-ui,sans-serif;cursor:pointer}
#jlBox button:hover{background:#525252}#jlBox button.on{background:#b8860b;color:#fff}#jlBox button.go{background:#4f8a3c;color:#fff}
#jlBox .ch{display:inline-flex;border-radius:5px;overflow:hidden}#jlBox .ch button{border-radius:0}#jlBox .ch.st button:first-child{background:#2f5a8a}
#jlBox .tr{display:inline-flex;align-items:center;gap:3px;background:#2b2b2b;border-radius:5px;padding:1px 2px 1px 7px}
#jlMsg{color:#a9a9a9}#jlChars{max-height:58px;overflow:auto;flex:1}#jlBox [hidden]{display:none!important}`;
  document.head.appendChild(st);
  const sec = id => { const h = $(id); return h && h.closest("section"); };
  ["h-kn", "h-rp", "h-script"].forEach(id => { const s = sec(id); if (s){ s.hidden = true; s.style.setProperty("display", "none", "important"); } });
  // traektoriya: faqat chizish
  const trimTraj = () => { const s = sec("h-traj"); if (!s) return;
    for (const el of s.children){ if (el.tagName === "H2" || el.id === "trList" || el.id === "trMsg") continue;
      if (el.classList.contains("row") && el.contains($("trNew"))){ for (const x of el.children){ const keep = x === $("trNew") || x.contains($("trWho")); x.hidden = !keep; if (!keep) x.style.setProperty("display", "none", "important"); } continue; }
      el.hidden = true; el.style.setProperty("display", "none", "important"); } };
  trimTraj(); setInterval(trimTraj, 1500);
  setMsg("trMsg", "Kimni tanlang, «➕ Yangi traektoriya»ni bosing va yerga ketma-ket nuqta qo'ying. Tugatish — yana shu tugma.", "");
  if (BL.on) blToggle(false);
})();

/* ---- 📍 Joylash paneli ---- */
(function simpPanel(){
  const box = document.createElement("div"); box.id = "jlBox";
  box.innerHTML = `<div class="r"><b>👤 Personajlar</b><span id="jlChars" class="r"></span></div>
    <div class="r"><b>🧭 Traektoriya</b><label>Kim <select id="jlWho"></select></label>
      <button id="jlDraw" class="go">✏ Chizish</button><button id="jlCam">🎥 Kamera yo'li</button><button id="jlPlay">▶ Ko'rish</button>
      <span id="jlTrs" class="r"></span></div>
    <div id="jlMsg">Personaj tugmasini bosing → sahnada joyni bosing. Yo'l uchun: Kim → ✏ Chizish → yerga nuqtalar → yana ✏.</div>`;
  const anchor = $("blTime"); (anchor ? anchor.after(box) : $("stageWrap").appendChild(box));
  const msg = t => { $("jlMsg").textContent = t; };
  const nm = c => c.isMonster ? (c.d.tag || "👹") + " " + c.d.name : c.letter;

  function chars_(){
    const el = $("jlChars"), list = chars.filter(c => !c.isSprProxy), sig = list.map(c => c.letter + (c.onStage ? 1 : 0)).join() + "|" + SIMP.arm;
    if (el.dataset.sig === sig) return; el.dataset.sig = sig; el.innerHTML = "";
    for (const c of list){ const w = document.createElement("span"); w.className = "ch" + (c.onStage ? " st" : "");
      const b = document.createElement("button"); b.textContent = nm(c); b.title = c.onStage ? "Bosing, keyin sahnada yangi joyni bosing — ko'chadi" : "Bosing, keyin sahnada joyni bosing — o'sha yerga qo'yiladi";
      if (SIMP.arm === c.letter) b.className = "on";
      b.onclick = () => { SIMP.arm = SIMP.arm === c.letter ? null : c.letter; canvas.style.cursor = SIMP.arm ? "copy" : ""; msg(SIMP.arm ? `📍 ${nm(c)}: sahnada joyni bosing (Esc — bekor).` : "Bekor qilindi."); chars_(); };
      w.appendChild(b);
      if (c.onStage){ const x = document.createElement("button"); x.textContent = "✕"; x.title = "Sahnadan olish"; x.onclick = () => { takeOffStage(c); renderChips && renderChips(); chars_(); whoFill(); }; w.appendChild(x); }
      el.appendChild(w); }
  }
  function whoFill(){
    const s = $("jlWho"), v = s.value;
    s.innerHTML = chars.filter(c => c.onStage && !c.isSprProxy).map(c => `<option value="${c.letter}">👤 ${nm(c)}</option>`).join("") +
      cams.map((k, i) => `<option value="CAM:${i + 1}">🎥 Kamera ${i + 1}</option>`).join("");
    if (v && [...s.options].some(o => o.value === v)) s.value = v;
  }
  function trs_(){
    const el = $("jlTrs"), L = TR.list.filter(t => t.place === rdPlace() && t.pts && t.pts.length), sig = L.map(t => t.id + t.who + t.pts.length).join() + (TR.edit ? "e" : "");
    $("jlDraw").textContent = TR.edit ? "✔ Tugatish" : "✏ Chizish"; $("jlDraw").classList.toggle("on", !!TR.edit);
    if (el.dataset.sig === sig) return; el.dataset.sig = sig; el.innerHTML = "";
    for (const t of L){ const s = document.createElement("span"); s.className = "tr";
      s.textContent = (isCamWho(t.who) ? "🎥 " : "🧭 ") + t.id + " · " + trWhoName(t.who) + " ";
      const x = document.createElement("button"); x.textContent = "🗑"; x.title = "O'chirish"; x.onclick = () => { trRemove(t); trSave(); trList(); trs_(); };
      s.appendChild(x); el.appendChild(s); }
  }
  function draw(who){
    if (TR.edit){ trStop(); msg("✔ Traektoriya saqlandi. ▶ Ko'rish — hammasi birga."); trs_(); return; }
    if (!who){ msg("Avval personajni sahnaga qo'ying yoki 🎥 Kamera yo'li bosing."); return; }
    whoFill(); const tw = $("trWho"); if (typeof trWhoRefresh === "function") trWhoRefresh();
    if (![...tw.options].some(o => o.value === who)){ const o = document.createElement("option"); o.value = who; o.textContent = who; tw.appendChild(o); }
    tw.value = who; $("trNew").click();
    msg(`✏ ${trWhoName(who)} yo'li: yerga ketma-ket nuqta qo'ying. Tugatish — «✔ Tugatish» yoki Enter.`); trs_();
  }
  $("jlWho").addEventListener("focus", whoFill); $("jlWho").addEventListener("pointerdown", whoFill);
  $("jlDraw").onclick = () => draw($("jlWho").value);
  $("jlCam").onclick = () => { if (TR.edit){ draw(); return; }
    if (!cams.length) addCam(camera.position, controls.target);
    const i = camSel >= 0 && cams[camSel] ? camSel : cams.length - 1; whoFill(); $("jlWho").value = "CAM:" + (i + 1); draw("CAM:" + (i + 1)); };
  $("jlPlay").onclick = () => { if (TR.edit) trStop(); trPlayAll(); msg($("trMsg").textContent); };

  // sahnaga bosib joylash
  window.addEventListener("pointerdown", e => {
    if (!SIMP.arm || e.target !== canvas || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
    const c = chars.find(x => x.letter === SIMP.arm && !x.isSprProxy); SIMP.arm = null; canvas.style.cursor = ""; if (!c){ chars_(); return; }
    setNdc(e); const p = rdGroundHit() || V3(controls.target.x, 0, controls.target.z);
    if (!c.onStage) putOnStage(c, V3(p.x, 0, p.z));
    else { c.home.x = p.x; c.home.z = p.z; c.reset(); }
    select(c); renderChips && renderChips(); chars_(); whoFill(); msg(`📍 ${nm(c)} joylandi. Yana personaj tanlang yoki uning yo'lini chizing.`);
    $("jlWho").value = c.letter;
  }, true);
  window.addEventListener("keydown", e => {
    if (e.key === "Escape" && SIMP.arm){ SIMP.arm = null; canvas.style.cursor = ""; chars_(); msg("Bekor qilindi."); }
    if (e.key === "Enter" && TR.edit && !typing()){ e.preventDefault(); draw(); }
  }, true);
  chars_(); whoFill(); trs_(); setInterval(() => { chars_(); trs_(); }, 700);
})();
