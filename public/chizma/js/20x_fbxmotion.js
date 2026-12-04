/* ================= 📥 Mixamo / FBX / GLB faylidan harakat o'rgatish =================
   Fayldagi skelet animatsiyasi kadrma-kadr o'ynatiladi, bo'g'imlar joyi olinadi va videodan o'rgatishdagi
   o'sha retarget() orqali personaj bo'g'imlari burchaklariga aylantiriladi → oddiy «klip» bo'lib saqlanadi. */
const FBXM = { libs: null, names: [] };
function fbxScript(src){ return new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src + " yuklanmadi")); document.head.appendChild(s); }); }
function fbxLibs(){
  if (!FBXM.libs) FBXM.libs = THREE.loadFBX();
  return FBXM.libs;
}
const fbxBoneKey = n => String(n || "").replace(/^.*[:|]/, "").replace(/^mixamorig\d*_?/i, "").replace(/^(bip0?1|armature)[ _]?/i, "").toLowerCase();
// nom variantlari: Mixamo, Blender/Rigify, Unity
const FBX_NAMES = {
  hips: ["hips", "pelvis", "hip"], head: ["head"],
  lArm: ["leftarm", "upperarm.l", "upper_arm.l", "l_upperarm", "leftupperarm"], lFore: ["leftforearm", "forearm.l", "l_forearm", "leftlowerarm"], lHand: ["lefthand", "hand.l", "l_hand"],
  rArm: ["rightarm", "upperarm.r", "upper_arm.r", "r_upperarm", "rightupperarm"], rFore: ["rightforearm", "forearm.r", "r_forearm", "rightlowerarm"], rHand: ["righthand", "hand.r", "r_hand"],
  lUp: ["leftupleg", "thigh.l", "l_thigh", "leftupperleg"], lLeg: ["leftleg", "shin.l", "calf.l", "l_calf", "leftlowerleg"], lFoot: ["leftfoot", "foot.l", "l_foot"], lToe: ["lefttoebase", "toe.l", "l_toe0", "lefttoes"],
  rUp: ["rightupleg", "thigh.r", "r_thigh", "rightupperleg"], rLeg: ["rightleg", "shin.r", "calf.r", "r_calf", "rightlowerleg"], rFoot: ["rightfoot", "foot.r", "r_foot"], rToe: ["righttoebase", "toe.r", "r_toe0", "righttoes"]
};
function fbxBones(root){
  const byKey = {};
  root.traverse(o => { const k = fbxBoneKey(o.name); if (!k) return; if (!byKey[k] || (o.isBone && !byKey[k].isBone)) byKey[k] = o; });
  const B = {}, miss = [];
  for (const [id, names] of Object.entries(FBX_NAMES)){ B[id] = names.map(n => byKey[n]).find(Boolean) || null; if (!B[id] && !/Toe$/.test(id)) miss.push(id); }
  return { B, miss };
}
function fbxToClip(root, anim, file){
  const { B, miss } = fbxBones(root);
  if (miss.length) throw new Error("skelet tanilmadi (yo'q: " + miss.join(", ") + "). Mixamo'dan yuklangan fayl kerak");
  const wp = o => { const v = V3(); o.getWorldPosition(v); return v; }, wq = o => { const q = new THREE.Quaternion(); o.getWorldQuaternion(q); return q; };
  root.updateMatrixWorld(true);
  // dam holat (bind pose): qayoqqa qaragani, boshning old/o'ng yo'nalishi va o'lcham
  const vx0 = wp(B.lUp).sub(wp(B.rUp)); vx0.y = 0; if (vx0.lengthSq() < 1e-8) vx0.set(1, 0, 0); vx0.normalize();
  const fw0 = new THREE.Vector3().crossVectors(vx0, V3(0, 1, 0)).normalize(), hq0 = wq(B.head).invert();
  const headF = fw0.clone().applyQuaternion(hq0), headR = vx0.clone().applyQuaternion(hq0);
  const legLen = (wp(B.lUp).distanceTo(wp(B.lLeg)) + wp(B.lLeg).distanceTo(wp(B.lFoot)) + wp(B.rUp).distanceTo(wp(B.rLeg)) + wp(B.rLeg).distanceTo(wp(B.rFoot))) / 2;
  if (!(legLen > 1e-6)) throw new Error("oyoq uzunligi noto'g'ri");
  const s = 0.86 / legLen, toe = (t, f) => t ? wp(t) : wp(f).add(fw0.clone().multiplyScalar(legLen * 0.2));
  const foot0 = Math.min(wp(B.lFoot).y, wp(B.rFoot).y, toe(B.lToe, B.lFoot).y, toe(B.rToe, B.rFoot).y);
  // kadr chastotasi: trekdagi kalit kadrlar soni bo'yicha (24–60); juda uzunlarida siyraklashtiramiz
  let keys = 0; for (const t of anim.tracks) keys = Math.max(keys, t.times.length);
  let fps = anim.duration > 0 ? Math.round((keys - 1) / anim.duration) : 30; fps = clampN(fps || 30, 24, 60);
  if (anim.duration * fps > 1800) fps = Math.max(10, Math.floor(1800 / anim.duration));
  const N = Math.max(2, Math.round(anim.duration * fps) + 1);
  const mx = new THREE.AnimationMixer(root), act = mx.clipAction(anim); act.play();
  const frames = []; let prevYaw = null;
  for (let i = 0; i < N; i++){
    mx.setTime(Math.min(anim.duration, i / fps)); root.updateMatrixWorld(true);
    const P0 = { 11: wp(B.lArm), 12: wp(B.rArm), 13: wp(B.lFore), 14: wp(B.rFore), 15: wp(B.lHand), 16: wp(B.rHand),
      23: wp(B.lUp), 24: wp(B.rUp), 25: wp(B.lLeg), 26: wp(B.rLeg), 27: wp(B.lFoot), 28: wp(B.rFoot), 31: toe(B.lToe, B.lFoot), 32: toe(B.rToe, B.rFoot) };
    const hd = wp(B.head), hq = wq(B.head), f = headF.clone().applyQuaternion(hq), r = headR.clone().applyQuaternion(hq);
    P0[0] = hd.clone().addScaledVector(f, 0.1 / s); P0[7] = hd.clone().addScaledVector(r, 0.07 / s); P0[8] = hd.clone().addScaledVector(r, -0.07 / s);
    const hp = wp(B.hips), w = [];
    for (let k = 0; k < 33; k++){ const p = P0[k] || hp; w.push([p.x * s, -p.y * s, -p.z * s]); }
    const rt = retarget(w); let yaw = rt.yaw;
    if (prevYaw != null){ while (yaw - prevYaw > Math.PI) yaw -= 2 * Math.PI; while (yaw - prevYaw < -Math.PI) yaw += 2 * Math.PI; } prevYaw = yaw;
    const fmin = Math.min(P0[27].y, P0[28].y, P0[31].y, P0[32].y);
    frames.push({ x: hp.x * s, z: hp.z * s, jy: Math.max(0, (fmin - foot0) * s - 0.08), yaw, ratio: rt.ratio,
      pose: Object.fromEntries(Object.entries(rt.out).map(([n, v]) => [n, v.map(a => Math.round(a * 10) / 10)])), img: null, vis: true });
  }
  mx.stopAllAction(); mx.uncacheRoot(root);
  const stem = (file || "harakat").replace(/\.[^.]+$/, "").replace(/^[0-9a-f]{8}-/i, "");
  const who = selected && selected.isChar ? selected : (cast[0] || chars[0]);
  return { id: ++clipSeq, name: "klip " + clipSeq, file: stem, fps, dur: (N - 1) / fps, tracks: [{ frames, assign: who }], speed: 1, trimA: 0, trimB: (N - 1) / fps };
}
async function fbxLoadFile(f){
  const buf = await f.arrayBuffer(), ext = (f.name.split(".").pop() || "").toLowerCase();
  let root, anims;
  if (ext === "fbx"){ await fbxLibs(); root = new THREE.FBXLoader().parse(buf, ""); anims = root.animations || []; }
  else if (ext === "glb" || ext === "gltf"){ const g = await new Promise((res, rej) => new THREE.GLTFLoader().parse(buf, "", res, rej)); root = g.scene; anims = g.animations || []; }
  else throw new Error("faqat .fbx yoki .glb fayl");
  const list = anims.filter(a => a.duration > 0.05 && a.tracks.length >= 5).sort((a, b) => b.tracks.length - a.tracks.length);
  if (!list.length) throw new Error("faylda harakat yo'q (Mixamo'da Download → Format: FBX)");
  const out = [fbxToClip(root, list[0], f.name)];
  root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  return out;
}
async function fbxImport(files){
  files = [...files].filter(f => /\.(fbx|glb|gltf)$/i.test(f.name)); if (!files.length) return;
  const ok = [], bad = [];
  for (const f of files){
    setMsg("vidMsg", "📥 «" + f.name + "» o'qilmoqda…");
    try { for (const k of await fbxLoadFile(f)){ clips.push(k); ok.push(k); } }
    catch (e){ console.warn("fbx", f.name, e); bad.push(f.name + ": " + (e.message || e)); }
    await new Promise(r => setTimeout(r, 0));
  }
  if (ok.length){ renderClips(); saveClips(); fbxNames(); if (typeof checkScript === "function") checkScript(); }
  const lines = ok.map(k => "«" + k.file + "» → " + k.name + " (" + k.dur.toFixed(1) + " s). Ssenariyda: «" + (k.tracks[0].assign ? k.tracks[0].assign.letter : "A") + " " + k.file + "»");
  setMsg("vidMsg", (ok.length ? "✔ O'rgatildi: " + lines.join("; ") + ". ▶ Sahnada ijro bilan ko'ring." : "") + (bad.length ? " ✖ " + bad.join("; ") : ""), bad.length && !ok.length ? "err" : "ok");
  if (ok.length && !recording && !runner.active){ const k = ok[ok.length - 1]; overlayClip = null; startClip(k.id, null); }
  return ok;
}
// ssenariyda fayl nomi bilan: «A Convulsing», «B convulsing qilsin», «C convulsing harakatini bajarsin»
const fbxNorm = s => String(s || "").toLowerCase().replace(/[\s_\-.()'‘’`]+/g, "");
function fbxNames(){ FBXM.names = clips.filter(k => k.file && /^klip /.test(k.name)).map(k => ({ key: fbxNorm(k.file), k })); }
{ const base = parseLine; parseLine = function(l, no, ctx){
    const m = String(l).match(/^\s*(\S+)\s+(.+?)\s*(?:qilsin|bajarsin|qiladi|o['‘’`]?ynasin)?\s*$/i);
    if (m && FBXM.names.length){
      const c = chars.find(x => x.letter.toLowerCase() === m[1].toLowerCase()) || chars.find(x => x.isMonster && x.d.name.toLowerCase() === m[1].toLowerCase());
      const key = fbxNorm(m[2].replace(/\s*harakat(i|ini)?$/i, "")), hit = c && FBXM.names.find(n => n.key === key);
      if (hit) return base("klip " + hit.k.id + ": " + c.letter, no, ctx);
    }
    return base(l, no, ctx); }; }
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
  const L = FBXM.names.map(n => n.k.file).slice(0, 40); if (!L.length) return s;
  const add = `🕺 Fayldan o'rgatilgan harakatlar (aynan shu nom bilan, alohida qatorda yozing): ${L.map(n => `"A ${n}"`).join(", ")}. Foydalanuvchi shu harakatni so'rasa (tarjimasi yoki ma'nosi bilan ham), shu shaklni ishlating.\n`;
  return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }
// klip o'chirilsa — nomlar ro'yxati ham yangilansin
{ const base = renderClips; renderClips = function(){ base(); fbxNames(); }; }
$("fbxFile").onchange = e => { fbxImport(e.target.files).finally(() => { e.target.value = ""; }); };
// faylni sahnaga yoki bo'limga sudrab tashlash ham mumkin
for (const el of [$("stageWrap"), document.querySelector('[aria-labelledby="h-vid"]')]) if (el){
  el.addEventListener("dragover", e => { if ([...(e.dataTransfer.items || [])].some(i => i.kind === "file")) e.preventDefault(); });
  el.addEventListener("drop", e => { const fs = [...(e.dataTransfer.files || [])].filter(f => /\.(fbx|glb|gltf)$/i.test(f.name)); if (!fs.length) return; e.preventDefault(); e.stopPropagation(); fbxImport(fs); });
}
fbxNames();
