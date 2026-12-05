/* ================= 🎯 Tezkor bajarish: personajni tanlab, harakatni bir bosishda bajartirish =================
   «Harakat o'rgatish» bo'limida: Kim → Qaysi harakat → ▶ Bajarsin (🔁 — takrorlanib tursin, ■ — to'xtatish).
   Ro'yxatda videodan / Mixamo FBX'dan o'rgatilgan hamma harakat bor (masalan «Capoeira»). Ssenariyda: «A Capoeira». */
const QM = { loop: null };
(function qmPanel(){
  const box = document.createElement("div"); box.id = "qmBox";
  box.style.cssText = "border:1.5px solid var(--line);border-radius:8px;padding:6px 8px;margin:6px 0;display:flex;flex-direction:column;gap:5px";
  box.innerHTML = `<b style="font-size:13px">🎯 Personaj harakatni bajarsin</b>
    <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
      <label>Kim <select id="qmWho"></select></label>
      <label style="flex:1;min-width:160px">Harakat <select id="qmClip" style="width:100%"></select></label></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
      <button class="primary" id="qmGo">▶ Bajarsin</button><label class="trk"><input type="checkbox" id="qmLoop"> 🔁 takrorlansin</label>
      <label class="trk"><input type="checkbox" id="qmMir"> ↔ oynadek</label><button id="qmStop" class="small">■ To'xtatish</button></div>
    <small id="qmNote" style="color:var(--graphite)"></small>`;
  $("clipList").before(box);
  const fillWho = () => { const v = $("qmWho").value; $("qmWho").innerHTML = chars.map(c => `<option value="${c.letter}">${c.isMonster ? (c.d.name || c.letter) : c.letter}${c.onStage ? "" : " (sahnada emas)"}</option>`).join("");
    $("qmWho").value = v && chars.some(c => c.letter === v) ? v : (selected && selected.isChar ? selected.letter : (cast[0] || chars[0] || {}).letter || ""); };
  const fillClip = () => { const v = $("qmClip").value; $("qmClip").innerHTML = clips.length ? clips.map(k => `<option value="${k.id}">${esc(k.file ? k.file.replace(/_/g, " ") : k.name)} · ${(((k.trimB ?? k.dur) - (k.trimA || 0)) / (k.speed || 1)).toFixed(1)} s</option>`).join("") : `<option value="">— harakat yo'q: FBX yuklang —</option>`;
    if (v && clips.some(k => String(k.id) === v)) $("qmClip").value = v; else { const cap = clips.find(k => /capoeira/i.test(k.file || "")); if (cap) $("qmClip").value = cap.id; } note(); };
  const note = () => { const k = clips.find(x => String(x.id) === $("qmClip").value), c = chars.find(x => x.letter === $("qmWho").value);
    $("qmNote").textContent = k && c ? `Ssenariyda: «${c.letter} ${(k.file || k.name).replace(/_/g, " ")}»` : ""; };
  $("qmWho").onfocus = fillWho; $("qmWho").onpointerdown = fillWho; $("qmClip").onfocus = fillClip; $("qmClip").onpointerdown = fillClip;
  $("qmWho").onchange = note; $("qmClip").onchange = note;
  const run = () => { const k = clips.find(x => String(x.id) === $("qmClip").value), c = chars.find(x => x.letter === $("qmWho").value); if (!k || !c) return 0;
    const m0 = k.mirror; if ($("qmMir").checked) k.mirror = !m0; const d = startClip(k.id, k.tracks.map((_, i) => i === 0 ? c : null)); k.mirror = m0; return d; };
  $("qmGo").onclick = () => { clearTimeout(QM.loop); QM.loop = null; const d = run(); if (!d){ setMsg("vidMsg", "Personaj va harakatni tanlang.", "err"); return; }
    setMsg("vidMsg", `▶ ${$("qmWho").value} «${$("qmClip").selectedOptions[0].textContent.split(" · ")[0]}» harakatini bajaryapti.`, "ok");
    if ($("qmLoop").checked){ const again = dd => { QM.loop = setTimeout(() => { if (!$("qmLoop").checked){ QM.loop = null; return; } again(run() || dd); }, dd * 1000); }; again(d); } };
  $("qmStop").onclick = () => { clearTimeout(QM.loop); QM.loop = null; const c = chars.find(x => x.letter === $("qmWho").value); if (c){ c.action = null; c.queue = []; } };
  { const b = renderClips; renderClips = function(){ b.apply(this, arguments); fillClip(); }; }
  { const b = renderChips; renderChips = function(){ b.apply(this, arguments); fillWho(); }; }
  fillWho(); fillClip();
})();
