/* ================= 🌳 O'simlik chizish (yo'l chizish kabi: egri chiziq bo'ylab qator yoki yopiq maydon ichiga sochish) ================= */
const PL = { list: [], seq: 0, edit: false, cur: null, sel: -1, drag: null, handles: new THREE.Group(), group: new THREE.Group(), models: {}, kinds: [] };
scene.add(PL.group); scene.add(PL.handles);
const plRay = new THREE.Raycaster();
function plRand(seed){ let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
// built-in models already on the site (nature/), plus any extra ones listed in bk/plants.json (e.g. from BlenderKit)
const PL_BUILTIN = [
  { key: "vx_oak", nat: "vx_oak", name: "Kubik eman", group: "kubik", h: 5 },
  { key: "vx_birch", nat: "vx_birch", name: "Kubik qayin", group: "kubik", h: 6 },
  { key: "vx_spruce", nat: "vx_spruce", name: "Kubik archa", group: "kubik", h: 6 },
  { key: "lowpoly_tree", nat: "lowpoly_tree", name: "Low-poly daraxt", group: "multfilm", h: 5 },
  { key: "d_kuzgi", nat: "d_kuzgi", name: "Kuzgi daraxt", group: "multfilm", h: 6 },
  { key: "d_bargli", nat: "d_bargli", name: "Bargli daraxt", group: "multfilm", h: 6 },
  // «Narsalar → Daraxtlar» papkasidan ko'chirilgan daraxtlar (og'irlari «aralash»ga qo'shilmaydi)
  { key: "d_burama", nat: "d_burama", name: "Burama daraxt", group: "multfilm", h: 4.6 },
  { key: "d_oltin", nat: "d_oltin", name: "Oltin daraxt", group: "multfilm", h: 4.4 },
  { key: "d_qoyali", nat: "d_qoyali", name: "Qoyali daraxt", group: "multfilm", h: 4.2 },
  { key: "quiver_tree_02", nat: "quiver_tree_02", name: "Saksovul", group: "daraxt", h: 3.2, noMix: true },
  { key: "island_tree_02", nat: "island_tree_02", name: "Katta daraxt (chinor)", group: "daraxt", h: 4.2, noMix: true },
  { key: "island_tree_01", nat: "island_tree_01", name: "Orol daraxti", group: "daraxt", h: 5, noMix: true },
  { key: "tree_small_02", nat: "tree_small_02", name: "Kichik daraxt", group: "daraxt", h: 3.5, noMix: true },
  { key: "pine_sapling_small", nat: "pine_sapling_small", name: "Archa (qarag'ay)", group: "daraxt", h: 3.2, noMix: true },
  // foydalanuvchi yuklagan daraxtlar (Sketchfab GLB → siqilgan)
  { key: "t_akatsiya", nat: "t_akatsiya", name: "Akatsiya", group: "daraxt", h: 6 },
  { key: "t_dub", nat: "t_dub", name: "Dub (eman)", group: "daraxt", h: 7 },
  { key: "t_zarang", nat: "t_zarang", name: "Yashil zarang", group: "daraxt", h: 9 },
  { key: "t_zarang_a", nat: "t_zarang_a", name: "Qizil zarang 1", group: "daraxt", h: 6, noMix: true },
  { key: "t_zarang_b", nat: "t_zarang_b", name: "Qizil zarang 2", group: "daraxt", h: 6, noMix: true },
  { key: "t_zarang_c", nat: "t_zarang_c", name: "Qizil zarang 3", group: "daraxt", h: 5, noMix: true },
  { key: "t_akatsiya2", nat: "t_akatsiya2", name: "Kuzgi akatsiya", group: "daraxt", h: 7 },
  { key: "t_akatsiya2b", nat: "t_akatsiya2b", name: "Yashil akatsiya", group: "daraxt", h: 7 },
  // yer ustidagi mayda narsalar: barglar, shoxlar, kulba (o'lcham — haqiqiy, metrda)
  { key: "t_barg_zarang", nat: "t_barg_zarang", name: "Qizil zarang bargi", group: "yer", h: 0.0096 },
  { key: "t_barg_qayin", nat: "t_barg_qayin", name: "Sariq qayin bargi", group: "yer", h: 0.0008 },
  { key: "t_barg", nat: "t_barg", name: "Quruq barg", group: "yer", h: 0.09 },
  { key: "t_shox1", nat: "t_shox1", name: "Shox (kalta)", group: "yer", h: 0.06 },
  { key: "t_shox2", nat: "t_shox2", name: "Shox (uzun)", group: "yer", h: 0.05 },
  { key: "t_kulba", nat: "t_kulba", name: "Shoxlardan kulba", group: "yer", h: 2.2, noMix: true },
  { key: "fir_sapling_medium", nat: "fir_sapling_medium", name: "Archa ko'chati", group: "daraxt", h: 2.6, noMix: true },
  { key: "vx_bush", nat: "vx_bush", name: "Kubik buta", group: "kubik", h: 1.2 },
  { key: "shrub_01", nat: "shrub_01", name: "Buta", group: "buta", h: 1.1 },
  { key: "vx_grass", nat: "vx_grass", name: "Kubik maysa", group: "kubik", h: 0.5 },
  { key: "vx_flower", nat: "vx_flower", name: "Kubik gul", group: "kubik", h: 0.5 },
  { key: "grass_medium_02", nat: "grass_medium_02", name: "Maysa", group: "maysa", h: 0.45 }
];
async function plKinds(){
  if (PL.kinds.length) return PL.kinds;
  if (!plKinds.p) plKinds.p = (async () => { let extra = [];
    try { const r = await fetch(new URL("bk/plants.json", document.baseURI).href); if (r.ok) extra = await r.json(); } catch (e){}
    PL.kinds = [...extra, ...PL_BUILTIN]; return PL.kinds; })();
  return plKinds.p;
}
// one model → list of { geo (baked, height normalised to 1 m, base at y=0), mat, cast }
function plModel(key){
  if (PL.models[key]) return PL.models[key];
  const K = PL.kinds.find(k => k.key === key); if (!K) return Promise.resolve(null);
  if (K.nat) return (PL.models[key] = natureLoad(K.nat).then(vs => { const v = vs && (vs.whole && vs.whole.parts.length ? vs.whole : vs.variants[0]); if (!v) return null; const h = Math.max(1e-3, v.size.y);
    return v.parts.map(p => ({ geo: p.geo.clone().scale(1 / h, 1 / h, 1 / h), mat: p.mat })); }).catch(() => null));
  return (PL.models[key] = new Promise(res => {
    new THREE.GLTFLoader().load(new URL("bk/" + K.file, document.baseURI).href, g => {
      const root = g.scene; root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root), h = Math.max(1e-3, box.max.y - box.min.y), c = box.getCenter(V3());
      const fix = new THREE.Matrix4().makeScale(1 / h, 1 / h, 1 / h).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
      const parts = [];
      root.traverse(o => { if (!o.isMesh) return;
        const geo = o.geometry.clone(); geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(fix, o.matrixWorld));
        if (!geo.attributes.normal) geo.computeVertexNormals();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach(m => { if (m.map){ m.map.anisotropy = 4; } if (m.alphaTest === 0 && m.transparent && m.map){ m.alphaTest = 0.45; m.transparent = false; } m.side = THREE.DoubleSide; });
        parts.push({ geo, mat: o.material }); });
      res(parts);
    }, undefined, () => res(null));
  }));
}
function plGroundY(x, z, fallback){
  plRay.set(V3(x, 400, z), V3(0, -1, 0)); plRay.far = 800;
  const objs = scene.children.filter(o => o !== PL.group && o !== PL.handles && o.visible && o !== RD.handles && !(typeof camGizmos !== "undefined" && o === camGizmos));
  const hits = plRay.intersectObjects(objs, true);
  for (const h of hits){ let skip = false; for (let q = h.object; q; q = q.parent){ if (!q.visible || q.userData.pick || (q.userData && q.userData.isChar)) { skip = true; break; } }
    if (!skip && h.object.isMesh && !h.object.isInstancedMesh) return h.point.y; }
  return fallback;
}
// where each plant goes: [x, y, z, rotY, scale]
function plSpots(p){
  if (p.mode === "moyqalam"){ // 🖌 har bir nuqta — bitta o'simlik
    return p.pts.map((q, i) => { const R = plRand(p.id * 977 + i * 131 + 13); return [q[0], plGroundY(q[0], q[2], q[1]), q[2], R() * Math.PI * 2, p.size * (1 - p.vary / 2 + R() * p.vary)]; }); }
  const cv = rdCurve(p); if (!cv) return [];
  const R = plRand(p.id * 977 + 13), out = [], MAX = 2500;
  if (p.mode === "maydon" && p.pts.length >= 3){
    const poly = cv.getSpacedPoints(Math.max(24, p.pts.length * 12)).map(q => [q.x, q.z, q.y]);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, ys = 0; poly.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); ys += q[2]; });
    const yAvg = ys / poly.length, inside = (x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++){ const a = poly[i], b = poly[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
    const st = p.gap; // jittered grid → even but natural
    for (let x = x0; x <= x1; x += st) for (let z = z0; z <= z1; z += st){
      const px = x + (R() - 0.5) * st * 0.9, pz = z + (R() - 0.5) * st * 0.9;
      if (!inside(px, pz)) continue; out.push([px, plGroundY(px, pz, yAvg), pz, R() * Math.PI * 2, 0]); if (out.length >= MAX) break; }
  } else {
    const len = cv.getLength(), n = Math.max(1, Math.floor(len / p.gap));
    const sides = p.side === "ikki" ? [-1, 1] : p.side === "chap" ? [-1] : p.side === "ong" ? [1] : [0];
    for (let i = 0; i <= n && out.length < MAX; i++){ const u = Math.min(1, (i + (p.side === "ikki" ? 0 : R() * 0.2)) / n), q = cv.getPointAt(u), t = cv.getTangentAt(u); t.y = 0; if (t.lengthSq() < 1e-6) t.set(1, 0, 0); t.normalize();
      for (const s of sides){ const off = s * p.off + (R() - 0.5) * p.gap * 0.3, px = q.x - t.z * off, pz = q.z + t.x * off;
        out.push([px, plGroundY(px, pz, q.y), pz, R() * Math.PI * 2, 0]); } }
  }
  out.forEach(o => { o[4] = p.size * (1 - p.vary / 2 + R() * p.vary); });
  return out;
}
let plBuildSeq = 0;
async function plBuild(p){
  const my = (p.bseq = ++plBuildSeq);
  if (p.mesh){ PL.group.remove(p.mesh); p.mesh.traverse(o => { if (o.isInstancedMesh) o.dispose && o.dispose(); }); p.mesh = null; }
  if (p.pts.length < (p.mode === "moyqalam" ? 1 : 2)) return;
  await plKinds();
  const keys = p.kind === "aralash" ? PL.kinds.filter(k => k.group === p.group && !k.noMix).map(k => k.key) : [p.kind];
  const models = (await Promise.all(keys.map(plModel))).map((m, i) => ({ key: keys[i], parts: m })).filter(m => m.parts);
  if (my !== p.bseq || !models.length) return;
  const spots = plSpots(p), g = new THREE.Group(), m4 = new THREE.Matrix4(), qu = new THREE.Quaternion(), up = V3(0, 1, 0);
  const R = plRand(p.id * 31 + 7), pick = spots.map(() => Math.floor(R() * models.length));
  models.forEach((m, mi) => { const mine = spots.filter((s, i) => pick[i] === mi); if (!mine.length) return;
    const K = PL.kinds.find(k => k.key === m.key), big = (K.h || 1) * p.size > 1.5;
    // katta ekin 16 m li bo'laklarga bo'linadi — ekrandan tashqaridagi bo'lak chizilmaydi (22b_perf)
    const cells = new Map(); mine.forEach(s => { const k = mine.length > 80 ? Math.floor(s[0] / 16) + "," + Math.floor(s[2] / 16) : "0"; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(s); });
    m.parts.forEach(pt => cells.forEach(cs => { const im = new THREE.InstancedMesh(pt.geo, pt.mat, cs.length);
      cs.forEach((s, i) => { const sc = s[4] * (K.h || 1); qu.setFromAxisAngle(up, s[3]); m4.compose(V3(s[0], s[1] - 0.02, s[2]), qu, V3(sc, sc, sc)); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true; im.castShadow = big; im.receiveShadow = true; im.frustumCulled = false; g.add(im); })); });
  g.userData.plant = p; g.visible = p.place === rdPlace(); PL.group.add(g); p.mesh = g; p.count = spots.length; plList();
}
function plHandles(){
  PL.handles.clear(); const p = PL.cur; if (!p) return;
  p.pts.forEach((q, i) => { const m = new THREE.Mesh(RD_HG, new THREE.MeshBasicMaterial({ color: i === PL.sel ? 0xffa21a : i === 0 ? 0x2c8a57 : 0x3aa35c, depthTest: false }));
    m.renderOrder = 999; m.position.set(q[0], q[1] + 0.25, q[2]); m.userData.pli = i; PL.handles.add(m); });
  if (p.pts.length >= 2 && p.mode !== "moyqalam"){ const cv = rdCurve(p); const geo = new THREE.BufferGeometry().setFromPoints(cv.getSpacedPoints(Math.max(16, p.pts.length * 12)).map(v => v.setY(v.y + 0.25)));
    const ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x5fd17a, depthTest: false })); ln.renderOrder = 998; PL.handles.add(ln); }
}
function plSave(){ try { localStorage.setItem("chizma_plants_v1", JSON.stringify({ seq: PL.seq, list: PL.list.map(({ mesh, bseq, count, ...r }) => r) })); } catch (e){} }
function plLoad(){ try { const s = JSON.parse(localStorage.getItem("chizma_plants_v1") || "null"); if (!s) return; PL.seq = s.seq || 0; for (const p of s.list){ PL.list.push(p); plBuild(p); } } catch (e){} }
function plRead(p){ p.kind = $("plKind").value; const K = PL.kinds.find(k => k.key === p.kind); p.group = K ? K.group : ($("plKind").selectedOptions[0] || {}).dataset?.g || "daraxt";
  p.mode = $("plMode").value; p.side = $("plSide").value; p.gap = +$("plGap").value; p.off = +$("plOff").value; p.size = +$("plSize").value; p.vary = 0.5; p.closed = p.mode === "maydon"; }
function plSyncUi(){ $("plNew").textContent = PL.edit ? "✔ Tugatish" : "➕ Yangi ekish"; $("plNew").classList.toggle("on", PL.edit);
  const p = PL.cur; if (p){ $("plKind").value = p.kind; $("plMode").value = p.mode; $("plSide").value = p.side; $("plGap").value = p.gap; $("plOff").value = p.off; $("plSize").value = p.size; }
  $("plGapV").textContent = (+$("plGap").value).toFixed(1) + " m"; $("plOffV").textContent = (+$("plOff").value).toFixed(1) + " m"; $("plSizeV").textContent = (+$("plSize").value).toFixed(1) + "×";
  $("plSideRow").hidden = $("plMode").value !== "qator"; }
function plList(){
  const box = $("plList"); if (!box) return; box.innerHTML = "";
  PL.list.filter(p => p.place === rdPlace()).forEach(p => { const row = document.createElement("div"); row.className = "row rdrow" + (p === PL.cur ? " on" : "");
    const K = PL.kinds.find(k => k.key === p.kind), t = document.createElement("span");
    t.textContent = p.id + "-ekin · " + (K ? K.name : p.group === "multfilm" ? "Aralash multfilm daraxt" : p.group === "kubik" ? "Aralash kubik (Minecraft)" : p.group === "maysa" ? "Aralash maysa" : p.group === "yer" ? "Aralash barg va shox" : p.group === "buta" ? "Aralash buta" : "Aralash daraxt") + " · " + (p.mode === "maydon" ? "maydon" : p.mode === "moyqalam" ? "moyqalam" : "qator") + " · " + (p.count || 0) + " dona"; row.append(t);
    row.append(mkBtn("✏ Tahrir", p === PL.cur ? "on" : "", () => plEdit(p)));
    row.append(mkBtn("🗑", "", () => { if (PL.cur === p) plStop(); if (p.mesh) PL.group.remove(p.mesh); PL.list.splice(PL.list.indexOf(p), 1); plSave(); plList(); }));
    box.append(row); });
}
function plEdit(p){ if (RD.edit) rdStop(); PL.cur = p; PL.edit = true; PL.sel = -1; if (typeof setView === "function" && viewMode !== "free") setView("free"); plHandles(); plSyncUi(); plList();
  setMsg("plMsg", p.mode === "moyqalam" ? "🖌 Moyqalam: yerga bosing — o'sha joyga bitta daraxt qo'yiladi. Bosib turib sudrasangiz, «Oraliq» masofasida bittalab ekib boradi. Daraxt nuqtasini torting — ko'chadi, X — o'chirish, Enter — tugatish." : p.mode === "maydon" ? "Maydon chegarasini chizing: yerga ketma-ket bosing (kamida 3 nuqta), ichi o'simlik bilan to'ladi. Nuqtalarni torting, X — o'chirish, Enter — tugatish." : "Yerga ketma-ket bosing — o'simliklar chiziq bo'ylab qator bo'lib ekiladi. Nuqtalarni torting, X — o'chirish, Enter — tugatish.", "ok"); }
function plStop(){ PL.edit = false; PL.sel = -1; PL.drag = null; const p = PL.cur; PL.cur = null;
  if (p && p.pts.length < (p.mode === "moyqalam" ? 1 : 2)){ if (p.mesh) PL.group.remove(p.mesh); PL.list.splice(PL.list.indexOf(p), 1); }
  plHandles(); plSave(); plSyncUi(); plList(); controls.enabled = viewMode === "free" && !opMode; setMsg("plMsg", PL.list.length ? "Saqlandi. Joy almashtirsangiz ham shu joyga qaytganda o'simliklar turadi." : "", "ok"); }
(async () => {
  const kinds = await plKinds();
  const grp = (g, label) => { const ks = kinds.filter(k => k.group === g); return ks.length ? `<optgroup label="${label}"><option value="aralash" data-g="${g}">🎲 Aralash ${label.toLowerCase()}</option>${ks.map(k => `<option value="${k.key}">${k.name}</option>`).join("")}</optgroup>` : ""; };
  $("plKind").innerHTML = grp("daraxt", "Daraxt") + grp("multfilm", "Multfilm daraxtlari") + grp("kubik", "Minecraft (kubik)") + grp("buta", "Buta") + grp("maysa", "Maysa") + grp("yer", "Barg va shox") || `<option value="">— model yo'q —</option>`;
  // "aralash" appears per group: give each its own value
  [...$("plKind").querySelectorAll('option[value="aralash"]')].forEach(o => { o.value = "aralash:" + o.dataset.g; });
  plSyncUi(); plLoad(); plList();
})();
// "aralash:daraxt" → kind "aralash" + group
const plReadBase = plRead;
plRead = function(p){ plReadBase(p); if (p.kind.startsWith("aralash:")){ p.group = p.kind.split(":")[1]; p.kind = "aralash"; } };
const plSyncBase = plSyncUi;
plSyncUi = function(){ const p = PL.cur; if (p && p.kind === "aralash"){ p.kind = "aralash:" + p.group; plSyncBase(); p.kind = "aralash"; } else plSyncBase(); };
$("plNew").onclick = () => { if (PL.edit){ plStop(); return; }
  if (!PL.kinds.length){ setMsg("plMsg", "O'simlik modellari hali yuklanmagan.", "err"); return; }
  const p = { id: ++PL.seq, place: rdPlace(), pts: [], mesh: null }; plRead(p); PL.list.push(p); plEdit(p); };
["plKind", "plMode", "plSide"].forEach(id => $(id).onchange = () => { plSyncUi(); const p = PL.cur; if (p){ plRead(p); plBuild(p); plHandles(); plSave(); } });
["plGap", "plOff", "plSize"].forEach(id => { $(id).oninput = () => plSyncUi(); $(id).onchange = () => { const p = PL.cur; if (p){ plRead(p); plBuild(p); plSave(); } }; });
canvas.addEventListener("pointerdown", e => {
  if (!PL.edit || !PL.cur || recording || opMode || e.button !== 0 || e.altKey) return;
  setNdc(e);
  const hh = ray.intersectObjects(PL.handles.children.filter(m => m.isMesh), false)[0];
  e.stopImmediatePropagation(); e.preventDefault(); controls.enabled = false;
  if (hh){ PL.sel = hh.object.userData.pli; PL.drag = { id: e.pointerId }; canvas.setPointerCapture(e.pointerId); plHandles(); return; }
  PL.group.visible = false; const q = rdGroundHit(); PL.group.visible = true; if (!q){ controls.enabled = true; return; }
  const p = PL.cur, brush = p.mode === "moyqalam", at = PL.sel >= 0 && !brush ? PL.sel + 1 : p.pts.length;
  p.pts.splice(at, 0, [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)]); PL.sel = at;
  if (brush) plBuild(p);
  PL.drag = { id: e.pointerId, paint: brush }; canvas.setPointerCapture(e.pointerId); plHandles();
}, true);
canvas.addEventListener("pointermove", e => {
  if (!PL.drag || !PL.cur || PL.sel < 0) return; setNdc(e); PL.group.visible = false; const q = rdGroundHit(); PL.group.visible = true; if (!q) return;
  if (PL.drag.paint){ const p = PL.cur, l = p.pts[p.pts.length - 1];
    if (!l || Math.hypot(q.x - l[0], q.z - l[2]) >= Math.max(0.3, p.gap)){ p.pts.push([+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)]); PL.sel = p.pts.length - 1; plHandles(); if (!PL.drag.t) PL.drag.t = setTimeout(() => { if (PL.drag) PL.drag.t = 0; plBuild(p); }, 120); }
    return; }
  PL.cur.pts[PL.sel] = [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)]; plHandles();
}, true);
const plUp = () => { if (!PL.drag) return; PL.drag = null; plBuild(PL.cur); plSave(); controls.enabled = false; setTimeout(() => { if (PL.edit) controls.enabled = viewMode === "free" && !opMode; }, 0); };
canvas.addEventListener("pointerup", plUp, true); canvas.addEventListener("pointercancel", plUp, true);
window.addEventListener("keydown", e => {
  if (!PL.edit || typing()) return;
  if (e.key === "Enter"){ e.preventDefault(); plStop(); return; }
  if ((e.key === "x" || e.key === "X" || e.key === "Delete") && PL.sel >= 0 && PL.cur){ e.preventDefault(); e.stopImmediatePropagation(); PL.cur.pts.splice(PL.sel, 1); PL.sel = Math.min(PL.sel, PL.cur.pts.length - 1); plBuild(PL.cur); plHandles(); plSave(); }
  if (e.key === "Escape"){ PL.sel = -1; plHandles(); }
}, true);
// show each place's plants only there; hide handles while recording
let plPlaceNow = null;
setInterval(() => { PL.handles.visible = PL.edit && !recording; const pl = rdPlace(); if (pl === plPlaceNow) return; plPlaceNow = pl;
  for (const p of PL.list) if (p.mesh) p.mesh.visible = p.place === pl; if (PL.edit) plStop(); plList(); }, 400);
// starting a road edit ends a plant edit
{ const rdEditBase = rdEdit; rdEdit = function(r){ if (PL.edit) plStop(); return rdEditBase(r); }; }

/* Daraxt modellari endi faqat «🌳 O'simlik chizish» bo'limida: «Narsalar» palitrasidagi Daraxtlar papkasi olib tashlanadi
   (ssenariydagi «daraxt», «chinor» kabi so'zlar avvalgidek ishlayveradi). Chiroq «📦 Buyumlar»ga o'tadi. */
{ const fold = document.getElementById("palF_tree");
  if (fold){ const lamp = fold.querySelector('button[data-kind="chiroq"]') || [...fold.querySelectorAll("button")].find(b => /chiroq/.test(b.textContent));
    const misc = document.getElementById("palF_misc"); if (lamp && misc) misc.querySelector(".palette").appendChild(lamp);
    fold.remove(); if (misc){ const n = misc.querySelector(".palette").children.length, sm = misc.querySelector("summary small"); if (sm) sm.textContent = "(" + n + ")"; } } }
{ const base = palFolder; palFolder = function(kind){ const k = KINDS[kind]; if (k && k.tree && !k.fold3d){ const m = document.getElementById("palF_misc"); if (m) return m; } return base(kind); }; }
{ const pf = palFolders; palFolders = function(){ return pf().filter(f => f[0] !== "tree"); }; }
{ const base = paletteBtn; paletteBtn = function(kind){ if (KINDS[kind] && KINDS[kind].tree && kind !== "chiroq" && !KINDS[kind].fold3d) return; return base(kind); }; }
