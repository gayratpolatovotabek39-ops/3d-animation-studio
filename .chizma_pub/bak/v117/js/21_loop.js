/* ================= loop ================= */
let last = performance.now();
const tmpV = V3();
function placeLabel(el, x, y, z, fw, fh){
  tmpV.set(x, y, z).project(camera);
  const vis = tmpV.z < 1 && Math.abs(tmpV.x) < 1.05 && Math.abs(tmpV.y) < 1.05;
  el.style.display = vis ? "block" : "none";
  if (vis){ el.style.left = ((tmpV.x + 1) / 2 * fw) + "px"; el.style.top = ((1 - tmpV.y) / 2 * fh) + "px"; }
}
function simStep(dt){
  now += dt;
  runnerTick(dt); gameTick(); blTick(dt); if (!$("vidBox").hidden) drawOverlay();
  for (const c of cast) c.update(dt, now);
  rpTick(dt);
  wcTick(); updateDmg(dt); updateMutant(dt); updateSkins(); if (CRS.on) crsTick(dt); updateThings(dt); if (CRS.on) crsSync(); updateChunks(dt); updateFx(dt); updateWeather(dt); if (MC.on) mcTick(dt); if (COS.on) cosTick(dt); if (STU.on) stuTick(dt); if (fwOn()){ withDir(() => cameraTick(dt, "dir")); cameraTick(dt, "user"); } else cameraTick(dt);
  if (opMode || activePov()) camera.lookAt(controls.target); else controls.update();
  if (shake > 0) shake = Math.max(0, shake - dt);
}
function sunFollow(){ const tg = controls.target; sun.target.position.set(Math.round(tg.x), 0, Math.round(tg.z)); sun.position.copy(sun.target.position).add(SUN_OFF); }
/* ---- cinematic render: supersampling, soft bloom, filmic tone, gentle grading, vignette (like a render engine's final pass) ---- */
const POST = { comp: null, rp: null, ssaa: null, fx: null, size: new THREE.Vector2(), mode: "rec" };
function postOn(){ return !!THREE.EffectComposer && !liveMC && (POST.mode === "always" || POST.mode === "rec" && recording); }
function postBuild(){
  const c = new THREE.EffectComposer(renderer);
  POST.ssaa = new THREE.SSAARenderPass(scene, camera); POST.ssaa.sampleLevel = 2; POST.ssaa.unbiased = true; c.addPass(POST.ssaa);
  const sz = renderer.getSize(new THREE.Vector2());
  c.addPass(new THREE.UnrealBloomPass(sz, 0.3, 0.4, 1.02));
  const hs = new THREE.ShaderPass(THREE.HueSaturationShader); hs.uniforms.saturation.value = 0.12; c.addPass(hs);
  const bc = new THREE.ShaderPass(THREE.BrightnessContrastShader); bc.uniforms.contrast.value = 0.07; bc.uniforms.brightness.value = 0.02; c.addPass(bc);
  const vg = new THREE.ShaderPass(THREE.VignetteShader); vg.uniforms.offset.value = 0.95; vg.uniforms.darkness.value = 1.05; c.addPass(vg);
  c.addPass(new THREE.ShaderPass(THREE.GammaCorrectionShader));
  POST.comp = c;
}
function renderView(cam){
  if (PIX.on){ renderPix(cam); return; }
  if (!postOn()){ renderer.render(scene, cam); drawTitleOver(); return; }
  if (!POST.comp) postBuild();
  const sz = renderer.getSize(new THREE.Vector2());
  if (!sz.equals(POST.size)){ POST.size.copy(sz); POST.comp.setPixelRatio(renderer.getPixelRatio()); POST.comp.setSize(sz.x, sz.y); }
  POST.ssaa.camera = cam; POST.ssaa.sampleLevel = offRec ? 2 : 0; POST.comp.render(); drawTitleOver();
}
function renderMain(pip){
  sunFollow();
  if (recording) camera.layers.disable(CAM_LAYER); else camera.layers.enable(CAM_LAYER);
  if (tcon) tcon.visible = !!tcon.object && !recording && !opMode;
  if (MOD.tc) MOD.tc.visible = !!MOD.tc.object && !recording && !opMode;
  msUpdate();
  camGizmos.children.forEach((g, gi) => { const k = cams[gi];
    if (k && k.mode && k.mode !== "fixed" && k.who && !(tcon && tcon.dragging && tcon.object === g)){ const cp = camGoal(k); g.position.copy(cp.pos); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(cp.pos, cp.tgt, UPV)); }
    g.visible = camera.position.distanceTo(g.position) > 0.6; });
  let off = null;
  if (shake > 0){ const a = shake * 0.35; off = V3((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a); camera.position.add(off); }
  renderView(camera);
  if (off) camera.position.sub(off);
  if (pip){ drawPip(); drawDirPip(); }
}
function drawLabels(){
  const fw = frame.clientWidth, fh = frame.clientHeight;
  for (const c of chars){ if (!c.onStage){ c.label.style.display = "none"; continue; } } const pvl = activePov(); for (const c of cast) if (pvl && pvl.mode === "1" && pvl.c === c) c.label.style.display = "none"; else { const R = activeSkin(c), hb = R && (R.bones.HeadTop_End || R.bones.Head);
    if (hb && R.model.visible){ hb.getWorldPosition(_lv); placeLabel(c.label, _lv.x, _lv.y + (R.labelOff || 0.2), _lv.z, fw, fh); }
    else placeLabel(c.label, c.pos.x, c.pos.y + (c.lying || c.flying || c.carriedBy ? 0.6 : c.height + 0.15), c.pos.z, fw, fh); }
  for (const t of things){ if (t.state === "broken" || t.state === "held"){ t.label.style.display = "none"; continue; } placeLabel(t.label, t.pos.x, t.pos.y + (t.state === "toppled" ? 0.6 : t.h + 0.12), t.pos.z, fw, fh); }
}
/* keep the preview smooth on slower computers: lower the drawing resolution when frames drop, raise it again when there is room */
const PR_MAX = Math.min(window.devicePixelRatio || 1, 2); let prNow = PR_MAX, fpsEma = 60, prT = 0;
function basePR(){ return prNow; }
function adaptRes(raw){
  fpsEma = fpsEma * 0.95 + (1 / Math.max(raw, 1e-3)) * 0.05; prT += raw;
  if (recording || offRec || prT < 2) return; prT = 0;
  let ch = false;
  if (fpsEma < 42 && prNow > 0.75){ prNow = Math.max(0.75, +(prNow - 0.25).toFixed(2)); ch = true; if (prNow <= 1 && SHADOW_N > 1024){ SHADOW_N = 1024; sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; } } }
  else if (fpsEma > 57 && prNow < PR_MAX){ prNow = Math.min(PR_MAX, +(prNow + 0.25).toFixed(2)); ch = true; }
  if (ch){ renderer.setPixelRatio(prNow); layout(); }
}
function loop(ts){
  const raw = Math.max(0, (ts - last) / 1000), dt = Math.min(0.05, raw); last = ts; adaptRes(raw);
  if (!offRec){
    if (liveMC){ // live multi-camera take: every video frame is exactly 1/30 s of world time, so the video is always smooth;
      // on a slow computer the world just runs a bit slower while recording, instead of frames being dropped
      const L = liveMC; L.acc = Math.min(L.iv, (L.acc || 0) + raw);
      if (L.acc >= L.iv - 2e-3 && !L.views.some(v => v.enc.encodeQueueSize > 4)){ L.acc = Math.max(0, L.acc - L.iv); simStep(L.iv / 2); simStep(L.iv / 2); liveMultiFrame(raw); } }
    else { simStep(dt); renderMain(true); }
    drawLabels(); }
  requestAnimationFrame(loop);
}
loadClips(); layout(); checkScript();
setupMutant();
{ const pm = $("postMode"); try { const v = localStorage.getItem("chizma_post"); if (v) pm.value = v; } catch (e){} POST.mode = pm.value; pm.onchange = () => { POST.mode = pm.value; try { localStorage.setItem("chizma_post", pm.value); } catch (e){} }; }
CAM_READY = true; renderCams();
requestAnimationFrame(loop);
})();
