/* ================= 🗓 Kamera rejasi: vaqt bo'yicha yo'nalish, tezlik va qarash =================
   Kamera traektoriyasi uchun qatorma-qator reja: har bir qator — bir bo'lak vaqt:
     ⏱ necha soniya · ↔ oldinga / orqaga / to'xtab · ⚡ tezlik (m/s) · 〰 harakat uslubi (GSAP egri chiziqlari) ·
     👁 qayerga qaraydi (oldinga, orqaga, chapga, o'ngga, pastga, tepaga, markazga, personajga, 🎯 nuqtaga, 360° aylanib, qotib) · 🔍 obyektiv (mm).
   Qarash va zum qatorlar orasida silliq o'tadi. Ko'rishda ham, videoga yozishda ham (kadrma-kadr ham) bir xil ishlaydi:
   vaqt sahna soatidan (now) olinadi, GSAP faqat egri chiziq formulasi sifatida ishlatiladi.
   Ma'lumot: t.camPlan = [{d, mv:"f"|"b"|"s", v, ez, lk, tg?, mm}], t.camLook = "plan".
   Ssenariy: «kamera 2-traektoriya rejasi: 3 s oldinga 2 m/s A ga qarab; 2 s to'xtab chapga qarab; 4 s orqaga tez pastga qarab»
             yoki «kamera 2-traektoriya bo'ylab reja bilan uchsin». */
const CPR = { g: new THREE.Group(), pick: -1, t: null };
scene.add(CPR.g);
const CPR_MV = [["f", "▶ oldinga"], ["b", "◀ orqaga"], ["s", "⏸ to'xtab"]];
const CPR_EZ = [["none", "bir tekis"], ["power1.inOut", "silliq (yumshoq boshlanib-to'xtaydi)"], ["power2.in", "tezlashib boradi"], ["power2.out", "sekinlashib to'xtaydi"],
  ["expo.inOut", "keskin otilib"], ["back.inOut", "orqaga tortib otiladi"], ["elastic.out(1,0.5)", "prujina"], ["bounce.out", "sakrab to'xtaydi"]];
const CPR_LK = [["fwd", "harakat tomonga (oldinga)"], ["back", "orqaga"], ["left", "chapga"], ["right", "o'ngga"], ["down", "pastga (dron)"], ["up", "tepaga"],
  ["center", "yo'l markaziga"], ["pan", "360° aylanib"], ["keep", "qotib (oldingi tomonda)"], ["pt", "🎯 belgilangan nuqtaga"]];
// GSAP bo'lsa uning egri chiziqlari; yo'q bo'lsa oddiy formulalar (sayt baribir ishlaydi)
const CPR_FB = { "power1.inOut": u => u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2, "power2.in": u => u ** 3, "power2.out": u => 1 - (1 - u) ** 3,
  "expo.inOut": u => u === 0 || u === 1 ? u : u < 0.5 ? 2 ** (20 * u - 10) / 2 : (2 - 2 ** (-20 * u + 10)) / 2 };
function cprEase(name){
  if (!name || name === "none") return u => u;
  try { if (window.gsap && gsap.parseEase){ const f = gsap.parseEase(name); if (f) return f; } } catch (e){}
  return CPR_FB[name] || CPR_FB["power1.inOut"];
}
const cprRow = o => Object.assign({ d: 2, mv: "f", v: 2, ez: "none", lk: "fwd", tg: null, mm: 0 }, o || {});
const cprFov = mm => 2 * Math.atan(12 / mm) / DEG;
const cprMM = fov => 12 / Math.tan(fov * DEG / 2);

// --- rejani hisoblash: har bo'lak boshidagi/oxiridagi yo'l nuqtasi (s, 0…1) ---
function cprCompile(t, cv){
  cv = cv || rdCurve(t); if (!cv) return null; const L = Math.max(0.1, cv.getLength());
  const rows = (t.camPlan || []).map(cprRow); if (!rows.length) return null;
  let τ = 0, s = 0, sign = 1; const seg = [];
  for (const r of rows){
    const d = Math.max(0.1, +r.d || 0.1), sg = r.mv === "b" ? -1 : r.mv === "s" ? 0 : 1, dist = sg ? Math.max(0, +r.v || 0) * d / L : 0;
    if (sg) sign = sg;
    const raw = s + sg * dist, s1 = Math.max(0, Math.min(1, raw));
    seg.push({ r, t0: τ, t1: τ + d, d, s0: s, sg, dist, s1, sign, ease: cprEase(r.ez), clip: Math.abs(raw - s1) > 1e-4 });
    τ += d; s = s1;
  }
  const ctr = t.pts.reduce((a, p) => a.add(V3(p[0], p[1], p[2])), V3()).multiplyScalar(1 / t.pts.length); ctr.y += 0.8;
  return { seg, total: τ, L, ctr };
}
function cprSAt(P, i, u){ const g = P.seg[i]; return Math.max(0, Math.min(1, g.s0 + g.sg * g.dist * g.ease(Math.max(0, Math.min(1, u))))); }
function cprCamPos(t, cv, s){ const p = cv.getPointAt(Math.max(0, Math.min(1, s))); p.y += +t.camH + (+t.camH2 - +t.camH) * s; return p; }

// bo'lakning u nuqtasidagi qarash yo'nalishi (p — kamera joyi)
function cprDir(t, cv, P, i, u, p){
  const g = P.seg[i], r = g.r, s = cprSAt(P, i, u);
  const tg = cv.getTangentAt(Math.min(0.999, Math.max(0.001, s))); tg.y *= 0.5; if (tg.lengthSq() < 1e-6) tg.set(0, 0, 1); tg.normalize();
  const fw = tg.clone().multiplyScalar(g.sign), flat = V3(fw.x, 0, fw.z); if (flat.lengthSq() < 1e-6) flat.set(0, 0, 1); flat.normalize();
  const h = +t.camH + (+t.camH2 - +t.camH) * s;
  const lk = r.lk || "fwd";
  if (lk === "fwd"){ const d = fw.clone(); d.y -= Math.min(0.35, h * 0.05); return d.normalize(); }
  if (lk === "back") return flat.clone().negate().setY(-0.08).normalize();
  if (lk === "left") return V3(flat.z, -0.08, -flat.x).normalize();
  if (lk === "right") return V3(-flat.z, -0.08, flat.x).normalize();
  if (lk === "down") return flat.clone().multiplyScalar(0.35).setY(-1).normalize();
  if (lk === "up") return flat.clone().setY(0.7).normalize();
  if (lk === "center") return P.ctr.clone().sub(p).normalize();
  if (lk === "pt" && r.tg) return V3(...r.tg).sub(p).normalize();
  if (lk.startsWith("char:")){ const c = chars.find(x => x.letter === lk.slice(5) && x.onStage);
    if (c) return c.pos.clone().add(V3(0, (c.height || 1.7) * 0.72, 0)).sub(p).normalize(); return fw; }
  const prev = i > 0 ? cprDir(t, cv, P, i - 1, 1, p) : fw.clone();
  if (lk === "keep" || lk === "pt") return prev;
  if (lk === "pan"){ const a = 2 * Math.PI * g.ease(Math.max(0, Math.min(1, u))), c = Math.cos(a), sn = Math.sin(a);
    return V3(prev.x * c + prev.z * sn, prev.y, -prev.x * sn + prev.z * c).normalize(); }
  return fw;
}
function cprFovAt(P, i){ for (let j = i; j >= 0; j--){ const mm = +P.seg[j].r.mm; if (mm > 0) return cprFov(mm); } return 38; }

// --- vaqt τ dagi kamera holati ---
function cprState(t, cv, P, τ){
  τ = Math.max(0, Math.min(P.total, τ));
  let i = P.seg.findIndex(g => τ < g.t1); if (i < 0) i = P.seg.length - 1;
  const g = P.seg[i], u = (τ - g.t0) / g.d, s = cprSAt(P, i, u), p = cprCamPos(t, cv, s);
  let dir = cprDir(t, cv, P, i, u, p), fov = cprFovAt(P, i);
  const B = Math.min(0.8, g.d * 0.5), w = τ - g.t0;   // oldingi bo'lakdan silliq burilish
  if (i > 0 && w < B && !["keep", "pan"].includes(g.r.lk)){ const k = w / B, e = k * k * (3 - 2 * k);
    const d0 = cprDir(t, cv, P, i - 1, 1, p); dir = d0.lerp(dir, e); if (dir.lengthSq() < 1e-6) dir.copy(d0); dir.normalize();
    fov = cprFovAt(P, i - 1) + (fov - cprFovAt(P, i - 1)) * e; }
  return { i, u, s, p, dir, fov };
}
function cprPose(k){
  const r = k.run, P = r.plan; let τ = now - r.t0;
  if (r.loop) τ = ((τ % P.total) + P.total) % P.total; else if (τ >= P.total){ τ = P.total; r.done = true; }
  const st = cprState(r.t, r.cv, P, τ), tgt = st.p.clone().addScaledVector(st.dir, 6);
  if (!k.main){ k.pos.copy(st.p); k.tgt.copy(tgt); k.fov = st.fov; }
  return { pos: st.p, tgt, fov: st.fov, pov: null };
}
{ const base = cpPose; cpPose = function(k){ if (k.run && k.run.plan) return cprPose(k); return base(k); }; }
{ const base = cpStart; cpStart = function(t, idx, o){
  o = o || {}; const look = o.look || t.camLook || "fwd", want = look === "plan" && (t.camPlan || []).length;
  if (look === "plan" && !want) o = Object.assign({}, o, { look: "fwd" });
  const d = base(t, idx, want ? Object.assign({}, o, { look: "fwd" }) : o); if (!d || !want) return d;
  const run = idx > 0 ? cams[idx - 1] && cams[idx - 1].run : scriptCam && scriptCam.run; if (!run) return d;
  const P = cprCompile(t, run.cv); if (!P) return d;
  run.plan = P; run.rec = null; run.look = "plan"; run.dur = P.total;
  return run.loop ? 0.1 : P.total; }; }

// --- saqlash (brauzer + 💾 Sahnalarim) ---
{ const base = trSave; trSave = function(){ base();
  try { const s = JSON.parse(localStorage.getItem("chizma_traj_v1") || "null"); if (!s) return;
    for (const o of s.list){ const t = TR.list.find(x => x.id === o.id); if (t && t.camPlan && t.camPlan.length) o.camPlan = t.camPlan; }
    localStorage.setItem("chizma_traj_v1", JSON.stringify(s)); } catch (e){} }; }
{ const base = scnCols; scnCols = function(){ const C = base(), T = C.find(c => c.k === "traj");
  if (T){ const ser = T.ser; T.ser = t => Object.assign(ser(t), t.camPlan && t.camPlan.length ? { camPlan: t.camPlan } : {}); } return C; }; }
try { const s = JSON.parse(localStorage.getItem("chizma_traj_v1") || "null"); if (s) for (const o of s.list) if (o.camPlan){ const t = TR.list.find(x => x.id === o.id); if (t && !t.camPlan) t.camPlan = o.camPlan; } } catch (e){}

// --- matn ↔ reja ---
const cprNum = x => parseFloat(String(x).replace(",", "."));
function cprParse(text){
  const out = [];
  for (let part of String(text || "").split(/;|\n|\s+keyin\s+|\s+so['‘’`]?ng\s+/i)){
    part = part.trim(); if (!part) continue; const o = {}; let rest = " " + part + " ";
    let m = rest.match(/(\d+(?:[.,]\d+)?)\s*(?:soniya|sekund|sek|s)\b/i); if (m){ o.d = cprNum(m[1]); rest = rest.replace(m[0], " "); }
    m = rest.match(/(\d+(?:[.,]\d+)?)\s*mm\b/i); if (m){ o.mm = cprNum(m[1]); rest = rest.replace(m[0], " "); }
    else if (/zum|yaqinlash/i.test(rest)) o.mm = 85; else if (/keng\s+(?:obyektiv|kadr)/i.test(rest)) o.mm = 18;
    m = rest.match(/(\d+(?:[.,]\d+)?)\s*m\s*\/\s*s/i); if (m){ o.v = cprNum(m[1]); rest = rest.replace(m[0], " "); }
    // qarash: «X ga qarab», «Xga qarab»
    m = rest.match(/(\S+?)\s*-?\s*(?:ga|ka|qa)\s+qara\S*/i) || rest.match(/(\S+)\s+qara\S*/i);
    if (/aylan|360/i.test(rest)) o.lk = "pan";
    else if (/qotib|o['‘’`]?zgarmay/i.test(rest)) o.lk = "keep";
    if (m && !o.lk){ const w = m[1].replace(/['‘’`]/g, "").toLowerCase(); rest = rest.replace(m[0], " ");
      const c = chars.find(x => x.letter.toLowerCase() === w || (x.isMonster && x.d && String(x.d.name).toLowerCase() === w));
      o.lk = c ? "char:" + c.letter : /^old/.test(w) ? "fwd" : /^orqa/.test(w) ? "back" : /^chap/.test(w) ? "left" : /^ong/.test(w) ? "right"
        : /^(past|yer)/.test(w) ? "down" : /^(tepa|osmon|yuqori)/.test(w) ? "up" : /^(markaz|orta)/.test(w) ? "center" : "fwd"; }
    o.mv = /orqaga/i.test(rest) ? "b" : /to['‘’`]?xta|turib|tursin|joyida|qimirlama/i.test(rest) ? "s" : "f";
    if (o.v == null) o.v = /juda\s+tez/i.test(rest) ? 6 : /tez/i.test(rest) && !/tezlash/i.test(rest) ? 4 : /juda\s+sekin/i.test(rest) ? 0.6 : /sekin/i.test(rest) && !/sekinlash/i.test(rest) ? 1 : 2;
    o.ez = /tezlash/i.test(rest) ? "power2.in" : /sekinlash/i.test(rest) ? "power2.out" : /prujina/i.test(rest) ? "elastic.out(1,0.5)" : /sakra/i.test(rest) ? "bounce.out"
      : /otil/i.test(rest) ? "expo.inOut" : /silliq|yumshoq/i.test(rest) ? "power1.inOut" : "none";
    if (!o.lk) o.lk = o.mv === "s" ? "keep" : "fwd";
    out.push(cprRow(o));
  }
  return out;
}
function cprLkName(r){ if ((r.lk || "").startsWith("char:")) return r.lk.slice(5) + " ga qarab";
  return { fwd: "oldinga qarab", back: "orqaga qarab", left: "chapga qarab", right: "o'ngga qarab", down: "pastga qarab", up: "tepaga qarab", center: "markazga qarab",
    pan: "aylanib", keep: "qotib", pt: "nuqtaga qarab" }[r.lk] || "oldinga qarab"; }
function cprText(plan){
  return (plan || []).map(cprRow).map(r => {
    const mv = r.mv === "b" ? "orqaga " + r.v + " m/s" : r.mv === "s" ? "to'xtab" : "oldinga " + r.v + " m/s";
    const ez = { "power1.inOut": " silliq", "power2.in": " tezlashib", "power2.out": " sekinlashib", "expo.inOut": " otilib", "elastic.out(1,0.5)": " prujina", "bounce.out": " sakrab", "back.inOut": "" }[r.ez] || "";
    return `${r.d} s ${mv}${r.mv === "s" ? "" : ez} ${cprLkName(r)}${+r.mm > 0 ? " " + r.mm + " mm" : ""}`; }).join("; ");
}

// --- belgilar: har bo'lak boshi yo'lda raqam bilan (videoga tushmaydi) ---
const cprNumTex = {};
function cprLabel(n, col){ const key = n + col; if (!cprNumTex[key]){ const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
    x.fillStyle = col; x.beginPath(); x.arc(32, 32, 28, 0, 7); x.fill(); x.fillStyle = "#fff"; x.font = "bold 34px system-ui,sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(n), 32, 34);
    cprNumTex[key] = new THREE.CanvasTexture(c); }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cprNumTex[key], depthTest: false })); s.scale.setScalar(0.55); s.renderOrder = 999; return s; }
function cprMarks(){
  CPR.g.children.slice().forEach(o => { CPR.g.remove(o); if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose(); });
  const t = CPR.t; if (!t || !TR.show) return; const cv = rdCurve(t); if (!cv) return; const P = cprCompile(t, cv); if (!P) return;
  P.seg.forEach((g, i) => { const p = cprCamPos(t, cv, g.s0); const s = cprLabel(i + 1, g.sg < 0 ? "#d9412b" : g.sg ? "#2b7fd9" : "#888"); s.position.copy(p).add(V3(0, 0.45, 0)); CPR.g.add(s);
    if (g.r.lk === "pt" && g.r.tg){ const q = V3(...g.r.tg), m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffa21a, depthTest: false }));
      m.position.copy(q); m.renderOrder = 998; CPR.g.add(m);
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, q]), new THREE.LineDashedMaterial({ color: 0xffa21a, dashSize: 0.3, gapSize: 0.2, depthTest: false }));
      l.computeLineDistances(); l.renderOrder = 998; CPR.g.add(l); } });
}
setInterval(() => { CPR.g.visible = !recording && TR.show && !!CPR.t && CPR.t.place === rdPlace(); }, 200);

// --- 🎯 nuqtani sahnadan tanlash ---
window.addEventListener("pointerdown", e => {   // oynada ushlanadi — sahnaning boshqa asboblaridan oldin
  if (CPR.pick < 0 || e.button !== 0 || e.target !== canvas) return; e.stopImmediatePropagation(); e.preventDefault();
  const t = CPR.t, row = t && t.camPlan && t.camPlan[CPR.pick]; CPR.pick = -1; canvas.style.cursor = "";
  if (!row) return; const q = cpxPick(e); row.tg = [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)]; row.lk = "pt";
  trSave(); cprUi(); setMsg("trMsg", "🎯 Nuqta belgilandi.", "ok");
}, true);
window.addEventListener("keydown", e => { if (CPR.pick >= 0 && e.key === "Escape"){ CPR.pick = -1; canvas.style.cursor = ""; cprUi(); e.stopImmediatePropagation(); } }, true);

// --- panel ---
(function cprPanel(){
  const box = document.createElement("div"); box.id = "cprBox";
  box.style.cssText = "border:1.5px solid var(--line);border-radius:8px;padding:6px 8px;margin:6px 0;display:flex;flex-direction:column;gap:5px";
  box.innerHTML = `<b style="font-size:13px">🗓 Kamera rejasi: qachon, qayerga, qanday tezlikda</b>
    <small style="color:var(--graphite)">Har qator — bir bo'lak vaqt. Kamera qatorlarni ketma-ket bajaradi, qarash va zum silliq o'tadi.</small>
    <div id="cprBar" style="display:flex;height:22px;border-radius:5px;overflow:hidden;border:1px solid var(--line);font:11px/22px system-ui,sans-serif"></div>
    <div id="cprRows" style="display:flex;flex-direction:column;gap:4px"></div>
    <div class="row" style="gap:6px;flex-wrap:wrap"><button id="cprAdd" class="small">➕ Qator</button><button id="cprPlay" class="small">▶ Ko'rish</button>
      <button id="cprTpl" class="small">✨ Namuna</button><button id="cprClr" class="small">🗑 Tozalash</button></div>
    <label style="font-size:12.5px">📝 Matn bilan yozish <textarea id="cprTxt" rows="3" style="width:100%;height:4.6em;min-height:0;resize:vertical;font:13px system-ui,sans-serif" placeholder="3 s oldinga 2 m/s A ga qarab; 2 s to'xtab chapga qarab; 4 s orqaga tez pastga qarab"></textarea></label>
    <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center"><button id="cprApply" class="small">✔ Matndan reja</button><small id="cprInfo" style="color:var(--graphite)"></small></div>`;
  ($("cpxBox") || $("cpBox") || $("trList")).after(box);
  $("cprAdd").onclick = () => { const t = CPR.t; if (!t) return; const last = (t.camPlan || []).slice(-1)[0];
    t.camPlan = (t.camPlan || []).concat([cprRow(last ? { mv: last.mv, v: last.v, lk: last.lk === "pt" ? "keep" : last.lk } : {})]); t.camLook = "plan"; cprDone(); };
  $("cprTpl").onclick = () => { const t = CPR.t; if (!t) return; const c = chars.find(x => x.onStage);
    t.camPlan = cprParse(`3 s oldinga 2 m/s tezlashib oldinga qarab; 2 s to'xtab ${c ? c.letter + " ga" : "chapga"} qarab 60 mm; 3 s orqaga 1.5 m/s silliq pastga qarab; 2 s to'xtab aylanib`); t.camLook = "plan"; cprDone(); };
  $("cprClr").onclick = () => { const t = CPR.t; if (!t) return; t.camPlan = []; if (t.camLook === "plan") t.camLook = "fwd"; cprDone(); };
  $("cprPlay").onclick = () => { const t = CPR.t; if (!t) return; if (typeof CPX !== "undefined" && CPX.mode) cpxEnd(true); if ((t.camPlan || []).length) t.camLook = "plan"; trWalk(t); };
  $("cprApply").onclick = () => { const t = CPR.t; if (!t) return; const p = cprParse($("cprTxt").value); if (!p.length) return setMsg("trMsg", "Matndan reja chiqmadi: masalan «3 s oldinga 2 m/s A ga qarab; 2 s to'xtab».", "err");
    t.camPlan = p; t.camLook = "plan"; cprDone(); setMsg("trMsg", `🗓 Reja: ${p.length} qator.`, "ok"); };
})();
function cprDone(){ trSave(); cprUi(); if (typeof cpxUi === "function") cpxUi(); }
function cprUi(){
  const list = typeof cpxCamTrajs === "function" ? cpxCamTrajs() : [], box = $("cprBox");
  CPR.t = typeof CPX !== "undefined" && CPX.t && list.includes(CPX.t) ? CPX.t : list[list.length - 1] || null;
  box.hidden = !CPR.t; const t = CPR.t; if (!t){ cprMarks(); return; }
  const P = cprCompile(t), rows = t.camPlan || [], el = $("cprRows"); el.innerHTML = "";
  const opts = (A, v) => A.map(([k, n]) => `<option value="${k}"${k === v ? " selected" : ""}>${n}</option>`).join("");
  const lkOpts = r => opts(CPR_LK, r.lk) + chars.filter(c => c.onStage).map(c => `<option value="char:${c.letter}"${r.lk === "char:" + c.letter ? " selected" : ""}>${c.isMonster ? c.d.name : c.letter} ga</option>`).join("");
  rows.forEach((r0, i) => { const r = cprRow(r0), g = P && P.seg[i];
    const d = document.createElement("div"); d.className = "rdrow";
    d.style.cssText = "display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;padding:4px 6px;border:1px solid var(--line);border-radius:6px;font-size:12.5px";
    d.innerHTML = `<b style="min-width:18px">${i + 1}.</b><span style="color:var(--graphite)">${g ? g.t0.toFixed(1) + "–" + g.t1.toFixed(1) + " s" : ""}</span>
      <label>⏱ <input type="number" data-k="d" min="0.1" max="120" step="0.1" value="${r.d}" style="width:56px"> s</label>
      <select data-k="mv" aria-label="Harakat yo'nalishi">${opts(CPR_MV, r.mv)}</select>
      <label ${r.mv === "s" ? "hidden" : ""}>⚡ <input type="number" data-k="v" min="0" max="60" step="0.1" value="${r.v}" style="width:56px"> m/s</label>
      <select data-k="ez" aria-label="Harakat uslubi" ${r.mv === "s" ? "hidden" : ""}>${opts(CPR_EZ, r.ez)}</select>
      <label>👁 <select data-k="lk" aria-label="Qayerga qaraydi">${lkOpts(r)}</select></label>
      ${r.lk === "pt" ? `<button data-a="pick" class="small${CPR.pick === i ? " on" : ""}">🎯 ${r.tg ? "qayta tanlash" : "sahnadan tanlang"}</button>` : ""}
      <label title="Obyektiv: 18 — keng, 35 — oddiy, 85+ — yaqin (zum). 0 — oldingisicha">🔍 <input type="number" data-k="mm" min="0" max="300" step="1" value="${r.mm}" style="width:52px"> mm</label>
      <span style="flex:1"></span><button data-a="up" class="small" title="Yuqoriga">↑</button><button data-a="dn" class="small" title="Pastga">↓</button><button data-a="del" class="small" title="O'chirish">🗑</button>`;
    d.querySelectorAll("[data-k]").forEach(inp => inp.onchange = () => { const k = inp.dataset.k; t.camPlan[i] = cprRow(t.camPlan[i]);
      t.camPlan[i][k] = inp.type === "number" ? Math.max(0, +inp.value || 0) : inp.value; if (k === "d") t.camPlan[i].d = Math.max(0.1, t.camPlan[i].d);
      if (k === "lk" && inp.value === "pt" && !t.camPlan[i].tg){ CPR.pick = i; canvas.style.cursor = "crosshair"; setMsg("trMsg", "🎯 Sahnada kamera qaraydigan joyni bosing (Esc — bekor).", ""); }
      t.camLook = "plan"; cprDone(); });
    d.querySelectorAll("[data-a]").forEach(b => b.onclick = () => { const a = b.dataset.a, P2 = t.camPlan;
      if (a === "del") P2.splice(i, 1); else if (a === "up" && i > 0) [P2[i - 1], P2[i]] = [P2[i], P2[i - 1]]; else if (a === "dn" && i < P2.length - 1) [P2[i + 1], P2[i]] = [P2[i], P2[i + 1]];
      else if (a === "pick"){ CPR.pick = CPR.pick === i ? -1 : i; canvas.style.cursor = CPR.pick >= 0 ? "crosshair" : ""; if (CPR.pick >= 0) setMsg("trMsg", "🎯 Sahnada kamera qaraydigan joyni bosing (Esc — bekor).", ""); cprUi(); return; }
      if (!P2.length && t.camLook === "plan") t.camLook = "fwd"; cprDone(); });
    el.append(d); });
  const bar = $("cprBar"); bar.innerHTML = ""; bar.hidden = !P;
  if (P) P.seg.forEach((g, i) => { const s = document.createElement("div"); s.style.cssText = `flex:${g.d} 0 0;min-width:0;overflow:hidden;white-space:nowrap;text-align:center;color:#fff;border-right:1px solid rgba(255,255,255,.5);background:${g.sg < 0 ? "#d9412b" : g.sg ? "#2b7fd9" : "#8a8a8a"}`;
    s.textContent = `${i + 1} ${g.sg < 0 ? "◀" : g.sg ? "▶" : "⏸"} ${g.d}s`; s.title = `${i + 1}-qator: ${g.t0.toFixed(1)}–${g.t1.toFixed(1)} s, ${cprLkName(g.r)}`; bar.append(s); });
  if (document.activeElement !== $("cprTxt")) $("cprTxt").value = cprText(rows);
  const end = P ? P.seg[P.seg.length - 1].s1 : 0;
  $("cprInfo").textContent = P ? `Jami ${P.total.toFixed(1)} s · yo'l ${P.L.toFixed(1)} m · oxirida yo'lning ${Math.round(end * 100)}% joyida` + (t.camLook === "plan" ? " · ▶ reja ishlatiladi" : "")
    : "Reja yo'q: ➕ Qator, ✨ Namuna yoki matn bilan yozing.";
  const clip = P ? P.seg.map((g, i) => g.clip ? i + 1 : 0).filter(Boolean) : [];
  if (clip.length) $("cprInfo").textContent += ` · ⚠ ${clip.join(", ")}-qatorda kamera yo'l chetiga yetib to'xtab qoladi (tezlik yoki vaqtni kamaytiring)`;
  cprMarks();
}
// 20ta paneli: «Uchganda» ro'yxatiga reja varianti
{ const b = cpxUi; cpxUi = function(){ b();
  const sel = $("cpxUse"); if (sel && !sel.querySelector("option[value=plan]")){ const o = document.createElement("option"); o.value = "plan"; o.textContent = "🗓 kamera rejasi bo'yicha"; sel.append(o); }
  const t = typeof CPX !== "undefined" && CPX.t; if (sel){ sel.querySelector("option[value=plan]").disabled = !(t && (t.camPlan || []).length); if (t && t.camLook === "plan") sel.value = "plan"; }
  if (t && t.camLook === "plan" && $("cpxNote")) $("cpxNote").textContent = `Ssenariyda: «kamera ${t.id}-traektoriya bo'ylab uchsin» — kamera 🗓 rejani bajaradi (videoga yozishda ham).`;
  if ($("cprBox")) cprUi(); }; }
{ const b = cpxLookOpts; cpxLookOpts = function(){ b(); const sel = $("cpLook"); if (!sel) return;
  if (!sel.querySelector("option[value=plan]")){ const o = document.createElement("option"); o.value = "plan"; o.textContent = "🗓 kamera rejasi bo'yicha"; sel.append(o); }
  const t = TR.cur; if (t && isCamWho(t.who) && t.camLook === "plan") sel.value = "plan"; }; }
{ const b = trBuild; trBuild = function(t){ b(t); if (t === CPR.t) cprMarks(); }; }
{ const b = trRemove; trRemove = function(t){ if (CPR.t === t){ CPR.pick = -1; CPR.t = null; } return b(t); }; }

// --- ssenariy ---
{ const base = parseLine; parseLine = function(l, no, ctx){
  const m = String(l).match(/^\s*kamera(?:\s*-?\s*(\d+)(?=\s))?\s+(\d+)\s*-?\s*tra[ye]kt?oriya\S*\s+rejasi\s*:?\s*(.*)$/i);
  if (m){ const t = TR.list.find(x => x.id === +m[2]);
    if (!t) return { steps: [], errors: [no + "-qator: " + m[2] + "-traektoriya yo'q («Traektoriya» bo'limida chizing)"], hard: true };
    const p = cprParse(m[3]); if (!p.length) return { steps: [], errors: [no + "-qator: rejani tushunmadim — masalan «3 s oldinga 2 m/s A ga qarab; 2 s to'xtab chapga qarab»"] };
    t.camPlan = p; t.camLook = "plan"; trSave(); setTimeout(() => { if ($("cprBox")) cprUi(); }, 0);
    return { steps: [{ cmds: [{ camPath: t.id, camIdx: m[1] ? +m[1] : (isCamWho(t.who) ? +t.who.split(":")[1] : 0), camOpt: { look: "plan" } }], line: no }], errors: [] }; }
  const r = base(l, no, ctx);
  const c = r && r.steps && r.steps[0] && r.steps[0].cmds && r.steps[0].cmds.find(x => x.camPath);
  if (c && /reja/i.test(l)) c.camOpt.look = "plan";
  return r; }; }
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
  const add = `🗓 Kamera rejasi (vaqt bo'yicha yo'nalish, tezlik va qarash; bo'laklar «;» bilan): "kamera 2-traektoriya rejasi: 3 s oldinga 2 m/s A ga qarab; 2 s to'xtab chapga qarab 85 mm; 4 s orqaga tez sekinlashib pastga qarab; 3 s to'xtab aylanib". Bo'lak so'zlari: oldinga/orqaga/to'xtab, N m/s yoki tez/sekin, tezlashib/sekinlashib/silliq/prujina/sakrab, X ga qarab (oldinga, orqaga, chapga, o'ngga, pastga, tepaga, markazga, personaj harfi), aylanib (360°), qotib, N mm (zum). Saqlangan rejani ishlatish: "kamera 2-traektoriya bo'ylab reja bilan uchsin".\n\n`;
  return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }
{ let pl = rdPlace(); setInterval(() => { const p = rdPlace(); if (p !== pl){ pl = p; CPR.pick = -1; cprUi(); } }, 400); }
cprUi();
