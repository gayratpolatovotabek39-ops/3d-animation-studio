/* ================= 🎬 Traektoriyadagi harakat nuqtalari =================
   «Traektoriya» bo'limida: personaj yo'lining istalgan joyiga (surgich, raqam yoki yo'lga bosib) o'rgatilgan harakatni qo'yasiz —
   personaj o'sha joyga yetganda to'xtab, harakatni bajaradi (takror soni, oynadek, yo'l yo'nalishiga burilish, keyin kutish),
   so'ng yo'lning qolganini davom ettiradi. ⏸ «to'xtab turish» nuqtasi ham bor. Shu yerning o'zida 📥 FBX/GLB harakat yuklash mumkin.
   ▶, «Hammasi birga» va ssenariy («A 1-traektoriya bo'ylab yursin») — hammasida ishlaydi. Ma'lumot: t.acts = [{s, cid, cname, rep, mir, face, wait}]. */
const TA = { t: null, pick: false, g: new THREE.Group() };
scene.add(TA.g);
const taCharTrajs = () => TR.list.filter(t => !isCamWho(t.who) && t.place === rdPlace() && t.pts.length >= 2);
const taClip = a => clips.find(k => k.id === a.cid && (!a.cname || (k.file || k.name) === a.cname)) || clips.find(k => (k.file || k.name) === a.cname) || null;
const taName = a => a.wait && !a.cname ? "⏸ to'xtab turish" : (a.cname || "?").replace(/_/g, " ");

// --- yo'l bo'lagi (s0..s1) — vaqtinchalik "traektoriya" sifatida ---
function taSeg(t, s0, s1){
  const cv = rdCurve(t), L = cv.getLength() * (s1 - s0); if (L < 0.3) return null;
  const n = Math.max(2, Math.ceil(L / 0.4)), pts = [];
  for (let i = 0; i <= n; i++){ const p = cv.getPointAt(s0 + (s1 - s0) * i / n); pts.push([p.x, p.y, p.z]); }
  return { pts, closed: false };
}
// harakat: personaj turgan joyida, yo'l yo'nalishiga burib (face) bajariladi
function taClipAct(clip, face, mir){
  const k = Object.assign({}, clip, { mirror: !!clip.mirror !== !!mir }), tr = k.tracks[0];
  let inner = null, base = null, off = 0;
  return { done: false, isClip: true, exact: true, ownArms: true,
    start(c){ base = V3(c.pos.x, 0, c.pos.z); inner = actClip(k, tr, base); inner.start(c);
      const [A] = clipRange(k), f0 = sampleTrack(tr, A * k.fps), y0 = k.mirror ? -f0.yaw : f0.yaw; off = face ? c.root.rotation.y - y0 : 0; },
    update(c, dt){ const pose = inner.update(c, dt);
      if (off){ const dx = c.pos.x - base.x, dz = c.pos.z - base.z, co = Math.cos(off), si = Math.sin(off);
        c.pos.x = base.x + dx * co + dz * si; c.pos.z = base.z - dx * si + dz * co; c.root.rotation.y += off; }
      this.done = inner.done; return pose; } };
}
const taWait = sec => ({ done: false, t: 0, start(){}, update(c, dt){ this.t += dt; if (this.t >= sec) this.done = true; return null; } });

// --- traektoriya bo'ylab yurish: nuqtalarda to'xtab harakat qiladi ---
{ const base = trWalk; trWalk = function(t, run){
  const A = (t.acts || []).filter(a => a.wait > 0 || taClip(a)).sort((p, q) => p.s - q.s);
  if (isCamWho(t.who) || !A.length) return base(t, run);
  const c = chars.find(x => x.letter === t.who); if (!c || t.pts.length < 2) return 0;
  if (!c.onStage) putOnStage(c, V3(t.pts[0][0], 0, t.pts[0][2]));
  const R = run != null ? run : t.run, sp = R ? 4.2 : 1.7, Q = []; let s = 0, dur = Math.hypot(t.pts[0][0] - c.pos.x, t.pts[0][2] - c.pos.z) / sp;
  const walk = s1 => { const g = taSeg(t, s, s1); if (g){ const a = actRoadWalk(g, R, false); if (a){ Q.push(a); dur += a.dur; } } s = s1; };
  for (const a of A){ walk(Math.max(s, Math.min(1, a.s)));
    const k = taClip(a);
    if (k){ const [x, y] = clipRange(k), len = (y - x) / (k.speed || 1); for (let i = 0; i < Math.max(1, a.rep || 1); i++){ Q.push(taClipAct(k, a.face !== false, a.mir)); dur += len; } }
    if (a.wait > 0){ Q.push(taWait(a.wait)); dur += a.wait; } }
  walk(1);
  if (!Q.length) return base(t, run);
  c.queue.length = 0; c.action = Q.shift(); c.action.start(c); c.queue.push(...Q);
  return dur + 0.3;
}; }

// --- saqlash (brauzer + 💾 Sahnalarim) ---
{ const base = trSave; trSave = function(){ base();
  try { const s = JSON.parse(localStorage.getItem("chizma_traj_v1") || "null"); if (!s) return;
    for (const o of s.list){ const t = TR.list.find(x => x.id === o.id); if (t && t.acts && t.acts.length) o.acts = t.acts; }
    localStorage.setItem("chizma_traj_v1", JSON.stringify(s)); } catch (e){} }; }
{ const base = scnCols; scnCols = function(){ const C = base(), T = C.find(c => c.k === "traj");
  if (T){ const ser = T.ser; T.ser = t => Object.assign(ser(t), t.acts && t.acts.length ? { acts: t.acts } : {}); } return C; }; }

// --- belgilar yo'lda (videoga tushmaydi) ---
const TA_GEO = new THREE.OctahedronGeometry(0.22);
function taMarks(){
  TA.g.traverse(o => { if (o.material) o.material.dispose(); }); TA.g.clear();
  for (const t of TR.list){ if (!t.acts || !t.acts.length || isCamWho(t.who) || t.place !== rdPlace()) continue; const cv = rdCurve(t); if (!cv) continue;
    for (const a of t.acts){ const p = cv.getPointAt(Math.max(0, Math.min(1, a.s)));
      const m = new THREE.Mesh(TA_GEO, new THREE.MeshBasicMaterial({ color: a.wait && !a.cname ? 0x8a93a3 : t === TA.t ? 0xff3fb0 : 0xc06aa0, depthTest: false }));
      m.position.set(p.x, p.y + 0.55, p.z); m.renderOrder = 999; TA.g.add(m); } }
}
setInterval(() => { TA.g.visible = !recording && TR.show; for (const m of TA.g.children) m.rotation.y += 0.12; }, 120);

// --- yo'lga bosib joy tanlash ---
function taNearest(t, q){ const cv = rdCurve(t); let best = 0, bd = Infinity; for (let i = 0; i <= 300; i++){ const p = cv.getPointAt(i / 300), d = Math.hypot(p.x - q.x, p.z - q.z); if (d < bd){ bd = d; best = i / 300; } } return [best, bd]; }
canvas.addEventListener("pointerdown", e => {
  if (!TA.pick || !TA.t || e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault();
  setNdc(e); const vis = TR.group.visible; TR.group.visible = false; const q = rdGroundHit(); TR.group.visible = vis; if (!q) return;
  const [s, d] = taNearest(TA.t, q); TA.pick = false;
  if (d > 4){ setMsg("trMsg", "Yo'ldan juda uzoqqa bosildi — chiziqning yoniga bosing.", "err"); taUi(); return; }
  $("taS").value = Math.round(s * 100); taUi(); setMsg("trMsg", `📍 Yo'lning ${Math.round(s * 100)}% joyi tanlandi. «➕ Qo'shish»ni bosing.`, "ok");
}, true);
window.addEventListener("keydown", e => { if (TA.pick && e.key === "Escape"){ TA.pick = false; taUi(); } });

// --- panel ---
(function taPanel(){
  const box = document.createElement("div"); box.id = "taBox";
  box.style.cssText = "border:1.5px solid var(--line);border-radius:8px;padding:6px 8px;margin:6px 0;display:flex;flex-direction:column;gap:5px";
  box.innerHTML = `<b style="font-size:13px">🎬 Yo'ldagi harakatlar <small style="font-weight:400;color:var(--graphite)">— personaj shu joyga yetganda bajaradi</small></b>
    <label class="row" style="gap:6px;align-items:center">Traektoriya <select id="taT" style="flex:1"></select></label>
    <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap"><label style="flex:1;min-width:150px">Harakat <select id="taClip" style="width:100%"></select></label>
      <label class="filebtn" title="Mixamo.com'dan yuklangan harakat (FBX yoki GLB) — bir nechtasini birdan tanlash mumkin"><input type="file" id="taFile" accept=".fbx,.glb,.gltf" multiple> 📥 Harakat yuklash</label></div>
    <label class="row" style="gap:6px;align-items:center">Yo'lning qayerida <input type="range" id="taS" min="0" max="100" step="1" value="50" style="flex:1"><b id="taSV">50%</b></label>
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><button class="small" id="taPick">📍 Yo'lga bosib tanlash</button>
      <label>Takror <select id="taRep"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label>
      <label>Keyin kutish <select id="taWaitS"><option value="0">yo'q</option><option value="0.5">0.5 s</option><option value="1">1 s</option><option value="2">2 s</option><option value="3">3 s</option><option value="5">5 s</option></select></label></div>
    <div class="row" style="gap:10px;flex-wrap:wrap"><label class="trk"><input type="checkbox" id="taFace" checked> yo'l yo'nalishiga burilsin</label><label class="trk"><input type="checkbox" id="taMir"> ↔ oynadek</label></div>
    <div class="row" style="gap:6px;flex-wrap:wrap"><button class="primary" id="taAdd">➕ Qo'shish</button><button id="taPlay">▶ Sinab ko'rish</button><button class="small" id="taClr">🗑 Hammasini o'chirish</button></div>
    <div id="taList" style="display:flex;flex-direction:column;gap:3px"></div>
    <small id="taNote" style="color:var(--graphite)">Avval personaj uchun traektoriya chizing.</small>`;
  const after = $("cpxBox") || $("trList"); after.after(box);
  $("taT").onchange = () => { TA.t = TR.list.find(t => t.id === +$("taT").value) || null; taUi(); };
  $("taS").oninput = () => { $("taSV").textContent = $("taS").value + "%"; };
  $("taPick").onclick = () => { if (!TA.t) return; TA.pick = !TA.pick; if (TA.pick){ if (TR.edit) trStop(); if (typeof setView === "function" && viewMode !== "free") setView("free");
    setMsg("trMsg", "📍 Yo'l chizig'ining harakat bajariladigan joyiga bosing (Esc — bekor).", "ok"); } taUi(); };
  $("taAdd").onclick = () => { const t = TA.t; if (!t) return; const v = $("taClip").value, k = v === "wait" ? null : clips.find(x => String(x.id) === v), w = +$("taWaitS").value;
    if (!k && v !== "wait"){ setMsg("trMsg", "Harakat tanlang yoki «📥 Harakat yuklash» bilan qo'shing.", "err"); return; }
    if (!k && !w){ $("taWaitS").value = "2"; }
    t.acts = t.acts || [];
    t.acts.push({ s: +(+$("taS").value / 100).toFixed(3), cid: k ? k.id : null, cname: k ? (k.file || k.name) : null, rep: +$("taRep").value, mir: $("taMir").checked, face: $("taFace").checked, wait: +$("taWaitS").value });
    t.acts.sort((a, b) => a.s - b.s); trSave(); taUi();
    setMsg("trMsg", `🎬 ${t.who} yo'lning ${$("taS").value}% joyida «${k ? (k.file || k.name).replace(/_/g, " ") : "to'xtab turish"}» qiladi. ▶ bilan sinab ko'ring.`, "ok"); };
  $("taPlay").onclick = () => { if (!TA.t) return; if (TR.edit) trStop(); const d = trWalk(TA.t); if (d) setMsg("trMsg", `▶ ${TA.t.id}-traektoriya: taxminan ${d.toFixed(1)} s.`, "ok"); };
  $("taClr").onclick = () => { if (!TA.t) return; TA.t.acts = []; trSave(); taUi(); };
  $("taFile").onchange = async e => { const fs = [...e.target.files]; e.target.value = ""; if (!fs.length) return; let last = null;
    setMsg("trMsg", "📥 Harakat o'qilmoqda…", "");
    for (const f of fs){ try { for (const k of await fbxLoadFile(f)){ clips.push(k); last = k; } } catch (er){ console.warn(er); setMsg("trMsg", "«" + f.name + "» o'qilmadi: " + (er.message || er), "err"); } }
    if (last){ renderClips(); saveClips(); fbxNames(); taUi(); $("taClip").value = last.id;
      setMsg("trMsg", `✔ «${(last.file || last.name).replace(/_/g, " ")}» qo'shildi — endi yo'ldagi joyni tanlab «➕ Qo'shish»ni bosing.`, "ok"); } };
})();
function taUi(){
  const list = taCharTrajs(), box = $("taBox"); if (!box) return;
  if (TA.t && !list.includes(TA.t)) TA.t = null; if (!TA.t) TA.t = (TR.cur && list.includes(TR.cur)) ? TR.cur : list[list.length - 1] || null;
  $("taT").innerHTML = list.length ? list.map(t => `<option value="${t.id}">${t.id}-traektoriya · ${trWhoName(t.who)}${t.run ? " · yugurib" : ""}</option>`).join("") : `<option value="">— personaj traektoriyasi yo'q —</option>`;
  if (TA.t) $("taT").value = TA.t.id;
  const cv = $("taClip").value;
  $("taClip").innerHTML = clips.map(k => `<option value="${k.id}">${esc((k.file || k.name).replace(/_/g, " "))} · ${(((k.trimB ?? k.dur) - (k.trimA || 0)) / (k.speed || 1)).toFixed(1)} s</option>`).join("") + `<option value="wait">⏸ to'xtab turish (faqat kutish)</option>`;
  if (cv && [...$("taClip").options].some(o => o.value === cv)) $("taClip").value = cv;
  $("taSV").textContent = $("taS").value + "%";
  $("taPick").classList.toggle("on", TA.pick); $("taPick").textContent = TA.pick ? "📍 Yo'lga bosing… (Esc)" : "📍 Yo'lga bosib tanlash";
  for (const id of ["taAdd", "taPlay", "taClr", "taPick"]) $(id).disabled = !TA.t;
  const L = $("taList"); L.innerHTML = "";
  if (TA.t) (TA.t.acts || []).forEach((a, i) => { const k = taClip(a), row = document.createElement("div"); row.className = "row rdrow"; row.style.gap = "6px";
    const s = document.createElement("span"); s.style.flex = "1";
    s.textContent = `${a.wait && !a.cname ? "⏸" : "🎬"} ${Math.round(a.s * 100)}% → ${taName(a)}${a.cname && !k ? " (harakat topilmadi!)" : ""}${(a.rep || 1) > 1 ? " ×" + a.rep : ""}${a.mir ? " ↔" : ""}${a.wait ? " · keyin " + a.wait + " s kutadi" : ""}`;
    const sl = document.createElement("input"); sl.type = "range"; sl.min = 0; sl.max = 100; sl.value = Math.round(a.s * 100); sl.style.width = "70px"; sl.title = "Joyini surish";
    sl.oninput = () => { a.s = +sl.value / 100; s.textContent = s.textContent.replace(/^\S+ \d+%/, `${a.wait && !a.cname ? "⏸" : "🎬"} ${sl.value}%`); taMarks(); };
    sl.onchange = () => { TA.t.acts.sort((p, q) => p.s - q.s); trSave(); taUi(); };
    row.append(s, sl, mkBtn("🗑", "small", () => { TA.t.acts.splice(i, 1); trSave(); taUi(); })); L.append(row); });
  $("taNote").textContent = !list.length ? "Avval «➕ Yangi traektoriya» bilan personajga yo'l chizing (kamera emas)."
    : TA.t && (TA.t.acts || []).length ? `Ssenariyda: «${TA.t.who} ${TA.t.id}-traektoriya bo'ylab yursin» — yo'ldagi harakatlar ham bajariladi.`
    : "Harakatni tanlang, yo'ldagi joyni belgilang va «➕ Qo'shish»ni bosing. Bir yo'lga bir nechta harakat qo'yish mumkin.";
  taMarks();
}
{ const b = trList; trList = function(){ b(); taUi(); }; }
{ const b = trSyncUi; trSyncUi = function(){ b(); taUi(); }; }
{ const b = trBuild; trBuild = function(t){ b(t); if (t.acts && t.acts.length) taMarks(); }; }
{ const b = renderClips; renderClips = function(){ b.apply(this, arguments); taUi(); }; }
{ let pl = rdPlace(); setInterval(() => { const p = rdPlace(); if (p !== pl){ pl = p; TA.pick = false; taUi(); } }, 400); }
// trLoad saqlangan acts'ni ham o'qiydi (localStorage'da bor) — allaqachon yuklangan bo'lsa qo'shib qo'yamiz
try { const s = JSON.parse(localStorage.getItem("chizma_traj_v1") || "null"); if (s) for (const o of s.list) if (o.acts){ const t = TR.list.find(x => x.id === o.id); if (t && !t.acts) t.acts = o.acts; } } catch (e){}
taUi();
