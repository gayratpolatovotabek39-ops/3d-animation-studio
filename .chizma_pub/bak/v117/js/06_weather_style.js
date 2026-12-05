/* ================= weather ================= */
let baseWeather = "clear", weatherMode = "clear";
const WX_BASE = { bg:0xffffff, fogN:22, fogF:45, hemi:0.5, sun:0.62, sunCol:0xffffff, ground:0xffffff, clouds:0, cloudCol:0xffffff, rain:0, snow:0, wind:0, tornado:0, rainbow:0, sunDisc:0 };
const WX = {
  clear:   {},
  sunny:   { bg:0xfff6de, fogN:26, fogF:60, hemi:0.55, sun:1.0, sunCol:0xfff0cf, ground:0xfffdf5, sunDisc:1 },
  cloudy:  { bg:0xe4e9ee, fogN:18, fogF:44, sun:0.3, sunCol:0xf2f4f6, ground:0xf5f7f9, clouds:12, cloudCol:0xf8f9fb },
  rain:    { bg:0xc2cad3, fogN:9, fogF:34, hemi:0.42, sun:0.18, ground:0xdbe1e8, clouds:12, cloudCol:0xa8b1bb, rain:1, wind:0.25 },
  snow:    { bg:0xedf1f5, fogN:11, fogF:38, hemi:0.62, sun:0.28, ground:0xf7faff, clouds:12, cloudCol:0xe3e8ed, snow:1, wind:0.1 },
  rainbow: { bg:0xeef8ff, fogN:26, fogF:60, hemi:0.56, sun:0.85, sunCol:0xfff3da, clouds:5, rainbow:1, sunDisc:1 },
  windy:   { bg:0xeef2f5, fogN:20, fogF:46, sun:0.5, clouds:9, wind:1 },
  tornado: { bg:0xa6afb9, fogN:9, fogF:36, hemi:0.4, sun:0.2, ground:0xe0e4e8, clouds:12, cloudCol:0x8b95a0, wind:1, tornado:1 },
  fog:     { bg:0xdce0e4, fogN:1.2, fogF:13, sun:0.25, ground:0xf0f2f4 }
};
const WNOW = { bg: new THREE.Color(0xffffff), fogN:22, fogF:45, hemi:0.5, sun:0.62, sunCol: new THREE.Color(0xffffff), ground: new THREE.Color(0xffffff), rain:0, snow:0, wind:0, tornado:0, rainbow:0, sunDisc:0, clouds:0 };
let WT = Object.assign({}, WX_BASE);
const windDir = V3(1, 0, 0.25).normalize();
function setWeather(mode, instant){
  if (!WX[mode]) return; weatherMode = mode; WT = Object.assign({}, WX_BASE, WX[mode]);
  document.querySelectorAll("#wxRow button").forEach(b => b.setAttribute("aria-pressed", b.dataset.wx === mode ? "true" : "false"));
  if (instant){ WNOW.bg.setHex(WT.bg); WNOW.sunCol.setHex(WT.sunCol); WNOW.ground.setHex(WT.ground);
    for (const k of ["fogN","fogF","hemi","sun","rain","snow","wind","tornado","rainbow","sunDisc","clouds"]) WNOW[k] = WT[k]; }
  cloudMat.color.setHex(WT.cloudCol);
}
// rain
const RAIN_N = 2200, rainPos = new Float32Array(RAIN_N * 6), rainSeed = [];
for (let i = 0; i < RAIN_N; i++) rainSeed.push([Math.random() * 28 - 14, Math.random() * 14, Math.random() * 28 - 14]);
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
const rainMat = new THREE.LineBasicMaterial({ color: 0x5f7fa6, transparent: true, opacity: 0.55 });
const rainLines = new THREE.LineSegments(rainGeo, rainMat); rainLines.frustumCulled = false; scene.add(rainLines);
// snow
function dotTexture(fill, stroke){ const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d");
  g.beginPath(); g.arc(32, 32, 24, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.lineWidth = 6; g.strokeStyle = stroke; g.stroke(); return new THREE.CanvasTexture(cv); }
const SNOW_N = 1600, snowPos = new Float32Array(SNOW_N * 3), snowSeed = [];
for (let i = 0; i < SNOW_N; i++) snowSeed.push([Math.random() * 28 - 14, Math.random() * 12, Math.random() * 28 - 14, Math.random() * 6.28]);
const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
const snowPts = new THREE.Points(snowGeo, new THREE.PointsMaterial({ size: 0.13, map: dotTexture("#ffffff", "#8b96a3"), transparent: true, depthWrite: false, alphaTest: 0.1 }));
snowPts.frustumCulled = false; scene.add(snowPts);
// wind streaks + leaves
const WIND_N = 80, windPos = new Float32Array(WIND_N * 6), windSeed = [];
for (let i = 0; i < WIND_N; i++) windSeed.push([Math.random() * 30 - 15, 0.2 + Math.random() * 4.5, Math.random() * 24 - 12, 0.6 + Math.random() * 1.4]);
const windGeo = new THREE.BufferGeometry(); windGeo.setAttribute("position", new THREE.BufferAttribute(windPos, 3));
const windLines = new THREE.LineSegments(windGeo, new THREE.LineBasicMaterial({ color: 0x8b96a3, transparent: true, opacity: 0.6 }));
windLines.frustumCulled = false; scene.add(windLines);
const LEAF_N = 70, leafPos = new Float32Array(LEAF_N * 3), leafSeed = [];
for (let i = 0; i < LEAF_N; i++) leafSeed.push([Math.random() * 30 - 15, Math.random() * 4, Math.random() * 24 - 12, Math.random() * 6.28]);
const leafGeo = new THREE.BufferGeometry(); leafGeo.setAttribute("position", new THREE.BufferAttribute(leafPos, 3));
const leafPts = new THREE.Points(leafGeo, new THREE.PointsMaterial({ size: 0.16, map: dotTexture("#9cc48a", "#3e5f33"), transparent: true, depthWrite: false, alphaTest: 0.1 }));
leafPts.frustumCulled = false; scene.add(leafPts);
// clouds
const cloudMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad });
const clouds = [];
for (let i = 0; i < 12; i++){
  const g = new THREE.Group(); const n = 4 + (i % 3);
  for (let k = 0; k < n; k++){ const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), cloudMat); const sc = 1.1 + Math.random() * 1.2;
    m.scale.set(sc * 1.3, sc * 0.8, sc); m.position.set((k - n / 2) * 1.5 + Math.random(), Math.random() * 0.6, Math.random() * 1.2);
    const o = new THREE.Mesh(m.geometry, INK); o.scale.setScalar(1.05); m.add(o); g.add(m); }
  g.scale.setScalar(1.5); g.userData = { a: i / 12 * Math.PI * 2 + Math.random() * 0.3, R: 26 + Math.random() * 10, h: 6.5 + Math.random() * 3.5 };
  g.visible = false; scene.add(g); clouds.push(g);
}
// sun disc
const sunSprite = (() => { const cv = document.createElement("canvas"); cv.width = cv.height = 256; const g = cv.getContext("2d");
  g.translate(128, 128); g.strokeStyle = "#1c222b"; g.lineWidth = 6;
  for (let i = 0; i < 12; i++){ const a = i / 12 * Math.PI * 2; g.beginPath(); g.moveTo(Math.cos(a) * 70, Math.sin(a) * 70); g.lineTo(Math.cos(a) * 110, Math.sin(a) * 110); g.stroke(); }
  g.beginPath(); g.arc(0, 0, 56, 0, Math.PI * 2); g.fillStyle = "#f6cf4a"; g.fill(); g.stroke();
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, fog: false, depthWrite: false }));
  sp.position.set(22, 24, -42); sp.scale.set(10, 10, 1); scene.add(sp); return sp; })();
// rainbow
const rainbow = new THREE.Group();
[0xe8524a, 0xf2994a, 0xf2d24a, 0x6cc070, 0x4a9fe0, 0x5d6fd6, 0x9a63d1].forEach((c, i) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(22 - i * 0.9, 0.46, 8, 96, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, fog: false, depthWrite: false }));
  rainbow.add(m); });
rainbow.position.set(2, -3, -38); scene.add(rainbow);
// tornado
const TOR_N = 1500, torPos = new Float32Array(TOR_N * 3), torSeed = [];
for (let i = 0; i < TOR_N; i++){ const h = Math.pow(Math.random(), 0.8) * 10; torSeed.push([h, Math.random() * 6.28, (Math.random() - 0.5) * 0.35]); }
const torGeo = new THREE.BufferGeometry(); torGeo.setAttribute("position", new THREE.BufferAttribute(torPos, 3));
const torPts = new THREE.Points(torGeo, new THREE.PointsMaterial({ size: 0.2, map: dotTexture("#7d8794", "#3a424d"), transparent: true, depthWrite: false, alphaTest: 0.1 }));
torPts.frustumCulled = false; scene.add(torPts);
const tor = { pos: V3(6, 0, -2), t: 0 };
function updateWeather(dt){
  const k = 1 - Math.exp(-dt * 1.8);
  WNOW.bg.lerp(new THREE.Color(WT.bg), k); WNOW.sunCol.lerp(new THREE.Color(WT.sunCol), k); WNOW.ground.lerp(new THREE.Color(WT.ground), k);
  for (const key of ["fogN","fogF","hemi","sun","rain","snow","wind","tornado","rainbow","sunDisc","clouds"]) WNOW[key] += (WT[key] - WNOW[key]) * k;
  scene.background.copy(WNOW.bg); scene.fog.color.copy(WNOW.bg); scene.fog.near = WNOW.fogN * (window.FOG_MUL || 1); scene.fog.far = WNOW.fogF * (window.FOG_MUL || 1);
  hemi.intensity = WNOW.hemi; sun.intensity = WNOW.sun; sun.color.copy(WNOW.sunCol); if (GROUND) GROUND.material.color.copy(WNOW.ground);
  const cx = controls.target.x, cz = controls.target.z;
  // rain
  const rN = Math.floor(RAIN_N * Math.min(1, WNOW.rain)); rainLines.visible = rN > 10; rainGeo.setDrawRange(0, rN * 2);
  if (rainLines.visible){ const slant = WNOW.wind * 0.35;
    for (let i = 0; i < rN; i++){ const s = rainSeed[i]; s[1] -= dt * 19; if (s[1] < 0){ s[1] += 14; s[0] = Math.random() * 28 - 14; s[2] = Math.random() * 28 - 14; }
      const x = cx + s[0], z = cz + s[2], j = i * 6; rainPos[j] = x; rainPos[j+1] = s[1]; rainPos[j+2] = z; rainPos[j+3] = x - windDir.x * slant; rainPos[j+4] = s[1] + 0.55; rainPos[j+5] = z - windDir.z * slant; }
    rainGeo.attributes.position.needsUpdate = true; }
  // snow
  const sN = Math.floor(SNOW_N * Math.min(1, WNOW.snow)); snowPts.visible = sN > 10; snowGeo.setDrawRange(0, sN);
  if (snowPts.visible){ for (let i = 0; i < sN; i++){ const s = snowSeed[i]; s[1] -= dt * 1.1; s[3] += dt; if (s[1] < 0){ s[1] += 12; s[0] = Math.random() * 28 - 14; s[2] = Math.random() * 28 - 14; }
      s[0] += WNOW.wind * dt * 1.5 * windDir.x; s[2] += WNOW.wind * dt * 1.5 * windDir.z;
      snowPos[i*3] = cx + s[0] + Math.sin(s[3]) * 0.3; snowPos[i*3+1] = s[1]; snowPos[i*3+2] = cz + s[2] + Math.cos(s[3] * 0.7) * 0.3; }
    snowGeo.attributes.position.needsUpdate = true; }
  // wind streaks + leaves
  const wN = Math.floor(WIND_N * Math.min(1, WNOW.wind)); windLines.visible = wN > 3; windGeo.setDrawRange(0, wN * 2);
  if (windLines.visible){ for (let i = 0; i < wN; i++){ const s = windSeed[i]; s[0] += dt * 14; if (s[0] > 15){ s[0] = -15; s[1] = 0.2 + Math.random() * 4.5; s[2] = Math.random() * 24 - 12; }
      const bx = cx + s[0] * windDir.x - s[2] * windDir.z, bz = cz + s[0] * windDir.z + s[2] * windDir.x, j = i * 6;
      windPos[j] = bx; windPos[j+1] = s[1]; windPos[j+2] = bz; windPos[j+3] = bx - windDir.x * s[3]; windPos[j+4] = s[1]; windPos[j+5] = bz - windDir.z * s[3]; }
    windGeo.attributes.position.needsUpdate = true; }
  const lN = Math.floor(LEAF_N * Math.min(1, WNOW.wind)); leafPts.visible = lN > 3; leafGeo.setDrawRange(0, lN);
  if (leafPts.visible){ for (let i = 0; i < lN; i++){ const s = leafSeed[i]; s[0] += dt * 6; s[3] += dt * 3; if (s[0] > 15){ s[0] = -15; s[1] = Math.random() * 4; }
      leafPos[i*3] = cx + s[0] * windDir.x - s[2] * windDir.z; leafPos[i*3+1] = s[1] + Math.sin(s[3]) * 0.4; leafPos[i*3+2] = cz + s[0] * windDir.z + s[2] * windDir.x; }
    leafGeo.attributes.position.needsUpdate = true; }
  // clouds
  const cN = Math.round(WNOW.clouds);
  clouds.forEach((g, i) => { g.visible = i < cN; const u = g.userData; u.a += dt * (0.008 + WNOW.wind * 0.04); if (!g.visible) return;
    g.position.set(cx + Math.cos(u.a) * u.R, u.h, cz + Math.sin(u.a) * u.R); });
  const fwd = V3(); camera.getWorldDirection(fwd);
  const right = V3().crossVectors(fwd, camera.up).normalize(), upv = V3().crossVectors(right, fwd).normalize();
  const D = 60, halfH = D * Math.tan(camera.fov * DEG / 2), halfW = halfH * camera.aspect;
  sunSprite.position.copy(camera.position).addScaledVector(fwd, D).addScaledVector(right, -halfW * 0.55).addScaledVector(upv, halfH * 0.62);
  sunSprite.scale.set(halfH * 0.42, halfH * 0.42, 1);
  sunSprite.material.opacity = WNOW.sunDisc; sunSprite.visible = WNOW.sunDisc > 0.02;
  const flat = V3(fwd.x, 0, fwd.z).normalize();
  rainbow.position.set(camera.position.x + flat.x * 80, -5, camera.position.z + flat.z * 80);
  rainbow.lookAt(camera.position.x, -5, camera.position.z);
  rainbow.visible = WNOW.rainbow > 0.02; rainbow.children.forEach(m => m.material.opacity = 0.55 * WNOW.rainbow);
  // wind on the world
  if (WNOW.wind > 0.5){
    for (const th of things){ if (th.state !== "rest") continue;
      // daraxtlar endi 06b_wind shaderida egiladi (fizika bilan)
      if (th.kind === "koptok" || th.kind === "konus"){ th.mesh.position.addScaledVector(windDir, dt * 0.9 * WNOW.wind); th.mesh.rotation.z -= dt * 3 * WNOW.wind;
        th.mesh.position.x = Math.max(-LIM, Math.min(LIM, th.mesh.position.x)); th.mesh.position.z = Math.max(-LIM, Math.min(LIM, th.mesh.position.z)); }
    }
  }
  // tornado
  torPts.visible = WNOW.tornado > 0.03; torPts.material.opacity = Math.min(1, WNOW.tornado);
  if (torPts.visible){
    tor.t += dt; tor.pos.set(7 * Math.sin(tor.t * 0.32), 0, -1 + 5 * Math.sin(tor.t * 0.5 + 1));
    for (let i = 0; i < TOR_N; i++){ const s = torSeed[i]; s[1] += dt * (9 - s[0] * 0.5); const r = (0.25 + s[0] * 0.24 + s[2]) * Math.min(1, WNOW.tornado + 0.2);
      torPos[i*3] = tor.pos.x + Math.cos(s[1]) * r; torPos[i*3+1] = s[0] * Math.min(1, WNOW.tornado * 1.2); torPos[i*3+2] = tor.pos.z + Math.sin(s[1]) * r; }
    torGeo.attributes.position.needsUpdate = true;
    if (WNOW.tornado > 0.6){
      for (const th of things){ if (th.state === "held" || th.state === "broken" || th.state === "toppled") continue;
        const dx = th.pos.x - tor.pos.x, dz = th.pos.z - tor.pos.z, d = Math.hypot(dx, dz);
        if (d < 2.4 && now - th.lastHit > 1.2){ th.lastHit = now; const out = V3(dx, 0, dz).normalize(), tan = V3(-out.z, 0, out.x);
          if (th.k.tree) topple(th, tan); else { th.thrower = null; launch(th, tan.multiplyScalar(7).add(out.multiplyScalar(1.5)).add(V3(0, th.heavy ? 6 : 10, 0))); } } }
      for (const c of cast){ if (c.flying || c.carriedBy) continue;
        const dx = c.pos.x - tor.pos.x, dz = c.pos.z - tor.pos.z, d = Math.hypot(dx, dz);
        if (d < 1.8){ const out = V3(dx, 0, dz).normalize(), tan = V3(-out.z, 0, out.x);
          if (c.holding) dropHeld(c, V3()); c.action = null; c.sitting = null; c.lying = false;
          c.flying = { v: tan.multiplyScalar(5).add(out.multiplyScalar(2.5)).add(V3(0, 9, 0)), by: null, yaw: Math.random() * 6.28, t: 0 };
          fx(c.pos, c.height, "VUHH!", 0x2f63c9); } }
    }
  }
}
const WEATHER_WORDS = [
  ["tornado", { pre:["tornado","quyun","girdob","bo'ron","boron","twister"] }],
  ["rainbow", { pre:["kamalak","rainbow"] }],
  ["snow",    { pre:["snow"], ex:["qor","qorli","qorlik"] }],
  ["rain",    { pre:["yomg'ir","yomgir","rain"] }],
  ["fog",     { pre:["tuman","fog","mist"] }],
  ["windy",   { pre:["shamol","wind"] }],
  ["cloudy",  { pre:["bulut","cloud","overcast"] }],
  ["sunny",   { pre:["quyosh","sunny"], ex:["sun"] }],
  ["clear",   { pre:["ochiq","ochil","clear","toza"] }]
];
function weatherOf(toks){
  for (const [mode, def] of WEATHER_WORDS) for (const t of toks){ const w = t.low;
    if ((def.ex && def.ex.includes(w)) || def.pre.some(p => w.startsWith(p) || w.replace(/'/g, "").startsWith(p.replace(/'/g, "")))) return mode; }
  return null;
}


/* ================= low-poly outfit style (faceless, flat-shaded, clothes) ================= */
const OUTFITS = {
  A:{ skin:0xe0b392, hair:[0x5a3a22,"spiky"], jacket:["jacket"], shirt:0xd9d4c7, pants:0x9c7a55, boots:0x6b4a33 },
  B:{ skin:0xd9a27e, hair:[0x3b2a20,"short"], jacket:["vest"], shirt:null, pants:0x3f5c8a, boots:0x7a5236 },
  C:{ skin:0xf0c6a3, hair:[0xd8b45a,"short"], jacket:null, shirt:"tint", pants:0x4b5563, boots:0x3a3a3a, short:true },
  D:{ skin:0xc68e6b, hair:[0x4b6b35,"cap"], jacket:["vest"], shirt:0xcfc8b8, pants:0x5a4632, boots:0x5b3b25, short:true },
  E:{ skin:0xe6b89a, hair:[0x1c1612,"spiky"], jacket:["jacket"], shirt:0xf2f0ea, pants:0x2f3b55, boots:0x4a3426 },
  F:{ skin:0xd29b7a, hair:[0x4a3020,"short"], jacket:null, shirt:"tank", pants:0x4e5d3a, boots:0x5a3a26 },
  G:{ skin:0xf2c8ae, hair:[0x2b1d14,"bob"], jacket:null, shirt:"tint", pants:0x2c3e50, boots:0x7b4b30, short:true },
  H:{ skin:0x8d5a3b, hair:[0x1f1712,"afro"], jacket:["vest"], shirt:0x8a2f3a, pants:0x5e6b3a, boots:0x3d2b20 },
  I:{ skin:0xf3cfb4, hair:[0xa5482a,"spiky"], jacket:["jacket"], shirt:0x9aa0a8, pants:0x3b4a6b, boots:0x5c4030 },
  J:{ skin:0xb07a55, hair:[0x2b2017,"short"], jacket:["vest"], shirt:null, pants:0x6b5a45, boots:0x4a3426 },
  K:{ skin:0xe8b996, hair:[0x6b3f1f,"spiky"], jacket:["jacket"], shirt:0xe0dbcf, pants:0x3a4a3a, boots:0x5d3d27 },
  L:{ skin:0x7a4d33, hair:[0x161616,"short"], jacket:null, shirt:"tint", pants:0x6d6d6d, boots:0x2d2d2d, short:true },
  M:{ skin:0xe2ae8c, hair:[0x5d6b3a,"bucket"], jacket:null, shirt:"tint", pants:0x7a4a2a, boots:0x4d3423, short:true },
  N:{ skin:0xf0c09c, hair:[0x3b2a1c,"bowl"], jacket:["jacket"], shirt:0xd8d0c0, pants:0x2f2f3a, boots:0x5a3a26 },
  O:{ skin:0xd8a47f, hair:[0xe0c070,"spiky"], jacket:null, shirt:"tank", pants:0x50648a, boots:0x6b4a33 },
  // monsters: bodies in solid colours like the low-poly brutes and robots
  M1:{ skin:0xc49a78, hair:null, jacket:["vest", 0x6b4a33], shirt:null, pants:0x4f6b3a, boots:0x6b4a33, monster:true },
  M2:{ skin:0x8e96a3, hair:null, jacket:null, shirt:0x8e96a3, pants:0x6b4a33, boots:0x5a606b, metal:true, monster:true },
  M3:{ skin:0x7a6f8f, hair:null, jacket:null, shirt:0x7a6f8f, pants:0x5e5470, boots:0x4a4258, monster:true },
  M4:{ skin:0x6b8f3a, hair:null, jacket:null, shirt:0x6b8f3a, pants:0x56742f, boots:0x3f5422, monster:true },
  M5:{ skin:0x9a8f80, hair:null, jacket:null, shirt:0x9a8f80, pants:0x857a6b, boots:0x6e6457, monster:true },
  M6:{ skin:0x9aa3b5, hair:null, jacket:null, shirt:0x9aa3b5, pants:0x7c8597, boots:0x4a525e, metal:true, monster:true },
  M7:{ skin:0x7f9a5a, hair:null, jacket:null, shirt:0x7f9a5a, pants:0x6b4a33, boots:0x4d3423, monster:true },
  M8:{ skin:0x6e5a48, hair:null, jacket:null, shirt:0x6e5a48, pants:0x5a4838, boots:0x3f3226, monster:true }
};
const MATC = {};
function flatMat(hex, metal){ const k = hex + (metal ? "m" : ""); return MATC[k] || (MATC[k] = new THREE.MeshStandardMaterial({ color: hex, flatShading: true, roughness: metal ? 0.45 : 0.85, metalness: metal ? 0.35 : 0 })); }
function lowGeo(g){
  if (!g || !g.parameters) return null; const p = g.parameters;
  if (g.type === "SphereGeometry" && p.widthSegments > 10) return new THREE.SphereGeometry(p.radius, 9, 7, p.phiStart, p.phiLength, p.thetaStart, p.thetaLength);
  if (g.type === "CylinderGeometry" && p.radialSegments > 8){ g.computeBoundingBox(); const cy = (g.boundingBox.min.y + g.boundingBox.max.y) / 2; const n = new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, 7, 1, p.openEnded); n.translate(0, cy, 0); return n; }
  return null;
}
function dressChar(c){
  const O = OUTFITS[c.letter]; if (!O) return;
  const d = c.d, M = h => flatMat(h, O.metal);
  const tint = d.tint, shirtC = O.shirt === "tint" || O.shirt === "tank" ? tint : O.shirt == null ? O.skin : O.shirt;
  const jacketC = O.jacket ? (O.jacket[1] || tint) : null;
  const sleeveUp = O.shirt === "tank" || (O.shirt == null && !(O.jacket && O.jacket[0] === "jacket")) ? O.skin : (O.jacket && O.jacket[0] === "jacket" ? jacketC : shirtC);
  const sleeveLo = O.jacket && O.jacket[0] === "jacket" ? jacketC : O.skin;
  const part = { hips: O.pants, spine: shirtC, chest: shirtC, neck: O.skin, head: O.skin, shL: sleeveUp, shR: sleeveUp, elL: sleeveLo, elR: sleeveLo, wrL: O.skin, wrR: O.skin,
    hipL: O.pants, hipR: O.pants, knL: O.pants, knR: O.pants, anL: O.boots, anR: O.boots };
  c.style = { parts: [], extras: [], inks: [] };
  const jointSet = new Set(Object.values(c.j)); jointSet.add(c.hips);
  const visit = (obj, col) => obj.traverse(o => { if (o !== obj && jointSet.has(o)) return;
    if (!o.isMesh) return; if (o.userData.isInk){ c.style.inks.push(o); return; }
    if (o.material && o.material.side === THREE.DoubleSide){ const wm = o.material.clone(); wm.color = new THREE.Color(O.skin).lerp(new THREE.Color(0xffffff), 0.35); c.style.parts.push({ m: o, mat0: o.material, geo0: o.geometry, mat1: wm, geo1: o.geometry }); return; }   // wings: tinted sheets
    const geo = lowGeo(o.geometry); c.style.parts.push({ m: o, mat0: o.material, geo0: o.geometry, mat1: M(col), geo1: geo || o.geometry }); });
  const walk = (joint, name) => { for (const ch of joint.children){ if (jointSet.has(ch)) continue; visit(ch, part[name] || shirtC); } };
  walk(c.hips, "hips"); for (const n in c.j) walk(c.j[n], n);
  for (const o of c.body.children) if (o !== c.hips && !jointSet.has(o)) visit(o, shirtC);
  const X = (parent, mesh, x, y, z) => { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.userData.pick = c; pickMeshes.push(mesh); parent.add(mesh); c.style.extras.push(mesh); return mesh; };
  const S = (col, rx, ry, rz) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), M(col)); m.scale.set(rx, ry, rz); return m; };
  const B = (col, w, h, dd) => new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), M(col));
  const Cy = (col, rt, rb, h) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 7, 1), M(col));
  // belt with a buckle
  X(c.hips, Cy(0x3a2a1e, 1, 1, 0.045), 0, 0.02 + d.hips[1] * 0.55, 0).scale.set(d.hips[0] * 1.04, 1, d.hips[2] * 1.06);
  X(c.hips, B(0xc9b37a, 0.05, 0.04, 0.02), 0, 0.02 + d.hips[1] * 0.55, d.hips[2] * 1.07);
  // boots up the shin
  for (const s of ["L", "R"]){ const bh = d.sn[0] * 0.42; X(c.j["kn" + s], Cy(O.boots, d.sn[1] * 1.18, Math.max(d.sn[2], d.sn[1]) * 1.12, bh), 0, -d.sn[0] + bh / 2 + 0.01, 0); }
  // jacket / vest: a shell over the chest with the shirt showing down the front
  if (O.jacket){ const sh = X(c.j.chest, S(jacketC, d.chest[0] * 1.07, d.chest[1] * 1.04, d.chest[2] * 1.1), 0, d.chest[1] * 0.75, 0);
    if (!O.monster){ X(c.j.chest, B(shirtC, d.chest[0] * 0.55, d.chest[1] * 1.3, 0.02), 0, d.chest[1] * 0.72, d.chest[2] * 1.08);
      for (const s of [1, -1]) X(c.j.chest, B(jacketC, d.chest[0] * 0.28, d.chest[1] * 0.5, 0.03), s * d.chest[0] * 0.32, d.chest[1] * 1.35, d.chest[2] * 0.9).rotation.z = s * 0.5; }
    X(c.j.spine, Cy(jacketC, d.waist[1] * 1.12, d.waist[1] * 1.0, d.waist[0] * 0.5), 0, d.waist[0] * 0.72, 0); }
  // hair and hats
  if (O.hair){ const [hc, st] = O.hair, hr = d.headR, hy = hr * 1.05, hs = d.headShape || [1, 1.12, 1.02];
    if (st === "short" || st === "spiky" || st === "bob") X(c.j.head, S(hc, hr * hs[0] * 1.06, hr * hs[1] * 0.62, hr * hs[2] * 1.08), 0, hy + hr * 0.42, -hr * 0.08);
    if (st === "bob") X(c.j.head, S(hc, hr * 1.1, hr * 0.8, hr * 1.05), 0, hy + hr * 0.05, -hr * 0.25);
    if (st === "spiky") for (let i = 0; i < 6; i++){ const a = (i / 6) * Math.PI * 2, cn = new THREE.Mesh(new THREE.ConeGeometry(hr * 0.28, hr * 0.7, 5), M(hc));
      const m = X(c.j.head, cn, Math.cos(a) * hr * 0.45, hy + hr * 0.95, Math.sin(a) * hr * 0.4 - hr * 0.1); m.rotation.set(Math.sin(a) * 0.6 - 0.3, 0, -Math.cos(a) * 0.6); }
    if (st === "afro") X(c.j.head, S(hc, hr * 1.5, hr * 1.25, hr * 1.4), 0, hy + hr * 0.55, -hr * 0.15);
    if (st === "bowl") X(c.j.head, S(hc, hr * 1.1, hr * 0.75, hr * 1.1), 0, hy + hr * 0.35, -hr * 0.02);
    if (st === "cap"){ X(c.j.head, S(hc, hr * 1.06, hr * 0.6, hr * 1.08), 0, hy + hr * 0.45, 0); X(c.j.head, Cy(hc, hr * 0.9, hr * 0.9, 0.015), 0, hy + hr * 0.5, hr * 0.55).scale.set(1, 1, 0.8); }
    if (st === "bucket"){ X(c.j.head, Cy(hc, hr * 0.9, hr * 1.05, hr * 0.6), 0, hy + hr * 0.75, 0); X(c.j.head, Cy(hc, hr * 1.5, hr * 1.5, 0.015), 0, hy + hr * 0.48, 0); } }
  c.style.extras.forEach(o => o.visible = false);
}
let charStyle = "low"; var STYLE_READY = false;
function applyCharStyle(mode, quiet){
  charStyle = mode;
  for (const c of chars){ const st = c.style; if (c.d.glb) continue;
    const skinSet = c.d.own ? "own" : mode === "real" || mode === "quat" ? mode : null;
    if (skinSet && c.onStage && SKIN_SETS[skinSet].files[c.letter]) loadSkin(skinSet, c);
    const R = skinSet && SKINS[skinSet] && SKINS[skinSet][c.letter];
    const skinned = !!(R && R.ready);
    c.body.visible = !skinned;
    if (!st) continue; const low = mode !== "sketch";      // while a skin loads (or for monsters) the low-poly body stands in
    for (const p of st.parts){ p.m.material = low ? p.mat1 : p.mat0; p.m.geometry = low ? p.geo1 : p.geo0; }
    st.inks.forEach(o => o.visible = !low); st.extras.forEach(o => o.visible = low); }
  document.querySelectorAll("#styleSeg button").forEach(b => b.setAttribute("aria-pressed", b.dataset.st === mode ? "true" : "false"));
  if (!quiet){ try { localStorage.setItem("chizma_style2", mode); } catch (e){} }
}
