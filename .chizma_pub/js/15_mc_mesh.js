/* ---- mesher: only faces that touch air, per-vertex ambient occlusion and a "sky light" (darker under roofs and canopies) ---- */
const MC_FACES = [
  { d: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], k: "side" }, { d: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], k: "side" },
  { d: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], k: "top" }, { d: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], k: "bot" },
  { d: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], k: "side" }, { d: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], k: "side" }];
function mcMesh(){
  // chunk by chunk (memory stays small); plain grass/snow tops are merged into big quads with a repeating texture
  const T = mcTypes(), CH = 32, out = [], AO = [0.48, 0.66, 0.83, 1];
  const opq = t => t && T[t] && T[t].opaque;
  const top = new Int16Array(MW.NX * MW.NZ).fill(-99), colMax = new Int16Array(MW.NX * MW.NZ).fill(-99);
  for (let x = 0; x < MW.NX; x++) for (let z = 0; z < MW.NZ; z++){ const base = (x * MW.NZ + z) * MW.NY; for (let y = MW.NY - 1; y >= 0; y--){ const t = MW.d[base + y]; if (!t) continue; if (colMax[x * MW.NZ + z] === -99) colMax[x * MW.NZ + z] = y + MW.Y0; if (opq(t)){ top[x * MW.NZ + z] = y + MW.Y0; break; } } }
  const sky = (x, y, z) => { if (x < MW.X0 || z < MW.Z0 || x >= MW.X0 + MW.NX || z >= MW.Z0 + MW.NZ) return 1; return y > top[(x - MW.X0) * MW.NZ + (z - MW.Z0)] ? 1 : 0.5; };
  const mk = () => ({ p: [], n: [], u: [], c: [], i: [] });
  const PLAIN = { [MCB.GRASS]: "gr", [MCB.GRASS2]: "gr", [MCB.SNOW]: "sn" };
  for (let cx0 = 0; cx0 < MW.NX; cx0 += CH) for (let cz0 = 0; cz0 < MW.NZ; cz0 += CH){
    const C = { op: mk(), gl: mk(), em: mk(), gr: mk(), sn: mk() }, plain = new Map(), key = (cx0 / CH) + "," + (cz0 / CH);
    for (let ix = cx0; ix < Math.min(MW.NX, cx0 + CH); ix++) for (let iz = cz0; iz < Math.min(MW.NZ, cz0 + CH); iz++){
      const x = ix + MW.X0, z = iz + MW.Z0, ymax = colMax[ix * MW.NZ + iz]; if (ymax === -99) continue;
      const base = (ix * MW.NZ + iz) * MW.NY;
      for (let y = MW.Y0 + 1; y <= ymax; y++){
        const t = MW.d[base + y - MW.Y0]; if (!t) continue; const bt = T[t]; if (!bt) continue;
        for (let f = 0; f < 6; f++){
          const F = MC_FACES[f], nx = x + F.d[0], ny = y + F.d[1], nz = z + F.d[2], nt = mcIn(nx, ny, nz) ? MW.d[mcI(nx, ny, nz)] : (F.d[1] ? 0 : MCB.STONE);   // beyond the edge counts as rock (the far mountains are there)
          if (bt.water){ if (f !== 2 || nt) continue; }
          else if (bt.glass){ if (nt === t || opq(nt)) continue; }
          else if (opq(nt)) continue;
          if (ny < MW.Y0 + 1 && f === 3) continue;
          const emit = bt.emit || (bt.emitSide && F.k === "side");
          const axes = F.d[0] ? [1, 2] : F.d[1] ? [0, 2] : [0, 1];
          const sk = emit ? 1 : sky(nx, ny, nz), ao = [];
          for (let k = 0; k < 4; k++){ const cc = F.c[k]; let a = 3;
            if (!emit && !bt.water){ const a0 = axes[0], a1 = axes[1], d0 = cc[a0] ? 1 : -1, d1 = cc[a1] ? 1 : -1;
              const ux = a0 === 0 ? d0 : 0, uy = a0 === 1 ? d0 : 0, uz = a0 === 2 ? d0 : 0, wx = a1 === 0 ? d1 : 0, wy = a1 === 1 ? d1 : 0, wz = a1 === 2 ? d1 : 0;
              const o1 = opq(mcGet(nx + ux, ny + uy, nz + uz)) ? 1 : 0, o2 = opq(mcGet(nx + wx, ny + wy, nz + wz)) ? 1 : 0, o3 = opq(mcGet(nx + ux + wx, ny + uy + wy, nz + uz + wz)) ? 1 : 0; a = o1 && o2 ? 0 : 3 - o1 - o2 - o3; }
            ao.push(a); }
          if (f === 2 && PLAIN[t] && sk === 1 && ao[0] + ao[1] + ao[2] + ao[3] >= 10){ const pk = PLAIN[t] + ":" + y; let g = plain.get(pk); if (!g){ g = new Uint8Array(CH * CH); plain.set(pk, g); } g[(ix - cx0) * CH + (iz - cz0)] = 1; continue; }
          const L = bt.glass || bt.water ? C.gl : emit ? C.em : C.op;
          const tile = F.k === "top" ? bt.top : F.k === "bot" ? bt.bot : bt.side, uv = mcUV(tile), v0 = L.p.length / 3, jit = 0.94 + mcHash(x, z * 31 + y, 3) * 0.08;
          for (let k = 0; k < 4; k++){ const cc = F.c[k], lv = emit ? 1 : AO[ao[k]] * sk * jit;
            L.p.push(x + cc[0], y + cc[1] - (bt.water ? 0.12 : 0), z + cc[2]); L.n.push(F.d[0], F.d[1], F.d[2]); L.c.push(lv, lv, lv); L.u.push(k === 0 || k === 3 ? uv[0] : uv[2], k < 2 ? uv[1] : uv[3]); }
          if (ao[0] + ao[2] < ao[1] + ao[3]) L.i.push(v0 + 1, v0 + 2, v0 + 3, v0 + 1, v0 + 3, v0); else L.i.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
        }
      }
    }
    // greedy rectangles of plain tops
    for (const [pk, g] of plain){ const [kind, ys] = pk.split(":"), y = +ys + 1, L = C[kind];
      for (let a = 0; a < CH; a++) for (let b = 0; b < CH; b++){ if (!g[a * CH + b]) continue;
        let w = 1; while (b + w < CH && g[a * CH + b + w]) w++;
        let hgt = 1; outer: while (a + hgt < CH){ for (let k = 0; k < w; k++) if (!g[(a + hgt) * CH + b + k]) break outer; hgt++; }
        for (let i = 0; i < hgt; i++) for (let k = 0; k < w; k++) g[(a + i) * CH + b + k] = 0;
        const x0 = cx0 + a + MW.X0, z0 = cz0 + b + MW.Z0, x1 = x0 + hgt, z1 = z0 + w, v0 = L.p.length / 3;
        L.p.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0); L.n.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0); L.c.push(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1);
        L.u.push(x0, -z1, x1, -z1, x1, -z0, x0, -z0); L.i.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); } }
    for (const kind of ["op", "gl", "em", "gr", "sn"]) if (C[kind].i.length){ const g = mcGeo(C[kind]); g.userData.center = [MW.X0 + cx0 + CH / 2, MW.Z0 + cz0 + CH / 2]; out.push([key, kind, g]); }
  }
  return out;
}
function mcGeo(L){
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(L.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(L.n, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(L.u, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(L.c, 3));
  g.setIndex(L.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(L.i, 1) : new THREE.Uint16BufferAttribute(L.i, 1)); g.computeBoundingSphere(); return g;
}
// boxes (fences, bridges, lanterns...) with yaw/pitch, every face shows a whole tile
function mcBoxes(list){
  const L = { p: [], n: [], u: [], c: [], i: [] }, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), nm = new THREE.Vector3();
  for (const [cx, cy, cz, sx, sy, sz, tile, yaw, pitch] of list){
    e.set(pitch, yaw, 0, "YXZ"); q.setFromEuler(e); m.compose(v.set(cx, cy, cz), q, new THREE.Vector3(sx, sy, sz)); const uv = mcUV(tile);
    for (const F of MC_FACES){ const v0 = L.p.length / 3; nm.set(F.d[0], F.d[1], F.d[2]).applyQuaternion(q);
      for (let k = 0; k < 4; k++){ const cc = F.c[k]; v.set(cc[0] - 0.5, cc[1] - 0.5, cc[2] - 0.5).applyMatrix4(m); L.p.push(v.x, v.y, v.z); L.n.push(nm.x, nm.y, nm.z); L.c.push(1, 1, 1);
        L.u.push(k === 0 || k === 3 ? uv[0] : uv[2], k < 2 ? uv[1] : uv[3]); }
      L.i.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); } }
  return mcGeo(L);
}
function mcPlants(list){
  const L = { p: [], n: [], u: [], c: [], i: [] };
  for (const [x, y, z, tile, s, flat, rot] of list){ const uv = mcUV(tile), sk = mcGet(Math.floor(x), Math.floor(y) + 1, Math.floor(z)) ? 0.6 : 1;
    const quads = flat ? [[[Math.cos(rot), 0, Math.sin(rot)], [-Math.sin(rot), 0, Math.cos(rot)]]] : [[[Math.cos(rot), 0, Math.sin(rot)], [0, 1, 0]], [[-Math.sin(rot), 0, Math.cos(rot)], [0, 1, 0]]];
    for (const [a, b] of quads){ const v0 = L.p.length / 3, h = s / 2, y0 = flat ? y + 0.02 : y;
      const pts = flat ? [[-h, -h], [h, -h], [h, h], [-h, h]] : [[-h, 0], [h, 0], [h, s], [-h, s]];
      for (let k = 0; k < 4; k++){ const [pa, pb] = pts[k]; L.p.push(x + a[0] * pa + b[0] * pb, y0 + a[1] * pa + b[1] * pb, z + a[2] * pa + b[2] * pb);
        L.n.push(0, 1, 0); const lv = sk * (flat ? 1 : (k < 2 ? 0.75 : 1)); L.c.push(lv, lv, lv); L.u.push(k === 0 || k === 3 ? uv[0] : uv[2], k < 2 ? uv[1] : uv[3]); }
      L.i.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); } }
  return mcGeo(L);
}
// distant mountains: a coarse 4 m block heightmap all around the playable area
function mcMountains(){
  // distant ranges in 8 m blocks: forests low down, bare rock higher, snow caps, a few great peaks behind the valley and the lake
  const S = 8, T = MCT, L = { p: [], n: [], u: [], c: [], i: [] }, x0 = -720, x1 = 720, z0 = -880, z1 = 600, NXc = (x1 - x0) / S, NZc = (z1 - z0) / S, H = new Int16Array(NXc * NZc);
  const inX0 = MW.X0 + 1, inX1 = MW.X0 + MW.NX - 1, inZ0 = MW.Z0 + 1, inZ1 = MW.Z0 + MW.NZ - 1;
  const PEAKS = [[20, -680, 90, 220], [230, -600, 80, 240], [-250, -600, 80, 180], [540, -160, 100, 160], [-540, -60, 100, 170], [40, 560, 90, 130], [-80, -800, 100, 200]];
  for (let i = 0; i < NXc; i++) for (let j = 0; j < NZc; j++){ const x = x0 + i * S + S / 2, z = z0 + j * S + S / 2;
    const dx = Math.max(inX0 - x, 0, x - inX1), dz = Math.max(inZ0 - z, 0, z - inZ1), d = Math.hypot(dx, dz);
    if (d <= 0){ H[i * NZc + j] = 0; continue; }
    const k = Math.min(1, d / 160), n = mcFbm(x * 0.01, z * 0.01, 21), rid = 1 - Math.abs(mcNoise(x * 0.005, z * 0.005, 33) * 2 - 1);
    const k2 = Math.min(1, d / 260); let hm = 32 + d * 0.06 + k2 * (n * 40 + rid * 30);
    for (const [px, pz, sg, ph] of PEAKS){ const q = ((x - px) ** 2 + (z - pz) ** 2) / (2 * sg * sg); if (q < 9) hm += ph * Math.exp(-q) * (0.8 + mcNoise(x * 0.04, z * 0.04, 51) * 0.4); }
    H[i * NZc + j] = Math.max(1, Math.round(Math.min(380, hm) / S)); }
  const h = (i, j) => i < 0 || j < 0 || i >= NXc || j >= NZc ? 0 : H[i * NZc + j];
  const quad = (pts, nrm, tile, cl) => { const uv = mcUV(tile), v0 = L.p.length / 3; for (let k = 0; k < 4; k++){ L.p.push(...pts[k]); L.n.push(...nrm); L.c.push(...cl); L.u.push(k === 0 || k === 3 ? uv[0] : uv[2], k < 2 ? uv[1] : uv[3]); } L.i.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); };
  const topTile = (Y, steep, i, j) => Y > 108 + mcHash(i, j, 3) * 22 ? T.snow : Y > 92 ? (steep ? T.stone : mcHash(i, j, 4) < 0.5 ? T.snow : T.stone) : steep ? (Y > 70 ? T.stone : T.cliff) : Y > 90 ? (mcHash(i, j, 5) < 0.5 ? T.stone : T.grass) : [T.spleaf, T.gleaf, T.dleaf, T.spleaf][Math.floor(mcHash(i, j, 6) * 4)];
  const sideTile = (Y, drop, i, j) => Y > 118 + mcHash(i, j, 7) * 22 ? (mcHash(i + Y, j, 8) < 0.7 ? T.snow : T.stone) : drop > 2 ? (Y > 70 ? T.stone : T.cliff) : Y > 95 ? T.stone : mcHash(i + Y, j, 9) < 0.5 ? T.spleaf : T.dleaf;
  for (let i = 0; i < NXc; i++) for (let j = 0; j < NZc; j++){ const hh = h(i, j); if (!hh) continue; const X = x0 + i * S, Z = z0 + j * S, Y = (hh - 1) * S;
    const drop = Math.max(hh - h(i + 1, j), hh - h(i - 1, j), hh - h(i, j + 1), hh - h(i, j - 1)), steep = drop > 2, sh = 0.9 + mcHash(i, j, 2) * 0.1;
    quad([[X, Y, Z + S], [X + S, Y, Z + S], [X + S, Y, Z], [X, Y, Z]], [0, 1, 0], topTile(Y, steep, i, j), [sh, sh, sh]);
    for (const [di, dj, nrm] of [[1, 0, [1, 0, 0]], [-1, 0, [-1, 0, 0]], [0, 1, [0, 0, 1]], [0, -1, [0, 0, -1]]]){ const nh = h(i + di, j + dj); for (let lv = nh; lv < hh; lv++){ const yb = (lv - 1) * S, yt = yb + S, cl = [0.82 * sh, 0.82 * sh, 0.82 * sh], tl = sideTile(yb, hh - nh, i, j);
      if (di === 1) quad([[X + S, yb, Z + S], [X + S, yb, Z], [X + S, yt, Z], [X + S, yt, Z + S]], nrm, tl, cl);
      else if (di === -1) quad([[X, yb, Z], [X, yb, Z + S], [X, yt, Z + S], [X, yt, Z]], nrm, tl, cl);
      else if (dj === 1) quad([[X, yb, Z + S], [X + S, yb, Z + S], [X + S, yt, Z + S], [X, yt, Z + S]], nrm, tl, cl);
      else quad([[X + S, yb, Z], [X, yb, Z], [X, yt, Z], [X + S, yt, Z]], nrm, tl, cl); } } }
  return mcGeo(L);
}
// every vertical run of solid blocks (not leaves, water or plants) becomes a box; runs are merged along x, then along z
function mcColliders(){
  const T = mcTypes(), out = [], solid = t => t && T[t] && !T[t].water && !T[t].leaf;
  let prev = new Map();
  for (let z = MW.Z0; z < MW.Z0 + MW.NZ; z++){
    const strips = []; let open = new Map();
    for (let x = MW.X0; x < MW.X0 + MW.NX; x++){
      const runs = []; let y = -2;
      while (y < MW.Y0 + MW.NY){ if (!solid(mcGet(x, y, z))){ y++; continue; } const y0 = y; while (y < MW.Y0 + MW.NY && solid(mcGet(x, y, z))) y++; runs.push(y0 + ":" + (y - 1)); }
      const now = new Map();
      for (const r of runs){ const s = open.get(r); if (s && s.x1 === x - 1){ s.x1 = x; now.set(r, s); } else { const n = { r, x0: x, x1: x }; strips.push(n); now.set(r, n); } }
      open = now; }
    const next = new Map();
    for (const s of strips){ const k = s.r + "|" + s.x0 + "|" + s.x1, p = prev.get(k);
      if (p){ p.z1 = z; next.set(k, p); } else { const n = { r: s.r, x0: s.x0, x1: s.x1, z0: z, z1: z }; out.push(n); next.set(k, n); } }
    prev = next; }
  return out.map(n => { const [y0, y1] = n.r.split(":").map(Number), Y0 = Math.max(y0, -1); return [(n.x0 + n.x1 + 1) / 2, (Y0 + y1 + 1) / 2, (n.z0 + n.z1 + 1) / 2, (n.x1 - n.x0 + 1) / 2, (y1 - Y0 + 1) / 2, (n.z1 - n.z0 + 1) / 2]; })
    .filter(b => b[1] + b[4] > 0.05);
}
function glowTex(){ const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,220,1)"); gr.addColorStop(0.25, "rgba(255,240,150,0.85)"); gr.addColorStop(1, "rgba(255,220,90,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); }
function rayTex(){ const cv = document.createElement("canvas"); cv.width = 64; cv.height = 256; const g = cv.getContext("2d");
  for (let y = 0; y < 256; y++){ const a = Math.sin(y / 255 * Math.PI) * 0.9; const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, "rgba(255,240,200,0)"); gr.addColorStop(0.5, `rgba(255,236,190,${a})`); gr.addColorStop(1, "rgba(255,240,200,0)"); g.fillStyle = gr; g.fillRect(0, y, 64, 1); }
  return new THREE.CanvasTexture(cv); }

/* ---- time of day: sky dome colours, sun, fog, lantern light, fireflies ---- */
const MC_TIMES = {
  oltin: { top: "#5f8fcf", hor: "#f3c58c", bot: "#8a7a5a", sun: [-0.55, 0.32, -0.77], sunCol: "#ffc27c", sunI: 1.35, hemiSky: "#c9d6ef", hemiGnd: "#7a6a45", hemi: 0.62, fogN: 22, fogF: 170, lan: 1.2, ff: 0.55, rays: 0.22, em: 1.0, stars: 0 },
  kun:   { top: "#3f7fdc", hor: "#cfe2f6", bot: "#8fa070", sun: [0.35, 0.85, 0.4], sunCol: "#fff3df", sunI: 1.2, hemiSky: "#d7e6ff", hemiGnd: "#6f7a52", hemi: 0.7, fogN: 26, fogF: 200, lan: 0.0, ff: 0.12, rays: 0.12, em: 0.8, stars: 0 },
  tun:   { top: "#08102a", hor: "#26325a", bot: "#0b0f18", sun: [0.3, 0.6, 0.5], sunCol: "#9fb4ff", sunI: 0.42, hemiSky: "#7088c4", hemiGnd: "#262a36", hemi: 0.5, fogN: 9, fogF: 85, lan: 3.5, ff: 1.0, rays: 0, em: 1.3, stars: 1 }
};
for (const k in MC_TIMES){ const m = MC_TIMES[k]; WX["mc_" + k] = { bg: new THREE.Color(m.hor).convertSRGBToLinear().getHex(), fogN: m.fogN, fogF: m.fogF, hemi: m.hemi, sun: m.sunI, sunCol: new THREE.Color(m.sunCol).convertSRGBToLinear().getHex(), clouds: 0, sunDisc: 0 }; }
function mcDome(){
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, glow: { value: 1 } },
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform vec3 top, hor, bot, sunCol, sunDir; uniform float glow; varying vec3 vD; void main(){ vec3 d = normalize(vD); float t = d.y; vec3 c = t > 0.0 ? mix(hor, top, pow(min(1.0, t * 1.6), 0.7)) : mix(hor, bot, min(1.0, -t * 4.0)); float s = max(dot(d, normalize(sunDir)), 0.0); c += sunCol * (pow(s, 900.0) * 2.0 + pow(s, 12.0) * 0.28 * glow); gl_FragColor = vec4(c, 1.0); }" });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1100, 32, 16), mat); m.frustumCulled = false; m.renderOrder = -10; return m;
}
function mcStars(){ const n = 900, p = new Float32Array(n * 3), R = seeded(77); for (let i = 0; i < n; i++){ const a = R() * Math.PI * 2, y = 0.08 + R() * 0.92, r = Math.sqrt(1 - y * y); p.set([Math.cos(a) * r * 1000, y * 1000, Math.sin(a) * r * 1000], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); const s = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false })); s.frustumCulled = false; return s; }
function mcClouds(){ const R = seeded(55), list = [];
  for (let k = 0; k < 26; k++){ const cx = (R() - 0.5) * 900, cz = (R() - 0.5) * 900 - 100; for (let n = 0; n < 7; n++) list.push([cx + (R() - 0.5) * 40, 120, cz + (R() - 0.5) * 30, 12 + R() * 22, 4, 8 + R() * 16, MCT.cloud, 0, 0]); }
  const m = new THREE.Mesh(mcBoxes(list), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, fog: false, depthWrite: false })); m.frustumCulled = false; return m; }
function mcApplyTime(id){
  const m = MC_TIMES[id]; if (!m || !MC.on) return; MC.time = id;
  setWeather("mc_" + id);
  const u = MC.dome.material.uniforms; u.top.value.set(m.top); u.hor.value.set(m.hor); u.bot.value.set(m.bot); u.sunCol.value.set(m.sunCol); u.sunDir.value.set(...m.sun).normalize(); u.glow.value = id === "tun" ? 0.15 : 1;
  hemi.color.set(m.hemiSky).convertSRGBToLinear(); hemi.groundColor.set(m.hemiGnd).convertSRGBToLinear();
  SUN_OFF.set(...m.sun).normalize().multiplyScalar(80);
  MC.target = m;
  document.querySelectorAll("#mcTimeRow button").forEach(b => b.setAttribute("aria-pressed", b.dataset.t === id ? "true" : "false"));
}
function mcTick(dt){
  if (!MC.on || !MC.group) return; MC.t += dt; const m = MC.target || MC_TIMES.oltin, k = 1 - Math.exp(-dt * 1.8);
  MC.lanI = (MC.lanI ?? m.lan) + (m.lan - (MC.lanI ?? m.lan)) * k; MC.ffO = (MC.ffO ?? m.ff) + (m.ff - (MC.ffO ?? m.ff)) * k; MC.rayO = (MC.rayO ?? m.rays) + (m.rays - (MC.rayO ?? m.rays)) * k;
  MC.dome.position.copy(camera.position); if (MC.stars){ MC.stars.position.copy(camera.position); MC.stars.material.opacity += (m.stars - MC.stars.material.opacity) * k; MC.stars.visible = MC.stars.material.opacity > 0.02; }
  if (MC.clouds){ MC.clouds.position.x = (MC.t * 1.5) % 200; MC.clouds.material.opacity = 0.82 * (1 - (MC.stars ? MC.stars.material.opacity : 0) * 0.8); }
  MC.emMat.color.setScalar(m.em);
  if (MC.snowP){ const P = MC.snowP.geometry.attributes.position, S = MC.snowP.userData.seed; for (let i = 0; i < S.length; i++){ const s = S[i]; s[1] -= dt * s[3]; if (s[1] < 0) s[1] = 26 + Math.random() * 6; P.setXYZ(i, s[0] + Math.sin(MC.t * 0.7 + s[4]) * 0.9, s[1], s[2] + Math.cos(MC.t * 0.6 + s[4]) * 0.6); } P.needsUpdate = true; }
  if (MC.smoke) for (const sp of MC.smoke){ const u = (MC.t * 0.12 + sp.userData.ph) % 1; sp.position.set(sp.userData.x + u * 2.2 + Math.sin(u * 6 + sp.userData.ph * 9) * 0.3, sp.userData.y + u * 7, sp.userData.z + u * 0.8); sp.scale.setScalar(0.8 + u * 3.2); sp.material.opacity = 0.42 * (1 - u) * Math.min(1, u * 6); }
  if (MC.mist) for (const sp of MC.mist){ sp.material.opacity = (sp.userData.cloud ? 0.5 : 0.32) * (1 - (MC.stars ? MC.stars.material.opacity : 0) * 0.6) * (0.85 + Math.sin(MC.t * 0.5 + sp.userData.ph) * 0.15); if (sp.userData.cloud) sp.position.x += Math.sin(MC.t * 0.05 + sp.userData.ph) * dt * 0.6; }
  if (MC.fallTex) MC.fallTex.offset.y = (MC.fallTex.offset.y + dt * 1.6) % 1;
  // the nearest lanterns get real light
  MC.poolT -= dt; if (MC.poolT <= 0){ MC.poolT = 0.35; const c = controls.target, near = MC.lan.map(p => [p, (p[0] - c.x) ** 2 + (p[2] - c.z) ** 2 + (p[1] - c.y) ** 2 * 0.3]).sort((a, b) => a[1] - b[1]);
    MC.pool.forEach((L, i) => { const p = near[i] && near[i][0]; if (p) L.position.set(p[0], p[1] - 0.1, p[2]); L.userData.on = !!p && near[i][1] < 70 * 70; }); }
  MC.pool.forEach(L => { L.intensity = L.userData.on ? MC.lanI * (0.92 + Math.sin(MC.t * 7 + L.userData.k) * 0.05) : 0; });
  // fireflies drift, leaves fall
  if (MC.ff){ const P = MC.ff.geometry.attributes.position, S = MC.ff.userData.seed; for (let i = 0; i < S.length; i++){ const s = S[i];
      P.setXYZ(i, s[0] + Math.sin(MC.t * s[3] + s[4]) * 1.6, s[1] + Math.sin(MC.t * s[3] * 1.3 + s[4] * 2) * 0.7, s[2] + Math.cos(MC.t * s[3] * 0.8 + s[4]) * 1.6); }
    P.needsUpdate = true; MC.ff.material.opacity = MC.ffO * (0.75 + Math.sin(MC.t * 3) * 0.1); MC.ff.visible = MC.ffO > 0.03; }
  if (MC.fall){ const P = MC.fall.geometry.attributes.position, S = MC.fall.userData.seed; for (let i = 0; i < S.length; i++){ const s = S[i]; s[1] -= dt * s[3]; if (s[1] < 0.05) s[1] = 18 + Math.random() * 6;
      P.setXYZ(i, s[0] + Math.sin(MC.t * 1.3 + s[4]) * 0.8, s[1], s[2] + Math.cos(MC.t * 1.1 + s[4]) * 0.5); } P.needsUpdate = true; }
  if (MC.leafSets) for (const L of MC.leafSets){ const P = L.geometry.attributes.position, S = L.userData.seed;
    for (let i = 0; i < S.length; i++){ const s = S[i]; s[1] -= dt * s[3]; if (s[1] < s[5] + 0.05) s[1] = s[5] + 14 + Math.random() * 6; P.setXYZ(i, s[0] + Math.sin(MC.t * 1.3 + s[4]) * 0.9, s[1], s[2] + Math.cos(MC.t * 1.1 + s[4]) * 0.6); } P.needsUpdate = true; }
  // light shafts turn round their own axis to face the camera
  const sd = V3(...(MC.target || MC_TIMES.oltin).sun).normalize().add(V3(0, 1.3, 0)).normalize();
  for (const r of MC.rays){ r.material.opacity = MC.rayO; r.visible = MC.rayO > 0.01; const to = camera.position.clone().sub(r.position), zc = to.sub(sd.clone().multiplyScalar(to.dot(sd))).normalize(), xc = sd.clone().cross(zc);
    r.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xc, sd, zc)); }
}
async function mcEnter(){
  const tok = KIT.tok; MC.on = true;
  await new Promise(r => setTimeout(r, 30));
  if (!MC.built){
    mcAtlas(); mcTypes(); const t0 = performance.now(); const gen = mcGenerate(); await new Promise(r => setTimeout(r, 0));
    const chunks = mcMesh(); await new Promise(r => setTimeout(r, 0));
    MC.built = { gen, chunks, coll: mcColliders(), mount: mcMountains(), ms: Math.round(performance.now() - t0) };
  }
  if (tok !== KIT.tok || !MC.on) return;
  const tex = MC.tex, G = new THREE.Group(); G.name = "mc_world";
  if (!MC.opMat){
    MC.opMat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.92, metalness: 0 });
    MC.glMat = new THREE.MeshStandardMaterial({ map: MC.texP, vertexColors: true, roughness: 0.15, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    MC.emMat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, toneMapped: false });
    MC.plMat = new THREE.MeshStandardMaterial({ map: MC.texP, vertexColors: true, roughness: 1, metalness: 0, alphaTest: 0.5, side: THREE.DoubleSide });
    MC.mtMat = new THREE.MeshLambertMaterial({ map: tex, vertexColors: true });
    const rep = name => { const t = new THREE.CanvasTexture(MC.tileCv[name]); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; return t; };
    MC.grMat = new THREE.MeshStandardMaterial({ map: rep("grass"), vertexColors: true, roughness: 0.95, metalness: 0 });
    MC.snMat = new THREE.MeshStandardMaterial({ map: rep("snow"), vertexColors: true, roughness: 0.8, metalness: 0 });
  }
  if (!MC.geos){ MC.geos = MC.built.chunks.slice(); MC.built.chunks = null;
    MC.geos.push(["box", "op", mcBoxes(MC.built.gen.BX)], ["ebox", "em", mcBoxes(MC.built.gen.EB)], ["plants", "pl", mcPlants(MC.built.gen.P)], ["mount", "mt", MC.built.mount]); }
  const matOf = { op: MC.opMat, gl: MC.glMat, em: MC.emMat, pl: MC.plMat, mt: MC.mtMat, gr: MC.grMat, sn: MC.snMat };
  for (const [key, kind, geo] of MC.geos){ const m = new THREE.Mesh(geo, matOf[kind]); m.name = (kind === "pl" || kind === "mt" ? "Ground_" : "mc_") + key; m.castShadow = kind === "op" || kind === "pl"; m.receiveShadow = kind !== "em" && kind !== "mt"; if (geo.userData.center) m.userData.center = geo.userData.center; G.add(m); }
  MC.dome = MC.dome || mcDome(); G.add(MC.dome); MC.stars = MC.stars || mcStars(); G.add(MC.stars); MC.clouds = MC.clouds || mcClouds(); G.add(MC.clouds);
  // fireflies + falling golden leaves
  if (!MC.ff){ const S = [], R = seeded(8); for (const [cx, cy, cz, rx, ry, rz, n] of MC.built.gen.FF) for (let i = 0; i < n; i++) S.push([cx + (R() - 0.5) * 2 * rx, 0.4 + R() * ry * 2, cz + (R() - 0.5) * 2 * rz, 0.3 + R() * 0.8, R() * 6.28]);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(S.length * 3), 3));
    MC.ff = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.55, map: glowTex(), color: 0xfff1a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); MC.ff.userData.seed = S; MC.ff.frustumCulled = false; }
  if (!MC.fall){ const S = [], R = seeded(9); for (let i = 0; i < 500; i++) S.push([(R() - 0.5) * 34, R() * 22, -18 - R() * 150, 0.5 + R() * 0.6, R() * 6.28]);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(S.length * 3), 3));
    const cv = document.createElement("canvas"); cv.width = cv.height = 8; const cx = cv.getContext("2d"); cx.fillStyle = "#f2c531"; cx.fillRect(1, 2, 6, 4); cx.fillStyle = "#d9a515"; cx.fillRect(1, 5, 6, 1);
    const tx = new THREE.CanvasTexture(cv); tx.magFilter = THREE.NearestFilter;
    MC.fall = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, map: tx, transparent: true, alphaTest: 0.3 })); MC.fall.userData.seed = S; MC.fall.frustumCulled = false; }
  G.add(MC.ff); G.add(MC.fall);
  // yangi zonalarda tushayotgan qizil va to'q sariq barglar (har to'plam o'z joyida, yerga tekkach qayta tepaga chiqadi)
  if (!MC.leafSets){ MC.leafSets = []; const R = seeded(19);
    const groundAt = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z); for (let y = 70; y > -3; y--){ const t = mcGet(ix, y, iz); if (t && !(mcTypes()[t] || {}).leaf) return y + 1; } return 0; };
    for (const [cx, cz, rx, rz, n, col] of (MC.built.gen.LEAVES || [])){ const S = [];
      for (let i = 0; i < n; i++){ const x = cx + (R() - 0.5) * 2 * rx, z = cz + (R() - 0.5) * 2 * rz, g = groundAt(x, z); S.push([x, g + R() * 16, z, 0.5 + R() * 0.7, R() * 6.28, g]); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(S.length * 3), 3));
      const cv = document.createElement("canvas"); cv.width = cv.height = 8; const c2 = cv.getContext("2d"); c2.fillStyle = col; c2.fillRect(1, 2, 6, 4); c2.fillStyle = "rgba(0,0,0,0.25)"; c2.fillRect(1, 5, 6, 1);
      const tx = new THREE.CanvasTexture(cv); tx.magFilter = THREE.NearestFilter;
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.24, map: tx, transparent: true, alphaTest: 0.3 })); pts.userData.seed = S; pts.frustumCulled = false; MC.leafSets.push(pts); } }
  MC.leafSets.forEach(p => G.add(p));
  if (!MC.rays.length){ const tx = rayTex(); for (const [x, z] of MC.built.gen.RAYS) for (let k = 0; k < 2; k++){ const r = new THREE.Mesh(new THREE.PlaneGeometry(4 + k * 3, 46), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.2, side: THREE.DoubleSide, fog: false }));
    r.position.set(x + k * 5, 18, z + k * 3); MC.rays.push(r); } }
  MC.rays.forEach(r => G.add(r));
  // snow falling over the snowy wood, chimney smoke, waterfall, spray and low clouds
  const gen = MC.built.gen;
  if (!MC.snowP){ const S = [], R = seeded(12), [ax, az, bx, bz] = MC.snowZone || [-176, -312, -60, -184]; for (let i = 0; i < 1600; i++) S.push([ax + R() * (bx - ax), R() * 30, az + R() * (bz - az), 0.6 + R() * 0.8, R() * 6.28]);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(S.length * 3), 3));
    MC.snowP = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.2, map: glowTex(), color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.9 })); MC.snowP.userData.seed = S; MC.snowP.frustumCulled = false; }
  G.add(MC.snowP);
  const softTex = MC.softTex || (MC.softTex = (() => { const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(0.5, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })());
  if (!MC.smoke){ MC.smoke = []; for (const [x, y, z] of gen.SMOKE) for (let k = 0; k < 10; k++){ const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xb8bcc4, transparent: true, depthWrite: false, opacity: 0.4 })); sp.userData = { x, y, z, ph: k / 10 }; MC.smoke.push(sp); } }
  MC.smoke.forEach(s => G.add(s));
  if (!MC.mist){ MC.mist = []; for (const [x, y, z] of gen.MIST){ const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.35 })); sp.position.set(x, y + 1.5, z); sp.scale.setScalar(6); sp.userData.ph = Math.random() * 6; MC.mist.push(sp); }
    for (const [x, y, z, sc] of gen.CLOUDS) for (let k = 0; k < 4; k++){ const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.55 })); sp.position.set(x + (k - 1.5) * sc * 0.35, y + (k % 2) * 4, z + (k % 3) * 6); sp.scale.set(sc, sc * 0.45, 1); sp.userData.ph = Math.random() * 6; sp.userData.cloud = true; MC.mist.push(sp); } }
  MC.mist.forEach(s => G.add(s));
  if (!MC.falls){ MC.falls = []; const cv = document.createElement("canvas"); cv.width = 32; cv.height = 128; const g = cv.getContext("2d"), R = seeded(4);
    for (let x = 0; x < 32; x++){ const b = 170 + Math.floor(R() * 70); for (let y = 0; y < 128; y++){ const v = Math.min(255, b + Math.floor(R() * 40) + (R() < 0.08 ? 60 : 0)); g.fillStyle = `rgba(${v - 20},${v},${255},${0.55 + R() * 0.35})`; g.fillRect(x, y, 1, 1); } }
    const tx = new THREE.CanvasTexture(cv); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.magFilter = THREE.NearestFilter; MC.fallTex = tx;
    for (const [x, y, z, w, h] of gen.FALLS){ tx.repeat.set(1, h / 6); const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      m.position.set(x, y - h / 2, z); MC.falls.push(m); const m2 = m.clone(); m2.position.z += 0.6; m2.scale.x = 0.8; MC.falls.push(m2); } }
  MC.falls.forEach(f => G.add(f));
  MC.lan = MC.built.gen.LAN; MC.pool = [];
  for (let i = 0; i < 8; i++){ const L = new THREE.PointLight(0xffb45a, 0, 11, 2); L.userData.k = i; L.userData.on = false; MC.pool.push(L); G.add(L); }
  KIT.group.add(G); MC.group = G;
  wcSet(MC.built.coll.concat(MC.built.gen.XC || []), 0, 0); setLimit(350); MC.maxD = MC.maxD || controls.maxDistance; controls.maxDistance = 260;
  MC.save = MC.save || { sh: { l: sun.shadow.camera.left, r: sun.shadow.camera.right, t: sun.shadow.camera.top, b: sun.shadow.camera.bottom, f: sun.shadow.camera.far }, hs: hemi.color.getHex(), hg: hemi.groundColor.getHex(), bias: sun.shadow.bias, nb: sun.shadow.normalBias };
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, far: 200 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  $("mcTimeRow").hidden = false;
  MC.lanI = undefined; MC.ffO = undefined; MC.rayO = undefined;
  mcApplyTime(MC.time);
  camera.position.set(0, 3.4, 17); controls.target.set(0, 4.2, -24); camera.lookAt(controls.target); controls.update && controls.update();
  return MC.built;
}
function mcLeave(){
  if (!MC.on) return; MC.on = false; MC.group = null; MC.pool = [];
  if (MC.save){ Object.assign(sun.shadow.camera, { left: MC.save.sh.l, right: MC.save.sh.r, top: MC.save.sh.t, bottom: MC.save.sh.b, far: MC.save.sh.f }); sun.shadow.camera.updateProjectionMatrix();
    hemi.color.setHex(MC.save.hs); hemi.groundColor.setHex(MC.save.hg); sun.shadow.bias = MC.save.bias; sun.shadow.normalBias = MC.save.nb; }
  SUN_OFF.set(5, 10, 7); $("mcTimeRow").hidden = true; if (MC.maxD) controls.maxDistance = MC.maxD;
  setWeather(baseWeather && WX[baseWeather] && !/^mc_/.test(baseWeather) ? baseWeather : "clear");
  camera.position.set(0, 2.6, 11); controls.target.set(0, 0.9, 0); camera.lookAt(controls.target); controls.update && controls.update();
}


/* ---- 📍 kubik olamdagi joylarga tez o'tish ---- */
const MC_SPOTS = [
  ["🏛 Markaz", [0, 3.4, 17], [0, 4.2, -24]],
  ["🏮 Fonarli xiyobon", [0, 3.4, 75], [0, 3.4, 118]],
  ["🌸 Gulli kamar", [0, 2.2, 179], [0, 2.8, 205]],
  ["🌷 Lola dalasi", [40, 16, 160], [95, 4, 205]],
  ["🍁 Kuzgi vodiy", [-98, 62, 112], [-98, 14, 232]],
  ["🏔 Tog' vodiysi", [122, 12, -150], [122, 10, -230]],
  ["🏞 Tog' ko'li", [0, 6, -205], [0, 2, -250]]
];
{ const row = $("mcTimeRow");
  if (row){ const r2 = document.createElement("div"); r2.className = "row"; r2.id = "mcSpotRow"; r2.hidden = true;
    r2.innerHTML = `<span class="tl">📍 Joyga o'tish:</span>`;
    for (const [n, p, t] of MC_SPOTS){ const b = document.createElement("button"); b.className = "small"; b.textContent = n;
      b.onclick = () => { if (!MC.on) return; camera.position.set(...p); controls.target.set(...t); camera.lookAt(controls.target); controls.update && controls.update(); setMsg("envMsg", n + " — kamera shu yerga o'tdi.", "ok"); };
      r2.appendChild(b); }
    row.after(r2);
    new MutationObserver(() => { r2.hidden = row.hidden; }).observe(row, { attributes: true, attributeFilter: ["hidden"] }); } }
