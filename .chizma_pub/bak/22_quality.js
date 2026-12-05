/* ================= 🎞 Kino sifati: AO, rang boshqaruvi, fokus (DOF), rang uslublari =================
   «Kino» render zanjiri (POST) yangilanadi:
     SSAA → GTAO (burchak qorong'iligi) → Bokeh (fokus) → Bloom → to'yinganlik/kontrast → rang uslubi → vinyetka → OutputPass (AgX/ACES + sRGB)
   Sozlamalar «Render sifati» qatori ostida; localStorage chizma_quality_v1 (bulutga ham saqlanadi).
   Tonemapping faqat kino zanjirida qo'llanadi — oddiy ekran ko'rinishi o'zgarmaydi. */
const QL = { ao: true, aoI: 1.0, tone: "auto", exp: 1.0, dof: false, ap: 1.0, grade: "none" };
try { Object.assign(QL, JSON.parse(localStorage.getItem("chizma_quality_v1") || "{}")); } catch (e){}
function qlSave(){ try { localStorage.setItem("chizma_quality_v1", JSON.stringify(QL)); } catch (e){} }

// rang uslublari: chiziqli fazoda lift/gamma/gain + rang tusi + to'yinganlik
const GRADES = {
  none:   { n: "Oddiy", lift: [0, 0, 0], gain: [1, 1, 1], gam: [1, 1, 1], sat: 1 },
  horror: { n: "👻 Horror (sovuq, xira)", lift: [0.0, 0.012, 0.02], gain: [0.86, 0.98, 1.02], gam: [1.08, 1.0, 0.95], sat: 0.62 },
  oltin:  { n: "🌅 Oltin soat (iliq)", lift: [0.015, 0.006, 0.0], gain: [1.1, 1.0, 0.84], gam: [0.95, 0.99, 1.06], sat: 1.12 },
  kino:   { n: "🎬 Kino (teal-orange)", lift: [0.0, 0.01, 0.018], gain: [1.08, 1.0, 0.9], gam: [0.97, 1.0, 1.02], sat: 1.06 },
  eski:   { n: "📽 Eski kino (sepiya)", lift: [0.03, 0.02, 0.01], gain: [1.02, 0.92, 0.72], gam: [1.0, 1.02, 1.08], sat: 0.25 },
  tun:    { n: "🌙 Tun (ko'k)", lift: [0.0, 0.005, 0.02], gain: [0.78, 0.88, 1.05], gam: [1.1, 1.05, 0.96], sat: 0.7 },
  multik: { n: "🎨 Multik (yorqin)", lift: [0, 0, 0], gain: [1.03, 1.03, 1.03], gam: [0.97, 0.97, 0.97], sat: 1.35 }
};
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) }, gam: { value: new THREE.Vector3(1, 1, 1) }, sat: { value: 1 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 lift, gain, gam; uniform float sat; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 x = max(c.rgb, 0.0);
      x = x * gain + lift * (1.0 - x); x = pow(max(x, 0.0), gam);
      float l = dot(x, vec3(0.2126, 0.7152, 0.0722)); x = mix(vec3(l), x, sat);
      gl_FragColor = vec4(x, c.a); }`
};
function qlTone(){
  if (QL.tone === "none") return THREE.NoToneMapping;
  if (QL.tone === "aces") return THREE.ACESFilmicToneMapping;
  if (QL.tone === "agx") return THREE.AgXToneMapping;
  // avto: AgX faqat haqiqiy yorug'likli joylarda (Poly Haven, Blender shahri, kubik olam);
  // oq chizma, studiya va multik joylarda ranglar avvalgidek yorqin qoladi
  const P = typeof PLACES !== "undefined" && PLACES[QL.place];
  return P && (P.real || P.world || P.mc) ? THREE.AgXToneMapping : THREE.NoToneMapping;
}
postBuild = function(){
  const c = new THREE.EffectComposer(renderer);
  POST.ssaa = new THREE.SSAARenderPass(scene, camera); POST.ssaa.sampleLevel = 2; POST.ssaa.unbiased = true; c.addPass(POST.ssaa);
  const sz = renderer.getSize(new THREE.Vector2());
  POST.gtao = new THREE.GTAOPass(scene, camera, sz.x, sz.y);
  POST.gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.0, scale: 1.0, samples: 16 });
  POST.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  // AO tuman ichida so'nsin (aks holda tumandagi narsalar «ko'rinib» qoladi)
  { const bm = POST.gtao.blendMaterial;
    bm.uniforms.tDepth = { value: POST.gtao.depthTexture }; bm.uniforms.cNear = { value: 0.1 }; bm.uniforms.cFar = { value: 200 };
    bm.uniforms.fNear = { value: 1e5 }; bm.uniforms.fFar = { value: 2e5 }; bm.uniforms.fDens = { value: 0 };
    bm.fragmentShader = `uniform float intensity; uniform sampler2D tDiffuse, tDepth; uniform float cNear, cFar, fNear, fFar, fDens; varying vec2 vUv;
      void main(){ float ao = texture2D(tDiffuse, vUv).r; float d = texture2D(tDepth, vUv).x;
        float z = (cNear * cFar) / (cFar - d * (cFar - cNear));
        float f = fDens > 0.0 ? 1.0 - exp(-fDens * fDens * z * z) : smoothstep(fNear, fFar, z);
        ao = mix(ao, 1.0, clamp(f, 0.0, 1.0)); if (d >= 1.0) ao = 1.0;
        gl_FragColor = vec4(mix(vec3(1.0), vec3(ao), intensity), 1.0); }`;
    bm.needsUpdate = true; }
  c.addPass(POST.gtao);
  POST.bokeh = new THREE.BokehPass(scene, camera, { focus: 6, aperture: 0.004, maxblur: 0.008 }); c.addPass(POST.bokeh);
  // AO va fokus o'z ichki materiali bilan chuqurlik/normal chizadi — ularga ham shamol egilishini qo'shamiz,
  // aks holda tebranayotgan daraxtning soyasi/xiraligi joyida qotib qolardi (kadrma-kadr videoda «glitch»)
  if (typeof windPatch === "function"){ try { windPatch(POST.gtao.normalMaterial, true); windPatch(POST.bokeh.materialDepth, true); } catch (e){} }
  c.addPass(new THREE.UnrealBloomPass(sz, 0.3, 0.4, 1.02));
  const hs = new THREE.ShaderPass(THREE.HueSaturationShader); hs.uniforms.saturation.value = 0.12; c.addPass(hs);
  const bc = new THREE.ShaderPass(THREE.BrightnessContrastShader); bc.uniforms.contrast.value = 0.07; bc.uniforms.brightness.value = 0.02; c.addPass(bc);
  POST.grade = new THREE.ShaderPass(GradeShader); c.addPass(POST.grade);
  const vg = new THREE.ShaderPass(THREE.VignetteShader); vg.uniforms.offset.value = 0.95; vg.uniforms.darkness.value = 1.05; c.addPass(vg);
  POST.out = new THREE.OutputPass(); c.addPass(POST.out);
  POST.comp = c;
};
QL.place = "bosh";
{ const base = setPlace; setPlace = function(id){ const r = base.apply(this, arguments); if (typeof PLACES !== "undefined" && PLACES[id]) QL.place = id; return r; }; }
// fokus: kadr markaziga eng yaqin turgan personaj (yoki mashina/monster) masofasi
const _qv = new THREE.Vector3(), _qd = new THREE.Vector3();
function qlFocus(cam){
  cam.getWorldDirection(_qd); let best = null, bs = 1e9;
  const list = (typeof cast !== "undefined" ? cast.filter(c => c.onStage !== false).map(c => c.pos) : []);
  for (const p of list){ _qv.copy(p).add(new THREE.Vector3(0, 1.1, 0)).sub(cam.position); const d = _qv.length(); if (d < 0.3) continue;
    const ang = 1 - _qv.dot(_qd) / d; if (ang > 0.25) continue; const s = ang * 8 + d * 0.02; if (s < bs){ bs = s; best = d; } }
  return best || (typeof controls !== "undefined" ? cam.position.distanceTo(controls.target) : 6);
}
renderView = function(cam){
  if (PIX.on){ renderPix(cam); return; }
  if (!postOn()){ renderer.render(scene, cam); drawTitleOver(); return; }
  if (!POST.comp || !POST.gtao) postBuild();
  const sz = renderer.getSize(new THREE.Vector2());
  if (!sz.equals(POST.size)){ POST.size.copy(sz); POST.comp.setPixelRatio(renderer.getPixelRatio()); POST.comp.setSize(sz.x, sz.y); }
  POST.ssaa.camera = cam; POST.ssaa.sampleLevel = offRec ? 2 : 0;
  POST.gtao.enabled = QL.ao; POST.gtao.camera = cam; POST.gtao.blendIntensity = QL.aoI;
  if (QL.ao && POST.gtao.gtaoMaterial){ POST.gtao.gtaoMaterial.uniforms.cameraNear.value = cam.near; POST.gtao.gtaoMaterial.uniforms.cameraFar.value = cam.far;
    POST.gtao.gtaoMaterial.uniforms.cameraProjectionMatrix.value.copy(cam.projectionMatrix); POST.gtao.gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse);
    const bu = POST.gtao.blendMaterial.uniforms, fg = scene.fog; bu.cNear.value = cam.near; bu.cFar.value = cam.far;
    if (fg && fg.isFogExp2){ bu.fDens.value = fg.density; } else if (fg){ bu.fDens.value = 0; bu.fNear.value = fg.near; bu.fFar.value = fg.far; } else { bu.fDens.value = 0; bu.fNear.value = 1e5; bu.fFar.value = 2e5; }
    if (POST.gtao.pdMaterial){ POST.gtao.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse); } }
  POST.bokeh.enabled = QL.dof;
  if (QL.dof){ POST.bokeh.camera = cam; const f = qlFocus(cam); const U = POST.bokeh.uniforms;
    U.focus.value += (f - U.focus.value) * (offRec ? 1 : 0.25); U.aperture.value = 0.0025 * QL.ap; U.maxblur.value = 0.006 * QL.ap; U.aspect.value = cam.aspect; }
  const G = GRADES[QL.grade] || GRADES.none; POST.grade.enabled = QL.grade !== "none";
  POST.grade.uniforms.lift.value.fromArray(G.lift); POST.grade.uniforms.gain.value.fromArray(G.gain); POST.grade.uniforms.gam.value.fromArray(G.gam); POST.grade.uniforms.sat.value = G.sat;
  const tm = renderer.toneMapping, te = renderer.toneMappingExposure;
  renderer.toneMapping = qlTone(); renderer.toneMappingExposure = QL.exp * (renderer.toneMapping === THREE.AgXToneMapping ? 1.25 : 1);
  POST.comp.render();
  renderer.toneMapping = tm; renderer.toneMappingExposure = te;
  drawTitleOver();
};
// GTAO kamera o'zgarsa ichki matritsalarni yangilaydi — camera almashganda yangi kameradan o'qisin
{ const proto = THREE.GTAOPass.prototype, base = proto.render;
  proto.render = function(r, w, rb, dt, m){ if (this.camera && this.gtaoMaterial){ const u = this.gtaoMaterial.uniforms; if (u.cameraWorldMatrix) u.cameraWorldMatrix.value.copy(this.camera.matrixWorld); } return base.call(this, r, w, rb, dt, m); }; }

// ---- boshqaruv paneli ----
{ const pm = $("postMode"), row = pm && pm.closest(".row");
  if (row){
    const box = document.createElement("div"); box.className = "row"; box.id = "qlRow"; box.style.cssText = "flex-wrap:wrap;gap:8px";
    const go = Object.entries(GRADES).map(([k, g]) => `<option value="${k}">${g.n}</option>`).join("");
    box.innerHTML = `<label title="Narsalar orasi, burchak va devor tagidagi tabiiy soya — narsalar yerga o'tirgandek ko'rinadi"><input type="checkbox" id="qlAo"> 🌑 Burchak soyasi (AO)</label>
      <label>Rang <select id="qlTone" aria-label="Rang boshqaruvi (tonemapping)">
        <option value="auto">Avto (oq chizmada o'chiq, boshqa joyda AgX)</option><option value="agx">AgX — tabiiy, kinodagidek</option><option value="aces">ACES — kontrastli</option><option value="none">Klassik (avvalgi)</option></select></label>
      <label>Yorug'lik <input type="range" id="qlExp" min="0.5" max="2" step="0.05" style="width:90px" aria-label="Ekspozitsiya"></label>
      <label title="Fokusdagi personaj aniq, orqa va old fon xira"><input type="checkbox" id="qlDof"> 🎯 Fokus (orqa fon xira)</label>
      <label>Xiralik <input type="range" id="qlAp" min="0.3" max="3" step="0.1" style="width:80px" aria-label="Fokus xiraligi"></label>
      <label>Uslub <select id="qlGrade" aria-label="Rang uslubi">${go}</select></label>
      <small style="opacity:.7;flex-basis:100%">Bular «Kino» render yoqilganda ishlaydi: kadrma-kadr videoda, ⏺ jonli yozishda va «Kino — doim» rejimida.</small>`;
    row.after(box);
    const set = () => { $("qlAo").checked = QL.ao; $("qlTone").value = QL.tone; $("qlExp").value = QL.exp; $("qlDof").checked = QL.dof; $("qlAp").value = QL.ap; $("qlGrade").value = QL.grade; };
    set();
    const on = (id, ev, fn) => $(id).addEventListener(ev, () => { fn($(id)); qlSave(); });
    on("qlAo", "change", e => QL.ao = e.checked); on("qlTone", "change", e => QL.tone = e.value); on("qlExp", "input", e => QL.exp = +e.value);
    on("qlDof", "change", e => QL.dof = e.checked); on("qlAp", "input", e => QL.ap = +e.value); on("qlGrade", "change", e => QL.grade = e.value);
  }
}
// ssenariyda (butun video uchun): «uslub horror», «uslub oltin», «fokus yoqilsin» / «fokus o'chsin»
{ const base = parseLine; parseLine = function(l, no, ctx){
    const s = String(l || "").trim().toLowerCase();
    let m = s.match(/^(?:rang\s+)?uslub[:\s]+(\S+)/);
    if (m){ const k = Object.keys(GRADES).find(g => g === m[1] || GRADES[g].n.toLowerCase().includes(m[1]));
      if (!k) return { steps: [], errors: [no + "-qator: «" + m[1] + "» degan uslub yo'q (bor: " + Object.keys(GRADES).join(", ") + ")"] };
      QL.grade = k; if ($("qlGrade")) $("qlGrade").value = k; return { steps: [], errors: [] }; }
    m = s.match(/^fokus\s+(yoqilsin|o['‘’`]?chsin)/);
    if (m){ QL.dof = m[1] === "yoqilsin"; if ($("qlDof")) $("qlDof").checked = QL.dof; return { steps: [], errors: [] }; }
    return base.apply(this, arguments); }; }
