/* ================= 🎥 Kamera traektoriya bo'ylab: dron / kran / kuzatuv kadri =================
   «Traektoriya» bo'limida egasi sifatida 🎥 kamerani tanlab yo'l chiziladi (yoki istalgan traektoriya kameraga beriladi).
   Kamera yo'l bo'ylab silliq uchadi: balandligi (boshida → oxirida), tezligi, qayerga qarashi (yo'l bo'yicha oldinga,
   personajga yoki sahna markaziga) va aylana bo'lib takrorlanishi sozlanadi. Ko'rib turganda ham, videoga yozganda ham ishlaydi.
   Ssenariy: «kamera 2-traektoriya bo'ylab uchsin», «kamera 1 3-traektoriya bo'ylab A ga qarab sekin uchsin», «kamera 2-traektoriya bo'ylab 8 soniyada uchsin». */
const CP = { def: { camH: 1.7, camH2: 1.7, camSpd: 3, camLook: "fwd", camLoop: false } };
const isCamWho = w => /^CAM:\d+$/.test(w || "");
function cpSet(t){ for (const k in CP.def) if (t[k] === undefined) t[k] = CP.def[k]; return t; }
// kamera balandligi yo'l bo'yicha (s = 0…1, uzunlik bo'yicha): boshidan oxirigacha tekis o'zgaradi + nuqtalarning o'z balandligi (p[3], metr)
function cpHAt(t, s){ s = Math.max(0, Math.min(1, +s || 0)); const base = +t.camH + (+t.camH2 - +t.camH) * s, P = t.pts || [];
  if (P.length < 2 || !P.some(p => p[3])) return base;
  const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
  const d = s * L[L.length - 1]; let i = 0; while (i < P.length - 2 && L[i + 1] < d) i++;
  const seg = Math.max(1e-6, L[i + 1] - L[i]), f = Math.max(0, Math.min(1, (d - L[i]) / seg)), u = f * f * (3 - 2 * f);
  return base + (+P[i][3] || 0) + ((+P[i + 1][3] || 0) - (+P[i][3] || 0)) * u; }

// --- egasi ro'yxati va nomi ---
{ const base = trWhoOpts; trWhoOpts = function(){ const a = base(), g = `<optgroup label="🎥 Kameralar"><option value="CAM:0">🎥 Asosiy ko'rinish</option>` +
    cams.map((k, i) => `<option value="CAM:${i + 1}">🎥 Kamera ${i + 1}</option>`).join("") + `</optgroup>`, i = a.indexOf("<optgroup");
  return i < 0 ? a + g : a.slice(0, i) + g + a.slice(i); }; }   // personajlardan keyin, mashina va maxluqlardan oldin
{ const base = trWhoName; trWhoName = function(l){ if (isCamWho(l)){ const i = +l.split(":")[1]; return i ? "🎥 Kamera " + i : "🎥 Asosiy kamera"; } return base(l); }; }

// --- uchish ---
function cpStart(t, idx, o){
  o = o || {}; cpSet(t);
  const cv = rdCurve(t); if (!cv) return 0;
  const L = cv.getLength(), spd = Math.max(0.2, t.camSpd * (o.spdMul || 1)), dur = o.dur || Math.max(0.5, L / spd);
  const ctr = t.pts.reduce((a, p) => a.add(V3(p[0], p[1], p[2])), V3()).multiplyScalar(1 / t.pts.length); ctr.y += 0.8;
  const run = { t, cv, t0: now, dur, h: +t.camH, h2: +t.camH2, look: o.look || t.camLook || "fwd", loop: o.loop != null ? o.loop : !!t.camLoop, ctr, done: false };
  if (idx > 0){ const k = cams[idx - 1]; if (!k) return 0;
    if (!k.__home) k.__home = { pos: k.pos.clone(), tgt: k.tgt.clone(), mode: k.mode, who: k.who, vs: k.vs };
    k.mode = "path"; k.run = run; k._p = null; scriptCam = k; }
  else { scriptCam = { mode: "path", run, fov: camera.fov, main: true }; }
  camFollow = null; camMove = null; scriptPov = null;
  if (typeof setView === "function" && viewMode !== "free" && !(typeof fwOn === "function" && fwOn())) setView("free");
  return run.loop ? 0.1 : dur;
}
function cpPose(k){
  const r = k.run; let e = (now - r.t0) / r.dur;
  if (r.loop) e = ((e % 1) + 1) % 1; else if (e >= 1){ e = 1; r.done = true; }
  e = Math.max(0, e);
  const s = r.loop ? e : e - Math.sin(2 * Math.PI * e) / (2 * Math.PI);   // yumshoq boshlanib, yumshoq to'xtaydi
  const p = r.cv.getPointAt(Math.min(1, s)); const h = cpHAt(r.t, s); p.y += h;
  let tgt;
  const c = r.look && r.look !== "fwd" && r.look !== "center" ? chars.find(x => x.letter === r.look && x.onStage) : null;
  if (c) tgt = c.pos.clone().add(V3(0, (c.height || 1.7) * 0.72, 0));
  else if (r.look === "center") tgt = r.ctr.clone();
  else { const tg = r.cv.getTangentAt(Math.min(0.999, Math.max(0.001, s))); tg.y *= 0.5; if (tg.lengthSq() < 1e-6) tg.set(0, 0, 1); tg.normalize();
    tgt = p.clone().addScaledVector(tg, 6); tgt.y -= Math.min(2, h * 0.3); }
  if (!k.main){ k.pos.copy(p); k.tgt.copy(tgt); }
  return { pos: p, tgt, fov: k.fov || 38, pov: null };
}
{ const base = camPose; camPose = function(k, dt){ if (k && k.mode === "path" && k.run) return cpPose(k); return base(k, dt); }; }
// tugagach: asosiy kamera oxirgi joyida qoladi; Kamera N o'sha joyda qotib qoladi (keyin «Boshlang'ich holat» joyiga qaytaradi)
function cpTick(){
  const fin = k => { if (!k.main){ k.mode = "fixed"; k.run = null; k._p = null; } };
  if (scriptCam && scriptCam.mode === "path" && scriptCam.run && scriptCam.run.done){ const k = scriptCam; cpPose(k); if (k.main) scriptCam = null; else { fin(k); scriptCam = null; camera.position.copy(k.pos); controls.target.copy(k.tgt); } }
  for (const k of cams) if (k.mode === "path" && k.run && k.run.done && scriptCam !== k) fin(k);
}
{ const base = simStep; simStep = function(dt){ base(dt); cpTick(); }; }
{ const base = resetScene; resetScene = function(){ for (const k of cams) if (k.__home){ k.pos.copy(k.__home.pos); k.tgt.copy(k.__home.tgt); k.mode = k.__home.mode === "path" ? "fixed" : k.__home.mode; k.who = k.__home.who; k.vs = k.__home.vs; k.run = null; k._p = null; delete k.__home; }
  return base.apply(this, arguments); }; }
{ const base = trWalk; trWalk = function(t, run){ if (isCamWho(t.who)) return cpStart(t, +t.who.split(":")[1]); return base(t, run); }; }

// --- traektoriya kamera balandligida chiziladi; sozlamalar saqlanadi ---
{ const base = trBuild; trBuild = function(t){ base(t); if (t.line && isCamWho(t.who)){ cpSet(t); t.line.position.y = (+t.camH + +t.camH2) / 2; } }; }
trSave = function(){ try { localStorage.setItem("chizma_traj_v1", JSON.stringify({ seq: TR.seq, list: TR.list.map(t => ({ id: t.id, place: t.place, who: t.who, pts: t.pts, run: t.run, closed: false,
  camH: t.camH, camH2: t.camH2, camSpd: t.camSpd, camLook: t.camLook, camLoop: t.camLoop })) })); } catch (e){} };

// --- ssenariy ---
{ const base = parseLine; parseLine = function(l, no, ctx){
  const m = l.match(/^\s*kamera(?:\s*-?\s*(\d+)(?=\s))?\s+(\d+)\s*-?\s*tra[ye]kt?oriya\S*\s*(?:bo['‘’`]?ylab)?\s*(.*)$/i);
  if (!m) return base(l, no, ctx);
  const t = TR.list.find(x => x.id === +m[2]);
  if (!t) return { steps: [], errors: [no + "-qator: " + m[2] + "-traektoriya yo'q («Traektoriya» bo'limida chizing)"], hard: true };
  const rest = m[3] || "", o = {};
  const lk = rest.match(/(\S+?)\s*(?:ga|ka|qa)\s+qarab/i); if (lk){ const w = lk[1].replace(/['‘’`]/g, ""); const c = chars.find(x => x.letter.toLowerCase() === w.toLowerCase()); if (c) o.look = c.letter; else if (/markaz|o'rta|orta/i.test(w)) o.look = "center"; }
  if (/oldinga\s+qarab|yo['‘’`]?l\s+bo['‘’`]?yicha/i.test(rest)) o.look = "fwd";
  const sec = rest.match(/(\d+(?:[.,]\d+)?)\s*(?:soniya|sek|s\b)/i); if (sec) o.dur = parseFloat(sec[1].replace(",", "."));
  if (/juda\s+tez/i.test(rest)) o.spdMul = 3; else if (/tez/i.test(rest)) o.spdMul = 2; else if (/juda\s+sekin/i.test(rest)) o.spdMul = 0.35; else if (/sekin/i.test(rest)) o.spdMul = 0.5;
  if (/aylan|takror|to['‘’`]?xtovsiz/i.test(rest)) o.loop = true;
  return { steps: [{ cmds: [{ camPath: t.id, camIdx: m[1] ? +m[1] : (isCamWho(t.who) ? +t.who.split(":")[1] : 0), camOpt: o }], line: no }], errors: [] }; }; }
{ const base = launchStep; launchStep = function(step){
  const mine = (step.cmds || []).filter(c => c.camPath); if (!mine.length) return base(step);
  for (const c of mine){ const t = TR.list.find(x => x.id === c.camPath); if (t) cpStart(t, c.camIdx, c.camOpt); }
  const rest = step.cmds.filter(c => !c.camPath); const r = rest.length ? base(Object.assign({}, step, { cmds: rest })) : { waitT: 0 };
  r.waitT = Math.max(r.waitT || 0, 0.05); return r; }; }   // kamera uchayotganda keyingi qatorlar ham bajarilaveradi
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
  const add = `🎥 Kamera traektoriya bo'ylab (dron/kran kadri, keyingi qatorlar bilan birga ishlaydi): "kamera 2-traektoriya bo'ylab uchsin", "kamera 1 3-traektoriya bo'ylab A ga qarab sekin uchsin" (1 — Kamera 1; raqamsiz — asosiy ko'rinish), "kamera 2-traektoriya bo'ylab 8 soniyada uchsin", "… aylanib uchsin" (takrorlanadi). Mavjud traektoriyalar: ${TR.list.filter(t => t.place === rdPlace()).map(t => t.id + " (" + trWhoName(t.who) + ")").join(", ") || "yo'q"}.\n\n`;
  return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }

// --- panel: kamera sozlamalari (egasi 🎥 bo'lsa ko'rinadi) ---
(function cpUi(){
  const host = $("trWho") && $("trWho").closest(".row") ? $("trWho").closest(".row") : $("trWho").parentElement;
  const box = document.createElement("div"); box.id = "cpBox"; box.hidden = true;
  box.style.cssText = "border:1.5px dashed var(--line);border-radius:8px;padding:6px 8px;margin:6px 0;display:flex;flex-direction:column;gap:4px";
  box.innerHTML = `<b style="font-size:13px">🎥 Kamera yo'li sozlamalari</b>
    <label class="row" style="gap:6px;align-items:center">Balandlik boshida <input type="range" id="cpH" min="0.3" max="25" step="0.1" style="flex:1"><b id="cpHV"></b></label>
    <label class="row" style="gap:6px;align-items:center">Balandlik oxirida <input type="range" id="cpH2" min="0.3" max="25" step="0.1" style="flex:1"><b id="cpH2V"></b></label>
    <label class="row" style="gap:6px;align-items:center">Tezlik <input type="range" id="cpSpd" min="0.3" max="20" step="0.1" style="flex:1"><b id="cpSpdV"></b></label>
    <label class="row" style="gap:6px;align-items:center">Qaraydi <select id="cpLook" style="flex:1"></select></label>
    <label class="row" style="gap:6px"><input type="checkbox" id="cpLoop"> Aylanib takrorlansin (yopiq yo'l uchun)</label>
    <small style="color:var(--graphite)">Ssenariyda: «kamera 2-traektoriya bo'ylab uchsin» — keyingi qatorlar bilan bir vaqtda ishlaydi.</small>`;
  host.after(box);
  const fill = () => { const v = $("cpLook").value; $("cpLook").innerHTML = `<option value="fwd">yo'l bo'yicha oldinga</option><option value="center">yo'lning markaziga</option>` +
      chars.filter(c => c.onStage).map(c => `<option value="${c.letter}">${c.isMonster ? c.d.name : c.letter} ga</option>`).join(""); $("cpLook").value = v || "fwd"; if (!$("cpLook").value) $("cpLook").value = "fwd"; };
  const show = () => { const src = TR.cur || CP.def; $("cpHV").textContent = (+src.camH).toFixed(1) + " m"; $("cpH2V").textContent = (+src.camH2).toFixed(1) + " m"; $("cpSpdV").textContent = (+src.camSpd).toFixed(1) + " m/s"; };
  const sync = () => { const w = TR.cur ? TR.cur.who : $("trWho").value; box.hidden = !isCamWho(w); if (box.hidden) return; fill(); const src = TR.cur ? cpSet(TR.cur) : CP.def;
    $("cpH").value = src.camH; $("cpH2").value = src.camH2; $("cpSpd").value = src.camSpd; $("cpLook").value = src.camLook; if (!$("cpLook").value) $("cpLook").value = "fwd"; $("cpLoop").checked = !!src.camLoop; show(); };
  const put = (k, v) => { CP.def[k] = v; if (TR.cur && isCamWho(TR.cur.who)){ TR.cur[k] = v; trBuild(TR.cur); trSave(); } show(); };
  $("cpH").oninput = e => { const v = +e.target.value; put("camH", v); if (!TR.cur || Math.abs((TR.cur.camH2 || v) - v) < 0.05 || $("cpH2").dataset.touched !== "1"){ $("cpH2").value = v; put("camH2", v); } };
  $("cpH2").oninput = e => { $("cpH2").dataset.touched = "1"; put("camH2", +e.target.value); };
  $("cpSpd").oninput = e => put("camSpd", +e.target.value);
  $("cpLook").onchange = e => put("camLook", e.target.value);
  $("cpLoop").onchange = e => put("camLoop", e.target.checked);
  $("cpLook").onfocus = fill; $("cpLook").onpointerdown = fill;
  $("trWho").addEventListener("change", () => { if (TR.cur && isCamWho(TR.cur.who)){ cpSet(TR.cur); trBuild(TR.cur); trSave(); } sync(); });
  { const b = trSyncUi; trSyncUi = function(){ b(); sync(); }; }
  { const b = trList; trList = function(){ b(); sync(); }; }
  // yangi kamera traektoriyasi oxirgi sozlamalarni oladi
  { const b = $("trNew").onclick; $("trNew").onclick = e => { b(e); if (TR.cur && isCamWho(TR.cur.who)) Object.assign(TR.cur, CP.def); sync(); }; }
  sync();
})();
if (typeof trWhoRefresh === "function") trWhoRefresh();
{ const base = renderCams; renderCams = function(){ base.apply(this, arguments); if (typeof trWhoRefresh === "function") trWhoRefresh(); }; }   // yangi kamera qo'shilsa ro'yxatda darhol ko'rinsin
