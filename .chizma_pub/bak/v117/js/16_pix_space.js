/* ================= «Piksel» look: the frame is drawn small, then shown as crisp squares with a soft glow, gentle dithering
   and a little per-cell texture, like pixel-art wallpapers; works live and in recorded videos ================= */
const PIX = { on: false, rows: 200, rt: null, scene: null, cam: null, mat: null, glow: 1 };
function pixInit(){
  if (PIX.mat) return;
  PIX.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
    uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(1, 1) }, glow: { value: 1 }, levels: { value: 28 }, title: { value: null }, hasTitle: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `uniform sampler2D tDiffuse, title; uniform vec2 res; uniform float glow, levels, hasTitle; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float bayer(vec2 p){ vec2 q = mod(p, 4.0); int i = int(q.x) + int(q.y) * 4;
        float m = 0.0; if (i == 0) m = 0.0; else if (i == 1) m = 8.0; else if (i == 2) m = 2.0; else if (i == 3) m = 10.0; else if (i == 4) m = 12.0; else if (i == 5) m = 4.0; else if (i == 6) m = 14.0; else if (i == 7) m = 6.0;
        else if (i == 8) m = 3.0; else if (i == 9) m = 11.0; else if (i == 10) m = 1.0; else if (i == 11) m = 9.0; else if (i == 12) m = 15.0; else if (i == 13) m = 7.0; else if (i == 14) m = 13.0; else m = 5.0; return m / 16.0 - 0.47; }
      vec3 toSRGB(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      void main(){
        vec2 cell = floor(vUv * res), uv = (cell + 0.5) / res;
        vec3 c = texture2D(tDiffuse, uv).rgb, g = vec3(0.0); float tw = 0.0; if (!(c.x == c.x) || !(c.y == c.y) || !(c.z == c.z)) c = vec3(0.0); c = min(c, vec3(32.0));
        for (int y = -3; y <= 3; y++) for (int x = -3; x <= 3; x++){ vec2 o = vec2(float(x), float(y)); float w = exp(-dot(o, o) * 0.18);
          vec3 s = texture2D(tDiffuse, uv + o / res).rgb; if (!(s.x == s.x) || !(s.y == s.y) || !(s.z == s.z)) s = vec3(0.0); s = min(s, vec3(32.0)); g += max(s - 0.75, 0.0) * w; tw += w; }
        c += g / tw * 1.7 * glow;
        c *= 0.95 + hash(cell) * 0.1;                                      // each square a touch lighter or darker
        vec3 s = toSRGB(c);
        s = floor(s * levels + 0.5 + bayer(cell) * 0.9) / levels;           // few tones per channel, dithered
        vec2 f = fract(vUv * res); float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)); s *= 0.965 + 0.035 * smoothstep(0.0, 0.12, edge);
        if (hasTitle > 0.5){ vec4 t = texture2D(title, vUv); s = mix(s, t.rgb, t.a); }
        gl_FragColor = vec4(clamp(s, 0.0, 1.0), 1.0); }` });
  PIX.scene = new THREE.Scene(); PIX.cam = new THREE.Camera();
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), PIX.mat); q.frustumCulled = false; PIX.scene.add(q);
}
function renderPix(cam){
  pixInit();
  const db = renderer.getDrawingBufferSize(new THREE.Vector2()), rows = Math.max(60, Math.min(600, PIX.rows)), lh = rows, lw = Math.max(16, Math.round(rows * db.x / db.y));
  if (!PIX.rt || PIX.rt.width !== lw || PIX.rt.height !== lh){ if (PIX.rt) PIX.rt.dispose();
    PIX.rt = new THREE.WebGLRenderTarget(lw, lh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType, depthBuffer: true }); }
  const ac = cam.aspect; renderer.setRenderTarget(PIX.rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
  const u = PIX.mat.uniforms; u.tDiffuse.value = PIX.rt.texture; u.res.value.set(lw, lh); u.glow.value = PIX.glow;
  const tt = titleTex(db.x, db.y, lw, lh); u.title.value = tt; u.hasTitle.value = tt ? 1 : 0;
  renderer.render(PIX.scene, PIX.cam);
}
/* on-screen title + text that also goes into the video (pixel letters for the title, clean letters for the text) */
const TITLE = { text: "", sub: "", pos: "left", cv: null, tex: null, key: "" };
function titleTex(W, H, lw, lh){
  if (!TITLE.text.trim() && !TITLE.sub.trim()) return null;
  const key = [W, H, lw, lh, TITLE.text, TITLE.sub, TITLE.pos].join("|"); if (TITLE.key === key) return TITLE.tex;
  TITLE.key = key; const cv = TITLE.cv || (TITLE.cv = document.createElement("canvas")); cv.width = W; cv.height = H; const g = cv.getContext("2d"); g.clearRect(0, 0, W, H);
  const lines = TITLE.text.toUpperCase().split("\n").filter(s => s.trim()), x0 = TITLE.pos === "center" ? W / 2 : W * 0.1, align = TITLE.pos === "center" ? "center" : "left";
  // the title is drawn on a tiny canvas, hardened, then scaled up: real pixel letters
  const cell = Math.max(2, Math.round(H / Math.max(120, lh))), small = document.createElement("canvas"); small.width = Math.ceil(W / cell); small.height = Math.ceil(H / cell);
  const sg = small.getContext("2d"), fs = Math.max(13, Math.round(small.height * (W < H ? 0.075 : 0.1))), y0 = TITLE.pos === "bottom" ? small.height * 0.62 : small.height * 0.25;
  sg.fillStyle = "#fff"; sg.font = `900 ${fs}px "Courier New", monospace`; sg.textAlign = align; sg.textBaseline = "top";
  lines.forEach((s, i) => sg.fillText(s, x0 / cell, y0 + i * fs * 1.05));
  const id = sg.getImageData(0, 0, small.width, small.height), d = id.data; for (let i = 3; i < d.length; i += 4) d[i] = d[i] > 110 ? 255 : 0; sg.putImageData(id, 0, 0);
  g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, small.width * cell, small.height * cell);
  const sub = TITLE.sub.split("\n"), sfs = Math.max(12, Math.round(H * (W < H ? 0.016 : 0.026))), sy = (y0 + lines.length * fs * 1.05) * cell + sfs * 1.2;
  g.fillStyle = "rgba(255,255,255,0.92)"; g.font = `500 ${sfs}px "Montserrat", "Segoe UI", sans-serif`; g.textAlign = align; g.textBaseline = "top";
  const maxW = TITLE.pos === "center" ? W * 0.8 : W * 0.55; let yy = sy;
  for (const para of sub){ if (!para.trim()){ yy += sfs * 0.8; continue; } let line = ""; for (const w of para.split(" ")){ const t = line ? line + " " + w : w; if (g.measureText(t).width > maxW && line){ g.fillText(line, x0, yy); yy += sfs * 1.25; line = w; } else line = t; } if (line){ g.fillText(line, x0, yy); yy += sfs * 1.25; } }
  if (!TITLE.tex){ TITLE.tex = new THREE.CanvasTexture(cv); TITLE.tex.minFilter = THREE.LinearFilter; TITLE.tex.magFilter = THREE.NearestFilter; TITLE.tex.generateMipmaps = false; }
  TITLE.tex.image = cv; TITLE.tex.needsUpdate = true; return TITLE.tex;
}
// without the pixel look the title is laid over the frame by a plain textured quad
let TQ = null;
function drawTitleOver(){
  const db = renderer.getDrawingBufferSize(new THREE.Vector2()), tt = titleTex(db.x, db.y, 0, Math.round(db.y / 5)); if (!tt) return;
  if (!TQ){ TQ = { scene: new THREE.Scene(), cam: new THREE.Camera(), mat: new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }) };
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), TQ.mat); q.frustumCulled = false; TQ.scene.add(q); }
  TQ.mat.map = tt; TQ.mat.needsUpdate = true; const a = renderer.autoClear; renderer.autoClear = false; renderer.render(TQ.scene, TQ.cam); renderer.autoClear = a;
}

/* ================= 🌌 Kosmik dala: a dark meadow under the stars, a huge planet rising at the edge of the sky ================= */
const COS = { on: false, group: null, t: 0, save: null };
function cosNoise(x, y, s){ return mcFbm(x, y, s); }
function cosPlanetTex(){
  const W = 1024, H = 512, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d"), id = g.createImageData(W, H), d = id.data;
  for (let y = 0; y < H; y++){ const lat = (y / H - 0.5) * Math.PI; for (let x = 0; x < W; x++){ const lon = x / W * Math.PI * 2;
      const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
      const n = mcFbm(px * 2.2 + 5, pz * 2.2 + py * 1.7, 61) * 0.7 + mcFbm(px * 6 + py * 3, pz * 6 - py * 2, 62) * 0.3, ice = Math.abs(py) > 0.86;
      let r, gg, b;
      if (ice){ r = 235; gg = 242; b = 250; }
      else if (n > 0.53){ const h = (n - 0.53) * 4; r = 70 + h * 90; gg = 110 + h * 50; b = 60 + h * 30; if (Math.abs(py) < 0.3 && h > 0.25){ r = 170 + h * 40; gg = 150 + h * 20; b = 100; } }
      else { const dpt = (0.53 - n) * 3; r = 20 - dpt * 10; gg = 70 - dpt * 25; b = 150 - dpt * 30; }
      const i = (y * W + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255; } }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
function cosCloudTex(){
  const W = 1024, H = 512, cv = document.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d"), id = g.createImageData(W, H), d = id.data;
  for (let y = 0; y < H; y++){ const lat = (y / H - 0.5) * Math.PI; for (let x = 0; x < W; x++){ const lon = x / W * Math.PI * 2;
      const px = Math.cos(lat) * Math.cos(lon), py = Math.sin(lat), pz = Math.cos(lat) * Math.sin(lon);
      const n = mcFbm(px * 3 + 11, pz * 3 + py * 5, 71) * 0.6 + mcFbm(px * 9, pz * 9 + py * 4, 72) * 0.4, a = Math.max(0, Math.min(1, (n - 0.5) * 3.2));
      const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a * 235; } }
  g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return t;
}
function cosPlanet(){
  const G = new THREE.Group(), R = 430, L = new THREE.Vector3(-0.85, 0.25, 0.45).normalize();
  const shade = (map, alpha) => new THREE.ShaderMaterial({ transparent: !!alpha, depthWrite: !alpha, fog: false,
    uniforms: { map: { value: map }, L: { value: L }, t: { value: 0 } },
    vertexShader: "varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `uniform sampler2D map; uniform vec3 L; varying vec2 vUv; varying vec3 vN, vV;
      void main(){ vec4 c = texture2D(map, vUv); c.rgb = pow(c.rgb, vec3(2.2)); float d = max(dot(vN, L), 0.0), lit = 0.08 + 0.95 * pow(d, 0.8);
        float rim = pow(1.0 - max(dot(vN, vV), 0.0), 3.0); vec3 col = c.rgb * lit + vec3(0.25, 0.55, 1.0) * rim * 0.55 * (0.3 + d);
        gl_FragColor = vec4(pow(col, vec3(1.0 / 2.2)), ${alpha ? "c.a * (0.15 + 0.85 * lit)" : "1.0"}); }` });
  const body = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), shade(cosPlanetTex(), false));
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.012, 96, 64), shade(cosCloudTex(), true));
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.09, 96, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { L: { value: L } },
    vertexShader: "varying vec3 vN, vV; void main(){ vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: "uniform vec3 L; varying vec3 vN, vV; void main(){ float f = pow(max(0.0, 1.0 + dot(vN, vV) * 1.0 - 0.0), 0.0); float e = 1.0 - abs(dot(vN, vV)); float g = pow(e, 5.0) * 1.6 + pow(e, 14.0) * 2.0; float sun = 0.35 + 0.65 * max(dot(-vN, L) * 0.5 + 0.5, 0.0); gl_FragColor = vec4(vec3(0.3, 0.62, 1.0) * g * sun * 1.4, 1.0); }" }));
  G.add(body, clouds, atmo); G.userData = { body, clouds }; return G;
}
function cosStars(n, size, seed, r){
  const p = new Float32Array(n * 3), c = new Float32Array(n * 3), R = seeded(seed);
  for (let i = 0; i < n; i++){ const a = R() * Math.PI * 2, y = R() * 1.1 - 0.12, rr = Math.sqrt(Math.max(0, 1 - y * y)); p.set([Math.cos(a) * rr * r, y * r, Math.sin(a) * rr * r], i * 3);
    const t = R(); c.set(t < 0.15 ? [0.7, 0.8, 1] : t < 0.25 ? [1, 0.9, 0.75] : [1, 1, 1], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  const s = new THREE.Points(g, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false })); s.frustumCulled = false; return s;
}
function cosGrassTex(){
  const cv = document.createElement("canvas"); cv.width = 64; cv.height = 64; const g = cv.getContext("2d"), R = seeded(5);
  for (let k = 0; k < 26; k++){ const x = 2 + R() * 60, h = 30 + R() * 34, bend = (R() - 0.5) * 10; g.strokeStyle = ["#5fae36", "#4c972c", "#72c447", "#58a532"][Math.floor(R() * 4)]; g.lineWidth = 1.5 + R() * 1.5;
    g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + bend * 0.4, 64 - h * 0.5, x + bend, 64 - h); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}
function cosGround(){
  const S = 1400, N = 220, geo = new THREE.PlaneGeometry(S, S, N, N); geo.rotateX(-Math.PI / 2);
  const P = geo.attributes.position, col = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++){ const x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z), k = Math.max(0, Math.min(1, (r - 45) / 160));
    const h = (mcFbm(x * 0.006, z * 0.006, 81) - 0.35) * 70 * k + mcFbm(x * 0.03, z * 0.03, 82) * 3 * k; P.setY(i, Math.max(0, h));
    const n = mcFbm(x * 0.05, z * 0.05, 83), c = new THREE.Color().setRGB(0.2 + n * 0.16, 0.48 + n * 0.3, 0.1 + n * 0.1).convertSRGBToLinear(); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })); m.receiveShadow = true; m.name = "Ground_cos"; return m;
}
function cosGrass(){
  // tufts of grass that sway in the wind, thick around the middle of the field
  const R = seeded(9), L = { p: [], u: [], c: [], i: [], w: [] };
  for (let k = 0; k < 20000; k++){ const a = R() * Math.PI * 2, rr = Math.pow(R(), 0.7) * 70, x = Math.cos(a) * rr, z = Math.sin(a) * rr, s = 0.3 + R() * 0.4, rot = R() * Math.PI, tint = 0.95 + R() * 0.35;
    for (const q of [0, Math.PI / 2]){ const ca = Math.cos(rot + q), sa = Math.sin(rot + q), v0 = L.p.length / 3, h = s * 0.5;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]){ const tv = tint * (0.55 + v * 0.45); L.p.push(x + ca * (u - 0.5) * s, v * s * 0.9, z + sa * (u - 0.5) * s); L.u.push(u, v); L.c.push(tv, tv, tv); L.w.push(v); }
      L.i.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(L.p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(L.u, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(L.c, 3)); g.setAttribute("sway", new THREE.Float32BufferAttribute(L.w, 1)); g.setIndex(L.i);
  { const nrm = new Float32Array(L.p.length); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1; g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3)); }
  const mat = new THREE.MeshStandardMaterial({ map: cosGrassTex(), vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 });
  mat.onBeforeCompile = sh => { sh.uniforms.uTime = COS.uTime; sh.vertexShader = "attribute float sway; uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed.x += sin(uTime * 1.6 + position.z * 0.35 + position.x * 0.2) * 0.12 * sway; transformed.z += cos(uTime * 1.3 + position.x * 0.3) * 0.07 * sway;"); };
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
}
async function cosEnter(){
  const tok = KIT.tok; COS.on = true; await new Promise(r => setTimeout(r, 30)); if (tok !== KIT.tok || !COS.on) return;
  COS.uTime = COS.uTime || { value: 0 };
  const G = new THREE.Group(); G.name = "cos_world";
  G.add(cosGround(), cosGrass());
  // glowing little flowers and fireflies
  { const R = seeded(21), L = []; for (let k = 0; k < 420; k++){ const a = R() * Math.PI * 2, r = 4 + Math.pow(R(), 0.8) * 60; L.push([Math.cos(a) * r, 0.25 + R() * 0.3, Math.sin(a) * r, R()]); }
    const p = new Float32Array(L.length * 3), c = new Float32Array(L.length * 3); L.forEach((f, i) => { p.set(f.slice(0, 3), i * 3); c.set(f[3] < 0.4 ? [0.55, 0.75, 1] : f[3] < 0.7 ? [1, 0.95, 0.7] : [0.85, 0.6, 1], i * 3); });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    const fl = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, map: glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); G.add(fl);
    const S = []; for (let k = 0; k < 260; k++){ const a = R() * Math.PI * 2, r = 3 + R() * 45; S.push([Math.cos(a) * r, 0.5 + R() * 2.5, Math.sin(a) * r, 0.3 + R() * 0.7, R() * 6.3]); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(S.length * 3), 3));
    COS.ff = new THREE.Points(fg, new THREE.PointsMaterial({ size: 0.4, map: glowTex(), color: 0xd8ff9a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); COS.ff.userData.seed = S; COS.ff.frustumCulled = false; G.add(COS.ff); }
  // lone trees on the hills
  { const R = seeded(31), trunk = new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 1 }), crown = new THREE.MeshStandardMaterial({ color: 0x14301a, roughness: 1 });
    for (let k = 0; k < 26; k++){ const a = R() * Math.PI * 2, r = 70 + R() * 160, x = Math.cos(a) * r, z = Math.sin(a) * r, s = 1.5 + R() * 2.5, t = new THREE.Group();
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.25 * s, 0.35 * s, 3 * s, 6), trunk); tr.position.y = 1.5 * s; t.add(tr);
      for (let j = 0; j < 3; j++){ const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6 * s * (1 - j * 0.2), 0), crown); c.position.set((R() - 0.5) * s, 3.2 * s + j * 1.1 * s, (R() - 0.5) * s); t.add(c); }
      const h = Math.max(0, (mcFbm(x * 0.006, z * 0.006, 81) - 0.35) * 70 * Math.max(0, Math.min(1, (r - 45) / 160))); t.position.set(x, h - 0.3, z); t.traverse(o => { if (o.isMesh) o.castShadow = true; }); G.add(t); } }
  // the sky: two layers of stars, a faint milky way, the planet, a rare shooting star
  COS.stars1 = cosStars(2600, 1.6, 41, 1000); COS.stars2 = cosStars(500, 2.8, 42, 1000); G.add(COS.stars1, COS.stars2);
  { const cv = document.createElement("canvas"); cv.width = 512; cv.height = 128; const g = cv.getContext("2d"), R = seeded(51);
    for (let k = 0; k < 2500; k++){ const x = R() * 512, y = 64 + (R() + R() + R() - 1.5) * 40, a = R() * 0.25; g.fillStyle = `rgba(${150 + R() * 60},${160 + R() * 60},255,${a})`; g.fillRect(x, y, 2, 2); }
    const mw = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.55, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, rotation: 0.6 }));
    mw.scale.set(1800, 450, 1); mw.position.set(-300, 420, -700); G.add(mw); }
  COS.planet = cosPlanet(); COS.planet.position.set(560, 190, -760); COS.planet.rotation.z = 0.4; G.add(COS.planet);
  COS.shoot = new THREE.Mesh(new THREE.PlaneGeometry(40, 0.6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })); COS.shoot.userData.t = 5; G.add(COS.shoot);
  // a soft pool of light on the middle of the field (the person stands in it), cold light from the planet
  COS.spot = new THREE.SpotLight(0xe8ffd8, 3.4, 70, 0.5, 0.95, 1.2); COS.spot.position.set(-6, 30, 6); COS.spot.target.position.set(0, 0, 0); G.add(COS.spot, COS.spot.target);
  KIT.group.add(G); COS.group = G;
  COS.save = COS.save || { hs: hemi.color.getHex(), hg: hemi.groundColor.getHex(), sh: { l: sun.shadow.camera.left, r: sun.shadow.camera.right, t: sun.shadow.camera.top, b: sun.shadow.camera.bottom, f: sun.shadow.camera.far }, maxD: controls.maxDistance, pix: PIX.on };
  hemi.color.set("#5a6fa0").convertSRGBToLinear(); hemi.groundColor.set("#1d3a14").convertSRGBToLinear();
  SUN_OFF.set(30, 22, -40); Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, far: 120 }); sun.shadow.camera.updateProjectionMatrix();
  setWeather("cosmos"); setLimit(60); controls.maxDistance = 120;
  setPix(true);
  camera.position.set(0, 2.2, 20); controls.target.set(0, 3.2, 0); camera.lookAt(controls.target); controls.update && controls.update();
  return true;
}
function cosTick(dt){
  if (!COS.on || !COS.group) return; COS.t += dt; COS.uTime.value = COS.t;
  if (COS.planet){ COS.planet.userData.body.rotation.y += dt * 0.004; COS.planet.userData.clouds.rotation.y += dt * 0.007; }
  for (const [s, sp] of [[COS.stars1, 1.3], [COS.stars2, 2.1]]) if (s){ s.position.copy(camera.position); s.material.opacity = 0.75 + Math.sin(COS.t * sp) * 0.18; }
  if (COS.ff){ const P = COS.ff.geometry.attributes.position, S = COS.ff.userData.seed; for (let i = 0; i < S.length; i++){ const s = S[i]; P.setXYZ(i, s[0] + Math.sin(COS.t * s[3] + s[4]) * 1.4, s[1] + Math.sin(COS.t * s[3] * 1.3 + s[4]) * 0.5, s[2] + Math.cos(COS.t * s[3] * 0.8 + s[4]) * 1.4); } P.needsUpdate = true; COS.ff.material.opacity = 0.7 + Math.sin(COS.t * 2.3) * 0.25; }
  const sh = COS.shoot; if (sh){ sh.userData.t -= dt; if (sh.userData.t < 0){ sh.userData.t = 6 + Math.random() * 9; sh.userData.life = 1.1; const a = Math.random() * Math.PI * 2;
      sh.userData.p = V3(camera.position.x + Math.cos(a) * 500, 260 + Math.random() * 200, camera.position.z - 300 - Math.random() * 300); sh.userData.v = V3(-260 - Math.random() * 200, -120, 40); }
    if (sh.userData.life > 0){ sh.userData.life -= dt; sh.userData.p.addScaledVector(sh.userData.v, dt); sh.position.copy(sh.userData.p); sh.lookAt(camera.position); sh.rotation.z = Math.atan2(sh.userData.v.y, sh.userData.v.x) * 0.0 - 0.45; sh.material.opacity = Math.sin(Math.max(0, sh.userData.life) / 1.1 * Math.PI) * 0.9; } else sh.material.opacity = 0; }
}
function cosLeave(){
  if (!COS.on) return; COS.on = false; COS.group = null;
  if (COS.save){ hemi.color.setHex(COS.save.hs); hemi.groundColor.setHex(COS.save.hg); Object.assign(sun.shadow.camera, { left: COS.save.sh.l, right: COS.save.sh.r, top: COS.save.sh.t, bottom: COS.save.sh.b, far: COS.save.sh.f }); sun.shadow.camera.updateProjectionMatrix(); controls.maxDistance = COS.save.maxD; setPix(COS.save.pix); COS.save = null; }
  SUN_OFF.set(5, 10, 7); setWeather(baseWeather && WX[baseWeather] && !/^(mc_|cosmos)/.test(baseWeather) ? baseWeather : "clear");
  camera.position.set(0, 2.6, 11); controls.target.set(0, 0.9, 0); camera.lookAt(controls.target); controls.update && controls.update();
}
WX.cosmos = { bg: 0x010204, fogN: 45, fogF: 360, hemi: 0.6, sun: 0.85, sunCol: new THREE.Color("#a9c8ff").convertSRGBToLinear().getHex(), clouds: 0, sunDisc: 0 };

