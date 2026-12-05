/* ================= Mixamo Mutant: skinned model, clips, and a direction retarget for everything else ================= */
const MUT = { ready: false, c: null, model: null, mixer: null, clips: {}, bones: {}, cur: null, curAct: null, rest: {}, hipK: 1, punchAlt: 0 };
const MB = n => MUT.bones[n];
const ONE_SHOT = { punch:1, swipe:1, kick:1, jump:1, die:1, getup:1, hit:1, flex:1, roar:1, jumpattack:1 };
function setupMutant(){
  const c = chars.find(x => x.d.glb); if (!c || !THREE.GLTFLoader) return;
  MUT.c = c;
  fetch(new URL("mp/mutant_glb_b64.txt", document.baseURI).href).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(t => {
    const bin = atob(t.trim()), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    new THREE.GLTFLoader().parse(buf.buffer, "", g => {
      const model = g.scene; model.traverse(o => { if (o.isMesh){ o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.userData.pick = c; pickMeshes.push(o);
        if (o.material){ o.material.side = THREE.FrontSide; if (o.material.map) o.material.map.encoding = THREE.sRGBEncoding; } }
        if (o.isBone) MUT.bones[o.name.replace(/^mixamorig:?/, "")] = o; });
      model.updateMatrixWorld(true); const top = V3(), toe = V3(); (MUT.bones.HeadTop_End || MUT.bones.Head).getWorldPosition(top); (MUT.bones.LeftToeBase || MUT.bones.LeftFoot).getWorldPosition(toe);
      const h = Math.max(1e-4, top.y - Math.min(0, toe.y));
      const holder = new THREE.Group(); holder.add(model); const k = (c.height * 1.0) / h; model.scale.multiplyScalar(k);
      scene.add(holder); MUT.model = holder; MUT.inner = model;
      for (const clip of g.animations){
        clip.tracks = clip.tracks.filter(tr => !/\.scale$/.test(tr.name));
        for (const tr of clip.tracks) if (/Hips\.position$/.test(tr.name)){ const v = tr.values; for (let i = 3; i < v.length; i += 3){ v[i] = v[0]; v[i + 2] = v[2]; } }
        MUT.clips[clip.name] = clip; }
      MUT.mixer = new THREE.AnimationMixer(model);
      model.updateMatrixWorld(true);
      for (const n in MUT.bones){ const b = MUT.bones[n]; MUT.rest[n] = b.quaternion.clone(); }
      MUT.hipsRestPos = MB("Hips").position.clone();
      const hw = V3(); MB("Hips").getWorldPosition(hw); MUT.hipsH = hw.y;
      c.body.visible = false; MUT.ready = true; holder.visible = c.onStage;
    }, e => console.warn("mutant", e));
  }).catch(e => console.warn("mutant load", e));
}
function mutPlay(name, o){
  o = o || {};
  const clip = MUT.clips[name]; if (!clip) return;
  const key = name + (o.token ? "#" + o.token : "");
  if (MUT.cur === key) return;
  const prev = MUT.curAction, a = MUT.mixer.clipAction(clip);
  a.reset(); a.enabled = true; a.setEffectiveWeight(1);
  if (ONE_SHOT[name] && !o.loop){ a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } else a.setLoop(THREE.LoopRepeat, Infinity);
  a.timeScale = o.dur ? clip.duration / o.dur : (o.speed || 1);
  if (o.atEnd){ a.time = clip.duration; a.timeScale = 0; }
  a.play();
  if (prev && prev !== a && MUT.procOff !== true){ prev.crossFadeTo ? a.crossFadeFrom(prev, o.fade != null ? o.fade : 0.18, false) : prev.stop(); }
  else if (prev && prev !== a) prev.stop();
  MUT.procOff = false; MUT.cur = key; MUT.curAction = a;
}
function mutClipFor(c){
  if (c.carriedBy || c.flying || c.inCar || c.sitting) return null;
  const a = c.action, tag = a && a.tag;
  if (tag === "video" || tag === "pick" || tag === "throw" || tag === "drop" || tag === "push" || tag === "block" || tag === "dodge" || tag === "sit" || tag === "stand" || tag === "enter" || tag === "exit") return null;
  if (c.holding) return tag === "walk" || tag === "run" ? null : null;
  if (!a){ if (c.lying) return { name: "die", atEnd: true }; return { name: "idle" }; }
  const tok = a._tok || (a._tok = ++MUT.punchAlt);
  switch (tag){
    case "punch": return { name: tok % 2 ? "punch" : "swipe", token: tok, dur: a.dur };
    case "kick": return { name: "kick", token: tok, dur: a.dur };
    case "walk": return { name: "walk", speed: 1.0 };
    case "run": return { name: "run", speed: 1.0 };
    case "jump": return { name: (a.dist ? "jumpattack" : "jump"), token: tok, dur: a.dur };
    case "fall": return { name: "die", token: tok, dur: Math.max(a.dur, 1.6) };
    case "getup": return { name: "getup", token: tok, dur: Math.max(a.dur, 2.2) };
    case "hit": return { name: "hit", token: tok, dur: Math.max(a.dur, 0.9) };
    case "victory": return { name: "flex", token: tok, dur: a.dur };
    case "wave": case "dance": return { name: "roar", token: tok, dur: a.dur };
  }
  return { name: "idle" };
}
const SEG = [ // bone, from joint, to joint (or axis on joint)
  ["Spine", "spine", "chest"], ["Spine1", "chest", "neck"], ["Spine2", "chest", "neck"], ["Neck", "neck", "head"], ["Head", "head", null, [0, 1, 0]],
  ["LeftArm", "shL", "elL"], ["LeftForeArm", "elL", "wrL"], ["LeftHand", "wrL", null, [0, -1, 0]],
  ["RightArm", "shR", "elR"], ["RightForeArm", "elR", "wrR"], ["RightHand", "wrR", null, [0, -1, 0]],
  ["LeftUpLeg", "hipL", "knL"], ["LeftLeg", "knL", "anL"], ["LeftFoot", "anL", null, [0, -0.45, 1]],
  ["RightUpLeg", "hipR", "knR"], ["RightLeg", "knR", "anR"], ["RightFoot", "anR", null, [0, -0.45, 1]] ];
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = V3(), _v2 = V3(), _a = V3(), _b = V3();
function mutRetarget(c){
  if (MUT.curAction){ MUT.curAction.stop(); MUT.curAction = null; } MUT.cur = null; MUT.procOff = true;
  skinRetarget(c, MUT);
}
const _lv = new THREE.Vector3();
function skinCal(c, R){
  // match each bone's rest orientation to the procedural joint's neutral pose once; arms and legs are swung so the
  // rest limb direction (T- or A-pose) lines up with the hanging procedural limb, torso, head and feet keep their rest look
  for (const n in R.rest) R.bones[n].quaternion.copy(R.rest[n]);
  R.model.updateMatrixWorld(true);
  const H = R.model.getWorldQuaternion(new THREE.Quaternion()).invert();
  const relW = b => H.clone().multiply(b.getWorldQuaternion(new THREE.Quaternion()));
  const cal = {}, sw = {}, pa = V3(), pb = V3();
  if (R.bones.Hips) cal.Hips = relW(R.bones.Hips);
  for (const [bn, from, to] of SEG){
    const b = R.bones[bn]; if (!b) continue;
    let M = new THREE.Quaternion();
    if (to && /(Arm|UpLeg|Leg)$/.test(bn) && c.j[to]){
      const child = b.children.find(x => x.isBone);
      if (child){ child.getWorldPosition(pb); b.getWorldPosition(pa); pb.sub(pa).applyQuaternion(H);
        if (pb.lengthSq() > 1e-10) M.setFromUnitVectors(c.j[to].position.clone().normalize(), pb.normalize()); }
    } else if (/Hand$/.test(bn)) M = (sw[bn.replace(/Hand$/, "ForeArm")] || M).clone();
    sw[bn] = M; cal[bn] = M.clone().invert().multiply(relW(b));
  }
  R.cal = cal;
  const hb = R.bones.HeadTop_End || R.bones.Head;
  if (hb){ hb.getWorldPosition(pa); R.labelOff = Math.max(0.12, R.model.position.y + c.height - pa.y + 0.12); }
}
function skinRetarget(c, R){
  // give each bone the same world turn as the matching joint of the character's own rig (direction and twist)
  if (!R.cal || R.calFor !== c) { skinCal(c, R); R.calFor = c; }
  for (const n in R.rest) R.bones[n].quaternion.copy(R.rest[n]);
  c.root.updateMatrixWorld(true); R.model.updateMatrixWorld(true);
  const hips = R.bones.Hips; if (!hips) return;
  c.hips.getWorldQuaternion(_q).multiply(R.cal.Hips); hips.parent.getWorldQuaternion(_q2);
  hips.quaternion.copy(_q2.invert().multiply(_q));
  c.hips.getWorldPosition(_v); const base = R.model.position;
  _v.sub(base).multiplyScalar(R.hipsH / Math.max(0.2, c.hipH * c.sc)).add(base);
  hips.parent.worldToLocal(_v); hips.position.copy(_v); hips.updateMatrixWorld(true);
  for (const [bn, from] of SEG){
    const b = R.bones[bn], C = R.cal[bn]; if (!b || !C || !c.j[from]) continue;
    c.j[from].getWorldQuaternion(_q).multiply(C);
    b.parent.getWorldQuaternion(_q2);
    b.quaternion.copy(_q2.invert().multiply(_q)); b.updateMatrixWorld(true);
  }
}
/* realistic (Mixamo) and low-poly (Quaternius) bodies for A–O: loaded when first needed */
const SKIN_SETS = {
  real: { dir: "chars", files: { A:"ch02_nonpbr", B:"ch03_nonpbr", C:"ch08_nonpbr", D:"ch37_nonpbr", E:"ch42_nonpbr", F:"brute", G:"ch22_nonpbr", H:"ch23_nonpbr", I:"claire", J:"ch15_nonpbr", K:"remy", L:"ch31_nonpbr", M:"ch39_nonpbr", N:"ch01_nonpbr", O:"ch20_nonpbr" } },
  own: { dir: "own", files: { Z: "zombi", V: "voksel", Q: "qiz", X: "poslog" } },
  quat: { dir: "lowpoly", files: { A:"casual_male", B:"casual_bald", C:"casual_female", D:"cowboy_male", E:"casual2_male", F:"knight_male", G:"casual2_female", H:"suit_female", I:"casual3_female", J:"soldier_male", K:"pirate_male", L:"casual3_male", M:"chef_female", N:"oldclassy_male", O:"ninja_male" } }
};
const SKINS = {};   // set -> letter -> rig
const BONE_ALIAS = [ // other rigs' names -> Mixamo names
  [/^(hips|pelvis|root_?hips?)$/i, "Hips"], [/^(spine|spine_?0?1|abdomen)$/i, "Spine"], [/^(spine_?0?2|chest|torso)$/i, "Spine1"], [/^(spine_?0?3|upper_?chest)$/i, "Spine2"],
  [/^neck$/i, "Neck"], [/^head$/i, "Head"],
  [/^(upper_?arm|arm)[._]?l$|^l[._](upper_?arm|arm)$|^leftarm$/i, "LeftArm"], [/^(lower_?arm|forearm)[._]?l$|^l[._](lower_?arm|forearm)$|^leftforearm$/i, "LeftForeArm"], [/^(hand|wrist|fist)[._]?l$|^l[._]hand$|^lefthand$/i, "LeftHand"],
  [/^(upper_?arm|arm)[._]?r$|^r[._](upper_?arm|arm)$|^rightarm$/i, "RightArm"], [/^(lower_?arm|forearm)[._]?r$|^r[._](lower_?arm|forearm)$|^rightforearm$/i, "RightForeArm"], [/^(hand|wrist|fist)[._]?r$|^r[._]hand$|^righthand$/i, "RightHand"],
  [/^(upper_?leg|thigh|upleg)[._]?l$|^l[._](upper_?leg|thigh)$|^leftupleg$/i, "LeftUpLeg"], [/^(lower_?leg|shin|calf|leg)[._]?l$|^l[._](lower_?leg|shin|calf)$|^leftleg$/i, "LeftLeg"], [/^foot[._]?l$|^l[._]foot$|^leftfoot$/i, "LeftFoot"],
  [/^(upper_?leg|thigh|upleg)[._]?r$|^r[._](upper_?leg|thigh)$|^rightupleg$/i, "RightUpLeg"], [/^(lower_?leg|shin|calf|leg)[._]?r$|^r[._](lower_?leg|shin|calf)$|^rightleg$/i, "RightLeg"], [/^foot[._]?r$|^r[._]foot$|^rightfoot$/i, "RightFoot"],
  [/^headtop_end$/i, "HeadTop_End"], [/^toe(base)?[._]?l$|^lefttoebase$/i, "LeftToeBase"] ];
function boneKey(name){ const n = name.replace(/^mixamorig\d*:?/i, "").replace(/^(DEF|ORG|MCH)[-_]/, ""); for (const [re, k] of BONE_ALIAS) if (re.test(n)) return k; return n; }
function loadSkin(set, c){
  const S = SKIN_SETS[set], file = S && S.files[c.letter]; if (!file) return null;
  SKINS[set] = SKINS[set] || {}; if (SKINS[set][c.letter]) return SKINS[set][c.letter];
  const R = SKINS[set][c.letter] = { c, ready: false, bones: {}, rest: {}, set };
  fetch(new URL(S.dir + "/" + file + ".txt", document.baseURI).href).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).then(t => {
    const bin = atob(t.trim()), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    new THREE.GLTFLoader().parse(buf.buffer, "", g => {
      const model = g.scene;
      model.traverse(o => { if (o.isMesh){ o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; o.userData.pick = c; pickMeshes.push(o);
          const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms){ if (m.map) m.map.encoding = THREE.sRGBEncoding;
            if (m.transparent || m.alphaTest > 0){ m.transparent = false; m.alphaTest = 0.5; m.side = THREE.DoubleSide; m.depthWrite = true; } else m.side = THREE.FrontSide;
            m.metalness = 0; m.roughness = Math.max(0.6, m.roughness || 0.8);
            if (/_glow$/.test(m.name || "")){ m.color.setScalar(1.5); m.toneMapped = false; }
            if (set === "quat" && /^skin/i.test(m.name || "") && OUTFITS[c.letter]){ m.color.setHex(OUTFITS[c.letter].skin).convertSRGBToLinear(); } } }
        if (o.isBone){ const k = boneKey(o.name); if (!R.bones[k]) R.bones[k] = o; } });
      model.updateMatrixWorld(true);
      let h;
      if (R.bones.HeadTop_End){ const top = V3(), toe = V3(); R.bones.HeadTop_End.getWorldPosition(top); (R.bones.LeftToeBase || R.bones.LeftFoot).getWorldPosition(toe); h = top.y - Math.min(0, toe.y); }
      else { const bb = new THREE.Box3(); model.traverse(o => { if (o.isMesh){ o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } }); h = bb.max.y - Math.min(0, bb.min.y); }
      h = Math.max(1e-4, h);
      const holder = new THREE.Group(); holder.add(model); model.scale.multiplyScalar(c.height / h);
      scene.add(holder); R.model = holder; model.updateMatrixWorld(true);
      for (const n in R.bones) R.rest[n] = R.bones[n].quaternion.clone();
      const hw = V3(); R.bones.Hips.getWorldPosition(hw); R.hipsH = hw.y;
      R.ready = true; applyCharStyle(charStyle, true);
    }, e => { console.warn("skin", file, e); R.failed = true; });
  }).catch(e => { console.warn("skin", file, e); R.failed = true; });
  return R;
}
function activeSkin(c){ if (c.d.own){ const R = SKINS.own && SKINS.own[c.letter]; return R && R.ready ? R : null; } const set = charStyle === "real" ? "real" : charStyle === "quat" ? "quat" : null; if (!set) return null; const R = SKINS[set] && SKINS[set][c.letter]; return R && R.ready ? R : null; }
function updateSkins(){
  for (const set in SKINS) for (const L in SKINS[set]){ const R = SKINS[set][L], c = R.c; if (!R.ready) continue;
    const on = c.onStage && activeSkin(c) === R; R.model.visible = on; if (!on) continue;
    R.model.position.set(c.pos.x, c.pos.y, c.pos.z); R.model.rotation.set(0, 0, 0); skinRetarget(c, R); }
}
function updateMutant(dt){
  const c = MUT.c; if (!MUT.ready || !c) return;
  MUT.model.visible = c.onStage; if (!c.onStage) return;
  MUT.model.position.set(c.pos.x, c.pos.y, c.pos.z); MUT.model.rotation.set(0, c.root.rotation.y, 0);
  const want = mutClipFor(c);
  if (want){ mutPlay(want.name, want); MUT.mixer.update(dt); MUT.model.position.y = c.jumpY > 0 && want.name !== "jump" && want.name !== "jumpattack" ? c.jumpY : 0; }
  else mutRetarget(c);
}

/* ================= game mode: 1st / 2nd / 3rd person ================= */
const VIEW_NAME = { "1": "1-shaxs: ko'zi bilan", "2": "2-shaxs: yuziga qarab", "3": "3-shaxs: orqasidan" };
function updateHud(){ if (!player) return; $("hudWho").textContent = player.letter; $("hudMode").textContent = VIEW_NAME[viewMode] || ""; }
function setView(v){
  if (v !== "free" && opMode) setOp(false);
  viewMode = v;
  document.querySelectorAll("#viewSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === v ? "true" : "false"));
  for (const k in keys) keys[k] = false;
  if (v === "free"){ player = null; $("gameHud").hidden = true; controls.enabled = true; return; }
  player = selected && selected.isChar && selected.onStage ? selected : (player && player.onStage ? player : cast[0]);
  if (!player){ putOnStage(chars[0]); player = chars[0]; }
  scriptPov = null; camFollow = null; camMove = null;
  if (selected !== player) select(player);
  $("gameHud").hidden = false; controls.enabled = false; updateHud();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
document.querySelectorAll("#viewSeg button").forEach(b => b.onclick = () => setView(b.dataset.view));
function actControl(){
  return { done: false, ph: 0, isControl: true,
    update(c, dt){
      const fw = (keys.w ? 1 : 0) - (keys.s ? 1 : 0), tr = (keys.a ? 1 : 0) - (keys.d ? 1 : 0);
      if ((!fw && !tr) || viewMode === "free"){ this.done = true; return null; }
      const run = (keys.shift || runLock) && fw > 0; this.tag = fw ? (run ? "run" : "walk") : "walk";
      c.yawTarget = null; c.sitting = null; c.root.rotation.y += tr * (run ? 2.0 : 2.6) * dt;
      if (!fw){ this.ph += dt * 4; return cyclePose("walk", this.ph, false); }
      const speed = (run ? 4.2 : 1.7) * (c.holding && c.holding.heavy ? 0.6 : 1) * (fw < 0 ? 0.7 : 1);
      c.pos.addScaledVector(c.forward(), fw * speed * dt);
      c.pos.x = Math.max(-LIM, Math.min(LIM, c.pos.x)); c.pos.z = Math.max(-LIM, Math.min(LIM, c.pos.z));
      this.ph += dt * (run ? 11.5 : 6.8); if (run) c.lastFight = now;
      return cyclePose(run ? "run" : "walk", this.ph, fw < 0);
    } };
}
function gameAction(k){
  const c = player; if (!c || !c.onStage || c.carriedBy || c.flying) return;
  if (c.action && c.action.isControl) c.action = null;
  if (c.action || c.queue.length) return;
  if (c.lying){ c.queue.push(actGetup()); return; }
  if (c.sitting && k !== "b"){ c.queue.push(actStand()); return; }
  const f = c.forward();
  const ahead = (list, reach) => { let best = null, bd = 1e9;
    for (const o of list){ if (o === c) continue; const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      if (d > reach + (o.r || 0.35)) continue; if ((dx * f.x + dz * f.z) / (d || 1) < 0.25) continue; if (d < bd){ bd = d; best = o; } }
    return best; };
  const T = things.filter(t => t.state !== "broken" && t.state !== "held"), C = cast.filter(o => !o.carriedBy && !o.flying);
  if (k === " ") c.queue.push(actJump(keys.w ? 1.6 : 0));
  else if (k === "j"){ const t = ahead(C, 1.0) || ahead(T, 0.9); c.queue.push(t && t.isThing ? actPunch(t, "smash") : actPunch(t)); }
  else if (k === "k"){ const t = ahead(C, 1.1), th = t ? null : ahead(T, 0.9); c.queue.push(th ? actKickToward(th, null) : actKick(t)); }
  else if (k === "e"){ if (c.holding) c.queue.push(actThrow(null)); else { const t = ahead(T, 1.0) || ahead(C, 1.0); if (t) c.queue.push(actPick(t)); else fx(c.pos, c.height + 0.3, "?", 0x2f63c9); } }
  else if (k === "q"){ if (c.holding) c.queue.push(actDrop()); }
  else if (k === "b") c.queue.push(actBlock(1.2));
}
const CODE = { KeyW:"w", ArrowUp:"w", KeyS:"s", ArrowDown:"s", KeyA:"a", ArrowLeft:"a", KeyD:"d", ArrowRight:"d", ShiftLeft:"shift", ShiftRight:"shift", Space:" ", KeyJ:"j", KeyK:"k", KeyE:"e", KeyQ:"q", KeyB:"b" };
const typing = () => kbText();
window.addEventListener("keydown", e => { if (viewMode === "free" || typing()) return; const k = CODE[e.code]; if (!k) return; e.preventDefault();
  if ("wasd".includes(k) || k === "shift") keys[k] = true; else if (!e.repeat) gameAction(k); });
window.addEventListener("keyup", e => { const k = CODE[e.code]; if (k) keys[k] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
document.querySelectorAll("#gameHud button").forEach(b => {
  const k = b.dataset.k;
  if (k === "shift"){ b.onclick = () => { runLock = !runLock; b.classList.toggle("on", runLock); }; return; }
  if ("wasd".includes(k)){ const up = () => { keys[k] = false; b.classList.remove("on"); };
    b.addEventListener("pointerdown", e => { e.preventDefault(); keys[k] = true; b.classList.add("on"); b.setPointerCapture && b.setPointerCapture(e.pointerId); });
    b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("lostpointercapture", up); return; }
  b.addEventListener("pointerdown", e => { e.preventDefault(); gameAction(k); });
});
function gameTick(){
  if (viewMode === "free") return;
  if (!player || !player.onStage){ setView("free"); return; }
  const c = player, moving = keys.w || keys.s || keys.a || keys.d;
  if (moving && !c.action && !c.queue.length && !c.flying && !c.carriedBy){ if (c.lying) c.queue.push(actGetup()); else c.queue.push(actControl()); }
}


document.querySelectorAll("#styleSeg button").forEach(b => b.onclick = () => applyCharStyle(b.dataset.st));
{ let st = "real"; try { st = localStorage.getItem("chizma_style2") || "real"; } catch (e){} STYLE_READY = true; applyCharStyle(st, true); }
/* ================= big screen ================= */
function isBig(){ return !!document.fullscreenElement || $("stageWrap").classList.contains("big"); }
function syncBig(){ const on = isBig(); $("fsBtn").setAttribute("aria-pressed", on ? "true" : "false"); $("fsBtn").textContent = on ? "✕ Kichraytirish" : "⛶ Katta ekran"; setTimeout(layout, 60); }
async function toggleBig(){
  const w = $("stageWrap");
  if (isBig()){ if (document.fullscreenElement){ try { await document.exitFullscreen(); } catch (e){} } w.classList.remove("big"); syncBig(); return; }
  let ok = false;
  try { if (w.requestFullscreen){ await w.requestFullscreen({ navigationUI: "hide" }); ok = true; } } catch (e){ ok = false; }
  if (!ok) w.classList.add("big");   // fallback: fill the whole page
  syncBig();
}
$("fsBtn").onclick = toggleBig;
document.addEventListener("fullscreenchange", syncBig);
window.addEventListener("keydown", e => { if (e.key === "Escape" && $("stageWrap").classList.contains("big")){ $("stageWrap").classList.remove("big"); syncBig(); } });
$("qPlay").onclick = () => $("playBtn").click(); $("qStop").onclick = () => $("stopBtn").click(); $("qRec").onclick = () => $("recBtn").click();

