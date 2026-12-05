/* ================= 🦴 Monster skeleti: jonli harakat =================
   Blender'dan kelgan monsterlarda suyak (skelet) bor, lekin animatsiya yo'q edi — shuning uchun
   ular yog'och bo'lagidek siljirdi. Bu bo'lim suyaklarni kodda harakatlantiradi:
   - ikki oyoqlilar: qadam (son-tizza-to'piq), tos chayqalishi, qo'l silkinishi, gavda buralishi;
   - to'rt oyoqlilar (shoxli): yo'rtish, dum silkinishi;
   - o'rgimchaklar: 8 oyoq navbatma-navbat (ikki guruh);
   - tinch turganda: nafas olish, bosh atrofga qarash; hujum, bo'kirish, sakrash, zarba olish pozalari;
   - skeleti yo'q modellar (hasharot mutant 1, qo'rqinchli maxluq) uchun avtomatik skelet yasaladi.
   Suyaklar ierarxiyasi qanday bo'lishidan qat'i nazar ishlaydi (Rigify, Auto-Rig Pro, oddiy zanjir). */
const MRIG = { tmpM: new THREE.Matrix4(), tmpQ: new THREE.Quaternion(), I: new THREE.Quaternion(), X: new THREE.Vector3(1, 0, 0), Y: new THREE.Vector3(0, 1, 0), Z: new THREE.Vector3(0, 0, 1) };
const MRIG_OPT = {   // monsterga xos sozlamalar (fayl nomi bo'yicha)
  bloodfang: { heavy: 1.35 }, treemonster: { heavy: 1.3 }, treemonster2: { heavy: 1.3 },
  skeletal: { creep: 1 }, faceless: { creep: 1.2 },
  reaper: { glide: true },
  insectoid: { heavy: 1.1, auto: true }, scary: { creep: 1.3, auto: true },
  // "horor 3d model" papkasidan: skeleti yo'q odamsimonlarga avtomatik skelet
  "h:monster (1)": { auto: true, creep: 0.8 }, "h:monster_ignan": { auto: true, heavy: 1.3 }, "h:swamp_monster": { auto: true, creep: 1 }, "h:monster_2": { auto: true, heavy: 1.15 },
  "c:cartoon_cat": { auto: true }
};
const mrSmooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mrQ = (ax, a) => new THREE.Quaternion().setFromAxisAngle(ax, a);
function mrAbout(piv, q){   // pivot atrofida burish matritsasi
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
  const p = piv; m.elements[12] = p.x - (m.elements[0] * p.x + m.elements[4] * p.y + m.elements[8] * p.z);
  m.elements[13] = p.y - (m.elements[1] * p.x + m.elements[5] * p.y + m.elements[9] * p.z);
  m.elements[14] = p.z - (m.elements[2] * p.x + m.elements[6] * p.y + m.elements[10] * p.z); return m;
}
function mrSide(name){
  if (/(^|[._\- ])(l|left)([._\- \d]|$)/i.test(name) || /left/i.test(name)) return "L";
  if (/(^|[._\- ])(r|right)([._\- \d]|$)/i.test(name) || /right/i.test(name)) return "R";
  return "";
}
function mrCat(name){
  const n = name.toLowerCase();
  if (/tail|dum/.test(n)) return "tail";
  if (/hand|index|middle|ring|pinky|thumb|palm|finger|(^|[^a-z])f_/.test(n)) return "hand";
  if (/forearm|lowerarm|lower_arm|elbow/.test(n)) return "forearm";
  if (/upper_?arm|arm_stretch|arm_twist|c_arm|(^|[^a-z])arm([._\d]|$)/.test(n)) return "uparm";
  if (/shoulder|clavicle/.test(n)) return "shoulder";
  if (/foot|toe|ankle/.test(n)) return "foot";
  if (/shin|calf|leg_stretch|leg_twist|lower_?leg|lowleg|knee/.test(n)) return "shin";
  if (/thigh|up_?leg|upper_?leg/.test(n)) return "thigh";
  if (/neck/.test(n)) return "neck";
  if (/head|jaw|brow|lid|lip|cheek|nose|ear|forehead|temple|chin|tongue|eye|skull|teeth/.test(n)) return "head";
  if (/pelvis|hip|root/.test(n)) return "pelvis";
  if (/spine|chest|breast|torso|belly|abdomen/.test(n)) return "spine";
  return "";
}

/* ---------- skeleti yo'q modelga avtomatik skelet (odamsimon) ---------- */
function mrAutoRig(inst){
  inst.updateMatrixWorld(true);
  const invI = new THREE.Matrix4().copy(inst.matrixWorld).invert(), meshes = [];
  inst.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.geometry && o.geometry.attributes.position) meshes.push(o); });
  if (!meshes.length) return false;
  // geometriyani model fazosiga "pishiramiz"
  const box = new THREE.Box3(), geos = [];
  for (const o of meshes){ const g = o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(invI, o.matrixWorld)); geos.push(g); g.computeBoundingBox(); box.union(g.boundingBox); }
  const H = box.max.y - box.min.y, y0 = box.min.y, cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  if (H <= 0) return false;
  // oyoqlar orasidagi bo'shliq: markazda (|x|<eps) nuqta yo'q eng baland qatlam = chot
  const bands = 40, occ = new Array(bands).fill(0), W = box.max.x - box.min.x, eps = W * 0.035;
  const armX = [];   // ko'krak balandligida |x| taqsimoti (tana cheti)
  for (const g of geos){ const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3){ const x = p.getX(i) - cx, y = (p.getY(i) - y0) / H, b = Math.min(bands - 1, Math.floor(y * bands));
      if (Math.abs(x) < eps) occ[b]++; if (y > 0.55 && y < 0.7) armX.push(Math.abs(x)); } }
  let crotch = 0.45; for (let b = Math.floor(bands * 0.6); b >= 2; b--){ if (!occ[b] && !occ[b - 1]){ crotch = (b + 1) / bands; break; } }
  crotch = Math.max(0.3, Math.min(0.55, crotch));
  // tana cheti: |x| gistogrammasida markazdan tashqariga birinchi bo'sh katak
  let torsoW = W * 0.25; if (armX.length > 50){ const nb = 48, hist = new Array(nb).fill(0), mx = Math.max(...armX) || 1; for (const a of armX) hist[Math.min(nb - 1, Math.floor(a / mx * nb))]++;
    for (let b = 3; b < nb; b++) if (!hist[b]){ torsoW = (b / nb) * mx; break; } }
  // har qatlamda qo'l oyoq/tanadan bo'shliq bilan ajralgan joyni topamiz (qo'l osilib turgan modellar uchun)
  const NB = 60, thr = new Array(NB).fill(Infinity), mxX = Math.max(1e-6, W / 2 * 1.05), cols = 48;
  { const hs = Array.from({ length: NB }, () => new Uint32Array(cols));
    for (const g of geos){ const p = g.attributes.position; for (let i = 0; i < p.count; i += 2){ const b = Math.min(NB - 1, Math.max(0, Math.floor((p.getY(i) - y0) / H * NB))); hs[b][Math.min(cols - 1, Math.floor(Math.abs(p.getX(i) - cx) / mxX * cols))]++; } }
    for (let b = 0; b < NB; b++){ const h = hs[b]; let i = 0; while (i < cols && !h[i]) i++; while (i < cols && h[i]) i++; const gap = i; while (i < cols && !h[i]) i++;
      if (i < cols && i > gap) thr[b] = (gap + (i - gap) * 0.5) / cols * mxX; } }
  const thrAt = y => { const f = (y - y0) / H * NB - 0.5, b0 = Math.max(0, Math.min(NB - 1, Math.floor(f))), b1 = Math.min(NB - 1, b0 + 1); return Math.min(thr[b0], thr[b1]); };
  const hipY = y0 + crotch * H, shY = y0 + Math.min(0.86, crotch + (1 - crotch) * 0.62) * H, neckY = y0 + Math.min(0.92, crotch + (1 - crotch) * 0.78) * H;
  const hipX = W * 0.09, P = (x, y, z) => new THREE.Vector3(x, y, z);
  const J = {
    pelvis: P(cx, hipY + 0.05 * H, cz), spine: P(cx, hipY + 0.2 * H, cz), neck: P(cx, neckY, cz), head: P(cx, neckY + 0.04 * H, cz),
    "thigh.L": P(cx + hipX, hipY, cz), "shin.L": P(cx + hipX, y0 + crotch * 0.5 * H, cz), "foot.L": P(cx + hipX, y0 + 0.05 * H, cz),
    "thigh.R": P(cx - hipX, hipY, cz), "shin.R": P(cx - hipX, y0 + crotch * 0.5 * H, cz), "foot.R": P(cx - hipX, y0 + 0.05 * H, cz),
    "upper_arm.L": P(cx + torsoW * 0.85, shY, cz), "forearm.L": P(cx + torsoW * 1.25, shY - 0.17 * H, cz), "hand.L": P(cx + torsoW * 1.5, shY - 0.32 * H, cz),
    "upper_arm.R": P(cx - torsoW * 0.85, shY, cz), "forearm.R": P(cx - torsoW * 1.25, shY - 0.17 * H, cz), "hand.R": P(cx - torsoW * 1.5, shY - 0.32 * H, cz)
  };
  const names = Object.keys(J), bones = names.map(n => { const b = new THREE.Bone(); b.name = n; b.position.copy(J[n]); return b; });
  const root = new THREE.Bone(); root.name = "autorig_root"; bones.forEach(b => root.add(b)); bones.unshift(root);
  const idx = n => names.indexOf(n) + 1;
  // og'irliklar
  // qo'lning eng past nuqtasi: yelkadan pastga bo'shliq bilan ajralgan qatlamlar davom etguncha
  let armLoB = Math.floor((shY - y0) / H * NB) - 1; { let miss = 0; for (let b = armLoB; b >= 1; b--){ if (thr[b] < Infinity){ armLoB = b; miss = 0; } else if (++miss > 3 && b < (shY - y0) / H * NB - 6) break; } }
  const armLo = Math.min(shY - 0.2 * H, y0 + armLoB / NB * H), elbowY = (shY + armLo) / 2;
  for (const k of ["L", "R"]){ const sg = k === "L" ? 1 : -1; J["forearm." + k].y = elbowY; J["hand." + k].y = armLo + 0.05 * H; }
  for (let k = 0; k < meshes.length; k++){
    const o = meshes[k], g = geos[k], p = g.attributes.position, n = p.count, si = new Float32Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++){
      const x = p.getX(i) - cx, y = p.getY(i), ax = Math.abs(x), sd = x >= 0 ? "L" : "R", w = {};
      const add = (nm, v) => { if (v > 1e-4) w[nm] = (w[nm] || 0) + v; };
      // qo'l
      const th0 = thrAt(y), tw = th0 < Infinity ? th0 : (y > shY - 0.12 * H ? torsoW : Infinity);
      const arm = (tw < Infinity ? mrSmooth(tw * 0.92, tw * 1.08, ax) : 0) * mrSmooth(shY + 0.07 * H, shY - 0.02 * H, y) * mrSmooth(armLo - 0.04 * H, armLo + 0.01 * H, y);
      const elbow = mrSmooth(elbowY + 0.04 * H, elbowY - 0.04 * H, y);
      add("upper_arm." + sd, arm * (1 - elbow)); add("forearm." + sd, arm * elbow);
      // oyoq
      const leg = mrSmooth(hipY + 0.04 * H, hipY - 0.05 * H, y) * (1 - arm), knee = mrSmooth(J["shin.L"].y + 0.05 * H, J["shin.L"].y - 0.04 * H, y);
      const legSd = mrSmooth(-hipX * 0.5, hipX * 0.5, x);   // markazda ikkala songa bo'linadi
      add("thigh.L", leg * (1 - knee) * legSd); add("shin.L", leg * knee * legSd);
      add("thigh.R", leg * (1 - knee) * (1 - legSd)); add("shin.R", leg * knee * (1 - legSd));
      // tana / bosh
      const rest = Math.max(0, 1 - arm - leg), head = mrSmooth(neckY - 0.02 * H, neckY + 0.04 * H, y), chest = mrSmooth(hipY + 0.05 * H, hipY + 0.3 * H, y);
      add("head", rest * head); add("spine", rest * (1 - head) * chest); add("pelvis", rest * (1 - head) * (1 - chest));
      const top = Object.entries(w).sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((a, e) => a + e[1], 0) || 1;
      top.forEach((e, j) => { si[i * 4 + j] = idx(e[0]); sw[i * 4 + j] = e[1] / s; });
      if (!top.length){ si[i * 4] = idx("pelvis"); sw[i * 4] = 1; }
    }
    g.setAttribute("skinIndex", new THREE.Float32BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    const mats = Array.isArray(o.material) ? o.material : [o.material]; mats.forEach(m => { m.skinning = true; m.needsUpdate = true; });
    const sm = new THREE.SkinnedMesh(g, o.material); sm.name = o.name; sm.castShadow = o.castShadow; sm.receiveShadow = o.receiveShadow; sm.frustumCulled = false; sm.userData = o.userData;
    const par = o.parent; par.remove(o); inst.add(sm); meshes[k] = sm;
  }
  inst.add(root); inst.updateWorldMatrix(true, true);
  const sk = new THREE.Skeleton(bones); meshes.forEach(sm => sm.bind(sk));   // bog'lash hozirgi joyida (dunyo matritsasi bilan)
  return meshes;   // eski mesh'lar o'rniga yangilari (pick ro'yxatini yangilash uchun)
}

/* ---------- skeletni tahlil qilish ---------- */
function monRigBuild(inst, file){
  const opt = MRIG_OPT[file] || {};
  if (opt.glide) return { glide: true, opt, t: Math.random() * 10 };
  let swapped = null, bones = [];
  inst.updateWorldMatrix(true, true);
  const seen = new Set(); inst.traverse(o => { if (o.isBone && !seen.has(o)){ seen.add(o); bones.push(o); } });
  if (!bones.length){ if (!opt.auto) return null; swapped = mrAutoRig(inst); if (!swapped) return null; bones = []; inst.traverse(o => { if (o.isBone) bones.push(o); }); }
  const invI = new THREE.Matrix4().copy(inst.matrixWorld).invert();
  // GLTFLoader nomdagi nuqtalarni o'chiradi ("thigh.L" -> "thighL"), shuning uchun asl nom userData.oname da saqlanadi
  const B = bones.map(b => { const M = new THREE.Matrix4().multiplyMatrices(invI, b.matrixWorld), nm = b.userData.oname || b.name || "";
    return { b, name: nm, M, head: new THREE.Vector3().setFromMatrixPosition(M), cat: "", side: mrSide(nm), front: /front/i.test(nm) }; });
  const map = new Map(B.map(x => [x.b, x]));
  for (const x of B){ x.parent = map.get(x.b.parent) || null; x.cat = mrCat(x.name); }
  { const bx = new THREE.Box3(); inst.traverse(o => { if (o.isMesh) bx.expandByObject(o); }); bx.applyMatrix4(invI); const cx0 = (bx.min.x + bx.max.x) / 2, w0 = bx.max.x - bx.min.x;
    for (const x of B) if (!x.side && x.cat && !/spine|pelvis|neck|head|tail/.test(x.cat) && Math.abs(x.head.x - cx0) > 0.03 * w0) x.side = x.head.x > cx0 ? "L" : "R"; }
  // statik ota-ona matritsalari (suyak bo'lmagan otalar)
  for (const x of B) if (!x.parent && x.b.parent){ x.pStatic = new THREE.Matrix4().multiplyMatrices(invI, x.b.parent.matrixWorld); }
  // ota-onadan bolaga tartib
  const order = [], vis = new Set(); const visit = x => { if (vis.has(x)) return; if (x.parent) visit(x.parent); vis.add(x); order.push(x); }; B.forEach(visit);
  const box = new THREE.Box3(); inst.traverse(o => { if (o.isMesh) box.expandByObject(o); }); box.applyMatrix4(invI);
  const H = Math.max(0.01, box.max.y - box.min.y), y0 = box.min.y;
  const R = { order, B, H, y0, opt, t: Math.random() * 10, phase: 0, walkW: 0, runW: 0, legs: [], arms: [], swapped, seed: Math.random() * 6.28 };
  const sideBones = (cat, sd, front) => B.filter(x => x.cat === cat && x.side === sd && (front == null || x.front === front));
  /* — o'rgimchak: tanadan chiqadigan ko'p zanjirlar — */
  const chainRoots = B.filter(x => x.side && (!x.parent || !x.parent.side) && !x.cat);
  const thighsAny = B.some(x => x.cat === "thigh");
  if (!thighsAny && chainRoots.length >= 6){
    R.mode = "spider";
    const chains = chainRoots.map(r => { const ch = [r]; let c = r; for (;;){ const kids = B.filter(x => x.parent === c); if (!kids.length) break; c = kids.reduce((a, k) => (k.head.distanceTo(r.head) > a.head.distanceTo(r.head) ? k : a), kids[0]); ch.push(c); }
      let len = 0; for (let i = 1; i < ch.length; i++) len += ch[i].head.distanceTo(ch[i - 1].head); const tip = ch[ch.length - 1].head;
      return { root: r, bones: new Set(), list: ch, len, tip, reach: Math.hypot(tip.x - r.head.x, tip.z - r.head.z), side: r.side }; });
    // har bir zanjir ichidagi barcha suyaklar (shoxlar ham)
    for (const ch of chains){ const st = [ch.root]; while (st.length){ const c = st.pop(); ch.bones.add(c); B.filter(x => x.parent === c).forEach(k => st.push(k)); } }
    const maxLen = Math.max(...chains.map(c => c.len));
    R.legs = chains.filter(c => c.len > maxLen * 0.45 && c.tip.y < c.root.head.y + 0.05 * H);
    R.feelers = chains.filter(c => !R.legs.includes(c));
    if (R.legs.length < 6) return null;   // o'rgimchakka o'xshamaydi — tegmaymiz
    for (const sd of ["L", "R"]){ const L = R.legs.filter(c => c.side === sd).sort((a, b) => b.tip.z - a.tip.z); L.forEach((c, i) => { c.phase = (i % 2 ? Math.PI : 0) + (sd === "R" ? Math.PI : 0); c.idx = i; }); }
    for (const c of chains){ const d = new THREE.Vector3(c.tip.x - c.root.head.x, 0, c.tip.z - c.root.head.z); if (d.lengthSq() < 1e-8) d.set(c.side === "L" ? 1 : -1, 0, 0); c.dir = d.normalize(); c.liftAx = new THREE.Vector3().crossVectors(c.dir, MRIG.Y).normalize(); c.knee = c.list[Math.min(2, c.list.length - 1)].head.clone(); }
    for (const x of B){ x.chain = chains.find(c => c.bones.has(x)) || null; }
    R.body = box.getCenter(new THREE.Vector3());
    R.legLen = Math.max(0.05 * H, R.legs.length ? R.legs.reduce((a, c) => a + c.reach, 0) / R.legs.length : 0.5 * H);
    return R;
  }
  /* — oyoq-qo'l nuqtalari — */
  const pick = (arr, f) => arr.length ? arr.reduce((a, x) => (f(x) > f(a) ? x : a)) : null;
  const quadByName = B.some(x => x.front && (x.cat === "thigh" || x.cat === "shin" || x.cat === "foot"));
  for (const sd of ["L", "R"]) for (const front of [false, true]){
    if (front && !quadByName) continue;
    const th = sideBones("thigh", sd, quadByName ? front : null), sh = sideBones("shin", sd, quadByName ? front : null), ft = sideBones("foot", sd, quadByName ? front : null);
    if (!th.length) continue;
    const hip = pick(th, x => x.head.y).head.clone(), kn = sh.length ? pick(sh, x => x.head.y).head.clone() : null, an = ft.length ? pick(ft, x => x.head.y).head.clone() : null;
    const L1 = kn ? hip.distanceTo(kn) : (hip.y - y0) * 0.5, L2 = kn && an ? kn.distanceTo(an) : (hip.y - y0) * 0.5;
    R.legs.push({ side: sd, front, hip, knee: kn || hip.clone().lerp(V3m(hip.x, y0, hip.z), 0.5), ankle: an || V3m(hip.x, y0 + 0.05 * H, hip.z), L1, L2,
      phase: (sd === "L" ? 0 : Math.PI) + (front ? Math.PI : 0) });
  }
  // qo'llar
  for (const sd of ["L", "R"]){
    const ua = sideBones("uparm", sd), fa = sideBones("forearm", sd), hd = sideBones("hand", sd);
    if (!ua.length && !fa.length) continue;
    const sh = (ua.length ? ua : fa).reduce((a, x) => (Math.abs(x.head.x) < Math.abs(a.head.x) ? x : a)).head.clone();
    const el = fa.length ? fa.reduce((a, x) => (Math.abs(x.head.x) < Math.abs(a.head.x) ? x : a)).head.clone() : null;
    const hn = hd.length ? hd.reduce((a, x) => (Math.abs(x.head.x) < Math.abs(a.head.x) ? x : a)).head.clone() : (el ? el.clone().multiplyScalar(2).sub(sh) : sh.clone().add(V3m(0, -0.3 * H, 0)));
    // T-pozada bo'lsa qo'lni pastga tushiramiz
    const dir = hn.clone().sub(sh).normalize(), fromDown = Math.acos(Math.max(-1, Math.min(1, -dir.y)));
    const quadArm = !quadByName && hn.y < y0 + 0.2 * H && !R.legs.some(l => l.front);
    R.arms.push({ side: sd, sh, el: el || sh.clone().lerp(hn, 0.5), hn, drop: quadArm ? 0 : Math.max(0, fromDown - 0.55) * (sd === "L" ? -1 : 1), quadArm });
  }
  // qo'llari yerga tegadigan to'rt oyoqli (qo'llar = old oyoqlar)
  for (const a of R.arms) if (a.quadArm){ R.legs.push({ side: a.side, front: true, hip: a.sh, knee: a.el, ankle: a.hn, L1: a.sh.distanceTo(a.el), L2: a.el.distanceTo(a.hn), phase: (a.side === "L" ? Math.PI : 0), armLeg: true }); a.asLeg = true; }
  R.quad = R.legs.some(l => l.front);
  const back = R.legs.filter(l => !l.front);
  R.hipC = back.length ? back.reduce((a, l) => a.add(l.hip), new THREE.Vector3()).multiplyScalar(1 / back.length) : V3m((box.min.x + box.max.x) / 2, y0 + 0.45 * H, (box.min.z + box.max.z) / 2);
  const realArms = R.arms.filter(a => !a.asLeg), frontL = R.legs.filter(l => l.front);
  R.shC = frontL.length ? frontL.reduce((a, l) => a.add(l.hip), new THREE.Vector3()).multiplyScalar(1 / frontL.length)
    : realArms.length ? realArms.reduce((a, l) => a.add(l.sh), new THREE.Vector3()).multiplyScalar(1 / realArms.length) : R.hipC.clone().add(V3m(0, 0.35 * H, 0));
  const heads = B.filter(x => x.cat === "neck" || x.cat === "head");
  R.neck = heads.length ? (R.quad ? pick(heads, x => -x.head.distanceTo(R.shC)) : pick(heads, x => -x.head.y)).head.clone() : R.shC.clone().add(V3m(0, 0.08 * H, 0));
  if (!R.quad && R.neck.y < R.shC.y) R.neck.y = R.shC.y;
  R.waist = R.quad ? R.hipC.clone().lerp(R.shC, 0.35) : R.hipC.clone().lerp(R.shC, 0.3);
  const tails = B.filter(x => x.cat === "tail");
  // spine suyaklari: qayerdaligiga qarab tos / ko'krak / dum / bo'yin
  const spanY = Math.max(0.01, R.shC.y - R.hipC.y), spanZ = R.shC.z - R.hipC.z;
  for (const x of B){
    if (x.cat === "spine" || x.cat === "pelvis" || (x.cat === "" && !x.side)){
      const t = R.quad ? (Math.abs(spanZ) > 0.01 ? (x.head.z - R.hipC.z) / spanZ : 0.5) : (x.head.y - R.hipC.y) / spanY;
      if (R.quad && t < -0.15 && x.cat !== "pelvis"){ x.cat = "tail"; tails.push(x); }
      else if (R.quad && t > 1.25 && x.cat !== "pelvis"){ x.cat = "neck"; }
      else x.st = Math.max(0, Math.min(1, x.cat === "pelvis" ? Math.min(t, 0.1) : t));
    }
  }
  if (tails.length){ R.tailRoot = tails.reduce((a, x) => (x.head.distanceTo(R.hipC) < a.head.distanceTo(R.hipC) ? x : a)).head.clone(); const far = Math.max(...tails.map(x => x.head.distanceTo(R.tailRoot))) || 1; tails.forEach(x => { x.tf = x.head.distanceTo(R.tailRoot) / far; }); }
  // nomsiz / tanilmagan suyaklar — eng yaqin tanilgan suyakka ergashadi
  const known = B.filter(x => x.cat && x.cat !== "");
  for (const x of B) if (!x.cat){ let best = null, bd = 1e9; for (const k of known){ const d = k.head.distanceTo(x.head); if (d < bd){ bd = d; best = k; } } x.follow = best; }
  R.legLen = back.length ? back.reduce((a, l) => a + l.L1 + l.L2, 0) / back.length : 0.45 * H;
  if (!R.legs.length && !R.arms.length) return null;   // tanilmagan skelet: buzib qo'ymaslik uchun tegmaymiz
  return R;
}
const V3m = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- har kadr: poza ---------- */
// S: { spd (m/s, dunyo), sc (dunyo masshtabi), dt, run, atk:{u,side,heavy}, roar, air, hurt, fallen, burn }
function monRigPose(R, S){
  const dt = Math.min(0.05, S.dt || 0.016); R.t += dt;
  if (R.glide) return;
  const legW = R.legLen * (S.sc || 1);
  const mv = Math.max(0, Math.min(1, S.spd / Math.max(0.05, 0.6 * legW)));
  R.walkW += (mv - R.walkW) * Math.min(1, dt * 6);
  const runT = S.spd > 1.9 * legW ? 1 : 0; R.runW += (runT - R.runW) * Math.min(1, dt * 4);
  const hv = R.opt.heavy || 1, cr = R.opt.creep || 0;
  // qadam chastotasi oyoq uzunligiga qarab — oyoqlar yerda sirpanmaydi
  const freq = (R.mode === "spider" ? 1.6 + 1.2 * R.runW : (0.82 + 0.55 * R.runW) / hv) / Math.sqrt(Math.max(0.15, legW));
  R.phase += 2 * Math.PI * freq * dt * Math.min(1, R.walkW * 1.5);
  const amp = Math.min(R.mode === "spider" ? 0.55 : 0.85, Math.asin(Math.min(0.95, S.spd / Math.max(0.05, freq * 4 * legW * 0.9))));
  const W = R.walkW, ph = R.phase, t = R.t;
  if (R.mode === "spider") return mrSpider(R, S, W, amp, ph, t);
  const seg = new Map();   // kategoriya -> matritsa
  // === tos ===
  const A = S.atk, atkU = A ? A.u : -1, roar = S.roar || 0, air = S.air ? 1 : 0, hurt = S.hurt || 0, fall = S.fallen || 0, burn = S.burn ? 1 : 0;
  const idle = 1 - W;
  let pYaw = W * 0.13 * Math.sin(ph) * (R.quad ? 0.4 : 1) + idle * 0.03 * Math.sin(t * 0.4 + R.seed);
  let pRoll = W * (0.05 * hv + 0.03 * cr) * Math.cos(ph) * (R.quad ? 0.5 : 1) + idle * 0.02 * Math.sin(t * 0.9);
  let pPitch = 0;
  // oyoqlar
  const legQ = []; let drop = 0;
  for (const l of R.legs){
    const ps = ph + l.phase;
    let hip = W * amp * Math.sin(ps), knee = W * (0.1 + (0.6 + 0.6 * R.runW) * Math.pow(Math.max(0, Math.cos(ps)), 1.4)) * Math.min(1, amp * 2.2);
    knee += idle * 0.04 + (R.quad && l.front ? 0 : 0);
    if (air){ hip = hip * 0.3 + (l.front ? -0.3 : 0.55); knee = knee * 0.3 + 0.95; }
    if (fall > 0.01){ hip = hip * (1 - fall) + fall * 0.25 * (l.side === "L" ? 1 : 0.6); knee = knee * (1 - fall) + fall * 0.5; }
    if (roar > 0){ knee += roar * 0.25; hip += roar * 0.1; }
    if (atkU >= 0 && A.heavy){ const k = Math.sin(Math.min(1, atkU) * Math.PI); knee += 0.35 * k; hip += 0.15 * k; }
    // yerda turgan oyoq bo'yicha tosning cho'kishi
    const d = l.L1 * Math.cos(hip) + l.L2 * Math.cos(hip - knee);
    l._d = d; legQ.push([l, hip, knee]);
  }
  if (R.legs.length){ const back = R.legs.filter(l => !l.front); const dl = (back.length ? back : R.legs).map(l => l._d - (l.L1 + l.L2)); drop = Math.max(...dl) * (1 - air) * (1 - fall); }
  const bob = W * R.runW * 0.04 * legW * Math.abs(Math.sin(ph)) / (S.sc || 1) + idle * 0.006 * R.H * Math.sin(t * 1.7);
  if (atkU >= 0){ const side = A.side === "L" ? 1 : -1; const wind = atkU < 0.45 ? atkU / 0.45 : 1 - (atkU - 0.45) / 0.55;
    pYaw += A.heavy ? 0 : side * (atkU < 0.45 ? -0.35 * wind : 0.45 * Math.sin(Math.min(1, (atkU - 0.45) / 0.3) * Math.PI / 2) * (1 - (atkU - 0.45) / 0.55)); }
  const P = new THREE.Matrix4().makeTranslation(0, drop + bob, 0).multiply(mrAbout(R.hipC, new THREE.Quaternion().setFromEuler(new THREE.Euler(pPitch, pYaw, pRoll, "YXZ"))));
  // === ko'krak ===
  let cPitch = W * (0.05 + 0.2 * R.runW) * (R.quad ? 0.2 : 1) + idle * 0.025 * Math.sin(t * 1.7) + cr * 0.08;
  let cYaw = -pYaw * 0.9 + (R.quad ? 0 : 0), cRoll = -pRoll * 0.6;
  if (atkU >= 0){ const k = A.heavy ? (atkU < 0.45 ? -0.25 * atkU / 0.45 : -0.25 + 0.65 * Math.min(1, (atkU - 0.45) / 0.2) * (1 - Math.max(0, atkU - 0.65) / 0.35)) : 0.12 * Math.sin(atkU * Math.PI);
    cPitch += k; if (!A.heavy) cYaw += (A.side === "L" ? 1 : -1) * (atkU < 0.45 ? -0.3 * atkU / 0.45 : 0.4 * (1 - (atkU - 0.45) / 0.55)); }
  if (roar){ cPitch -= 0.3 * roar; }
  if (hurt){ cPitch -= 0.35 * hurt; }
  if (burn){ cYaw += Math.sin(t * 13) * 0.15; cRoll += Math.sin(t * 9) * 0.08; }
  const cQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(cPitch, cYaw, cRoll, "YXZ"));
  const spineAt = st => P.clone().multiply(mrAbout(R.waist, MRIG.I.clone().slerp(cQ, st)));
  const C = spineAt(1);
  // === bosh ===
  const look = idle * (0.35 * Math.sin(t * 0.31 + R.seed) + 0.12 * Math.sin(t * 0.83)) + W * 0.05 * Math.sin(ph * 0.5);
  let hPitch = -cPitch * 0.55 + idle * 0.08 * Math.sin(t * 0.5 + 1) + (roar ? -0.45 * roar : 0) + (hurt ? -0.3 * hurt : 0) + cr * 0.12 * Math.sin(t * 0.7);
  let hRoll = idle * (0.1 + cr * 0.15) * Math.sin(t * 0.23 + R.seed * 2) + (cr ? 0.05 * Math.sin(t * 6.3) * Math.sin(t * 0.4) : 0);
  const hYaw = look - cYaw * 0.5 - pYaw * 0.4;
  const Hm = C.clone().multiply(mrAbout(R.neck, new THREE.Quaternion().setFromEuler(new THREE.Euler(hPitch, hYaw, hRoll, "YXZ"))));
  // === oyoq segmentlari ===
  const legSeg = {};
  for (const [l, hip, knee] of legQ){
    const base = l.front ? C : P;
    const Th = base.clone().multiply(mrAbout(l.hip, mrQ(MRIG.X, -hip)));
    const Sh = Th.clone().multiply(mrAbout(l.knee, mrQ(MRIG.X, knee)));
    const ankle = (knee - hip) * 0.8 * (1 - air * 0.5);   // tovon yerga parallel
    const Ft = Sh.clone().multiply(mrAbout(l.ankle, mrQ(MRIG.X, -ankle + W * 0.25 * Math.max(0, -Math.sin(ph + l.phase)) * amp)));
    legSeg[(l.front ? "f" : "b") + l.side] = { Th, Sh, Ft, l };
  }
  // === qo'llar ===
  const armSeg = {};
  for (const a of R.arms){ if (a.asLeg) continue;
    const sgn = a.side === "L" ? 1 : -1, legPh = ph + (a.side === "L" ? 0 : Math.PI);
    let sw = 0, el = 0, out = 0, drop = a.drop;
    if (!R.opt.armsLocked){
      sw = -W * (0.35 + 0.45 * R.runW) * Math.sin(legPh) * Math.min(1, amp * 2) / hv + idle * 0.04 * Math.sin(t * 1.7 + sgn);
      el = W * (0.2 + 0.9 * R.runW) + idle * 0.12 + W * 0.15 * Math.max(0, Math.sin(legPh + Math.PI)) + cr * 0.2;
      out = idle * 0.03 + cr * 0.05 * Math.sin(t * 0.6 + sgn);
      if (atkU >= 0){ const me = A.heavy || A.side === a.side;
        if (me){ if (A.heavy){ const up = atkU < 0.45 ? mrSmooth(0, 0.45, atkU) : 1 - mrSmooth(0.45, 0.62, atkU) * 0.75; sw = 2.6 * up + 0.5 * (1 - up) * (atkU > 0.45 ? 1 : 0); el = 0.5 * up + 0.15; out = 0.15; }
          else { if (atkU < 0.45){ const k = mrSmooth(0, 0.45, atkU); sw = -0.7 * k; el = 0.3 + 1.2 * k; out = 0.55 * k; }
            else { const k = mrSmooth(0.45, 0.62, atkU), back = mrSmooth(0.7, 1, atkU); sw = (-0.7 + 2.2 * k) * (1 - back); el = (1.5 - 1.35 * k) * (1 - back) + 0.2 * back; out = (0.55 - 0.45 * k) * (1 - back); } } }
        else { sw = -0.25; el = 0.6; } }
      if (roar){ sw = sw * (1 - roar) + roar * 0.35; el = el * (1 - roar) + roar * 0.9; out += roar * 0.75; }
      if (hurt){ sw -= 0.4 * hurt; out += 0.3 * hurt; }
      if (air){ sw += 0.9; el += 0.4; out += 0.2; }
      if (fall > 0.01){ out += fall * 0.9; sw = sw * (1 - fall) + fall * 0.6; }
      if (burn){ sw += Math.sin(t * 15 + sgn) * 0.8; el += 0.6 + Math.sin(t * 11) * 0.4; out += 0.3; }
    }
    const qArm = mrQ(MRIG.X, -sw).multiply(mrQ(MRIG.Z, drop + sgn * out));
    const U = C.clone().multiply(mrAbout(a.sh, qArm));
    const F = U.clone().multiply(mrAbout(a.el, mrQ(MRIG.X, -el)));
    armSeg[a.side] = { U, F };
  }
  // === dum ===
  const tailQ = f => new THREE.Quaternion().setFromEuler(new THREE.Euler(0.08 * Math.sin(t * 1.3) * f, (0.25 * Math.sin(ph + 1) * W + 0.2 * Math.sin(t * 1.1) * idle + (burn ? 0.4 * Math.sin(t * 14) : 0)) * f * 1.4, 0));
  // === suyaklarga yozish ===
  const out = new THREE.Matrix4(), invP = new THREE.Matrix4();
  for (const x of R.order){
    let S0 = null, c = x.cat; const f = x.follow; if (!c && f) c = f.cat;
    const src = !x.cat && f ? f : x, sd = src.side;
    switch (c){
      case "thigh": case "shin": case "foot": { const g = legSeg[(src.front && R.quad ? "f" : "b") + sd] || legSeg["b" + sd]; if (g) S0 = c === "thigh" ? g.Th : c === "shin" ? g.Sh : g.Ft; break; }
      case "uparm": case "forearm": case "hand": { const g = armSeg[sd]; if (g) S0 = c === "uparm" ? g.U : g.F;
        else { const lg = legSeg["f" + sd]; if (lg) S0 = c === "uparm" ? lg.Th : c === "forearm" ? lg.Sh : lg.Ft; } break; }
      case "shoulder": S0 = C; break;
      case "neck": S0 = C.clone().multiply(mrAbout(R.neck, MRIG.I.clone().slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(hPitch, hYaw, hRoll, "YXZ")), 0.5))); break;
      case "head": S0 = Hm; break;
      case "tail": S0 = R.tailRoot ? P.clone().multiply(mrAbout(R.tailRoot, tailQ(src.tf || 0.5))) : P; break;
      case "spine": case "pelvis": case "": S0 = spineAt(src.st != null ? src.st : 0); break;
      default: S0 = P;
    }
    x._M = (x._M || new THREE.Matrix4()).multiplyMatrices(S0, x.M);
    const pm = x.parent ? x.parent._M : x.pStatic;
    if (pm){ invP.copy(pm).invert(); out.multiplyMatrices(invP, x._M); } else out.copy(x._M);
    out.decompose(x.b.position, x.b.quaternion, x.b.scale);
  }
}
function mrSpider(R, S, W, amp, ph, t){
  const idle = 1 - W, A = S.atk, atkU = A ? A.u : -1, fall = S.fallen || 0, air = S.air ? 1 : 0, roar = S.roar || 0;
  const bob = W * 0.025 * R.H * Math.abs(Math.cos(ph)) + idle * 0.008 * R.H * Math.sin(t * 2.1);
  let pitch = (roar ? -0.25 * roar : 0) + (atkU >= 0 ? (atkU < 0.45 ? -0.3 * atkU / 0.45 : -0.3 + 0.5 * Math.min(1, (atkU - 0.45) / 0.2) * (1 - Math.max(0, atkU - 0.65) / 0.35)) : 0);
  const P = new THREE.Matrix4().makeTranslation(0, bob - (atkU >= 0 && atkU > 0.45 ? 0.03 * R.H : 0), 0)
    .multiply(mrAbout(R.body, new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, W * 0.05 * Math.sin(ph * 2), W * 0.04 * Math.sin(ph), "YXZ"))));
  const seg = new Map();
  for (const c of R.legs){
    const ps = ph + c.phase, sgnF = c.side === "L" ? -1 : 1;
    let sw = W * amp * Math.sin(ps) + idle * 0.03 * Math.sin(t * 1.3 + c.idx);
    let lift = W * 0.45 * Math.max(0, Math.cos(ps)) * Math.min(1, amp * 3) + idle * 0.02 * Math.sin(t * 2 + c.idx * 1.7);
    if (air) lift += 0.5;
    if (fall > 0.01){ lift = lift * (1 - fall) + fall * 0.9; }   // ag'darilganda oyoqlar yig'iladi
    if (roar && c.idx < 2) lift += roar * 0.8;
    if (atkU >= 0 && c.idx < 2){ const k = atkU < 0.45 ? atkU / 0.45 : Math.max(0, 1 - (atkU - 0.45) / 0.25); lift += 0.9 * k; sw += 0.3 * k; }
    const q = mrQ(MRIG.Y, sgnF * sw).multiply(mrQ(c.liftAx, lift));
    const M1 = P.clone().multiply(mrAbout(c.root.head, q));
    const M2 = M1.clone().multiply(mrAbout(c.knee, mrQ(c.liftAx, -lift * 0.9 - (fall ? fall * 0.8 : 0))));
    seg.set(c, { M1, M2, knee: c.knee });
  }
  for (const c of R.feelers || []){ const q = mrQ(MRIG.Y, 0.15 * Math.sin(t * 3 + c.root.head.x * 40)).multiply(mrQ(c.liftAx, 0.1 * Math.sin(t * 2.3) + (atkU >= 0 ? 0.4 * Math.sin(atkU * Math.PI) : 0))); seg.set(c, { M1: P.clone().multiply(mrAbout(c.root.head, q)) }); }
  const out = new THREE.Matrix4(), invP = new THREE.Matrix4();
  for (const x of R.order){
    let S0 = P; const g = x.chain && seg.get(x.chain);
    if (g){ const L = x.chain.list, i = L.indexOf(x); S0 = g.M2 && (i >= 2 || (i < 0 && x.head.distanceTo(x.chain.root.head) > x.chain.knee.distanceTo(x.chain.root.head))) ? g.M2 : g.M1; }
    x._M = (x._M || new THREE.Matrix4()).multiplyMatrices(S0, x.M);
    const pm = x.parent ? x.parent._M : x.pStatic;
    if (pm){ invP.copy(pm).invert(); out.multiplyMatrices(invP, x._M); } else out.copy(x._M);
    out.decompose(x.b.position, x.b.quaternion, x.b.scale);
  }
}

/* ---------- saytga ulash ---------- */
if (typeof simStep === "function" && typeof things !== "undefined"){
  const rigOf = th => {
    if (th._monRig !== undefined) return th._monRig;
    const inst = th._monInst; if (!inst) return null;
    if (th._monA) return (th._monRig = null);   // modelning o'z animatsiyasi bor — o'shani o'ynaymiz
    let R = null; try { R = monRigBuild(inst, th.k.mymon); } catch (e){ console.warn("rig", th.k.mymon, e); }
    if (R && R.swapped && typeof pickMeshes !== "undefined"){   // avtomatik skelet: yangi mesh'lar tanlanadigan bo'lsin
      for (let i = pickMeshes.length - 1; i >= 0; i--) if (pickMeshes[i].userData.pick === th && !pickMeshes[i].parent) pickMeshes.splice(i, 1);
      R.swapped.forEach(o => { o.userData.pick = th; pickMeshes.push(o); }); }
    return (th._monRig = R);
  };
  const base = simStep;
  simStep = function(dt){ base(dt);
    if (dt <= 0) return;
    for (const th of things){
      if (!th.k || !th.k.mymon || th.k.house || !th._monInst) continue;
      const R = rigOf(th); if (!R) continue;
      const m = th.mon, sc = th._monInst.scale.y * (th.mesh.scale.y || 1);
      if (R.glide){ const inst = th._monInst; R.t += dt; const up = m ? 1 - m.fallen : 1;   // sharpa kabi suzib yuradi
        inst.position.y = (0.05 + 0.03 * Math.sin(R.t * 1.6)) * th.h / sc * up; inst.rotation.z = (m ? m.side || 0 : 0) + 0.03 * Math.sin(R.t * 0.9) * up; continue; }
      monRigPose(R, { dt, sc, spd: m ? m.spd : 0, atk: m && m.atkU != null ? { u: m.atkU, side: m.atkSide, heavy: m.atkHeavy } : null,
        roar: m ? m.roarW || 0 : 0, air: m ? m.air : false, hurt: m && m.hurtT > 0 ? Math.sin((1 - m.hurtT / 0.4) * Math.PI) : 0, fallen: m ? m.fallen : 0, burn: m ? m.burnT > 0 : false });
    }
  };
}
