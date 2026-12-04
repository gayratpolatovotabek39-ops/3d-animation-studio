/* ================= 👹 Monsterlar (foydalanuvchining Blender modellari) ================= */
const MYMON_LIST = [
  { key: "bloodfang", file: "bloodfang", uz: "Bloodfang", al: ["bloodfang", "qonli tish", "horror monster"], en: ["bloodfang", "horror monster"], h: 2.3, color: 0x6b3a33 },
  { key: "zanjirli", file: "chained", uz: "zanjirband maxluq", al: ["zanjirli", "zanjirband", "kishanli maxluq", "chained"], en: ["chained monster", "chained humanoid"], h: 2.1, color: 0x6e6a5e },
  { key: "insektoid", file: "insectoid", uz: "hasharot mutant", al: ["insektoid", "hasharot mutant", "insectoid"], en: ["insectoid", "insect monster"], h: 2.0, color: 0x4d5a3a },
  { key: "qorqinchli", file: "scary", uz: "qo'rqinchli maxluq", al: ["qorqinchli", "qo'rqinchli maxluq", "scary monster"], en: ["scary monster"], h: 2.0, color: 0x3a3a40 },
  { key: "insektoid2", file: "insectoid2", uz: "hasharot mutant 2", al: ["insektoid 2", "hasharot mutant 2", "ikkinchi hasharot"], en: ["insectoid 2"], h: 2.0, color: 0x5a4a3a },
  { key: "insektoid3", file: "insectoid3", uz: "hasharot mutant 3", al: ["insektoid 3", "hasharot mutant 3", "uchinchi hasharot"], en: ["insectoid 3"], h: 2.0, color: 0x3a4a5a },
  { key: "daraxtdev",  file: "treemonster", uz: "daraxt dev", al: ["daraxt dev", "daraxt maxluq", "tree monster"], en: ["tree monster"], h: 2.8, color: 0x5a4430 },
  { key: "daraxtdev2", file: "treemonster2", uz: "daraxt dev 2", al: ["daraxt dev 2", "ikkinchi daraxt dev"], en: ["tree monster 2"], h: 2.8, color: 0x4a5430 },
  { key: "yuzsiz", file: "faceless", uz: "yuzsiz maxluq", al: ["yuzsiz", "yuzsiz maxluq", "faceless"], en: ["faceless horror", "faceless entity"], h: 2.2, color: 0x3a3a3a },
  { key: "shoxli", file: "horned", uz: "shoxli yirtqich", al: ["shoxli", "shoxli yirtqich", "shoxli dev", "horned demon"], en: ["horned demon", "horned beast"], h: 2.0, color: 0x4a2f5a },
  { key: "ajal", file: "reaper", uz: "ajal haykali", al: ["ajal", "ajal haykali", "reaper", "qora sharpa haykali"], en: ["reaper statue", "reaper"], h: 2.2, color: 0x8a8d94 },
  { key: "skelet", file: "skeletal", uz: "skelet odam", al: ["skelet", "skelet odam", "skeletal"], en: ["skeletal creature", "skeleton creature"], h: 2.0, color: 0xb8a898 },
  { key: "orgimchak", file: "spider_giant", uz: "ulkan o'rgimchak", al: ["o'rgimchak", "orgimchak", "ulkan o'rgimchak", "katta o'rgimchak"], en: ["giant spider", "spider"], h: 1.8, color: 0x8a6a4a },
  { key: "baliqorgimchak", file: "spider_fishing", uz: "baliqchi o'rgimchak", al: ["baliqchi o'rgimchak", "kichik o'rgimchak", "ikkinchi o'rgimchak"], en: ["fishing spider"], h: 0.9, color: 0x6a5a4a },
  { key: "gishtuy", file: "b_building", uz: "g'isht uy", al: ["g'isht uy", "gisht uy", "qizil uy", "ikki qavatli uy"], en: ["brick building", "red house"], h: 13.2, color: 0xa8502f, house: true },
  { key: "oqbino", file: "b_buildings", uz: "oq bino", al: ["oq bino", "oq uy", "ko'p qavatli oq bino"], en: ["white building"], h: 14.4, color: 0xdedede, house: true },
  { key: "tashlandiq", file: "b_derelict", uz: "tashlandiq bino", al: ["tashlandiq bino", "tashlandiq uy", "beton uy", "eski beton bino"], en: ["derelict building", "abandoned building"], h: 6.1, color: 0xb8b8b0, house: true },
  { key: "osmonopar", file: "b_highrise", uz: "osmono'par", al: ["osmono'par", "osmonopar", "baland bino", "neboskryob"], en: ["highrise", "skyscraper"], h: 73, color: 0x7a8088, house: true },
  { key: "eskibino", file: "b_scan", uz: "eski bino", al: ["eski bino", "eski uy", "qadimiy bino"], en: ["old building", "scanned building"], h: 13, color: 0x9a9080, house: true }
];
const MYMON_BLOB = { bloodfang: "/_blob/8771a78a1524a3c24dc1c74ab3e3360a", chained: "/_blob/23b7f14244ca5b1fd0e6006de57d7e89", insectoid: "/_blob/5aee333c647b5e90742d9d5fee95690c", scary: "/_blob/e2ece1e6d28c2b80bf258ef5db587924", treemonster: "/_blob/6f0a7cc6e93ab0a48ff549e1fe7c9132", insectoid2: "/_blob/d1b0d7dcf2c3ffc8bfe4a02f8302ff47", insectoid3: "/_blob/cc1b05e7cc135417321121085b31f391", treemonster2: "/_blob/d3e2c5965454f0a8afe5f3444e16dfa5", faceless: "/_blob/13f63fdafe7ea68d0dab6bfc59567015", horned: "/_blob/799dec615fe9af6f22f81df19f38e236", reaper: "/_blob/d96e3eef6f61a1e340f703154435654b", skeletal: "/_blob/c0f6f65c47ddc3070a0aa1566df98dbd", b_building: "/_blob/ff313cc4b241be19ea6fed011d6d23c9", b_buildings: "/_blob/6b3a27b6dcf69fcc84430cadb6acac4f", b_derelict: "/_blob/b9cf6dfd8098574915e956c25cb8c914", b_highrise: "/_blob/cdf40d218cf31f948df38eb7fff93a75", b_scan: "/_blob/235047a90084726485593aa6461ff0c4", spider_fishing: "/_blob/7eda2d7f3251ecde8adae4d8dfc8671a", spider_giant: "/_blob/41896f53a954db9e731a13c41a6662ee" };
const MYMON = { cache: {}, mixers: [] };
for (const M of MYMON_LIST){
  KINDS[M.key] = { uz: M.uz, en: M.en, al: M.al, r: M.house ? 4 : 0.6, h: M.h, heavy: true, fragile: false, color: M.color, real: true, mymon: M.file, monH: M.h, house: !!M.house };
}
function mymonLoad(file){
  if (MYMON.cache[file]) return MYMON.cache[file];
  return (MYMON.cache[file] = fetch(new URL(MYMON_BLOB[file], document.baseURI).href).then(r => { if (!r.ok) throw new Error(file + " " + r.status); return r.arrayBuffer(); }).then(buf => new Promise((res, rej) => {
    new THREE.GLTFLoader().parse(buf, "", g => {
      const root = g.scene; root.updateMatrixWorld(true);
      { const san = n => THREE.PropertyBinding.sanitizeNodeName(n || ""), nm = {}; ((g.parser && g.parser.json && g.parser.json.nodes) || []).forEach(n => { if (n.name) nm[san(n.name)] = n.name; });
        root.traverse(o => { if (o.name && nm[o.name]) o.userData.oname = nm[o.name]; }); }   // asl suyak nomlari (skelet harakati uchun)
      root.traverse(o => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.encoding = THREE.sRGBEncoding; if (m.emissiveMap) m.emissiveMap.encoding = THREE.sRGBEncoding;
          if (m.transparent){ m.alphaTest = Math.max(m.alphaTest || 0, 0.4); m.transparent = false; } m.needsUpdate = true; }); });
      // centre on the ground at the origin, facing +Z
      // haqiqiy o'lcham: faqat ko'rinadigan, uchburchakda ishlatilgan uchlar, sahnada o'ynaydigan animatsiyaning birinchi pozasida
      const box = monRealBox(root, g.animations || []), ctr = box.getCenter(V3());
      // to'qnashuv uchun "oyoq izi": modelning pastki qismi (daraxtda — tana, binoda — poydevor), shox-shabba yoki ayvon emas
      const H = box.max.y - box.min.y, lb = monRealBox(root, g.animations || [], box.min.y + H * 0.12) || box, lc = lb.getCenter(V3()), ls = lb.getSize(V3());
      const foot = { ox: lc.x - ctr.x, oz: lc.z - ctr.z, sx: Math.max(ls.x, H * 0.04), sz: Math.max(ls.z, H * 0.04) };
      const holder = new THREE.Group(); holder.add(root); root.position.sub(V3(ctr.x, box.min.y, ctr.z));
      res({ holder, size: box.getSize(V3()), anims: g.animations || [], foot });
    }, e => rej(e));
  })));
}
{ const base = buildThing; buildThing = function(kind){ const k = KINDS[kind]; if (!k || !k.mymon) return base(kind);
  const g = new THREE.Group(), ph = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, k.h, 8), new THREE.MeshLambertMaterial({ color: k.color, transparent: true, opacity: 0.35 }));
  if (k.house) ph.scale.set(6, 1, 6); ph.position.y = k.h / 2; ph.userData.placeholder = true; g.add(ph); return g; }; }
// suyakli (skinned) modelning haqiqiy o'lchami: uchlarni skelet bilan joyiga qo'yib hisoblaymiz
function monSkinBox(root){
  root.updateMatrixWorld(true); const box = new THREE.Box3(), v = new THREE.Vector3();
  root.traverse(o => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; const p = o.geometry.attributes.position;
    if (o.isSkinnedMesh && o.skeleton && o.boneTransform){ o.skeleton.update(); const st = Math.max(1, Math.floor(p.count / 4000));
      for (let i = 0; i < p.count; i += st){ v.fromBufferAttribute(p, i); o.boneTransform(i, v); v.applyMatrix4(o.matrixWorld); if (isFinite(v.x)) box.expandByPoint(v); } }
    else { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  return box.isEmpty() ? new THREE.Box3().setFromObject(root) : box;
}
// Modelning yerga tegadigan haqiqiy pastki nuqtasini topish. Oddiy "chegaraviy quti" ishlatilmaydigan uchlarni va suyakli
// modellarning dastlabki (T) holatini ham hisoblaydi — shuning uchun ba'zi modellar havoda turardi yoki juda kichrayib qolardi.
function monRealBox(root, anims, yMax){
  let mx = null; const saved = [];
  const clip = anims.find(a => /idle|stand|breath/i.test(a.name || "")) || anims[0];
  if (clip){ root.traverse(o => saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()])); try { mx = new THREE.AnimationMixer(root); mx.clipAction(clip).play(); mx.update(0); } catch (e){ mx = null; } }
  root.updateMatrixWorld(true);
  const box = new THREE.Box3(), v = new THREE.Vector3();
  root.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    for (let q = o; q; q = q.parent) if (!q.visible) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material]; if (mats.every(m => !m || m.visible === false || m.opacity === 0)) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index, skin = o.isSkinnedMesh && o.skeleton && o.boneTransform;
    if (skin) o.skeleton.update();
    const n = idx ? idx.count : pos.count, st = skin && n > 240000 ? Math.ceil(n / 240000) : 1, seen = skin ? new Uint8Array(pos.count) : null;
    for (let i = 0; i < n; i += st){ const k = idx ? idx.getX(i) : i; if (seen){ if (seen[k]) continue; seen[k] = 1; }
      v.fromBufferAttribute(pos, k); if (skin) o.boneTransform(k, v); v.applyMatrix4(o.matrixWorld); if (isFinite(v.x) && isFinite(v.y) && isFinite(v.z) && !(yMax != null && v.y > yMax)) box.expandByPoint(v); } });
  if (mx){ mx.stopAllAction(); mx.uncacheRoot(root); }
  if (saved.length){ for (const [o, p, q, sc] of saved){ o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); } root.updateMatrixWorld(true); }
  return box.isEmpty() ? (yMax != null ? null : new THREE.Box3().setFromObject(root)) : box;
}
function mymonAttach(th){
  mymonLoad(th.k.mymon).then(M => {
    if (!things.includes(th)) return;
    const inst = THREE.SkeletonUtils ? THREE.SkeletonUtils.clone(M.holder) : M.holder.clone(true);
    const s = th.k.monL ? th.k.monL / Math.max(0.01, M.size.x, M.size.y, M.size.z) : th.k.monH / Math.max(0.01, M.size.y); inst.scale.setScalar(s);
    inst.traverse(o => { if (o.isMesh){ o.userData.pick = th; pickMeshes.push(o); } });
    th.mesh.children.filter(o => o.userData.placeholder).forEach(o => { th.mesh.remove(o); const i = pickMeshes.indexOf(o); if (i >= 0) pickMeshes.splice(i, 1); });
    th.mesh.add(inst);
    inst.userData.monInst = true; th._monInst = inst;
    if (M.anims.length){ const mx = new THREE.AnimationMixer(inst), pick = re => M.anims.find(a => re.test(a.name || ""));
      const first = pick(/idle|stand|breath/i) || M.anims[0], act = mx.clipAction(first); act.play();
      th._monA = { mx, clips: M.anims, cur: first, act, pick }; MYMON.mixers.push({ th, mx }); }
    const sx = M.size.x * s, sy = M.size.y * s, sz = M.size.z * s;
    th.r = Math.max(0.3, Math.min(sx, sz) / 2); th.h = sy;
    if (th.k.walkin){ inst.traverse(o => { if (o.isMesh) o.castShadow = false; }); }   // xona/fon: ichiga kirsa bo'ladi
    const F = M.foot || { ox: 0, oz: 0, sx: M.size.x, sz: M.size.z };
    th.__foot = th.k.walkin ? null : { ox: F.ox * s, oz: F.oz * s, sx: F.sx * s, sz: F.sz * s };
    if (th.k.house){ th.r = th.k.walkin ? 0.6 : Math.max(0.3, Math.max(F.sx, F.sz) * s / 2);
      if (typeof PH !== "undefined" && PH && th.body){ const b = th.body; b.mass = 0; b.type = CANNON.Body.STATIC; b.updateMassProperties(); th.isStatic = true;
        physShape(th, th.k.walkin ? 0.1 : th.__foot.sx, th.k.walkin ? 0.1 : sy, th.k.walkin ? 0.1 : th.__foot.sz); physReset(th); } return; }
    if (typeof PH !== "undefined" && PH && th.body && !th.isStatic && typeof physShape === "function"){
      physShape(th, Math.min(th.__foot.sx, 1.4), sy, Math.min(th.__foot.sz, 1.4));
      th.body.fixedRotation = true; th.body.updateMassProperties();   // maxluq turtilsa siljiydi, lekin ag'darilib yotib qolmaydi
      if (th.state === "rest") physReset(th); }
  }).catch(e => console.warn("monster", e));
}
{ const base = physAdd; physAdd = function(th){ base(th); if (th.k && th.k.mymon) mymonAttach(th); }; }
{ const base = simStep; simStep = function(dt){ base(dt); MYMON.mixers = MYMON.mixers.filter(m => { if (!things.includes(m.th)) return false; m.mx.update(dt); return true; }); }; }
// palette: a separate "👹 Monsterlar" folder
{ const base = palFolder; palFolder = function(kind){ const k = KINDS[kind];
  if (!k || !k.mymon) return base(kind);
  if (k.house){ let h = document.getElementById("palF_myhouse");
    if (!h){ const root = $("palette"); h = document.createElement("details"); h.className = "cfold"; h.id = "palF_myhouse"; h.open = false;
      h.innerHTML = `<summary>🏠 Uylar <small></small></summary><div class="palette"></div>`; const m = document.getElementById("palF_mymon"); root.insertBefore(h, m ? m.nextSibling : root.firstChild); }
    return h; }
  let d = document.getElementById("palF_mymon");
  if (!d){ const root = $("palette"); d = document.createElement("details"); d.className = "cfold"; d.id = "palF_mymon"; d.open = false;
    d.innerHTML = `<summary>👹 Monsterlar <small></small></summary><div class="palette"></div>`; root.insertBefore(d, root.firstChild); }
  return d; }; }
{ const pf = palFolders; palFolders = function(){ const a = pf(); return [["mymon", "👹 Monsterlar"], ["myhouse", "🏠 Uylar"]].concat(a); }; }
for (const M of MYMON_LIST) paletteBtn(M.key);
