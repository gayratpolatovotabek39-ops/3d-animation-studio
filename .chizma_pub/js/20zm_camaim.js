/* ================= 🎯 Kamera qarash rejimi: traektoriyada «qachon» va «qayerga qarashini» sahnaning o'zida belgilash =================
   (3D Animation Studio'dagi Look At kalitlari kabi, lekin sichqoncha bilan.) Timeline'dagi «🎯 Rejim» tugmasi (yoki K) bilan yoqiladi:
   • sahnada kameraning uchish yo'li chiziladi: har soniyada belgi va yozuv (1s, 2s…), hozirgi kadrda kamera (sariq konus) va
     u qarayotgan nuqtagacha chiziq; burchakda kamera ko'rinishi (PiP);
   • 🕒 QACHON — yo'l chizig'ini bosing: timeline o'sha joyga (kamera u yerdan o'tadigan kadrga) o'tadi. ←/→ — 1 kadr, Shift — 10 kadr;
   • 🎯 QAYERGA — personajni bosing (u yursa ham kamera kuzatadi), narsani bosing (surilsa ham kuzatadi) yoki yer/devorni bosing
     (qotgan nuqta). Shift+bosish yoki F — «yo'l bo'yicha oldinga». Shu kadrga 🎯 kalit qo'yiladi (bor bo'lsa almashadi);
   • kalit belgisini bosish — o'sha kadrga o'tish; Delete — hozirgi kadrdagi kalitni o'chirish; Esc yoki K — rejimdan chiqish.
   Kamerada hali yo'l bo'lmasa, panelda traektoriyani tanlab «Bog'lash» — kamera timeline boshidan oxirigacha o'sha yo'l bo'ylab uchadi.
   Ma'lumot CK.d (20zl_camkeys) bilan bir xil — timeline qatorida doirachalar va ko'k chiziq bo'lib ko'rinadi, videoga ham yoziladi. */
const CAIM = { on: false, ci: 0, g: new THREE.Group(), dyn: new THREE.Group(), hud: null, sig: "", samples: [], down: null, raf: 0, keepView: false };
CAIM.g.add(CAIM.dyn); scene.add(CAIM.g); CAIM.g.visible = false;
const caimMat = (c, o) => Object.assign(new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o == null ? 1 : o, depthTest: false }), {});
const caimDash = c => new THREE.LineDashedMaterial({ color: c, dashSize: 0.35, gapSize: 0.22, transparent: true, opacity: 0.95, depthTest: false });
function caimLabel(txt, col){
  const cv = document.createElement("canvas"); cv.width = 128; cv.height = 48; const x = cv.getContext("2d");
  x.font = "bold 28px system-ui,sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
  x.lineWidth = 6; x.strokeStyle = "rgba(0,0,0,.85)"; x.strokeText(txt, 64, 24); x.fillStyle = col || "#fff"; x.fillText(txt, 64, 24);
  const tx = new THREE.CanvasTexture(cv); tx.generateMipmaps = false; tx.minFilter = THREE.LinearFilter;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); s.scale.set(1.1, 0.41, 1); s.renderOrder = 1000; return s;
}
function caimClear(g){ for (let i = g.children.length - 1; i >= 0; i--){ const o = g.children[i]; if (o === CAIM.dyn) continue; g.remove(o);
  o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material){ if (m.material.map) m.material.map.dispose(); m.material.dispose(); } }); } }
const caimAimCol = a => a.who ? 0xf29d49 : a.th ? 0xd98cf2 : a.p ? 0xe6d34f : 0x9ad48a;
const caimFwd = (i, F) => { const d = ckGet(i); return d.path ? ckPose(i, F).tgt : null; };   // «oldinga» uchun yo'l bo'yicha nuqta

/* ---- yo'l chizig'i (faqat ma'lumot o'zgarganda qayta quriladi) ---- */
function caimBuild(){
  const i = CAIM.ci, k = cams[i]; if (!k) return;
  const d = ckGet(i), sig = JSON.stringify([i, d, BL.start, BL.end, BL.fps, d.path && (TR.list.find(t => t.id === d.path.tr) || {}).pts]);
  if (sig === CAIM.sig) return; CAIM.sig = sig; caimClear(CAIM.g); CAIM.samples = [];
  const a = Math.min(BL.start, BL.end), b = Math.max(BL.start, BL.end), st = Math.max(1, Math.round((b - a) / 240));
  for (let F = a; F <= b; F += st) CAIM.samples.push({ F, p: ckPose(i, F).pos });
  if (CAIM.samples[CAIM.samples.length - 1].F !== b) CAIM.samples.push({ F: b, p: ckPose(i, b).pos });
  if (d.path){
    const geo = new THREE.BufferGeometry().setFromPoints(CAIM.samples.map(s => s.p)), ln = new THREE.Line(geo, caimMat(0x7fd1ff)); ln.renderOrder = 999; CAIM.g.add(ln);
    // soniya belgilari
    const fps = BL.fps || 24;
    for (let F = Math.ceil(a / fps) * fps; F <= b; F += fps){
      const p = ckPose(i, F).pos, dot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0x7fd1ff, depthTest: false }));
      dot.position.copy(p); dot.renderOrder = 999; CAIM.g.add(dot);
      const lb = caimLabel(Math.round((F - a) / fps) + "s", "#bfe8ff"); lb.position.copy(p).add(V3(0, 0.38, 0)); CAIM.g.add(lb);
    }
    const s0 = caimLabel("▶ " + d.path.f0, "#7fd1ff"), s1 = caimLabel("■ " + d.path.f1, "#7fd1ff");
    s0.position.copy(ckPose(i, d.path.f0).pos).add(V3(0, 0.8, 0)); s1.position.copy(ckPose(i, d.path.f1).pos).add(V3(0, 0.8, 0)); CAIM.g.add(s0, s1);
  }
  // 🎯 kalitlar: yo'ldagi joyi (romb) + kadr raqami
  (d.aims || []).forEach(am => {
    const p = ckPose(i, am.f).pos, m = new THREE.Mesh(new THREE.OctahedronGeometry(0.17), new THREE.MeshBasicMaterial({ color: caimAimCol(am), depthTest: false }));
    m.position.copy(p); m.renderOrder = 1000; m.userData.caimF = am.f; CAIM.g.add(m);
    const lb = caimLabel("🎯" + am.f, "#ffd27a"); lb.position.copy(p).add(V3(0, -0.36, 0)); CAIM.g.add(lb);
  });
}

/* ---- har kadrda: hozirgi kamera, qarash chizig'i va kalit nishonlari (personaj yursa ham ergashadi) ---- */
function caimTick(){
  CAIM.raf = 0; if (!CAIM.on) return; CAIM.raf = requestAnimationFrame(caimTick);
  const i = CAIM.ci; if (!cams[i]){ caimSet(false); return; }
  CAIM.g.visible = !recording && !offRec; if (!CAIM.g.visible) return;
  caimBuild(); caimClear(CAIM.dyn);
  const d = ckGet(i), F = BL.t, P = ckPose(i, F);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 4, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd400, wireframe: true, depthTest: false }));
  cone.position.copy(P.pos); cone.quaternion.setFromUnitVectors(V3(0, -1, 0), P.tgt.clone().sub(P.pos).normalize()); cone.renderOrder = 1001; CAIM.dyn.add(cone);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd400, depthTest: false })); ball.position.copy(P.pos); ball.renderOrder = 1001; CAIM.dyn.add(ball);
  const look = new THREE.Line(new THREE.BufferGeometry().setFromPoints([P.pos, P.tgt]), caimMat(0xffd400)); look.renderOrder = 1001; CAIM.dyn.add(look);
  const tg = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 20), new THREE.MeshBasicMaterial({ color: 0xffd400, side: THREE.DoubleSide, depthTest: false }));
  tg.position.copy(P.tgt); tg.lookAt(P.pos); tg.renderOrder = 1001; CAIM.dyn.add(tg);
  (d.aims || []).forEach(am => {
    const from = ckPose(i, am.f).pos, to = ckAimPt(am, caimFwd(i, am.f), cams[i]);
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to]), caimDash(caimAimCol(am))); l.computeLineDistances(); l.renderOrder = 999; CAIM.dyn.add(l);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: caimAimCol(am), depthTest: false })); dot.position.copy(to); dot.renderOrder = 999; CAIM.dyn.add(dot);
  });
  caimHudUi();
}

/* ---- panel (sahna ustida) ---- */
function caimHud(){
  if (CAIM.hud) return CAIM.hud;
  const h = document.createElement("div"); h.id = "caimHud"; h.hidden = true;
  h.style.cssText = "position:absolute;left:8px;top:8px;z-index:30;background:rgba(24,24,24,.92);color:#ddd;border:1px solid #4772b3;border-radius:8px;padding:6px 10px;font:12px/1.45 system-ui,sans-serif;display:flex;flex-direction:column;gap:4px;max-width:min(430px,70%);box-shadow:0 4px 18px rgba(0,0,0,.5)";
  h.innerHTML = `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <b style="color:#ffd400">🎯 Kamera qarash rejimi</b>
      <label>Kamera <select id="caimCam"></select></label>
      <span id="caimF" style="font-family:monospace;color:#fff"></span>
      <button id="caimPrev" title="Oldingi 🎯 kalit">◀🎯</button><button id="caimNext" title="Keyingi 🎯 kalit">🎯▶</button>
      <button id="caimFwdB" title="Shu kadrdan yo'l bo'yicha oldinga qarasin (F)">➡ Oldinga</button>
      <button id="caimDelB" title="Shu kadrdagi 🎯 kalitni o'chirish (Delete)">🗑</button>
      <button id="caimPlay" title="O'ynatish (Probel)">▶</button>
      <button id="caimX" title="Rejimdan chiqish (Esc)" style="margin-left:auto">✕</button></div>
    <div id="caimPathRow" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"></div>
    <details id="caimTipD" style="color:#9a9a9a"><summary style="cursor:pointer">❔ Qanday ishlaydi</summary><div id="caimTip"></div></details>`;
  (canvas.parentElement || document.body).appendChild(h);
  h.addEventListener("pointerdown", e => e.stopPropagation());
  h.querySelector("#caimCam").onchange = e => { CAIM.ci = +e.target.value; CAIM.sig = ""; selectCam(CAIM.ci); caimHudPath(); };
  h.querySelector("#caimX").onclick = () => caimSet(false);
  h.querySelector("#caimFwdB").onclick = () => caimAdd({ fwd: true });
  h.querySelector("#caimDelB").onclick = () => caimDel();
  h.querySelector("#caimPlay").onclick = () => blPlay();
  h.querySelector("#caimPrev").onclick = () => caimJump(-1); h.querySelector("#caimNext").onclick = () => caimJump(1);
  return CAIM.hud = h;
}
function caimHudPath(){
  const row = $("caimPathRow"); if (!row) return; const d = ckGet(CAIM.ci);
  const trs = TR.list.filter(t => t.place === rdPlace() && t.pts && t.pts.length > 1);
  if (d.path){ const t = TR.list.find(x => x.id === d.path.tr);
    row.innerHTML = `<span style="color:#7fd1ff">🛤 ${d.path.tr}-traektoriya (${t ? trWhoName(t.who) : "?"}) · ${d.path.f0}–${d.path.f1}-kadr</span>
      <button id="caimPathEd" title="Yo'l kadrlarini o'zgartirish">✎</button><button id="caimPathX" title="Kamerani yo'ldan ajratish (qotgan joyidan faqat buriladi)">✕ yo'lsiz</button>`;
    row.querySelector("#caimPathEd").onclick = e => ckPathPop(CAIM.ci, e);
    row.querySelector("#caimPathX").onclick = () => { ckGet(CAIM.ci).path = null; caimChanged("🛤 Kamera yo'ldan ajratildi: endi joyida turib faqat buriladi."); };
  } else {
    row.innerHTML = trs.length ? `<span style="color:#e6a03c">Kamera yo'lsiz (joyida turib buriladi).</span>
      <label>🛤 <select id="caimTr">${trs.map(t => `<option value="${t.id}">${t.id}-traektoriya (${trWhoName(t.who)})</option>`).join("")}</select></label>
      <button id="caimBind" style="background:#4772b3;color:#fff">Bog'lash (${BL.start}–${BL.end})</button>`
      : `<span style="color:#e6a03c">Kamera yo'lsiz — joyida turib buriladi. Uchishi uchun «Traektoriya» bo'limida yo'l chizing (egasi 🎥 kamera).</span>`;
    const own = trs.find(t => t.who === "CAM:" + (CAIM.ci + 1)); if (own && row.querySelector("#caimTr")) row.querySelector("#caimTr").value = own.id;
    const bb = row.querySelector("#caimBind"); if (bb) bb.onclick = () => {
      const tr = +row.querySelector("#caimTr").value, f0 = Math.min(BL.start, BL.end), f1 = Math.max(BL.start, BL.end);
      const e1 = f1 > f0 ? f1 : f0 + 5 * BL.fps; ckGet(CAIM.ci).path = { tr, f0, f1: e1, ease: true };
      if (typeof dirExtendEnd === "function") dirExtendEnd(e1 + 2); else if (BL.end < e1) BL.end = e1;
      caimChanged(`🛤 ${CAIM.ci + 1}-kamera ${tr}-traektoriya bo'ylab ${f0}–${f1}-kadrlarda uchadi. Endi yo'lni bosib vaqtni tanlang va qarash joyini belgilang.`); };
  }
}
function caimHudUi(){
  const h = CAIM.hud; if (!h || h.hidden) return; const F = blFrame(), fps = BL.fps || 24, d = ckGet(CAIM.ci);
  const am = (d.aims || []).find(a => a.f === F);
  const txt = `Kadr ${F} · ${((F - Math.min(BL.start, BL.end)) / fps).toFixed(2)} s` + (am ? ` · 🎯 ${am.who ? ckWho(am.who) : am.th ? am.th.replace("#", " ") : am.p ? "nuqta" : "oldinga"}` : "");
  const f = $("caimF"); if (f.textContent !== txt) f.textContent = txt;
  const pb = $("caimPlay"), pt = BL.playing ? "⏸" : "▶"; if (pb.textContent !== pt) pb.textContent = pt;
}
function caimHudFill(){
  const s = $("caimCam"); s.innerHTML = cams.map((k, i) => `<option value="${i}">${i + 1}-kamera</option>`).join(""); s.value = CAIM.ci; caimHudPath();
  $("caimTip").innerHTML = `<b>🕒 Qachon:</b> ko'k yo'lni bosing (yoki ←/→, Shift — 10 kadr). <b>🎯 Qayerga:</b> personaj / narsa / yerni bosing · Shift+bosish yoki F — oldinga.
    Romb 🎯 — kalit (bosing — o'sha kadrga). Aylantirish: o'rta tugma yoki Alt+chap.`;
}

/* ---- yoqish / o'chirish ---- */
function caimSet(on){
  if (on === CAIM.on) return;
  if (on){
    if (ckNeedCam()) return;
    if (typeof CPX !== "undefined" && CPX.mode) cpxEnd(false);
    if (!BL.on && typeof blToggle === "function") blToggle(true);
    CAIM.ci = camSel >= 0 && cams[camSel] ? camSel : Math.max(0, ckDefaultCam());
    CAIM.keepView = CK.view; CK.view = false;   // sahnani tashqaridan ko'ramiz, kamera ko'rinishi — burchakda
    CAIM.on = true; CAIM.sig = ""; caimHud().hidden = false; caimHudFill(); selectCam(CAIM.ci);
    if (!CAIM.raf) CAIM.raf = requestAnimationFrame(caimTick);
    blHint("🎯 Qarash rejimi: ko'k yo'lni bosib vaqtni, keyin personaj/narsa/yerni bosib qarash joyini belgilang. Esc — chiqish.");
  } else {
    CAIM.on = false; CAIM.g.visible = false; caimClear(CAIM.dyn); if (CAIM.hud) CAIM.hud.hidden = true; CK.view = CAIM.keepView; canvas.style.cursor = "";
  }
  const b = $("caimBtn"); if (b){ b.setAttribute("aria-pressed", String(on)); b.style.background = on ? "#b8860b" : ""; b.style.color = on ? "#fff" : ""; }
}
function caimChanged(msg){ CAIM.sig = ""; ckDone(msg); caimHudPath(); }

/* ---- kalit qo'shish / o'chirish / o'tish ---- */
function caimAdd(o){
  const i = CAIM.ci, d = ckGet(i), F = blFrame();
  let a = d.aims.find(x => x.f === F); if (!a){ a = { f: F, ease: true }; d.aims.push(a); }
  a.who = o.who || null; a.th = o.th || null; a.p = o.p ? [o.p.x, o.p.y, o.p.z].map(n => +n.toFixed(3)) : null;
  d.aims.sort((x, y) => x.f - y.f);
  if (BL.end < F) BL.end = F;
  caimChanged(`🎯 ${i + 1}-kamera ${F}-kadrdan ${a.who ? ckWho(a.who) + " ga (yursa ham kuzatadi)" : a.th ? a.th.replace("#", " ") + " ga" : a.p ? "belgilangan nuqtaga" : "yo'l bo'yicha oldinga"} qaraydi.`);
}
function caimDel(){
  const d = ckGet(CAIM.ci), F = blFrame(), j = d.aims.findIndex(x => x.f === F);
  if (j < 0){ blHint("Bu kadrda 🎯 kalit yo'q. ◀🎯 / 🎯▶ bilan kalitga o'ting."); return; }
  d.aims.splice(j, 1); caimChanged("🎯 " + F + "-kadrdagi qarash kaliti o'chirildi.");
}
function caimJump(dir){
  const F = blFrame(), A = ckGet(CAIM.ci).aims.map(a => a.f).sort((a, b) => a - b);
  const n = dir > 0 ? A.find(f => f > F) : A.reverse().find(f => f < F);
  if (n == null){ blHint(dir > 0 ? "Keyingi 🎯 kalit yo'q." : "Oldingi 🎯 kalit yo'q."); return; }
  BL.playing = false; blSetFrame(n);
}

/* ---- sichqoncha: yo'l → vaqt, sahna → qarash joyi ---- */
function caimScreen(p){ const r = canvas.getBoundingClientRect(), v = p.clone().project(camera); return v.z > 1 ? null : { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }
function caimNearPath(e){
  const d = ckGet(CAIM.ci); let best = null, bd = 14;
  for (const am of d.aims || []){ const s = caimScreen(ckPose(CAIM.ci, am.f).pos); if (!s) continue; const q = Math.hypot(s.x - e.clientX, s.y - e.clientY); if (q < bd + 4){ bd = q - 4; best = am.f; } }
  if (best != null || !d.path) return best;
  const S = CAIM.samples;
  for (let j = 0; j + 1 < S.length; j++){
    const a = caimScreen(S[j].p), b = caimScreen(S[j + 1].p); if (!a || !b) continue;
    const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy || 1, u = clamp(((e.clientX - a.x) * vx + (e.clientY - a.y) * vy) / L, 0, 1);
    const q = Math.hypot(a.x + vx * u - e.clientX, a.y + vy * u - e.clientY);
    if (q < bd){ bd = q; best = S[j].F + (S[j + 1].F - S[j].F) * u; } }
  return best;
}
function caimPickTarget(e){
  setNdc(e);
  const vis = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const h = ray.intersectObjects(pickMeshes, false).find(x => vis(x.object) && x.object.userData.pick);
  const ob = h && h.object.userData.pick;
  if (ob && ob.letter && chars.includes(ob) && ob.onStage) return { who: ob.letter };
  if (ob && ob.isThing && things.includes(ob)) return { th: ckThKey(ob) };
  const sk = chars.find(c => c.onStage && (() => { const R = typeof activeSkin === "function" ? activeSkin(c) : null; return R && R.model && R.model.visible && ray.intersectObject(R.model, true).length; })());
  if (sk) return { who: sk.letter };
  const g = CAIM.g.visible; CAIM.g.visible = false; const p = cpxPick(e); CAIM.g.visible = g;
  return { p };
}
window.addEventListener("pointerdown", e => {
  if (!CAIM.on || e.target !== canvas || e.button !== 0 || e.altKey || recording) return;
  e.stopImmediatePropagation(); e.preventDefault(); CAIM.down = { x: e.clientX, y: e.clientY };
}, true);
window.addEventListener("pointerup", e => {
  if (!CAIM.on || !CAIM.down || e.button !== 0) return; const dn = CAIM.down; CAIM.down = null;
  if (Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 6) return; e.stopImmediatePropagation();
  const F = caimNearPath(e);
  if (F != null && !e.shiftKey){ BL.playing = false; blSetFrame(F); blHint("🕒 " + Math.round(F) + "-kadr: kamera shu yerda. Endi qarash joyini bosing (personaj, narsa yoki yer)."); return; }
  if (e.shiftKey){ caimAdd({ fwd: true }); return; }
  caimAdd(caimPickTarget(e));
}, true);
window.addEventListener("pointermove", e => {
  if (!CAIM.on || e.target !== canvas || CAIM.down) return;
  canvas.style.cursor = caimNearPath(e) != null ? "pointer" : "crosshair";
}, true);
window.addEventListener("keydown", e => {
  if (typing() || recording) return;
  if (e.code === "KeyK" && !e.ctrlKey && !e.metaKey && !e.altKey && (CAIM.on || BL.on) && viewMode === "free" && !opMode){ e.preventDefault(); e.stopImmediatePropagation(); caimSet(!CAIM.on); return; }
  if (!CAIM.on) return;
  const st = e.shiftKey ? 10 : 1;
  if (e.code === "ArrowLeft" || e.code === "ArrowRight"){ e.preventDefault(); e.stopImmediatePropagation(); BL.playing = false; blSetFrame(blFrame() + (e.code === "ArrowRight" ? st : -st)); return; }
  if (e.code === "Escape"){ e.preventDefault(); e.stopImmediatePropagation(); caimSet(false); return; }
  if (e.code === "KeyF" && !e.ctrlKey){ e.preventDefault(); e.stopImmediatePropagation(); caimAdd({ fwd: true }); return; }
  if ((e.code === "Delete" || e.code === "Backspace") && !(TL.focus && tlSelKeys().length)){ e.preventDefault(); e.stopImmediatePropagation(); caimDel(); return; }
  if (["KeyG", "KeyR", "KeyS", "KeyX", "KeyQ"].includes(e.code) && !e.ctrlKey) e.stopImmediatePropagation();   // sahna asboblari ishlab ketmasin
}, true);

/* ---- tugma timeline'da (🎯 Qarash yonida) ---- */
(function caimButton(){
  const after = $("ckViewBtn") || $("ckAimBtn") || $("tlCut"); if (!after) return;
  const b = document.createElement("button"); b.id = "caimBtn"; b.textContent = "🎯 Rejim (K)"; b.setAttribute("aria-pressed", "false");
  b.title = "Kamera qarash rejimi: sahnada yo'lni bosib QACHON, personaj/narsa/yerni bosib QAYERGA qarashini belgilang";
  after.after(b); b.onclick = () => caimSet(!CAIM.on);
})();
// kamera o'chirilsa yoki joy almashsa
{ const base = renderCams; renderCams = function(){ const r = base.apply(this, arguments); if (CAIM.on){ if (!cams[CAIM.ci]) caimSet(false); else { const s = $("caimCam"); if (s && s.options.length !== cams.length) caimHudFill(); } } return r; }; }
if (typeof dirHelp === "function"){ const base = dirHelp; dirHelp = function(ev){ base(ev); const p = $("tlPop"), ul = p && p.querySelector("ul");
    if (ul){ const li = document.createElement("li"); li.innerHTML = "<b>🎯 Rejim (K)</b> — sahnada kamera yo'li chiziladi: yo'lni bosing — QACHON (shu kadrga o'tadi), personaj/narsa/yerni bosing — QAYERGA qarashi. ←/→ kadr, F — oldinga, Delete — kalitni o'chirish."; ul.appendChild(li); } }; }

/* ---- 💾 Sahnalarim: kameralar, ularning yo'l / 🎯 qarash kalitlari va kamera kesimlari ham sahna bilan saqlanadi ---- */
const caimR3 = v => Math.round(v * 1000) / 1000;
function caimCamSer(k){ const o = {}; for (const [n, v] of Object.entries(k)){ if (v && v.isVector3) o[n] = { v3: v.toArray().map(caimR3) }; else if (v == null || ["number", "string", "boolean"].includes(typeof v)) o[n] = v; } return o; }
function caimCamDe(o){ const k = {}; for (const [n, v] of Object.entries(o)) k[n] = v && v.v3 ? V3(v.v3[0], v.v3[1], v.v3[2]) : v; if (!k.pos) k.pos = V3(8, 4, 8); if (!k.tgt) k.tgt = V3(); return k; }
{ const base = scnCapture; scnCapture = function(name){ const S = base.apply(this, arguments);
    if (cams.length) S.camsK = { cams: cams.map(caimCamSer), ck: JSON.parse(JSON.stringify(CK.d.slice(0, cams.length))), cuts: JSON.parse(JSON.stringify(BL.cuts || [])), start: BL.start, end: BL.end };
    return S; }; }
// traektoriyalar ochilganda yangi raqam oladi — kamera yo'li eski raqamdan yangisiga ko'chiriladi
{ const base = scnCols; scnCols = function(){ const C = base.apply(this, arguments), T = C.find(c => c.k === "traj");
    if (T){ const add = T.add; T.add = t => { const old = t.id; add(t); if (CAIM.trMap && old != null) CAIM.trMap[old] = t.id; }; }
    return C; }; }
{ const base = scnOpen; scnOpen = async function(id){
    const S = SCN.list.find(s => s.id === id); if (SCN.busy) return base.apply(this, arguments);
    CAIM.trMap = {}; await base.apply(this, arguments); const M = CAIM.trMap; CAIM.trMap = null;
    if (!S || !S.camsK || SCN.cur !== S.id) return;
    try {
      if (CAIM.on) caimSet(false); CK.view = false;
      const K = S.camsK; cams.length = 0; for (const o of K.cams || []) cams.push(caimCamDe(o));
      CK.d = (K.ck || []).map(d => { d = JSON.parse(JSON.stringify(d || { path: null, aims: [] })); if (d.path && M[d.path.tr] != null) d.path.tr = M[d.path.tr]; d.aims = d.aims || []; return d; });
      ckSave(); BL.cuts = (K.cuts || []).filter(c => cams[c.c]); tlSave();
      if (K.start != null) BL.start = K.start; if (K.end != null) BL.end = K.end;
      camSel = -1; renderCams(); TL.sig = ""; blUi(true); blApply(BL.t);
      setMsg("scnMsg", `📂 «${S.name}» ochildi: ${cams.length} ta kamera va ularning yo'l / 🎯 qarash kalitlari bilan.`, "ok");
    } catch (e){ console.warn("scene cams", e); }
  }; }
