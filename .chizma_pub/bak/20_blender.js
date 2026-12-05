/* ================= 🧊 Blender paneli: Outliner (sahna ro'yxati), Properties (xususiyatlar), Timeline + keyframe animatsiya =================
   Obyektlar: personajlar (c:), narsalar (t:), modellash shakllari (p:), saqlangan kameralar (k:).
   Kalitlar BL.tracks[id].keys = [{f, v:[...]}]; simStep → blTick(dt) vaqtni suradi va qiymatlarni qo'llaydi (videoga yozishda ham). */
const BL = { on: false, act: null, prev: { s: undefined, m: undefined, c: undefined }, propKey: "", outSig: "", lastUi: 0,
  fps: 24, start: 1, end: 120, t: 1, playing: false, byScript: false, loop: true, withScript: true, ease: "smooth", autoKey: false, tracks: {}, snap: null, snapT: 0 };
const BL_UP = V3(0, 1, 0);
function blSave(){ try { localStorage.setItem("chizma_bl", JSON.stringify({ fps: BL.fps, start: BL.start, end: BL.end, loop: BL.loop, withScript: BL.withScript, ease: BL.ease, tracks: BL.tracks })); } catch (e){} }
function blLoad(){ try { const s = JSON.parse(localStorage.getItem("chizma_bl") || "null"); if (s) Object.assign(BL, { fps: s.fps || 24, start: s.start || 1, end: s.end || 120, loop: s.loop !== false, withScript: s.withScript !== false, ease: s.ease || "smooth", tracks: s.tracks || {} }); } catch (e){} BL.t = BL.start; }

/* ---- obyekt turlari: nom, qiymatlarni o'qish/yozish, Properties maydonlari ---- */
const BL_T = {
  char: { icon: "🧍", g: [["Joy", 0, 3, 0.05], ["Burilish°", 3, 1, 1, true]], lab: ["X", "Y", "Z", "Y"], ro: [1],
    name: c => c.isMonster ? (c.d.tag || c.letter) + " · " + (c.d.name || "") : c.letter + (c.d.name ? " · " + c.d.name : ""),
    id: c => "c:" + c.letter, get: c => [c.pos.x, c.pos.y, c.pos.z, c.root.rotation.y],
    set: (c, v, user) => { c.pos.x = v[0]; c.pos.z = v[2]; c.root.rotation.y = v[3]; c.yawTarget = null; if (user){ c.home.x = v[0]; c.home.z = v[2]; c.home.yaw = v[3]; } } },
  thing: { icon: "📦", g: [["Joy", 0, 3, 0.05], ["Burilish°", 3, 3, 1, true]], lab: ["X", "Y", "Z", "X", "Y", "Z"],
    name: t => t.name, id: t => "t:" + t.kind + "#" + t.n, get: t => [t.mesh.position.x, t.mesh.position.y, t.mesh.position.z, t.mesh.rotation.x, t.mesh.rotation.y, t.mesh.rotation.z],
    set: (t, v, user) => { t.mesh.position.set(v[0], v[1], v[2]); t.mesh.rotation.set(v[3], v[4], v[5]); t.kin = now + 0.35; if (t.state === "flying") t.state = "rest"; t.vel && t.vel.set(0, 0, 0); if (user && t.home){ t.home.x = v[0]; t.home.z = v[2]; t.home.yaw = v[4]; } } },
  part: { icon: "🔷", g: [["Joy", 0, 3, 0.05], ["Burilish°", 3, 3, 1, true], ["O'lcham", 6, 3, 0.02]], lab: ["X", "Y", "Z", "X", "Y", "Z", "X", "Y", "Z"],
    name: m => (SHAPES[m.userData.part.shape] || { name: "Shakl" }).name + " " + (MOD.parts.indexOf(m) + 1), id: m => "p:" + MOD.parts.indexOf(m),
    get: m => [...m.position.toArray(), m.rotation.x, m.rotation.y, m.rotation.z, ...m.scale.toArray()],
    set: (m, v) => { m.position.set(v[0], v[1], v[2]); m.rotation.set(v[3], v[4], v[5]); m.scale.set(Math.max(0.01, v[6]), Math.max(0.01, v[7]), Math.max(0.01, v[8])); partData(m); } },
  cam: { icon: "🎥", g: [["Joy", 0, 3, 0.05], ["Qayerga qaraydi", 3, 3, 0.05], ["Ko'rish burchagi°", 6, 1, 0.3]], lab: ["X", "Y", "Z", "X", "Y", "Z", "°"],
    name: k => "Kamera " + (cams.indexOf(k) + 1) + (k.mode && k.mode !== "fixed" ? " (kuzatadi)" : ""), id: k => "k:" + cams.indexOf(k),
    get: k => [k.pos.x, k.pos.y, k.pos.z, k.tgt.x, k.tgt.y, k.tgt.z, k.fov || 38],
    set: (k, v) => { k.pos.set(v[0], v[1], v[2]); k.tgt.set(v[3], v[4], v[5]); k.fov = clamp(v[6], 8, 120); const g = camGizmos.children[cams.indexOf(k)];
      if (g && !(tcon && tcon.dragging && tcon.object === g)){ g.position.copy(k.pos); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(k.pos, k.tgt, BL_UP)); } } },
};
function blIdOf(o){ return o ? BL_T[o.type].id(o.ref) : ""; }
function blResolve(id){
  const ty = id.slice(0, 1), r = id.slice(2);
  if (ty === "c"){ const c = chars.find(x => x.letter === r && x.onStage); return c ? { type: "char", ref: c } : null; }
  if (ty === "t"){ const h = r.lastIndexOf("#"), kind = r.slice(0, h), n = +r.slice(h + 1); const t = things.find(x => x.kind === kind && x.n === n && x.state !== "broken"); return t ? { type: "thing", ref: t } : null; }
  if (ty === "p"){ const m = MOD.parts[+r]; return m ? { type: "part", ref: m } : null; }
  if (ty === "k"){ const k = cams[+r]; return k ? { type: "cam", ref: k } : null; }
  return null;
}
function blAlive(o){ if (!o) return false; const r = o.ref;
  return o.type === "char" ? r.onStage : o.type === "thing" ? things.includes(r) && r.state !== "broken" : o.type === "part" ? MOD.parts.includes(r) : cams.includes(r); }

/* ---- kalitlar va interpolyatsiya ---- */
function blEase(u){ return BL.ease === "linear" ? u : BL.ease === "step" ? 0 : u * u * (3 - 2 * u); }
function blSample(tr, f){
  const K = tr.keys; if (!K.length) return null; if (f <= K[0].f) return K[0].v; if (f >= K[K.length - 1].f) return K[K.length - 1].v;
  let i = 0; while (K[i + 1].f < f) i++; const a = K[i], b = K[i + 1], u = blEase((f - a.f) / (b.f - a.f));
  return a.v.map((x, j) => x + (b.v[j] - x) * u);
}
function blApply(f){
  for (const id in BL.tracks){ const o = blResolve(id); if (!o) continue; const v = blSample(BL.tracks[id], f); if (v) BL_T[o.type].set(o.ref, v, false); }
  if (MOD.sel && BL.tracks[blIdOf({ type: "part", ref: MOD.sel })]) modUi();
}
function blFrame(){ return Math.round(BL.t); }
function blKeyAt(id, f){ const tr = BL.tracks[id]; return tr ? tr.keys.findIndex(k => k.f === f) : -1; }
function blInsertKey(o){
  o = o || BL.act; if (!blAlive(o)){ blHint("Avval sahnada yoki Outliner'da obyekt tanlang, keyin ◆ (I) bosing."); return; }
  const id = blIdOf(o), f = blFrame(), v = BL_T[o.type].get(o.ref).map(x => +x.toFixed(4));
  const tr = BL.tracks[id] || (BL.tracks[id] = { keys: [] }), i = tr.keys.findIndex(k => k.f === f);
  if (i >= 0) tr.keys[i].v = v; else { tr.keys.push({ f, v }); tr.keys.sort((a, b) => a.f - b.f); }
  blSave(); BL.outSig = ""; blHint("◆ " + BL_T[o.type].name(o.ref) + ": " + f + "-kadrda kalit qo'yildi (" + tr.keys.length + " ta). Boshqa kadrga o'ting, obyektni suring va yana ◆ bosing.");
}
function blDeleteKey(o){
  o = o || BL.act; if (!o) return; const id = blIdOf(o), i = blKeyAt(id, blFrame()); if (i < 0){ blHint("Bu kadrda kalit yo'q."); return; }
  BL.tracks[id].keys.splice(i, 1); if (!BL.tracks[id].keys.length) delete BL.tracks[id]; blSave(); BL.outSig = ""; blHint("Kalit olib tashlandi.");
}
function blClearTrack(o){ o = o || BL.act; if (!o) return; delete BL.tracks[blIdOf(o)]; blSave(); BL.outSig = ""; blHint("Bu obyektning animatsiyasi tozalandi."); }
function blJumpKey(dir){
  const f = blFrame(); let fs = [];
  const ids = BL.act && BL.tracks[blIdOf(BL.act)] ? [blIdOf(BL.act)] : Object.keys(BL.tracks);
  ids.forEach(id => BL.tracks[id].keys.forEach(k => fs.push(k.f)));
  fs = fs.filter(x => dir > 0 ? x > f : x < f).sort((a, b) => a - b); if (!fs.length) return;
  blSetFrame(dir > 0 ? fs[0] : fs[fs.length - 1]);
}
/* kalitlar nomi obyekt raqamiga bog'liq: shakl yoki kamera o'chirilsa, keyingilarining kalitlari bir pog'ona suriladi */
function blShiftIds(prefix, removed){
  const out = {}; for (const id in BL.tracks){ if (!id.startsWith(prefix)){ out[id] = BL.tracks[id]; continue; } const n = +id.slice(2);
    if (n === removed) continue; out[prefix + (n > removed ? n - 1 : n)] = BL.tracks[id]; } BL.tracks = out; blSave();
}

/* ---- vaqt ---- */
function blSetFrame(f, apply = true){ BL.t = clamp(Math.round(f), Math.min(BL.start, BL.end), Math.max(BL.start, BL.end)); if (apply) blApply(BL.t); blUi(true); }
function blPlay(on){ BL.playing = on == null ? !BL.playing : on; BL.byScript = false; if (BL.playing && BL.t >= BL.end) BL.t = BL.start; blUi(true); }
function blScriptStart(){ if (!BL.withScript || !Object.keys(BL.tracks).length) return; BL.t = BL.start; BL.playing = true; BL.byScript = true; blApply(BL.t); }
function blTick(dt){
  blSyncSel();
  if (BL.playing){ BL.t += dt * BL.fps;
    if (BL.t > BL.end){ if (BL.loop && !recording && !offRec && !BL.byScript) BL.t = BL.start + (BL.t - BL.end) % Math.max(1, BL.end - BL.start); else { BL.t = BL.end; BL.playing = false; BL.byScript = false; } }
    blApply(BL.t); }
  else if (BL.autoKey && blAlive(BL.act)) blAutoKey();
  if (BL.on && !offRec && performance.now() - BL.lastUi > 110) blUi();
}
function blAutoKey(){
  // avto-kalit: tanlangan obyekt qo'lda surilib, qo'yib yuborilgach o'sha kadrga kalit yoziladi
  const s = JSON.stringify(BL_T[BL.act.type].get(BL.act.ref).map(x => +x.toFixed(3))), busy = drag || (tcon && tcon.dragging) || (MOD.tc && MOD.tc.dragging) || BL.scrubLab;
  if (BL.snapId !== blIdOf(BL.act)){ BL.snapId = blIdOf(BL.act); BL.snap = s; return; }
  if (s !== BL.snap && !busy){ BL.snap = s; blInsertKey(); }
}

/* ---- tanlovni sahna bilan moslash ---- */
function blSyncSel(){
  const p = BL.prev; let ch = null;
  if (MOD.sel !== p.m){ p.m = MOD.sel; if (MOD.sel) ch = { type: "part", ref: MOD.sel }; }
  if (camSel !== p.c){ p.c = camSel; if (camSel >= 0 && cams[camSel]) ch = { type: "cam", ref: cams[camSel] }; }
  if (selected !== p.s){ p.s = selected; if (selected) ch = { type: selected.isChar ? "char" : "thing", ref: selected }; }
  if (ch) BL.act = ch;
  if (BL.act && !blAlive(BL.act)) BL.act = null;
}
function blPick(o){
  if (o.type === "part"){ select(null); selectCam(-1); modSelect(o.ref); }
  else if (o.type === "cam"){ select(null); modSelect(null); selectCam(cams.indexOf(o.ref)); }
  else { modSelect(null); selectCam(-1); select(o.ref); }
  BL.act = o; Object.assign(BL.prev, { s: selected, m: MOD.sel, c: camSel }); blUi(true);
}

/* ---- Outliner ---- */
function blList(){
  return [["Personajlar", cast.map(c => ({ type: "char", ref: c }))], ["Narsalar", things.filter(t => t.state !== "broken").map(t => ({ type: "thing", ref: t }))],
    ["Shakllar (Modellash)", MOD.parts.map(m => ({ type: "part", ref: m }))], ["Kameralar", cams.map(k => ({ type: "cam", ref: k }))]];
}
function blVisObj(o){ return o.type === "part" ? o.ref : o.type === "thing" ? o.ref.mesh : null; }
function blOutliner(){
  const L = blList(), aid = blIdOf(BL.act);
  const sig = aid + "|" + Object.keys(BL.tracks).join(",") + "|" + L.map(([n, a]) => a.map(o => blIdOf(o) + (blVisObj(o) && !blVisObj(o).visible ? "-" : "")).join(",")).join(";");
  if (sig === BL.outSig) return; BL.outSig = sig;
  const box = $("blOut"), open = {}; box.querySelectorAll("details").forEach(d => open[d.dataset.g] = d.open); box.innerHTML = "";
  for (const [g, arr] of L){
    const d = document.createElement("details"); d.dataset.g = g; d.open = open[g] ?? false;
    const s = document.createElement("summary"); s.textContent = g; const b = document.createElement("b"); b.textContent = arr.length; s.appendChild(b); d.appendChild(s);
    for (const o of arr){ const id = blIdOf(o), r = document.createElement("div"); r.className = "blRow" + (id === aid ? " on" : "");
      r.innerHTML = "<span>" + BL_T[o.type].icon + "</span><span class='n'></span>" + (BL.tracks[id] ? "<span class='k' title='Animatsiyasi bor'>◆</span>" : "");
      r.querySelector(".n").textContent = BL_T[o.type].name(o.ref); r.title = "Tanlash";
      r.onclick = () => blPick(o);
      const vo = blVisObj(o); if (vo){ const e = document.createElement("button"); e.className = "eye" + (vo.visible ? "" : " off"); e.textContent = "👁"; e.title = vo.visible ? "Yashirish" : "Ko'rsatish";
        e.onclick = ev => { ev.stopPropagation(); vo.visible = !vo.visible; if (o.type === "thing") o.ref.label.style.visibility = vo.visible ? "" : "hidden"; BL.outSig = ""; blOutliner(); }; r.appendChild(e); }
      d.appendChild(r); }
    if (!arr.length){ const r = document.createElement("div"); r.className = "blRow"; r.style.color = "#888"; r.textContent = "— bo'sh —"; d.appendChild(r); }
    box.appendChild(d); }
}

/* ---- Properties ---- */
function blProps(force){
  const box = $("blProp"), o = BL.act, id = blIdOf(o);
  if (!o){ if (BL.propKey !== "none"){ BL.propKey = "none"; box.innerHTML = "<div class='none'>Sahnada yoki yuqoridagi ro'yxatda obyektni tanlang. Bu yerda uning joyi, burilishi va o'lchamini aniq raqam bilan o'zgartirasiz.</div>"; } return; }
  const T = BL_T[o.type];
  if (BL.propKey !== id){ BL.propKey = id; box.innerHTML = "";
    const h = document.createElement("div"); h.className = "pname"; h.innerHTML = "<b>" + T.icon + "</b><span></span>"; h.querySelector("span").textContent = T.name(o.ref);
    if (o.type !== "cam"){ h.appendChild(mkBtn("✕", "", () => blDelete())); h.lastChild.title = "Sahnadan olib tashlash"; } box.appendChild(h);
    T.g.forEach(([gn, i0, n, step, deg], gi) => {
      const g = document.createElement("div"); g.className = "blGrp"; const gt = document.createElement("div"); gt.className = "gt"; gt.innerHTML = "<span></span>"; gt.firstChild.textContent = gn; g.appendChild(gt);
      for (let j = 0; j < n; j++){ const idx = i0 + j, f = document.createElement("div"); f.className = "blF"; f.dataset.i = idx;
        const lb = document.createElement("label"), ax = T.lab[idx]; lb.textContent = ax; lb.className = ax.toLowerCase(); lb.title = "Sichqoncha bilan chapga/o'ngga torting";
        const inp = document.createElement("input"); inp.type = "number"; inp.step = deg ? 1 : step; inp.disabled = (T.ro || []).includes(idx);
        inp.onchange = () => blEdit(idx, +inp.value, deg); blLabDrag(lb, idx, deg ? 0.5 : step / 5, deg);
        f.append(lb, inp); g.appendChild(f); }
      box.appendChild(g); });
    if (o.type === "cam" && o.ref.mode && o.ref.mode !== "fixed"){ const w = document.createElement("div"); w.className = "none"; w.textContent = "Bu kamera personajni o'zi kuzatyapti — joyini qo'lda o'zgartirish uchun «Kameralar» bo'limida «Qotgan» rejimini tanlang."; box.appendChild(w); }
    const r = document.createElement("div"); r.className = "blGrp"; r.style.display = "flex"; r.style.gap = "4px"; r.style.flexWrap = "wrap";
    r.append(mkBtn("◆ Kalit (I)", "kd", () => blInsertKey()), mkBtn("◇ Olib tashlash", "", () => blDeleteKey()), mkBtn("Animatsiyani tozalash", "", () => blClearTrack()));
    box.appendChild(r); force = true; }
  const v = T.get(o.ref), f = blFrame(), tr = BL.tracks[id], isKey = blKeyAt(id, f) >= 0;
  box.querySelectorAll(".blF").forEach(el => { const i = +el.dataset.i, inp = el.lastChild, deg = T.g.some(([, a, n, , d]) => d && i >= a && i < a + n);
    el.classList.toggle("anim", !!tr && !isKey); el.classList.toggle("key", isKey);
    if (document.activeElement !== inp || force) inp.value = deg ? (v[i] / DEG).toFixed(1) : (+v[i]).toFixed(i >= 6 && o.type === "cam" ? 1 : 3); });
}
function blEdit(idx, val, deg){
  const o = BL.act; if (!blAlive(o) || !isFinite(val)) return; const T = BL_T[o.type], v = T.get(o.ref);
  if (o.type === "part" && !BL.scrubLab) modPush();
  v[idx] = deg ? val * DEG : val; T.set(o.ref, v, true); if (o.type === "part") modUi();
  if (BL.autoKey && !BL.scrubLab) blInsertKey(); blProps();
}
function blLabDrag(lb, idx, per, deg){
  lb.addEventListener("pointerdown", e => { const o = BL.act; if (!blAlive(o)) return; e.preventDefault(); lb.setPointerCapture(e.pointerId);
    const T = BL_T[o.type], v0 = T.get(o.ref)[idx], x0 = e.clientX; if (o.type === "part") modPush(); BL.scrubLab = true;
    const mv = ev => { const d = (ev.clientX - x0) * per * (ev.shiftKey ? 0.1 : 1); blEdit(idx, deg ? v0 / DEG + d : v0 + d, deg); };
    const up = () => { lb.removeEventListener("pointermove", mv); lb.removeEventListener("pointerup", up); BL.scrubLab = false; if (BL.autoKey) blInsertKey(); };
    lb.addEventListener("pointermove", mv); lb.addEventListener("pointerup", up); });
}
function blDelete(){
  const o = BL.act; if (!blAlive(o)) return; const id = blIdOf(o); delete BL.tracks[id];
  if (o.type === "part"){ modSelect(o.ref); modDel(); }
  else if (o.type === "thing"){ o.ref.remove(); select(null); }
  else if (o.type === "char") takeOffStage(o.ref);
  BL.act = null; blSave(); BL.outSig = ""; blUi(true);
}

/* ---- Timeline chizg'ichi ---- */
function blRuler(){
  const cv = $("blRuler"), dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
  if (cv.width !== Math.round(W * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const x = cv.getContext("2d"); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
  const a = BL.start, b = Math.max(BL.start + 1, BL.end), P = 14, fx = f => P + (f - a) / (b - a) * (W - 2 * P);
  x.fillStyle = "#232323"; x.fillRect(0, 0, W, 18);
  const raw = (b - a) / Math.max(1, (W - 2 * P) / 46), steps = [1, 2, 5, 10, 12, 24, 25, 30, 50, 60, 100, 120, 250, 500, 1000]; const st = steps.find(s => s >= raw) || 1000;
  x.font = "10px " + getComputedStyle(document.body).fontFamily; x.textAlign = "center";
  for (let f = Math.ceil(a / st) * st; f <= b; f += st){ const X = fx(f); x.fillStyle = "#3a3a3a"; x.fillRect(X, 18, 1, H - 18); x.fillStyle = "#9a9a9a"; x.fillText(f, X, 13); }
  const aid = blIdOf(BL.act), dia = (X, Y, r, c) => { x.fillStyle = c; x.beginPath(); x.moveTo(X, Y - r); x.lineTo(X + r, Y); x.lineTo(X, Y + r); x.lineTo(X - r, Y); x.closePath(); x.fill(); x.strokeStyle = "#111"; x.stroke(); };
  // yuqori qator: hamma obyektlarning kalitlari (xulosa); pastki qator: tanlangan obyektniki
  const all = new Set(); for (const id in BL.tracks) BL.tracks[id].keys.forEach(k => all.add(k.f));
  x.fillStyle = "#2f2f2f"; x.fillRect(0, 22, W, 14); all.forEach(f => dia(fx(f), 29, 4, "#c9c9c9"));
  if (BL.tracks[aid]){ const K = BL.tracks[aid].keys; x.fillStyle = "rgba(232,137,44,.18)"; x.fillRect(fx(K[0].f), 39, fx(K[K.length - 1].f) - fx(K[0].f), 16);
    K.forEach(k => dia(fx(k.f), 47, 6, k.f === blFrame() ? "#ffffff" : "#f0c542")); }
  const X = fx(BL.t); x.fillStyle = "#4772b3"; x.fillRect(X - 1, 0, 2, H); const lbl = String(blFrame()), w = x.measureText(lbl).width + 10;
  x.fillRect(X - w / 2, 1, w, 15); x.fillStyle = "#fff"; x.fillText(lbl, X, 12);
  BL.fx = f => fx(f); BL.xf = px => a + (px - P) / (W - 2 * P) * (b - a);
}
function blUi(force){
  BL.lastUi = performance.now(); if (!BL.on) return;
  blOutliner(); blProps(force); blRuler();
  const fi = $("blFrameIn"); if (document.activeElement !== fi) fi.value = blFrame();
  $("blPlay").textContent = BL.playing ? "⏸" : "▶"; $("blPlay").setAttribute("aria-pressed", BL.playing ? "true" : "false");
  $("blDur").textContent = ((BL.end - BL.start + 1) / BL.fps).toFixed(1) + " s";
}
function blHint(t){ $("blHint").textContent = t; }

/* ---- boshqaruv ---- */
function blToggle(on){
  BL.on = on == null ? !BL.on : on; $("stageWrap").classList.toggle("bl", BL.on); $("blBtn").setAttribute("aria-pressed", BL.on ? "true" : "false");
  try { localStorage.setItem("chizma_bl_on", BL.on ? "1" : "0"); } catch (e){}
  BL.outSig = ""; BL.propKey = ""; requestAnimationFrame(() => { layout(); blUi(true); });
}
function blInit(){
  blLoad();
  $("blBtn").onclick = () => blToggle();
  $("blStart").value = BL.start; $("blEnd").value = BL.end; $("blFps").value = BL.fps; $("blEase").value = BL.ease; $("blLoop").checked = BL.loop; $("blWithScript").checked = BL.withScript;
  $("blFirst").onclick = () => blSetFrame(BL.start); $("blLast").onclick = () => blSetFrame(BL.end);
  $("blPrevK").onclick = () => blJumpKey(-1); $("blNextK").onclick = () => blJumpKey(1); $("blPlay").onclick = () => blPlay();
  $("blFrameIn").onchange = e => blSetFrame(+e.target.value || BL.start);
  $("blStart").onchange = e => { BL.start = Math.max(0, Math.round(+e.target.value || 0)); if (BL.end <= BL.start) BL.end = BL.start + 1; $("blEnd").value = BL.end; blSave(); blSetFrame(BL.t); };
  $("blEnd").onchange = e => { BL.end = Math.max(BL.start + 1, Math.round(+e.target.value || BL.start + 1)); e.target.value = BL.end; blSave(); blSetFrame(BL.t); };
  $("blFps").onchange = e => { BL.fps = +e.target.value || 24; blSave(); blUi(true); };
  $("blEase").onchange = e => { BL.ease = e.target.value; blSave(); blApply(BL.t); };
  $("blLoop").onchange = e => { BL.loop = e.target.checked; blSave(); };
  $("blWithScript").onchange = e => { BL.withScript = e.target.checked; blSave(); };
  $("blKey").onclick = () => blInsertKey(); $("blUnkey").onclick = () => blDeleteKey();
  $("blAuto").onclick = () => { BL.autoKey = !BL.autoKey; BL.snapId = null; $("blAuto").setAttribute("aria-pressed", BL.autoKey ? "true" : "false");
    blHint(BL.autoKey ? "⏺ Avto-kalit yoqildi: kadrni tanlang va obyektni suring — kalit o'zi qo'yiladi." : "Avto-kalit o'chirildi."); };
  $("blClearAll").onclick = () => { if (!Object.keys(BL.tracks).length) return; if (BL._clr){ BL.tracks = {}; BL._clr = false; blSave(); BL.outSig = ""; blHint("Hamma animatsiya o'chirildi."); blUi(true); }
    else { BL._clr = true; blHint("Hamma kalitlarni o'chirish uchun 🗑 ni yana bir marta bosing."); setTimeout(() => BL._clr = false, 4000); } };
  const cv = $("blRuler"); let scr = false;
  const at = e => { const r = cv.getBoundingClientRect(); if (BL.xf) blSetFrame(BL.xf(e.clientX - r.left)); };
  cv.addEventListener("pointerdown", e => { scr = true; BL.playing = false; cv.setPointerCapture(e.pointerId); at(e); });
  cv.addEventListener("pointermove", e => { if (scr) at(e); });
  cv.addEventListener("pointerup", () => scr = false);
  window.addEventListener("keydown", e => {
    if (!BL.on || viewMode !== "free" || opMode || recording || typing() || e.ctrlKey || e.metaKey) return;
    if (e.code === "KeyI"){ e.preventDefault(); e.altKey ? blDeleteKey() : blInsertKey(); }
    else if (e.code === "Space" && !(document.activeElement && document.activeElement.tagName === "BUTTON")){ e.preventDefault(); blPlay(); }
  });
  ["stopBtn", "fgGo"].forEach(i => $(i) && $(i).addEventListener("click", () => { if (BL.byScript){ BL.playing = false; BL.byScript = false; } }));
  window.addEventListener("resize", () => BL.on && blRuler());
  let on = false; try { on = localStorage.getItem("chizma_bl_on") === "1"; } catch (e){}
  blHint("Obyektni tanlang → kadrni tanlang → ◆ (I) bilan kalit qo'ying. Boshqa kadrda obyektni suring va yana ◆. ▶ (Probel) — ko'rish. «Ssenariy bilan» yoqilsa, ssenariy va video yozish bilan birga o'ynaydi.");
  if (on) blToggle(true);
}
blInit();
