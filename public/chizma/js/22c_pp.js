/* ================= ⚡ Tez kino zanjiri (ochiq manba: pmndrs/postprocessing + N8AO) =================
   Jonli yozishda va «Kino — doim» rejimida ishlaydi (avval jonli yozuvda effekt umuman yo'q edi).
     RenderPass → N8AO (burchak soyasi) → Bloom + rang (to'yinganlik/kontrast/uslub) + vinyetka + AgX/ACES → SMAA (silliq qirralar)
   pmndrs effektlarni bitta shader'ga birlashtiradi, shuning uchun jonli ishlatishga yetarlicha yengil.
   Kadrma-kadr (offline) yozish eski to'liq zanjirda qoladi: SSAA 4× + GTAO + fokus (eng yuqori sifat, tezlik muhim emas).
   Kutubxona sayt ochilganda fonda yuklanadi; yuklanmaguncha yoki xato bo'lsa — eski yo'l ishlaydi. */
const PPX = { m: null, comp: null, key: "", ao: null, rp: null, fx: null, aa: null, grade: null, size: new THREE.Vector2(), failed: false,
  cfg: { bloom: 0.45, thr: 1.0, smooth: 0.06, vig: 0.42, smaa: true, grade: true } };
PPX.load = import(new URL("lib/pp.js?v=2", document.baseURI).href).then(m => { PPX.m = m; }).catch(e => { PPX.failed = true; console.warn("pp", e); });
function ppWanted(){ return !!PPX.m && !PPX.failed && POST.mode !== "off" && !offRec && !PIX.on && (!!liveMC || POST.mode === "always"); }
const PP_GRADE_FS = `uniform vec3 lift, gain, gam; uniform float sat, expo;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
  vec3 x = max(inputColor.rgb * expo, 0.0);
  float l0 = dot(x, vec3(0.2126, 0.7152, 0.0722)); x = max(mix(vec3(l0), x, 1.12), 0.0);   // +12% to'yinganlik (eski zanjirdagidek)
  x = max((x - 0.5) * 1.07 + 0.52, 0.0);                                                  // +7% kontrast, +2% yorug'lik
  x = x * gain + lift * (1.0 - min(x, 1.0)); x = pow(max(x, 0.0), gam);                   // rang uslubi
  float l = dot(x, vec3(0.2126, 0.7152, 0.0722)); x = max(mix(vec3(l), x, sat), 0.0);
  outputColor = vec4(x, inputColor.a);
}`;
function ppBuild(cam, key, tone){
  const M = PPX.m; if (PPX.comp) PPX.comp.dispose();
  const sz = renderer.getSize(new THREE.Vector2());
  const ac = renderer.autoClear, comp = new M.EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
  renderer.autoClear = ac;   // pmndrs uni o'chirib qo'yadi — oddiy render buzilmasin
  PPX.rp = new M.RenderPass(scene, cam); comp.addPass(PPX.rp);
  PPX.ao = new M.N8AOPostPass(scene, cam, sz.x, sz.y);
  PPX.ao.setQualityMode(liveMC ? "Low" : "Medium");
  // gammaCorrection: false — keyingi EffectPass o'zi sRGB'ga o'giradi (aks holda ranglar ikki marta oqaradi)
  Object.assign(PPX.ao.configuration, { aoRadius: 0.8, distanceFalloff: 0.8, intensity: 3.0, gammaCorrection: false, halfRes: true, depthAwareUpsampling: true });
  comp.addPass(PPX.ao);
  PPX.grade = new M.Effect("Grade", PP_GRADE_FS, { uniforms: new Map([["lift", new THREE.Uniform(new THREE.Vector3())], ["gain", new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
    ["gam", new THREE.Uniform(new THREE.Vector3(1, 1, 1))], ["sat", new THREE.Uniform(1)], ["expo", new THREE.Uniform(1)]]) });
  const C = PPX.cfg, fx = [];
  if (C.bloom > 0) fx.push(new M.BloomEffect({ intensity: C.bloom, luminanceThreshold: C.thr, luminanceSmoothing: C.smooth, mipmapBlur: true, radius: 0.6 }));
  if (C.grade) fx.push(PPX.grade);
  if (C.vig > 0) fx.push(new M.VignetteEffect({ offset: 0.32, darkness: C.vig }));
  if (tone !== THREE.NoToneMapping) fx.push(new M.ToneMappingEffect({ mode: tone === THREE.ACESFilmicToneMapping ? M.ToneMappingMode.ACES_FILMIC : M.ToneMappingMode.AGX }));
  PPX.dof = null; PPX.ca = null; PPX.noise = null;
  if (QL.dof){ PPX.dof = new M.DepthOfFieldEffect(cam, { worldFocusDistance: 6, worldFocusRange: 2.5, bokehScale: 2 * QL.ap, resolutionScale: liveMC ? 0.5 : 1 });
    comp.addPass(new M.EffectPass(cam, PPX.dof)); }   // fokus o'z o'tishida (boshqa effektlar bilan birlasha olmaydi)
  if (QL.grain > 0){ PPX.noise = new M.NoiseEffect({ premultiply: true }); PPX.noise.blendMode.opacity.value = 0.35 * QL.grain; fx.push(PPX.noise); }
  if (fx.length){ PPX.fx = new M.EffectPass(cam, ...fx); comp.addPass(PPX.fx); }
  if (QL.ca > 0){ PPX.ca = new M.ChromaticAberrationEffect({ offset: new THREE.Vector2(0.0022 * QL.ca, 0.0012 * QL.ca), radialModulation: true, modulationOffset: 0.25 });
    comp.addPass(new M.EffectPass(cam, PPX.ca)); }
  if (C.smaa){ PPX.aa = new M.EffectPass(cam, new M.SMAAEffect({ preset: M.SMAAPreset.HIGH })); comp.addPass(PPX.aa); }
  comp.setSize(sz.x, sz.y, false); PPX.size.copy(sz);
  PPX.comp = comp; PPX.key = key;
}
function ppRender(cam){
  const tone = qlTone(), key = tone + "|" + (liveMC ? "live" : "view") + "|" + (QL.dof ? 1 : 0) + "|" + (QL.grain > 0 ? 1 : 0) + "|" + (QL.ca > 0 ? 1 : 0);
  if (!PPX.comp || PPX.key !== key) ppBuild(cam, key, tone);
  const sz = renderer.getSize(new THREE.Vector2());
  if (!sz.equals(PPX.size)){ PPX.size.copy(sz); PPX.comp.setSize(sz.x, sz.y, false); }
  PPX.comp.setMainCamera(cam); PPX.ao.camera = cam;
  PPX.ao.enabled = QL.ao; PPX.ao.configuration.intensity = 3.0 * QL.aoI;
  const G = GRADES[QL.grade] || GRADES.none, U = PPX.grade.uniforms;
  U.get("lift").value.fromArray(G.lift); U.get("gain").value.fromArray(G.gain); U.get("gam").value.fromArray(G.gam); U.get("sat").value = G.sat;
  if (PPX.dof){ const f = qlFocus(cam), c = PPX.dof.cocMaterial; c.worldFocusDistance += (f - c.worldFocusDistance) * (offRec ? 1 : 0.25); PPX.dof.bokehScale = 2 * QL.ap; c.worldFocusRange = Math.max(1.2, f * 0.35); }
  if (PPX.noise) PPX.noise.blendMode.opacity.value = 0.35 * QL.grain;
  if (PPX.ca) PPX.ca.offset.set(0.0022 * QL.ca, 0.0012 * QL.ca);
  U.get("expo").value = tone === THREE.NoToneMapping ? 1 : QL.exp * (tone === THREE.AgXToneMapping ? 1.25 : 1);
  const tm = renderer.toneMapping, ac = renderer.autoClear; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false;
  try { PPX.comp.render(); } finally { renderer.toneMapping = tm; renderer.autoClear = ac; }
  drawTitleOver();
}
{ const base = renderView;
  renderView = function(cam){
    if (!ppWanted()) return base(cam);
    try { ppRender(cam); }
    catch (e){ console.warn("pp render", e); PPX.failed = true; if (PPX.comp){ try { PPX.comp.dispose(); } catch (er){} PPX.comp = null; } base(cam); }
  }; }
