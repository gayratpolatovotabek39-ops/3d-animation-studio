/* ================= ✋ Yangi harakat o'rgatish =================
   Foydalanuvchi pozalarni qo'lda (yoki Claude yordamida so'z bilan) qo'yadi, kadrlar ketma-ketligi
   «harakat» bo'lib saqlanadi va klip sifatida ro'yxatga tushadi: «A salom berish qilsin». */
const TCH = { on: false, who: null, joint: "shR", pose: null, ext: { jump: 0, fwd: 0, side: 0, turn: 0 }, keys: [], editId: null, base: null, playing: false, aiBusy: false };
const TCH_PARTS = [
  ["head", "Bosh"], ["neck", "Bo'yin"], ["chest", "Ko'krak"], ["spine", "Bel"],
  ["shR", "O'ng yelka"], ["elR", "O'ng tirsak"], ["wrR", "O'ng bilak"],
  ["shL", "Chap yelka"], ["elL", "Chap tirsak"], ["wrL", "Chap bilak"],
  ["hipR", "O'ng son"], ["knR", "O'ng tizza"], ["anR", "O'ng to'piq"],
  ["hipL", "Chap son"], ["knL", "Chap tizza"], ["anL", "Chap to'piq"]];
const TCH_NAME = Object.fromEntries(TCH_PARTS);
// tana shaklida joylashuv: [qator, ustun]
const TCH_GRID = { head: [1, 3], neck: [2, 3], chest: [3, 3], spine: [4, 3], shR: [3, 2], elR: [4, 1], wrR: [5, 1], shL: [3, 4], elL: [4, 5], wrL: [5, 5],
  hipR: [5, 2], knR: [6, 2], anR: [7, 2], hipL: [5, 4], knL: [6, 4], anL: [7, 4] };
const TCH_AX = ["Oldinga ↔ orqaga", "Burilish", "Yonga"];
const TCH_WHOLE = [
  ["y", "Cho'kish", -0.6, 0.1, 0.01, v => Math.round(-v * 100) + "%"],
  ["rx", "Engashish / yotish", -95, 95, 1, v => Math.round(v) + "°"],
  ["jump", "Sakrash balandligi", 0, 2, 0.05, v => v.toFixed(2) + " m"],
  ["fwd", "Joyi: oldinga", -6, 6, 0.1, v => v.toFixed(1) + " m"],
  ["side", "Joyi: o'ngga", -6, 6, 0.1, v => v.toFixed(1) + " m"],
  ["turn", "Burilish (butun tana)", -720, 720, 5, v => Math.round(v) + "°"]];
const TCH_PRESETS = [["Tik turish", "IDLE"], ["Jang holati", "GUARD"], ["Musht", "PHIT"], ["Tepki", "KHIT"], ["Cho'kkalash", "CROUCH"], ["Tiz cho'kish", "KNEEL"],
  ["Sakrash", "AIR"], ["G'alaba", "VIC"], ["Qo'l silkish", "WAVEA"], ["Engashish", "REACH"], ["Itarish", "PUSH"], ["O'tirish", "SIT"]];
const tchClone = p => over(p, {});
const tchSmooth = u => u * u * (3 - 2 * u);
function tchKeyTimes(keys){ const T = []; let t = 0; for (const k of keys){ t += Math.max(0.05, +k.d || 0.4); T.push(t); } return T; }
function tchDur(keys){ const T = tchKeyTimes(keys); return keys.length ? T[T.length - 1] + Math.max(0, +keys[keys.length - 1].hold || 0) : 0; }
function tchMirrorKey(k){ const p = mirrorPose(k.pose); p.y = k.pose.y; p.rx = k.pose.rx; return Object.assign({}, k, { pose: p, side: -(k.side || 0), turn: -(k.turn || 0) }); }

// berilgan vaqtdagi holat: poza + joy (oldingi kadrdan keyingisiga silliq)
function tchSample(keys, T, t, p0){
  let i = 0; while (i < keys.length && t > T[i]) i++;
  if (i >= keys.length){ const k = keys[keys.length - 1]; return { pose: k.pose, jump: k.jump || 0, fwd: k.fwd || 0, side: k.side || 0, turn: k.turn || 0 }; }
  const a = i ? keys[i - 1] : { pose: p0, jump: 0, fwd: 0, side: 0, turn: 0 }, b = keys[i], ta = i ? T[i - 1] : 0;
  const u = tchSmooth(clampN((t - ta) / Math.max(1e-3, T[i] - ta), 0, 1)), L = (x, y) => (x || 0) + ((y || 0) - (x || 0)) * u;
  // sakrash: yuqoriga ko'tarilib tushish parabolasi kabi ko'rinsin
  const jl = (a.jump || 0) + ((b.jump || 0) - (a.jump || 0)) * (1 - (1 - clampN((t - ta) / Math.max(1e-3, T[i] - ta), 0, 1)) ** 2);
  return { pose: mix(a.pose, b.pose, u), jump: jl, fwd: L(a.fwd, b.fwd), side: L(a.side, b.side), turn: L(a.turn, b.turn) };
}
// personaj harakatni bajaradigan action (yuzi qaragan tomonga nisbatan)
function tchAct(keysIn, o = {}){
  const keys = o.mirror ? keysIn.map(tchMirrorKey) : keysIn, T = tchKeyTimes(keys), len = tchDur(keys), sp = o.speed || 1;
  return { done: false, t: 0, exact: true, ownArms: true, isClip: true, isTeach: true,
    start(c){ c.sitting = null; c.lying = false; c.yawTarget = null; c.knock.set(0, 0, 0); if (c.holding) dropHeld(c, V3());
      this.p0 = tchClone(c.cur); this.base = c.pos.clone(); this.yaw0 = c.root.rotation.y; },
    update(c, dt){ if (!this.p0) this.start(c); this.t += dt * sp;
      const s = tchSample(keys, T, Math.min(this.t, len), this.p0), y = this.yaw0, f = V3(Math.sin(y), 0, Math.cos(y)), r = V3(-Math.cos(y), 0, Math.sin(y));
      c.pos.x = clampN(this.base.x + f.x * s.fwd + r.x * s.side, -LIM, LIM); c.pos.z = clampN(this.base.z + f.z * s.fwd + r.z * s.side, -LIM, LIM);
      c.root.rotation.y = y + s.turn * DEG; c.jumpY = s.jump; c.lastFight = now;
      contactCheck(c, this, dt);
      if (this.t >= len){
        if (o.loop && !runner.active && !recording && TCH.playing){ this.t = 0; this.p0 = tchClone(keys[keys.length - 1].pose); }
        else { this.done = true; c.jumpY = 0; o.end && o.end(c, this); } }
      return tchClone(s.pose); } };
}
// o'rgatish paytida personaj tanlangan pozada qotib turadi
function tchHoldAct(){
  return { done: false, exact: true, ownArms: true, isTeach: true,
    update(c){ if (!TCH.on || TCH.who !== c || runner.active || recording){ this.done = true; c.jumpY = 0; return null; }
      c.jumpY = TCH.ext.jump || 0; return tchClone(TCH.pose); } };
}

/* --- saqlangan harakatlar klip sifatida: ro'yxat, ijro, ssenariy --- */
{ const base = startClip; startClip = function(id, who){
    const clip = clips.find(k => k.id === id); if (!clip || !clip.own) return base(id, who);
    const c = who && who[0] !== undefined ? who[0] : clip.tracks[0].assign; if (!c || !clip.keys || !clip.keys.length) return 0;
    if (!c.onStage) putOnStage(c); if (c.inCar) ejectFromCar(c); if (c.carriedBy){ c.carriedBy.holding = null; c.carriedBy = null; } c.flying = null;
    c.queue = []; c.action = tchAct(clip.keys, { speed: clip.speed || 1, mirror: clip.mirror }); c.action.start(c);
    return tchDur(clip.keys) / (clip.speed || 1); }; }
{ const base = saveClips; saveClips = function(){ base();
    try { const o = {}; clips.filter(k => k.own).forEach(k => o[k.id] = { keys: k.keys.map(x => ({ d: +(+x.d).toFixed(2), hold: +(+(x.hold || 0)).toFixed(2), jump: x.jump || 0, fwd: x.fwd || 0, side: x.side || 0, turn: x.turn || 0,
      pose: Object.fromEntries(Object.entries(x.pose).map(([n, v]) => [n, Array.isArray(v) ? v.map(a => Math.round(a * 10) / 10) : Math.round(v * 1000) / 1000])) })) });
      localStorage.setItem("chizma_moves_v1", JSON.stringify(o)); } catch (e){} }; }
{ const base = loadClips; loadClips = function(){ base();
    let o = {}; try { o = JSON.parse(localStorage.getItem("chizma_moves_v1") || "{}") || {}; } catch (e){}
    for (let i = clips.length - 1; i >= 0; i--){ const k = clips[i], m = o[k.id];
      if (m && m.keys && m.keys.length){ k.own = true; k.keys = m.keys.map(x => Object.assign({}, x, { pose: P(x.pose) })); k.dur = k.trimB = tchDur(k.keys); }
      else if (k.tracks.every(t => !t.frames.length)) clips.splice(i, 1); }
    renderClips(); }; }
{ const base = renderClips; renderClips = function(){ base();
    const box = $("clipList"); if (!box) return;
    clips.forEach((k, i) => { const card = box.children[i]; if (!k.own || !card) return;
      const h = card.querySelector("h3"); if (h) h.innerHTML = "✋ " + esc(k.file || k.name) + ` <small>${tchDur(k.keys).toFixed(1)} s · ${k.keys.length} poza · o'zingiz o'rgatgan</small>`;
      card.querySelectorAll(".clipopt label").forEach(l => { if (l.querySelector('input[type="number"]')) l.hidden = true; });
      const row = card.querySelector(".row"); if (row){ const b = mkBtn("✎ Tahrirlash", "", () => tchEdit(k)); row.insertBefore(b, row.lastChild); }
      const tip = document.createElement("div"); tip.className = "muted"; tip.style.fontSize = "12px";
      tip.innerHTML = `Ssenariyda: <code>${(k.tracks[0].assign ? k.tracks[0].assign.letter : "A")} ${esc(k.file || "")} qilsin</code>`; card.appendChild(tip); });
    tchOwnList(); }; }

/* --- panel --- */
function tchWhoList(){ const sel = $("tchWho"), cur = TCH.who || (selected && selected.isChar ? selected : null);
  sel.innerHTML = chars.map(c => `<option value="${c.letter}"${cur === c ? " selected" : ""}>${c.isMonster ? c.d.tag + "-maxluq: " + esc(c.d.name) : c.letter}${c.onStage ? "" : " (sahnada yo'q)"}</option>`).join("");
  if (!cur){ const c = cast[0] || chars[0]; if (c) sel.value = c.letter; } }
function tchWhoSel(){ return chars.find(c => c.letter === $("tchWho").value) || cast[0] || chars[0]; }
function tchBodyUI(){ const box = $("tchBody"); box.innerHTML = "";
  for (const [j, name] of TCH_PARTS){ const b = document.createElement("button"); b.type = "button"; b.className = "small"; b.textContent = name; b.dataset.j = j;
    const [r, c] = TCH_GRID[j]; b.style.gridRow = r; b.style.gridColumn = c; b.setAttribute("aria-pressed", String(j === TCH.joint));
    b.onclick = () => { TCH.joint = j; box.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.j === j))); tchJointUI(); }; box.appendChild(b); } }
function tchSlider(host, label, min, max, step, val, fmt, on){
  const l = document.createElement("label"), s = document.createElement("input"), v = document.createElement("b");
  l.className = "tchrow"; l.append(document.createTextNode(label)); s.type = "range"; s.min = min; s.max = max; s.step = step; s.value = val; v.textContent = fmt(+val);
  s.oninput = () => { v.textContent = fmt(+s.value); on(+s.value); }; s.ondblclick = () => { s.value = 0; s.oninput(); };
  l.append(s, v); host.appendChild(l); return s; }
function tchJointUI(){ const box = $("tchJoint"); box.innerHTML = ""; if (!TCH.pose) return;
  const j = TCH.joint, h = document.createElement("div"); h.className = "tl"; h.innerHTML = "<b>" + TCH_NAME[j] + "</b> <small>(surgichni ikki marta bossangiz — 0)</small>"; box.appendChild(h);
  TCH_AX.forEach((ax, i) => tchSlider(box, ax, -180, 180, 1, TCH.pose[j][i], v => Math.round(v) + "°", v => { TCH.pose[j][i] = v; })); }
function tchWholeUI(){ const box = $("tchWhole"); box.innerHTML = ""; if (!TCH.pose) return;
  for (const [k, label, a, b, st, fmt] of TCH_WHOLE){ const isPose = k === "y" || k === "rx";
    tchSlider(box, label, a, b, st, isPose ? TCH.pose[k] : TCH.ext[k], fmt, v => { if (isPose) TCH.pose[k] = v; else { TCH.ext[k] = v; tchPlace(); } }); } }
// joy/burilish surgichlari o'rgatish paytida ham ko'rinsin
function tchPlace(){ const c = TCH.who, b = TCH.base; if (!c || !b || TCH.playing) return; const y = b.yaw, f = V3(Math.sin(y), 0, Math.cos(y)), r = V3(-Math.cos(y), 0, Math.sin(y));
  c.pos.x = clampN(b.pos.x + f.x * TCH.ext.fwd + r.x * TCH.ext.side, -LIM, LIM); c.pos.z = clampN(b.pos.z + f.z * TCH.ext.fwd + r.z * TCH.ext.side, -LIM, LIM); c.root.rotation.y = y + TCH.ext.turn * DEG; }
function tchKeysUI(){ const box = $("tchKeys"); box.innerHTML = "";
  if (!TCH.keys.length){ box.innerHTML = `<div class="muted" style="font-size:12.5px">Hali kadr yo'q. Pozani qo'yib «＋ Pozani kadr qilib qo'shish»ni bosing.</div>`; return; }
  const T = tchKeyTimes(TCH.keys);
  TCH.keys.forEach((k, i) => { const r = document.createElement("div"); r.className = "row tchkey";
    const lab = document.createElement("span"); lab.innerHTML = `<b>${i + 1}-poza</b> <small>${T[i].toFixed(2)} s</small>`;
    const d = document.createElement("input"); d.type = "number"; d.min = "0.05"; d.max = "10"; d.step = "0.05"; d.value = (+k.d).toFixed(2); d.style.width = "58px"; d.title = "Oldingi pozadan shu pozagacha, soniya"; d.setAttribute("aria-label", (i + 1) + "-pozagacha soniya");
    d.onchange = () => { k.d = clampN(parseFloat(d.value) || 0.4, 0.05, 10); tchKeysUI(); };
    const hl = document.createElement("input"); hl.type = "number"; hl.min = "0"; hl.max = "10"; hl.step = "0.1"; hl.value = (+(k.hold || 0)).toFixed(1); hl.style.width = "50px"; hl.title = "Oxirgi pozada qancha turib qolsin"; hl.setAttribute("aria-label", "Turib qolish");
    hl.onchange = () => { k.hold = clampN(parseFloat(hl.value) || 0, 0, 10); };
    r.append(lab, d, document.createTextNode("s"),
      mkBtn("✎", "small", () => tchLoad(k)), mkBtn("⟳", "small", () => { Object.assign(k, tchCurKey(k.d)); tchMsg((i + 1) + "-poza joriy poza bilan almashtirildi.", "ok"); }),
      mkBtn("⧉", "small", () => { TCH.keys.splice(i + 1, 0, JSON.parse(JSON.stringify(k))); tchKeysUI(); }),
      mkBtn("↑", "small", () => { if (i){ [TCH.keys[i - 1], TCH.keys[i]] = [TCH.keys[i], TCH.keys[i - 1]]; tchKeysUI(); } }),
      mkBtn("✕", "small", () => { TCH.keys.splice(i, 1); tchKeysUI(); }));
    r.children[2].title = "Shu pozani tahrirlash uchun ochish"; r.children[3].title = "Joriy poza bilan almashtirish"; r.children[4].title = "Nusxa"; r.children[5].title = "Yuqoriga";
    if (i === TCH.keys.length - 1){ r.append(document.createTextNode(" turib qolsin"), hl, document.createTextNode("s")); }
    box.appendChild(r); }); }
function tchMsg(t, cls){ setMsg("tchMsg", t, cls); }
function tchCurKey(d){ return { d: d != null ? d : clampN(parseFloat($("tchDur").value) || 0.4, 0.05, 10), hold: 0, pose: tchClone(TCH.pose), jump: TCH.ext.jump, fwd: TCH.ext.fwd, side: TCH.ext.side, turn: TCH.ext.turn }; }
function tchLoad(k){ TCH.pose = tchClone(k.pose); TCH.ext = { jump: k.jump || 0, fwd: k.fwd || 0, side: k.side || 0, turn: k.turn || 0 }; tchRefresh(); tchPlace(); tchHold(); }
function tchRefresh(){ tchJointUI(); tchWholeUI(); tchKeysUI(); }
function tchHold(){ const c = TCH.who; if (!c || !TCH.on) return; TCH.playing = false; c.queue = []; if (!(c.action && c.action.isTeach && !c.action.isClip)) c.action = tchHoldAct(); }

function tchBegin(c){
  if (runner.active || recording){ tchMsg("Avval ssenariy yoki yozishni to'xtating.", "err"); return; }
  if (TCH.on && TCH.who && TCH.who !== c) tchFinish(true);
  if (!c){ tchMsg("Personaj tanlang.", "err"); return; }
  if (!c.onStage) putOnStage(c); if (c.inCar) ejectFromCar(c); if (c.carriedBy){ c.carriedBy.holding = null; c.carriedBy = null; } c.flying = null;
  TCH.on = true; TCH.who = c; tchWhoList(); $("tchWho").value = c.letter; TCH.base = { pos: c.pos.clone(), yaw: c.root.rotation.y }; if (!TCH.pose) TCH.pose = tchClone(S.IDLE);
  $("tchTools").hidden = false; $("tchEnd").hidden = false; $("tchStart").textContent = "✋ Boshqa personajga o'tkazish";
  tchRefresh(); tchPlace(); tchHold();
  if (!runner.active && typeof camFollow !== "undefined"){ // kamerani personajga yaqinlashtiramiz
    camFollow = null; const tgt = V3(c.pos.x, 1.0, c.pos.z), dir = camera.position.clone().sub(controls.target).setY(0); if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1); dir.normalize();
    camMove = { fp: camera.position.clone(), ft: controls.target.clone(), tp: tgt.clone().addScaledVector(dir, 5).add(V3(0, 0.8, 0)), tt: tgt, t: 0, dur: 0.6 }; }
  tchMsg("Tana qismini tanlang va surgichlarni suring. Poza tayyor bo'lsa «＋ Kadr» — keyingi pozaga o'ting.", "ok");
}
function tchFinish(quiet){ const c = TCH.who; TCH.on = false; TCH.playing = false;
  if (c){ if (c.action && c.action.isTeach) c.action = null; c.jumpY = 0; if (TCH.base){ c.pos.x = TCH.base.pos.x; c.pos.z = TCH.base.pos.z; c.root.rotation.y = TCH.base.yaw; } }
  $("tchTools").hidden = true; $("tchEnd").hidden = true; $("tchStart").textContent = "✋ O'rgatishni boshlash"; if (!quiet) tchMsg("O'rgatish yopildi. Saqlangan harakatlar pastdagi ro'yxatda.", ""); }
function tchPlay(){ const c = TCH.who; if (!c || !TCH.on) return;
  const keys = TCH.keys.length ? TCH.keys : [tchCurKey()]; if (!TCH.keys.length) tchMsg("Kadr yo'q — joriy pozaga o'tish ko'rsatildi. Pozalarni «＋ Kadr» bilan qo'shing.", "");
  if (TCH.base){ c.pos.x = TCH.base.pos.x; c.pos.z = TCH.base.pos.z; c.root.rotation.y = TCH.base.yaw; }
  c.cur = tchClone(S.IDLE); TCH.playing = true; c.queue = [];
  c.action = tchAct(keys, { loop: $("tchLoop").checked, end: () => { TCH.playing = false; if (TCH.on){ setTimeout(() => { if (TCH.on && !TCH.playing){ tchPlace(); tchHold(); } }, 350); } } }); c.action.start(c);
  $("tchPlay").textContent = "■ To'xtatish"; }
function tchStopPlay(){ const c = TCH.who; TCH.playing = false; if (c && c.action && c.action.isClip && c.action.isTeach) c.action = null; tchPlace(); tchHold(); }
function tchSave(){
  const name = $("tchName").value.trim().replace(/[<>]/g, "").slice(0, 40);
  if (!TCH.keys.length){ tchMsg("Avval kamida bitta pozani «＋ Kadr» bilan qo'shing.", "err"); return; }
  if (!name){ tchMsg("Harakatga nom bering, masalan: salom berish.", "err"); $("tchName").focus(); return; }
  if (/^(klip|video|clip|kamera|kut)\b/i.test(name)){ tchMsg("Bu nom band — boshqa nom tanlang.", "err"); return; }
  const keys = JSON.parse(JSON.stringify(TCH.keys)).map(k => Object.assign(k, { pose: P(k.pose) })), dur = tchDur(keys);
  let k = TCH.editId != null ? clips.find(x => x.id === TCH.editId && x.own) : null;
  const same = clips.find(x => x.own && x !== k && fbxNorm(x.file) === fbxNorm(name)); if (same && !k) k = same;
  if (k){ k.keys = keys; k.file = name; k.dur = k.trimB = dur; k.tracks[0].assign = TCH.who || k.tracks[0].assign; }
  else { k = { id: ++clipSeq, name: "klip " + clipSeq, file: name, own: true, keys, fps: 30, dur, trimA: 0, trimB: dur, speed: 1, mirror: false, tracks: [{ frames: [], assign: TCH.who }] }; clips.push(k); }
  TCH.editId = k.id; renderClips(); saveClips(); checkScript();
  const who = TCH.who ? TCH.who.letter : "A";
  tchMsg(`Saqlandi: «${name}» (${dur.toFixed(1)} s). Endi ssenariyda yozing: ${who} ${name} qilsin — istalgan personaj bajaradi.`, "ok"); }
function tchEdit(k){ const c = k.tracks[0].assign && k.tracks[0].assign.onStage ? k.tracks[0].assign : tchWhoSel();
  TCH.keys = k.keys.map(x => Object.assign(JSON.parse(JSON.stringify(x)), { pose: P(x.pose) })); TCH.editId = k.id; $("tchName").value = k.file || "";
  TCH.pose = tchClone(TCH.keys[TCH.keys.length - 1].pose); TCH.ext = { jump: 0, fwd: 0, side: 0, turn: 0 };
  const sec = $("tchBox"); if (sec){ sec.open = true; sec.scrollIntoView({ block: "start", behavior: "smooth" }); }
  tchWhoList(); if (c) $("tchWho").value = c.letter; tchBegin(c); tchLoad(TCH.keys[0]);
  tchMsg("«" + (k.file || k.name) + "» tahrirlanmoqda: pozani ✎ bilan oching, o'zgartiring, ⟳ bilan yangilang va 💾 saqlang.", "ok"); }
function tchOwnList(){ /* o'zingiz o'rgatgan harakatlar ham «Harakat o'rgatish» ro'yxatida turadi */ }

/* --- Claude: so'z bilan tasvirlangan harakatdan pozalar --- */
function tchAiPrompt(text){
  const ex = n => JSON.stringify(Object.fromEntries(J.filter(j => S[n][j].some(v => v)).map(j => [j, S[n][j]]).concat([["y", S[n].y]])));
  return `You design keyframe animation for a simple 3D humanoid in a kids' animation app. The user (writing in Uzbek) describes a movement: "${text.replace(/"/g, "'")}".
Joints (Euler degrees [x, y, z], relative to the rest pose where the body stands straight, arms hanging down): ${J.join(", ")}.
Conventions: spine/chest x>0 = bend forward, y = twist. neck/head x<0 = look up, x>0 = look down, y = turn head left/right.
Arms: sh*/el* x<0 = swing the arm forward/up (shoulder x=-90 → arm straight forward, x=-170 → arm straight up). shL z>0 and shR z<0 = raise the arm out sideways (90 = horizontal). Elbows bend with x<0 (el x=-120 = fist near shoulder). wr* = wrist.
Legs: hip x<0 = thigh forward/up (hip -90 = knee to chest), hip x>0 = leg back. knees bend with x>0 (knee 110 = deep bend). ankles x small. hipL z>0 / hipR z<0 = leg out sideways.
Whole body: "y" = squat amount as a fraction of hip height (0 standing, -0.25 crouch, -0.5 very low). "rx" = whole-body tilt in degrees (-90 = lying on the back, 90 = face down).
Reference poses: standing ${ex("IDLE")}; fighting guard ${ex("GUARD")}; punch ${ex("PHIT")}; crouch ${ex("CROUCH")}; jump ${ex("AIR")}; victory ${ex("VIC")}.
Each keyframe: {"d": seconds to move from the previous keyframe (first one: from the standing pose), "pose": {joint: [x,y,z], ..., "y": n, "rx": n} (omitted joints = 0), "jump": metres above ground (0 normally), "fwd": metres moved forward from the start, "side": metres to the right from the start, "turn": total degrees turned (positive = left/counter-clockwise, 360 = a full spin)}.
fwd/side/turn are cumulative from the start, not per keyframe. Use 3 to 10 keyframes, natural timing (0.2–0.6 s each), and end in a stable pose. Kid-friendly; no violence beyond cartoon punches/kicks.
Answer ONLY JSON: {"name": "short Uzbek name of the move (1-3 words, latin letters)", "keys": [ ... ]}`;
}
async function tchAiGo(){
  const text = $("tchAiText").value.trim(); if (!text){ tchMsg("Harakatni so'z bilan yozing, masalan: «qo'llarini ko'tarib, bir marta aylansin».", "err"); return; }
  if (TCH.aiBusy) return; const sample = await getSampler();
  if (!sample){ tchMsg("Bu imkoniyat uchun Claude kerak, lekin u bu oynada ulanmagan. Pozalarni qo'lda qo'yishingiz mumkin.", "err"); return; }
  TCH.aiBusy = true; $("tchAiGo").disabled = true; tchMsg("🤖 Claude harakatni o'ylayapti…", "");
  try {
    const v = await sample.json(tchAiPrompt(text), { modelTier: "complex" });
    const arr = (v && Array.isArray(v.keys)) ? v.keys : Array.isArray(v) ? v : [];
    const fin = (x, a, b, d) => { x = +x; return Number.isFinite(x) ? clampN(x, a, b) : d; };
    const keys = arr.slice(0, 16).map(k => { const p = k && k.pose || {}, o = {};
      for (const j of J) if (Array.isArray(p[j])) o[j] = [0, 1, 2].map(i => fin(p[j][i], -180, 180, 0));
      o.y = fin(p.y, -0.6, 0.1, 0); o.rx = fin(p.rx, -95, 95, 0);
      return { d: fin(k.d, 0.05, 10, 0.4), hold: 0, pose: P(o), jump: fin(k.jump, 0, 2, 0), fwd: fin(k.fwd, -6, 6, 0), side: fin(k.side, -6, 6, 0), turn: fin(k.turn, -720, 720, 0) }; });
    if (!keys.length) throw Object.assign(new Error("bo'sh javob"), { code: "empty" });
    if (!TCH.on) tchBegin(tchWhoSel());
    TCH.keys = keys; TCH.editId = null; if (v && v.name && !$("tchName").value.trim()) $("tchName").value = String(v.name).replace(/[<>]/g, "").slice(0, 40);
    tchLoad(keys[0]); tchPlay(); tchMsg(`🤖 ${keys.length} ta poza yasaldi. Ko'rib chiqing: yoqmasa ✎ bilan pozani oching va surgichlar bilan tuzating, so'ng 💾 saqlang.`, "ok");
  } catch (e){ const a = { ok: false, code: e && e.code }; tchMsg(e && e.code === "empty" ? "Claude poza qaytarmadi — tavsifni aniqroq yozib qayta urining." : aiFailMsg(a), "err"); }
  finally { TCH.aiBusy = false; $("tchAiGo").disabled = false; }
}

/* --- tugmalar --- */
{ const pr = $("tchPresets");
  for (const [label, key] of TCH_PRESETS) if (S[key]) pr.appendChild(mkBtn(label, "small", () => { if (!TCH.on) return; TCH.pose = tchClone(S[key]); tchRefresh(); tchHold(); }));
  tchBodyUI(); tchWhoList();
  $("tchWho").onfocus = () => tchWhoList();
  $("tchWho").onchange = () => { if (TCH.on) tchBegin(tchWhoSel()); };
  $("tchStart").onclick = () => tchBegin(tchWhoSel());
  $("tchEnd").onclick = () => tchFinish();
  $("tchJ0").onclick = () => { if (!TCH.pose) return; TCH.pose[TCH.joint] = (S.IDLE[TCH.joint] || [0, 0, 0]).slice(); tchJointUI(); };
  $("tchMir").onclick = () => { if (!TCH.pose) return; const m = mirrorPose(TCH.pose); m.y = TCH.pose.y; m.rx = TCH.pose.rx; TCH.pose = P(m); tchJointUI(); };
  $("tchCopyLR").onclick = () => { if (!TCH.pose) return; const j = TCH.joint, o = MIRROR_KEYS[j]; if (!o){ tchMsg("Bu qismning ikkinchi tomoni yo'q (tananing o'rtasida).", ""); return; }
    const v = TCH.pose[j]; TCH.pose[o] = [v[0], -v[1], -v[2]]; tchMsg(TCH_NAME[j] + " → " + TCH_NAME[o] + " ko'chirildi.", "ok"); };
  $("tchAdd").onclick = () => { if (!TCH.on) return; TCH.keys.push(tchCurKey()); tchKeysUI(); tchMsg(TCH.keys.length + "-poza qo'shildi. Keyingi pozani qo'ying yoki ▶ bilan sinab ko'ring.", "ok"); };
  $("tchPlay").onclick = () => { if (TCH.playing){ tchStopPlay(); $("tchPlay").textContent = "▶ Sinab ko'rish"; } else tchPlay(); };
  $("tchNew").onclick = () => { TCH.keys = []; TCH.editId = null; $("tchName").value = ""; TCH.pose = tchClone(S.IDLE); TCH.ext = { jump: 0, fwd: 0, side: 0, turn: 0 }; tchRefresh(); tchPlace(); tchHold(); tchMsg("Yangi harakat: pozalarni qo'shing.", ""); };
  $("tchSave").onclick = tchSave;
  $("tchName").onkeydown = e => { if (e.key === "Enter"){ e.preventDefault(); tchSave(); } };
  $("tchAiGo").onclick = tchAiGo;
  $("tchAiText").onkeydown = e => { if (e.key === "Enter"){ e.preventDefault(); tchAiGo(); } };
  // ijro tugagach tugma matni qaytsin
  setInterval(() => { const b = $("tchPlay"); if (b && !TCH.playing && b.textContent !== "▶ Sinab ko'rish") b.textContent = "▶ Sinab ko'rish"; }, 300);
}
