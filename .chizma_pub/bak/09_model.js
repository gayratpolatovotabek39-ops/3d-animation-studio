/* ================= Modellash: build your own models from shapes, like a small Blender ================= */
const MOD = { parts: [], sel: null, undo: [], lib: {}, group: new THREE.Group(), tc: null };
scene.add(MOD.group);
const SHAPES = {
  kub: { name: "Kub", p: { seg: 1 }, geo: p => new THREE.BoxGeometry(1, 1, 1, p.seg, p.seg, p.seg) },
  shar: { name: "Shar", p: { seg: 24 }, geo: p => new THREE.SphereGeometry(0.5, p.seg, Math.max(4, p.seg >> 1)) },
  silindr: { name: "Silindr", p: { seg: 24, top: 1 }, geo: p => new THREE.CylinderGeometry(0.5 * p.top, 0.5, 1, p.seg) },
  konus: { name: "Konus", p: { seg: 24 }, geo: p => new THREE.ConeGeometry(0.5, 1, p.seg) },
  piramida: { name: "Piramida", p: { seg: 4 }, geo: p => new THREE.ConeGeometry(0.6, 1, p.seg) },
  halqa: { name: "Halqa (tor)", p: { seg: 24, tube: 0.3 }, geo: p => new THREE.TorusGeometry(0.4, 0.4 * p.tube, Math.max(6, p.seg >> 1), p.seg) },
  kapsula: { name: "Kapsula", p: { seg: 16 }, geo: p => { const g = new THREE.CylinderGeometry(0.3, 0.3, 0.6, p.seg, 1, true), a = new THREE.SphereGeometry(0.3, p.seg, p.seg >> 1, 0, Math.PI * 2, 0, Math.PI / 2), b = a.clone(); a.translate(0, 0.3, 0); b.rotateX(Math.PI); b.translate(0, -0.3, 0);
    return mergeGeos([g, a, b]); } },
  tekislik: { name: "Tekislik", p: { seg: 1 }, geo: p => { const g = new THREE.PlaneGeometry(1, 1, p.seg, p.seg); g.rotateX(-Math.PI / 2); return g; } },
  ikosfera: { name: "Tosh (ikosfera)", p: { seg: 1 }, geo: p => new THREE.IcosahedronGeometry(0.5, Math.min(4, p.seg)) },
  yulduz: { name: "Yulduz", p: { seg: 5, tube: 0.45 }, geo: p => { const sh = new THREE.Shape(), n = Math.max(3, p.seg); for (let i = 0; i < n * 2; i++){ const r = i % 2 ? 0.5 * p.tube : 0.5, a = i / (n * 2) * Math.PI * 2 + Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }); g.translate(0, 0, -0.1); return g; } },
  // a cut-out photo: stacked alpha-tested layers give it a solid edge, unit 1×1×1
  yumkub: { name: "Yumaloq kub", p: { tube: 0.25 }, geo: p => { const g = new THREE.BoxGeometry(1, 1, 1, 10, 10, 10), P = g.attributes.position, N = g.attributes.normal, r = clamp(p.tube, 0.02, 0.98) * 0.5, v = V3(), c = V3();
    for (let i = 0; i < P.count; i++){ v.fromBufferAttribute(P, i); c.set(clamp(v.x, -0.5 + r, 0.5 - r), clamp(v.y, -0.5 + r, 0.5 - r), clamp(v.z, -0.5 + r, 0.5 - r)); const d = v.clone().sub(c), L = d.length();
      if (L > 1e-6){ d.multiplyScalar(1 / L); P.setXYZ(i, c.x + d.x * r, c.y + d.y * r, c.z + d.z * r); N.setXYZ(i, d.x, d.y, d.z); } }
    return g; } },
  aylanma: { name: "Aylanma (profil)", hidden: true, ai: true, p: { seg: 32, prof: [[0, 0], [0.5, 0.05], [0.45, 0.5], [0.3, 0.95], [0, 1]] }, geo: p => {
    const pts = (Array.isArray(p.prof) ? p.prof : []).map(a => new THREE.Vector2(clamp(fin(a && a[0], 0), 0, 1) * 0.5, clamp(fin(a && a[1], 0), 0, 1) - 0.5));
    if (pts.length < 2) pts.splice(0, pts.length, new THREE.Vector2(0, -0.5), new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0.5, 0.5), new THREE.Vector2(0, 0.5));
    return new THREE.LatheGeometry(pts, Math.max(6, p.seg | 0)); } },
  hajm: { name: "Hajmli rasm", hidden: true, p: { tube: 0.65 }, geo: p => hajmGeo(p) },
  rasm: { name: "Rasm kesmasi", hidden: true, p: {}, geo: () => { const L = []; for (let i = 0; i < 9; i++){ const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0, i / 8 - 0.5); L.push(g); } return mergeGeos(L); } },
};
const RASM_TEX = new Map();
function rasmTex(src){
  let t = RASM_TEX.get(src); if (t) return t;
  const im = new Image(); t = new THREE.Texture(im); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  t.ready = new Promise(res => { im.onload = () => { t.needsUpdate = true; res(t); }; im.onerror = () => res(t); }); im.src = src;
  RASM_TEX.set(src, t); return t;
}
function rasmTexReady(src){ return rasmTex(src).ready; }
function mergeGeos(list){
  // tiny merge (non-indexed) so a shape made of pieces is one geometry
  const pos = [], nor = [];
  const uv = [], allUv = list.every(g => g.attributes.uv);
  for (let g of list){ g = g.index ? g.toNonIndexed() : g; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); if (allUv) uv.push(...g.attributes.uv.array); }
  const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); if (allUv) out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); return out;
}
function linCol(c){ return new THREE.Color(c).convertSRGBToLinear(); }   // picker/photo colours are sRGB; the renderer works in linear
function partMat(d){
  if (d.shape === "hajm") return new THREE.MeshStandardMaterial({ map: hajmTex(d.p.img), roughness: d.rough, metalness: d.metal, emissive: new THREE.Color(0) });
  if (d.shape === "rasm") return new THREE.MeshStandardMaterial({ map: rasmTex(d.p.img), alphaTest: 0.5, side: THREE.DoubleSide, roughness: d.rough, metalness: d.metal, emissive: new THREE.Color(0) });
  return new THREE.MeshStandardMaterial({ color: linCol(d.color), roughness: d.rough, metalness: d.metal, emissive: d.glow ? linCol(d.color) : new THREE.Color(0), emissiveIntensity: d.glow ? 0.9 : 0, transparent: d.opacity < 1, opacity: d.opacity, flatShading: !!d.flat, side: d.shape === "tekislik" ? THREE.DoubleSide : THREE.FrontSide }); }
function partMesh(d){
  const S = SHAPES[d.shape], m = new THREE.Mesh(S.geo(Object.assign({}, S.p, d.p || {})), partMat(d));
  if (d.shape === "rasm") m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: m.material.map, alphaTest: 0.5 });
  m.castShadow = true; m.receiveShadow = true; m.position.fromArray(d.pos); m.rotation.set(d.rot[0], d.rot[1], d.rot[2]); m.scale.fromArray(d.scale); m.userData.part = d; return m;
}
function partData(m){ const d = m.userData.part; d.pos = m.position.toArray().map(v => +v.toFixed(4)); d.rot = [m.rotation.x, m.rotation.y, m.rotation.z].map(v => +v.toFixed(4)); d.scale = m.scale.toArray().map(v => +v.toFixed(4)); return d; }
function modSnap(){ return JSON.stringify(MOD.parts.map(m => partData(m))); }
function modPush(){ MOD.undo.push(modSnap()); if (MOD.undo.length > 60) MOD.undo.shift(); }
function modLoad(list, keepSel){
  for (const m of MOD.parts){ MOD.group.remove(m); m.geometry.dispose(); m.material.dispose(); } MOD.parts = [];
  for (const d of list){ const m = partMesh(d); MOD.group.add(m); MOD.parts.push(m); }
  modSelect(keepSel != null ? MOD.parts[keepSel] || null : null);
}
function modAdd(shape){
  modPush();
  const t = controls.target, d = { shape, p: {}, color: $("modColor").value, rough: +$("modRough").value, metal: +$("modMetal").value, glow: $("modGlow").checked, opacity: +$("modOpacity").value, flat: $("modFlat").checked,
    pos: [+(t.x).toFixed(2), 0.5, +(t.z).toFixed(2)], rot: [0, 0, 0], scale: [1, 1, 1] };
  if (shape === "tekislik") d.pos[1] = 0.01;
  const m = partMesh(d); MOD.group.add(m); MOD.parts.push(m); modSelect(m); modUi();
  setMsg("modMsg", SHAPES[shape].name + " qo'shildi. G — ko'chirish, R — burish, S — o'lcham; Shift+D — nusxa; X — o'chirish; Ctrl+Z — bekor qilish.", "ok");
}
function modSelect(m){
  MOD.sel = m; MOD.parts.forEach(p => { p === m ? p.material.emissive.setHex(0x332200) : p.material.emissive.copy(p.userData.part.glow ? linCol(p.userData.part.color) : new THREE.Color(0)); });
  if (MOD.tc){ if (m) MOD.tc.attach(m); else MOD.tc.detach(); }
  modUi();
}
function modUi(){
  const m = MOD.sel, box = $("modSel"); box.hidden = !m; $("modCount").textContent = MOD.parts.length + " ta shakl";
  if (!m) return; const d = m.userData.part;
  $("modSelName").textContent = SHAPES[d.shape].name;
  ["x", "y", "z"].forEach((a, i) => { $("mp" + a).value = m.position.getComponent(i).toFixed(2); $("mr" + a).value = Math.round(m.rotation.toArray()[i] / DEG); $("ms" + a).value = m.scale.getComponent(i).toFixed(2); });
  $("modColor").value = d.color; $("modRough").value = d.rough; $("modMetal").value = d.metal; $("modGlow").checked = d.glow; $("modOpacity").value = d.opacity; $("modFlat").checked = !!d.flat;
  const S = SHAPES[d.shape], pp = Object.assign({}, S.p, d.p);
  $("modSegRow").hidden = !("seg" in S.p); $("modSeg").value = pp.seg; $("modSeg").min = d.shape === "piramida" || d.shape === "yulduz" ? 3 : 1; $("modSeg").max = d.shape === "kub" || d.shape === "tekislik" ? 8 : d.shape === "ikosfera" ? 4 : 64;
  $("modTopRow").hidden = !("top" in S.p); $("modTop").value = pp.top ?? 1;
  $("modTubeRow").hidden = !("tube" in S.p); $("modTube").value = pp.tube ?? 0.3;
}
function modRebuild(m){ const d = m.userData.part, S = SHAPES[d.shape]; m.geometry.dispose(); m.geometry = S.geo(Object.assign({}, S.p, d.p)); m.material.dispose(); m.material = partMat(d); modSelect(m); }
function modFromFields(){
  const m = MOD.sel; if (!m) return; modPush();
  ["x", "y", "z"].forEach((a, i) => { m.position.setComponent(i, +$("mp" + a).value || 0); m.scale.setComponent(i, Math.max(0.01, +$("ms" + a).value || 1)); });
  m.rotation.set(+$("mrx").value * DEG, +$("mry").value * DEG, +$("mrz").value * DEG); partData(m);
}
function modMatFromUi(){ const m = MOD.sel; if (!m) return; const d = m.userData.part; d.color = $("modColor").value; d.rough = +$("modRough").value; d.metal = +$("modMetal").value; d.glow = $("modGlow").checked; d.opacity = +$("modOpacity").value; d.flat = $("modFlat").checked; m.material.dispose(); m.material = partMat(d); modSelect(m); }
function modDup(){ const m = MOD.sel; if (!m) return; modPush(); const d = JSON.parse(JSON.stringify(partData(m))); d.pos[0] += 0.4; const n = partMesh(d); MOD.group.add(n); MOD.parts.push(n); modSelect(n); }
function modDel(){ const m = MOD.sel; if (!m) return; modPush(); blShiftIds("p:", MOD.parts.indexOf(m)); MOD.group.remove(m); m.geometry.dispose(); m.material.dispose(); MOD.parts.splice(MOD.parts.indexOf(m), 1); modSelect(null); }
function modUndo(){ const s = MOD.undo.pop(); if (s == null) return; const idx = MOD.parts.indexOf(MOD.sel); modLoad(JSON.parse(s), idx >= 0 ? idx : null); setMsg("modMsg", "Bekor qilindi.", "ok"); }
function modMirror(axis){ const m = MOD.sel; if (!m) return; modPush(); const i = "xyz".indexOf(axis); const d = JSON.parse(JSON.stringify(partData(m))); d.pos[i] = -d.pos[i]; if (axis === "x"){ d.rot[1] = -d.rot[1]; d.rot[2] = -d.rot[2]; } const n = partMesh(d); MOD.group.add(n); MOD.parts.push(n); modSelect(n); }
function modSetMode(md){ if (MOD.tc) MOD.tc.setMode(md); document.querySelectorAll("#modTool button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === md ? "true" : "false")); }
function modSnapOn(on){ if (!MOD.tc) return; MOD.tc.setTranslationSnap(on ? 0.1 : null); MOD.tc.setRotationSnap(on ? 15 * DEG : null); MOD.tc.setScaleSnap(on ? 0.1 : null); }
// saved models -> new kinds of "things" with physics; kept in this browser
function modelKind(name, parts){
  const box = new THREE.Box3(), tmp = new THREE.Group(); parts.forEach(d => tmp.add(partMesh(d))); box.setFromObject(tmp);
  const c = box.getCenter(V3()), sz = box.getSize(V3()); tmp.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); });
  const norm = parts.map(d => Object.assign({}, d, { pos: [d.pos[0] - c.x, d.pos[1] - box.min.y, d.pos[2] - c.z] }));
  return { uz: name, en: [name], al: [name.toLowerCase()], r: Math.max(0.15, Math.max(sz.x, sz.z) / 2), h: Math.max(0.1, sz.y), heavy: sz.x * sz.y * sz.z > 1.5, fragile: false, color: new THREE.Color(parts[0] ? parts[0].color : "#888").getHex(), parts: norm, custom: true };
}
function modRegister(key, k){ const isNew = !KINDS[key]; KINDS[key] = k; if (isNew && typeof paletteBtn === "function") paletteBtn(key); renderLib(); }
function modLibSave(){ try { localStorage.setItem("chizma_models", JSON.stringify(MOD.lib)); } catch (e){ setMsg("modMsg", "Brauzer xotirasiga saqlab bo'lmadi (joy tugagan bo'lishi mumkin). GLB qilib yuklab oling.", "err"); } }
function modSave(){
  if (!MOD.parts.length){ setMsg("modMsg", "Avval shakl qo'shing.", "err"); return; }
  let name = ($("modName").value || "").trim(); if (!name){ setMsg("modMsg", "Modelga nom bering.", "err"); $("modName").focus(); return; }
  const key = "u_" + name.toLowerCase().replace(/[^a-z0-9ʻ'_ -]/gi, "").replace(/\s+/g, "_");
  const parts = MOD.parts.map(m => JSON.parse(JSON.stringify(partData(m))));
  MOD.lib[key] = { name, parts }; modLibSave(); modRegister(key, modelKind(name, parts));
  setMsg("modMsg", "«" + name + "» saqlandi. Endi «Narsalar»da va buyruqlarda bor: «" + name.toLowerCase() + " qo'sh», «A " + name.toLowerCase() + "ni ko'tarsin».", "ok");
}
function renderLib(){
  const box = $("modLib"); if (!box) return; box.innerHTML = "";
  const keys = Object.keys(MOD.lib); if (!keys.length){ box.innerHTML = "<span class='muted'>Hali saqlangan model yo'q.</span>"; return; }
  for (const key of keys){ const row = document.createElement("div"); row.className = "librow"; const b = document.createElement("b"); b.textContent = MOD.lib[key].name; row.appendChild(b);
    row.append(mkBtn("＋ Sahnaga", "small", () => { const p = freeSpot(null); new Thing(key, p.x, p.z); }),
      mkBtn("✎ Tahrirlash", "small", () => { modPush(); const c = controls.target; modLoad(MOD.lib[key].parts.map(d => Object.assign({}, d, { pos: [d.pos[0] + c.x, d.pos[1], d.pos[2] + c.z] }))); $("modName").value = MOD.lib[key].name; setMsg("modMsg", "«" + MOD.lib[key].name + "» tahrirlash uchun ochildi. O'zgartirib, yana saqlang.", "ok"); }),
      mkBtn("✕", "small", () => { if (!confirmDel(key)) return; delete MOD.lib[key]; modLibSave(); for (const t of things.slice()) if (t.kind === key) t.remove(); renderLib(); }));
    box.appendChild(row); }
}
function confirmDel(key){ return MOD.lib[key] && (MOD._del === key ? (MOD._del = null, true) : (MOD._del = key, setMsg("modMsg", "O'chirish uchun ✕ ni yana bir marta bosing.", "err"), false)); }
async function modExport(){
  if (!MOD.parts.length || !THREE.GLTFExporter){ setMsg("modMsg", "Eksport qilish uchun shakl yo'q.", "err"); return; }
  const tmp = new THREE.Group(); MOD.parts.forEach(m => { const c = m.clone(); c.material = m.material.clone(); c.material.emissive.setHex(m.userData.part.glow ? new THREE.Color(m.userData.part.color).getHex() : 0); tmp.add(c); });
  const name = ($("modName").value || "model").trim();
  new THREE.GLTFExporter().parse(tmp, async buf => {
    const dl = await getDl(); if (!dl) return;
    try { await dl.save({ filename: name.replace(/[^\w-]+/g, "_") + ".glb", data: new Blob([buf], { type: "model/gltf-binary" }) }); setMsg("modMsg", "GLB yuklab olindi — Blender'da File → Import → glTF bilan ochiladi.", "ok"); }
    catch (e){ setMsg("modMsg", "Yuklab bo'lmadi (" + (e && e.code || "xato") + ").", "err"); }
  }, { binary: true });
}
function modImport(file){
  const rd = new FileReader();
  rd.onload = () => new THREE.GLTFLoader().parse(rd.result, "", g => {
    const box = new THREE.Box3().setFromObject(g.scene), sz = box.getSize(V3()), s = 2 / Math.max(sz.x, sz.y, sz.z, 0.01);
    g.scene.scale.setScalar(s); g.scene.position.set(controls.target.x, -box.min.y * s, controls.target.z);
    g.scene.traverse(o => { if (o.isMesh){ o.castShadow = o.receiveShadow = true; } });
    MOD.group.add(g.scene); setMsg("modMsg", "«" + file.name + "» sahnaga qo'yildi (namuna sifatida; shakllar ro'yxatiga kirmaydi).", "ok");
  }, e => setMsg("modMsg", "Faylni o'qib bo'lmadi: " + (e.message || e), "err"));
  rd.readAsArrayBuffer(file);
}
