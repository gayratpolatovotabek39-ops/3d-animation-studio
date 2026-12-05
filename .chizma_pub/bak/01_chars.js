/* ================= world registries ================= */
const chars = [], cast = [], things = [], chunks = [], pickMeshes = [];
let now = 0, shake = 0, selected = null;
let viewMode = "free", player = null, runLock = false, scriptPov = null; const keys = {};
const NAT = { cache: {}, decor: [], env: null, groundTex: {}, ground: "chizma" };

/* ================= characters (sheet figures 1, 2, 3 → A, B, C) ================= */
const DEFS = [
  // first row of the reference sheet, left to right
  { letter:"A", tint:0xd9473f, headR:0.105, neck:[0.09,0.035], chest:[0.15,0.15,0.10], waist:[0.21,0.085], hips:[0.19,0.13,0.13], sh:0.17, up:[0.26,0.042,0.034], fo:[0.25,0.034,0.03], hand:0.04, hipX:0.1, th:[0.42,0.105,0.068], sn:[0.43,0.055,0.17], foot:[0.06,0.06,0.03] },
  { letter:"B", tint:0xe8873a, headR:0.115, neck:[0.06,0.055], chest:[0.22,0.19,0.14], waist:[0.14,0.13], hips:[0.17,0.12,0.13], sh:0.25, up:[0.24,0.055,0.045], fo:[0.23,0.055,0.085], hand:0.075, hipX:0.1, th:[0.30,0.095,0.07], sn:[0.33,0.07,0.12], foot:[0.13,0.08,0.045] },
  { letter:"C", tint:0xe6c23a, headR:0.1, neck:[0.1,0.03], chest:[0.13,0.14,0.09], waist:[0.2,0.07], hips:[0.15,0.11,0.11], sh:0.15, up:[0.28,0.035,0.03], fo:[0.27,0.03,0.026], hand:0.035, hipX:0.085, th:[0.49,0.08,0.052], sn:[0.49,0.05,0.04], foot:[0.13,0.04,0.035] },
  { letter:"D", tint:0x4caf50, headR:0.1, neck:[0.08,0.035], chest:[0.14,0.13,0.09], waist:[0.17,0.075], hips:[0.21,0.15,0.14], sh:0.16, up:[0.25,0.04,0.032], fo:[0.24,0.032,0.028], hand:0.038, hipX:0.11, th:[0.40,0.12,0.075], sn:[0.40,0.06,0.13], foot:[0.06,0.06,0.03] },
  { letter:"E", tint:0x3f7fd9, headR:0.11, neck:[0.05,0.04], chest:[0.14,0.13,0.10], waist:[0.12,0.08], hips:[0.15,0.11,0.11], sh:0.16, up:[0.20,0.04,0.035], fo:[0.19,0.036,0.04], hand:0.045, hipX:0.09, th:[0.28,0.08,0.06], sn:[0.30,0.06,0.16], foot:[0.06,0.06,0.03] },
  { letter:"F", tint:0x7b4fc9, headR:0.1, neck:[0.1,0.04], chest:[0.20,0.17,0.12], waist:[0.2,0.1], hips:[0.24,0.16,0.15], sh:0.24, up:[0.30,0.06,0.05], fo:[0.30,0.05,0.04], hand:0.05, hipX:0.13, th:[0.48,0.14,0.09], sn:[0.46,0.08,0.17], foot:[0.08,0.07,0.04] },
  { letter:"G", tint:0xc2399a, headR:0.1, neck:[0.07,0.03], chest:[0.12,0.12,0.09], waist:[0.16,0.065], hips:[0.16,0.12,0.11], sh:0.14, up:[0.22,0.035,0.03], fo:[0.21,0.03,0.026], hand:0.035, hipX:0.09, th:[0.32,0.08,0.06], sn:[0.34,0.05,0.15], foot:[0.05,0.05,0.03] },
  { letter:"H", tint:0x2aa69a, headR:0.1, neck:[0.12,0.03], chest:[0.13,0.16,0.09], waist:[0.24,0.07], hips:[0.13,0.10,0.10], sh:0.15, up:[0.32,0.033,0.028], fo:[0.30,0.028,0.024], hand:0.04, hipX:0.08, th:[0.56,0.07,0.05], sn:[0.56,0.045,0.035], foot:[0.16,0.04,0.03] },
  { letter:"I", tint:0x9b6bd6, headR:0.1, neck:[0.09,0.03], chest:[0.13,0.13,0.09], waist:[0.19,0.07], hips:[0.15,0.11,0.10], sh:0.15, up:[0.27,0.035,0.03], fo:[0.26,0.03,0.03], hand:0.04, hipX:0.085, th:[0.44,0.075,0.055], sn:[0.44,0.055,0.12], foot:[0.06,0.05,0.03] },
  { letter:"J", tint:0x6f9b3a, headR:0.11, neck:[0.07,0.05], chest:[0.19,0.17,0.12], waist:[0.17,0.11], hips:[0.20,0.13,0.13], sh:0.22, up:[0.27,0.055,0.045], fo:[0.26,0.045,0.04], hand:0.05, hipX:0.12, th:[0.45,0.11,0.085], sn:[0.45,0.085,0.10], foot:[0.12,0.07,0.04] },
  { letter:"K", tint:0xd8603a, headR:0.105, neck:[0.08,0.045], chest:[0.18,0.17,0.12], waist:[0.2,0.1], hips:[0.18,0.13,0.12], sh:0.21, up:[0.29,0.05,0.045], fo:[0.28,0.045,0.04], hand:0.05, hipX:0.11, th:[0.50,0.10,0.08], sn:[0.50,0.08,0.085], foot:[0.13,0.06,0.04] },
  { letter:"L", tint:0x34406b, headR:0.1, neck:[0.08,0.045], chest:[0.20,0.16,0.11], waist:[0.2,0.08], hips:[0.15,0.11,0.11], sh:0.23, up:[0.30,0.05,0.04], fo:[0.29,0.042,0.05], hand:0.055, hipX:0.1, th:[0.52,0.085,0.06], sn:[0.52,0.06,0.07], foot:[0.12,0.05,0.035] },
  { letter:"M", tint:0xc99a2e, headR:0.1, neck:[0.06,0.04], chest:[0.17,0.18,0.14], waist:[0.13,0.17], hips:[0.23,0.17,0.17], sh:0.18, up:[0.22,0.045,0.04], fo:[0.20,0.04,0.035], hand:0.045, hipX:0.12, th:[0.36,0.13,0.08], sn:[0.36,0.075,0.10], foot:[0.07,0.07,0.04] },
  { letter:"N", tint:0x9c2f57, headR:0.13, neck:[0.04,0.04], chest:[0.13,0.12,0.10], waist:[0.1,0.09], hips:[0.17,0.13,0.13], sh:0.15, up:[0.17,0.045,0.04], fo:[0.16,0.04,0.045], hand:0.05, hipX:0.09, th:[0.22,0.09,0.07], sn:[0.22,0.07,0.10], foot:[0.07,0.06,0.035] },
  { letter:"O", tint:0x2fb3c9, headR:0.1, neck:[0.1,0.035], chest:[0.15,0.15,0.10], waist:[0.22,0.08], hips:[0.15,0.11,0.11], sh:0.17, up:[0.34,0.04,0.035], fo:[0.34,0.035,0.07], hand:0.06, hipX:0.09, th:[0.50,0.08,0.06], sn:[0.50,0.06,0.10], foot:[0.06,0.06,0.03] }
];

/* ================= creatures from the sketch sheet (numbered 1–8, letters M1–M8) ================= */
function spikeMesh(mat, len, r){ const g = new THREE.ConeGeometry(r, len, 10); g.translate(0, len / 2, 0); return outline(new THREE.Mesh(g, mat), 1.1); }
function inkLine(points, ink){ const g = new THREE.BufferGeometry().setFromPoints(points.map(p => V3(p[0], p[1], p[2] || 0))); return new THREE.Line(g, new THREE.LineBasicMaterial({ color: ink })); }
function antennae(x, len){ const { add, j, mat, d } = x; for (const s of [1, -1]){ const g = new THREE.Group(); g.rotation.set(-0.5, 0, s * 0.45); add(j.head, g, s * d.headR * 0.4, d.headR * 1.9, d.headR * 0.2);
  const t1 = tube(mat, len * 0.55, 0.008, 0.008).rotateX(Math.PI); g.add(t1); const g2 = new THREE.Group(); g2.position.y = len * 0.55; g2.rotation.set(-0.6, 0, s * 0.5); g.add(g2); g2.add(tube(mat, len * 0.45, 0.007, 0.004).rotateX(Math.PI)); } }
function wingShape(span, drop, jag){
  const sh = new THREE.Shape(); sh.moveTo(0, 0.05); sh.quadraticCurveTo(span * 0.45, span * 0.55, span, span * 0.42);
  const n = jag; for (let i = 1; i <= n; i++){ const u = 1 - i / n; const x = span * u, y = -drop * Math.sin(Math.PI * (1 - u) * 0.9) * (0.65 + 0.35 * (i % 2)); sh.lineTo(x + span * 0.05, y + 0.08); sh.lineTo(x, y); }
  sh.lineTo(0, -0.1); return sh; }
function wings(x, span, drop, jag, flapAmp){
  const { c, add, j, d } = x, ink = c.inkHex; const wm = new THREE.MeshToonMaterial({ color: shade(d.tint, 0.96), gradientMap: grad, side: THREE.DoubleSide, transparent: true, opacity: 0.93 });
  const ws = [];
  for (const s of [1, -1]){
    const pivot = new THREE.Group(); add(j.chest, pivot, s * 0.05, d.chest[1] * 1.15, -d.chest[2] * 0.9);
    const shp = wingShape(span, drop, jag), geo = new THREE.ShapeGeometry(shp); const m = new THREE.Mesh(geo, wm); m.castShadow = true;
    const holder = new THREE.Group(); holder.scale.x = s; holder.add(m);
    const pts = shp.getPoints(40).map(p => V3(p.x, p.y, 0)); pts.push(pts[0].clone()); holder.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: ink })));
    for (let i = 1; i <= 5; i++){ const u = i / 6; holder.add(inkLine([[0, 0], [span * (0.25 + 0.75 * u), span * 0.4 * (1 - u) - drop * 0.55 * u]], ink)); }
    pivot.add(holder); m.userData.pick = c; pickMeshes.push(m); ws.push({ pivot, s }); }
  c.anim.push(cc => { const fast = cc.flying || cc.jumpY > 0.02 || (cc.action && cc.action.isJump); const sp = fast ? 16 : 3.2, a = fast ? flapAmp : flapAmp * 0.3;
    for (const w of ws){ w.pivot.rotation.y = w.s * (-0.35 - a * (0.5 + 0.5 * Math.sin(now * sp))); w.pivot.rotation.z = w.s * 0.12; } });
}
const MON_INK = 0x2a2d33;
const MONSTERS = [
  { letter:"M1", tag:"1", monster:true, name:"to'rt qo'lli dev", tint:0xebe6dc, ink:MON_INK, scale:1.35, bulk:1.25, headR:0.085, headShape:[1, 1.25, 1.05], neck:[0.04,0.07], chest:[0.27,0.2,0.16], waist:[0.13,0.15], hips:[0.19,0.13,0.14], sh:0.3, up:[0.27,0.08,0.065], fo:[0.25,0.072,0.08], hand:0.085, hipX:0.12, th:[0.36,0.13,0.09], sn:[0.36,0.085,0.1], foot:[0.13,0.07,0.04],
    extra(x){ const { c, d, add, joint, limb, ell, j } = x; const arms = [];
      for (const [side, s] of [["L", 1], ["R", -1]]){ const sh = joint(null, j.chest, s * d.sh * 0.86, d.chest[1] * 0.55, -0.02); add(sh, ell(0.07, 0.07, 0.07)); add(sh, limb(d.up[0] * 0.92, 0.07, 0.058));
        const el = joint(null, sh, 0, -d.up[0] * 0.92, 0); add(el, limb(d.fo[0] * 0.92, 0.062, 0.07)); add(el, ell(d.hand * 0.85, d.hand, d.hand * 0.9), 0, -d.fo[0] * 0.92 - d.hand * 0.6, 0); arms.push({ sh, el, side, s }); }
      c.anim.push(cc => { for (const a of arms){ const u = cc.cur["sh" + a.side], e = cc.cur["el" + a.side]; a.sh.rotation.set((u[0] * 0.8 + 12) * DEG, u[1] * DEG, (u[2] * 0.8 + a.s * 16) * DEG); a.el.rotation.set((e[0] * 0.9 - 10) * DEG, 0, 0); } }); } },
  { letter:"M2", tag:"2", monster:true, name:"tikanli zirhli dev", tint:0xe2ded4, ink:MON_INK, scale:1.4, bulk:1.25, headR:0.09, headShape:[1, 1.05, 1], neck:[0.03,0.08], chest:[0.26,0.21,0.16], waist:[0.14,0.15], hips:[0.2,0.13,0.14], sh:0.31, up:[0.26,0.085,0.07], fo:[0.25,0.08,0.09], hand:0.09, hipX:0.12, th:[0.36,0.12,0.09], sn:[0.37,0.09,0.11], foot:[0.13,0.08,0.045],
    extra(x){ const { add, j, mat, d } = x;
      for (const s of [1, -1]){ add(j["sh" + (s > 0 ? "L" : "R")], spikeMesh(mat, 0.26, 0.06).rotateZ(-s * 0.35), 0, 0.06, 0); add(j["sh" + (s > 0 ? "L" : "R")], spikeMesh(mat, 0.18, 0.05).rotateZ(-s * 0.9), s * 0.06, 0, -0.03);
        add(j.chest, spikeMesh(mat, 0.34, 0.07).rotateX(-1.15).rotateZ(-s * 0.25), s * 0.1, d.chest[1] * 1.1, -d.chest[2] * 0.75);
        add(j["el" + (s > 0 ? "L" : "R")], boxMesh(mat, 0.2, d.fo[0] * 0.75, 0.2, 1.06), 0, -d.fo[0] * 0.45, 0);
        add(j["el" + (s > 0 ? "L" : "R")], spikeMesh(mat, 0.12, 0.035).rotateZ(-s * 1.4), s * 0.09, -d.fo[0] * 0.35, 0); }
      add(j.chest, spikeMesh(mat, 0.3, 0.07).rotateX(-1.3), 0, d.chest[1] * 0.75, -d.chest[2] * 0.95);
      add(j.head, spikeMesh(mat, 0.16, 0.045), 0, d.headR * 2.0, 0); add(j.head, spikeMesh(mat, 0.1, 0.03).rotateZ(0.7), 0.06, d.headR * 1.8, 0); add(j.head, spikeMesh(mat, 0.1, 0.03).rotateZ(-0.7), -0.06, d.headR * 1.8, 0); } },
  { letter:"M3", tag:"3", monster:true, name:"qanotli maxluq", tint:0xe3ded6, ink:MON_INK, scale:1.2, headR:0.085, headShape:[0.95, 1.2, 1], neck:[0.1,0.03], chest:[0.13,0.15,0.09], waist:[0.2,0.06], hips:[0.13,0.1,0.09], sh:0.14, up:[0.3,0.03,0.026], fo:[0.3,0.025,0.02], hand:0.035, hipX:0.08, th:[0.48,0.06,0.042], sn:[0.5,0.04,0.03], foot:[0.12,0.035,0.03],
    extra(x){ antennae(x, 0.24); wings(x, 1.15, 0.85, 7, 0.9); } },
  { letter:"M4", tag:"4", monster:true, name:"hasharot maxluq", tint:0xe6e1d8, ink:MON_INK, scale:0.95, headR:0.08, headShape:[1, 0.85, 1.25], neck:[0.07,0.025], chest:[0.11,0.12,0.09], waist:[0.12,0.045], hips:[0.11,0.08,0.09], sh:0.12, up:[0.25,0.022,0.02], fo:[0.27,0.018,0.012], hand:0.022, hipX:0.07, th:[0.36,0.028,0.022], sn:[0.4,0.02,0.01], foot:[0.06,0.02,0.02],
    post:{ spine:[30,0,0], neck:[-12,0,0], head:[-18,0,0] },
    extra(x){ const { c, add, j, mat, d, ell } = x; antennae(x, 0.32);
      add(j.spine, ell(0.13, 0.11, 0.2), 0, -0.04, -0.2);
      const legs = [];
      for (const s of [1, -1]) for (const k of [0, 1]){ const root = new THREE.Group(); add(c.hips, root, s * 0.06, 0.02, k ? -0.12 : 0.08);
        const fem = new THREE.Group(); fem.rotation.set(0, 0, s * 1.9); root.add(fem); fem.add(tube(mat, 0.3, 0.02, 0.016));
        const tib = new THREE.Group(); tib.position.y = -0.3; tib.rotation.z = -s * 2.2; fem.add(tib); tib.add(tube(mat, 0.42, 0.016, 0.006));
        root.traverse(o => { if (o.isMesh && !o.userData.isInk){ o.userData.pick = c; pickMeshes.push(o); } }); legs.push({ root, s, k }); }
      wings(x, 0.45, 0.2, 4, 0.5);
      c.anim.push(cc => { const ph = cc.cur.hipL[0] * DEG * 1.4; for (const l of legs) l.root.rotation.y = (l.k ? 1 : -1) * l.s * ph * 0.8 + (l.k ? 0.5 : -0.5) * l.s; }); } },
  { letter:"M5", tag:"5", monster:true, name:"tosh golem", tint:0xd9d5ce, ink:MON_INK, scale:1.3, bulk:1.35, headR:0.075, headShape:[1.1, 1, 1], neck:[0.0,0.05], chest:[0.27,0.21,0.18], waist:[0.1,0.16], hips:[0.19,0.13,0.14], sh:0.33, up:[0.26,0.11,0.1], fo:[0.27,0.12,0.14], hand:0.16, hipX:0.12, th:[0.24,0.11,0.1], sn:[0.24,0.1,0.11], foot:[0.15,0.1,0.06],
    post:{ spine:[12,0,0], head:[-10,0,0], drop:-0.02 },
    extra(x){ const { add, j, ell } = x; for (const s of ["L","R"]) add(j["sh" + s], ell(0.17, 0.15, 0.16), 0, 0.05, 0); } },
  { letter:"M6", tag:"6", monster:true, name:"robot", tint:0xe7e9ed, ink:MON_INK, scale:1.3, bulk:1.2, boxy:true, headBox:true, headR:0.1, headShape:[1, 1.15, 1.05], neck:[0.05,0.05], chest:[0.2,0.17,0.13], waist:[0.14,0.11], hips:[0.17,0.11,0.11], sh:0.26, up:[0.25,0.06,0.055], fo:[0.25,0.07,0.075], hand:0.07, hipX:0.11, th:[0.38,0.08,0.07], sn:[0.4,0.08,0.09], foot:[0.15,0.07,0.05],
    extra(x){ const { add, j, d } = x; const dark = toon(0x4a525e);
      add(j.head, boxMesh(dark, d.headR * 1.6, d.headR * 0.32, 0.02, 1.05), 0, d.headR * 1.2, d.headR * 1.05);
      for (const s of ["L","R"]) add(j["sh" + s], boxMesh(toon(d.tint), 0.22, 0.13, 0.2, 1.05), 0, 0.05, 0);
      for (const s of [1, -1]) add(j.chest, cylMesh(dark, 0.05, 0.06, 0.32, 12), s * 0.08, d.chest[1] * 0.9, -d.chest[2] * 1.9); } },
  { letter:"M7", tag:"7", monster:true, name:"toshbaqa maxluq", tint:0xd8d3c4, ink:MON_INK, scale:1.25, bulk:1.3, headR:0.08, headShape:[1, 0.95, 1.15], neck:[0.06,0.06], chest:[0.22,0.18,0.16], waist:[0.12,0.13], hips:[0.18,0.13,0.14], sh:0.25, up:[0.3,0.07,0.06], fo:[0.32,0.065,0.075], hand:0.08, hipX:0.12, th:[0.28,0.11,0.08], sn:[0.28,0.08,0.09], foot:[0.13,0.08,0.04],
    post:{ spine:[38,0,0], chest:[8,0,0], neck:[-30,0,0], head:[-20,0,0], shL:[-25,0,0], shR:[-25,0,0] },
    extra(x){ const { c, add, j, d } = x; const shellMat = toon(0xcac2ac);
      const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), shellMat); shell.scale.set(0.42, 0.36, 0.5); outline(shell, 1.06);
      const g = new THREE.Group(); g.add(shell); g.rotation.x = -1.35; add(j.chest, g, 0, d.chest[1] * 0.8, -0.06);
      for (let i = 1; i <= 3; i++){ const a = i * 0.36; const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 4, 40), new THREE.MeshBasicMaterial({ color: c.inkHex })); ring.rotation.x = Math.PI / 2; ring.scale.set(Math.sin(a) * 1.01, Math.sin(a) * 1.01, 1); ring.position.y = Math.cos(a); shell.add(ring); }
      for (let i = 0; i < 6; i++){ const a = i / 6 * Math.PI * 2; shell.add(inkLine([[0, 1, 0], [Math.cos(a) * 0.55, 0.83, Math.sin(a) * 0.55], [Math.cos(a), 0.05, Math.sin(a)]], c.inkHex)); } } },
  { letter:"M8", tag:"8", monster:true, name:"dumli yirtqich", tint:0xdcd5c6, ink:MON_INK, scale:1.4, bulk:1.25, headR:0.1, headShape:[1.05, 0.95, 1.1], neck:[0.05,0.08], chest:[0.25,0.2,0.16], waist:[0.14,0.14], hips:[0.19,0.13,0.14], sh:0.28, up:[0.27,0.08,0.065], fo:[0.28,0.07,0.07], hand:0.08, hipX:0.12, th:[0.32,0.12,0.09], sn:[0.34,0.08,0.06], foot:[0.15,0.07,0.04],
    post:{ spine:[24,0,0], neck:[-14,0,0], head:[-14,0,0], hipL:[-12,0,0], hipR:[-12,0,0], knL:[18,0,0], knR:[18,0,0], drop:-0.04 },
    extra(x){ const { c, add, j, mat, d, ell } = x; const hr = d.headR;
      add(j.head, ell(hr * 0.6, hr * 0.45, hr * 0.7), 0, hr * 0.85, hr * 0.85);
      const jaw = new THREE.Group(); add(j.head, jaw, 0, hr * 0.55, hr * 0.4); jaw.rotation.x = 0.45; jaw.add(ellipsoid(mat, hr * 0.5, hr * 0.18, hr * 0.62)); jaw.children[0].position.z = hr * 0.45;
      const tooth = toon(0xffffff); for (const s of [1, -1]){ add(j.head, spikeMesh(tooth, hr * 0.35, hr * 0.08).rotateX(Math.PI), s * hr * 0.3, hr * 0.6, hr * 1.25); add(j.head, spikeMesh(mat, hr * 0.5, hr * 0.18).rotateZ(-s * 0.4), s * hr * 0.6, hr * 1.8, -hr * 0.2); }
      const segs = []; let parent = new THREE.Group(); add(c.hips, parent, 0, 0.0, -d.hips[2] * 0.85); const N = 10, L = 0.14;
      for (let i = 0; i < N; i++){ const g = new THREE.Group(); if (i) g.position.y = -L; parent.add(g); const r0 = 0.085 * (1 - i / N) + 0.02, r1 = 0.085 * (1 - (i + 1) / N) + 0.02; g.add(tube(mat, L, r0, r1)); segs.push(g); parent = g; }
      segs.forEach(g => g.traverse(o => { if (o.isMesh && !o.userData.isInk){ o.userData.pick = c; pickMeshes.push(o); } }));
      c.anim.push(cc => { segs.forEach((g, i) => { g.rotation.x = (i === 0 ? 75 : -14 - i * 2.2) * DEG + Math.sin(now * 2.4 - i * 0.55) * 0.08; g.rotation.z = Math.sin(now * 1.7 - i * 0.4) * 0.12 * (i / N); }); });
      c.jaw = jaw; c.anim.push(cc => { jaw.rotation.x = 0.35 + (cc.lastFight > now - 4 ? 0.25 + 0.15 * Math.sin(now * 9) : 0.05 * Math.sin(now * 2)); }); } }
];
DEFS.push(...MONSTERS);
/* 9: Mixamo "Mutant" — real skinned model with its own animations; an invisible rig underneath carries the game logic */
const MUTANT_DEF = { letter:"M9", tag:"9", monster:true, glb:true, name:"Mutant (Mixamo)", tint:0x6b6f75, ink:0x2a2d33, scale:1.32, bulk:1.25, headR:0.1, neck:[0.06,0.06], chest:[0.22,0.18,0.14], waist:[0.17,0.12], hips:[0.18,0.13,0.13], sh:0.24, up:[0.27,0.07,0.06], fo:[0.26,0.06,0.06], hand:0.07, hipX:0.1, th:[0.4,0.11,0.08], sn:[0.4,0.08,0.08], foot:[0.12,0.07,0.04] };
MONSTERS.push(MUTANT_DEF); DEFS.push(MUTANT_DEF);
/* Z: cartoon zombie — our own rigged model (big head, round eyes, torn jacket, big boots); a plain rig underneath */
const ZOMBI_DEF = { letter:"Z", tag:"Z", monster:true, own:"zombi", name:"Zombi", tint:0x7a9455, ink:0x2a2d33, scale:0.92, headR:0.14, neck:[0.12,0.03], chest:[0.17,0.15,0.1], waist:[0.14,0.1], hips:[0.13,0.1,0.09], sh:0.16, up:[0.22,0.05,0.045], fo:[0.2,0.045,0.04], hand:0.045, hipX:0.07, th:[0.28,0.06,0.055], sn:[0.24,0.07,0.06], foot:[0.17,0.1,0.07] };
MONSTERS.push(ZOMBI_DEF); DEFS.push(ZOMBI_DEF);
/* V: blocky voxel guy with glasses — our own rigged model */
const VOKSEL_DEF = { letter:"V", own:"voksel", name:"Voksel yigit", tint:0x9ee342, ink:0x2a2d33, scale:1.0, headR:0.15, neck:[0.04,0.03], chest:[0.2,0.16,0.11], waist:[0.17,0.11], hips:[0.16,0.1,0.1], sh:0.22, up:[0.2,0.06,0.06], fo:[0.17,0.06,0.06], hand:0.05, hipX:0.08, th:[0.15,0.07,0.07], sn:[0.15,0.07,0.07], foot:[0.15,0.07,0.06] };
DEFS.push(VOKSEL_DEF);
const QIZ_DEF = { letter:"Q", own:"qiz", name:"Voksel qiz", tint:0x2aa39b, ink:0x2a2d33, scale:1.0, headR:0.15, neck:[0.04,0.03], chest:[0.2,0.16,0.11], waist:[0.17,0.11], hips:[0.16,0.1,0.1], sh:0.22, up:[0.2,0.06,0.06], fo:[0.17,0.06,0.06], hand:0.05, hipX:0.08, th:[0.15,0.07,0.07], sn:[0.15,0.07,0.07], foot:[0.15,0.07,0.06] };
DEFS.push(QIZ_DEF);
/* X: bark forest monster — tall, thin, mossy, glowing eyes */
const POSLOG_DEF = { letter:"X", tag:"X", monster:true, own:"poslog", name:"Po'stloq (o'rmon maxluqi)", tint:0x5a4430, ink:0x2a2d33, scale:1.45, headR:0.12, neck:[0.08,0.04], chest:[0.17,0.17,0.1], waist:[0.13,0.1], hips:[0.12,0.1,0.08], sh:0.2, up:[0.28,0.05,0.05], fo:[0.3,0.05,0.05], hand:0.05, hipX:0.06, th:[0.3,0.06,0.06], sn:[0.3,0.06,0.06], foot:[0.13,0.06,0.05] };
MONSTERS.push(POSLOG_DEF); DEFS.push(POSLOG_DEF);

/* P / R: momiq (paxmoq) maxluqchalar — sharsimon tukli tana, katta ko'zlar; tuk "qobiq" (shell) usulida */
let FUR_TEX = null;
function furTex(){
  if (FUR_TEX) return FUR_TEX;
  const S = 256, cv = document.createElement("canvas"); cv.width = cv.height = S; const g = cv.getContext("2d"), id = g.createImageData(S, S), d = id.data, R = seeded(77);
  for (let i = 0; i < S * S; i++){ const v = Math.pow(R(), 1.35), b = 200 + R() * 55; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 225 + (b - 200) * 0.55; d[i * 4 + 3] = v * 255; }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  return FUR_TEX = t;
}
function furBall(col, tip, len, N, rep, seg){
  const geo = new THREE.SphereGeometry(1, seg ? seg[0] : 48, seg ? seg[1] : 32), G = new THREE.Group();
  const base = new THREE.Color(col).convertSRGBToLinear(), top = new THREE.Color(tip).convertSRGBToLinear();
  const core = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(0.62), roughness: 1, metalness: 0 })); core.castShadow = true; core.receiveShadow = true; G.add(core);
  const tex = furTex().clone(); tex.needsUpdate = true; tex.repeat.set(rep[0], rep[1]);
  for (let i = 1; i <= N; i++){ const t = i / N;
    const m = new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(0.7 + 0.3 * t).lerp(top, t * t * 0.8), map: tex, alphaTest: Math.min(0.95, 0.06 + t * 0.86), roughness: 1, metalness: 0 });
    const sh = new THREE.Mesh(geo, m); sh.scale.setScalar(1 + len * t); sh.position.y = -len * t * t * 0.25; sh.receiveShadow = true; sh.userData.fur = true; G.add(sh); }
  return G;
}
function onBall(R, lat, lon){ const a = lat * DEG, b = lon * DEG; const n = V3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)); return { p: n.clone().multiplyScalar(R), n }; }
function regPicks(c){ c.body.traverse(o => { if (o.isMesh && !o.userData.isInk && !o.userData.fur && o.userData.pick !== c){ o.userData.pick = c; pickMeshes.push(o); } }); }
function buildFluffy(x){
  const { c, add, j, d } = x, pink = d.fluffy === "pink";
  // standart tana bo'laklarini olib tashlaymiz (faqat bo'g'imlar qoladi)
  const kill = []; c.body.traverse(o => { if (o.isMesh) kill.push(o); });
  for (const o of kill){ if (o.parent) o.parent.remove(o); const k = pickMeshes.indexOf(o); if (k >= 0) pickMeshes.splice(k, 1); }
  const col = pink ? "#e68aae" : "#a6a7ac", tip = pink ? "#fbbad0" : "#d3d4d8", inner = pink ? "#d9708f" : "#c9b4bb";
  const Rb = 0.34, ball = new THREE.Group(); add(j.spine, ball, 0, 0.2, 0);
  const body = furBall(col, tip, 0.09, 18, [10, 6]); body.scale.set(Rb, Rb * 1.0, Rb * 0.94); ball.add(body);
  const std = (hex, r) => new THREE.MeshStandardMaterial({ color: new THREE.Color(hex).convertSRGBToLinear(), roughness: r == null ? 0.6 : r, metalness: 0 });
  // quloqlar
  const ears = [];
  for (const s of [1, -1]){ const q = onBall(Rb * 1.0, 60, s * 46), ear = new THREE.Group(); ear.position.copy(q.p); ball.add(ear);
    const fb = furBall(col, tip, 0.12, 9, [4, 3], [24, 16]); fb.scale.set(0.075, 0.072, 0.05); ear.add(fb);
    const inr = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), std(inner, 0.95)); inr.scale.set(0.042, 0.04, 0.015); inr.position.set(0, -0.004, 0.045); ear.add(inr);
    ear.lookAt(ear.position.clone().add(V3(s * 0.15, 0.35, 1))); ears.push(ear); }
  // ko'zlar
  const eyes = [];
  const eyeAt = (lat, lon, r, look) => { const q = onBall(Rb * 0.9, lat, lon), e = new THREE.Group(); e.position.copy(q.p); ball.add(e);
    e.lookAt(e.position.clone().add(q.n.clone().add(V3(look[0], look[1], 0.9)))); const inn = new THREE.Group(); e.add(inn);
    const scl = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), std("#f8f6f2", 0.18)); scl.castShadow = true; inn.add(scl);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(r * 0.52, 24, 16), std(pink ? "#7aa3cf" : "#7fa9d8", 0.25)); iris.scale.z = 0.35; iris.position.z = r * 0.86; inn.add(iris);
    const pup = new THREE.Mesh(new THREE.SphereGeometry(r * 0.27, 18, 12), std("#14161a", 0.2)); pup.scale.z = 0.35; pup.position.z = r * 0.93; inn.add(pup);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(r * 0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); hl.position.set(r * 0.16, r * 0.17, r * 1.0); inn.add(hl);
    if (!pink){ const lidM = std("#d6a2a6", 0.6); const lid = new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.3), lidM); lid.rotation.x = -0.15; inn.add(lid);
      const top = new THREE.Mesh(new THREE.TorusGeometry(r * 1.0, r * 0.13, 8, 28, Math.PI), lidM); top.position.z = r * 0.32; top.rotation.x = -0.45; top.scale.y = 0.95; inn.add(top);
      const low = new THREE.Mesh(new THREE.TorusGeometry(r * 0.99, r * 0.1, 8, 28, Math.PI), lidM); low.rotation.z = Math.PI; low.position.z = r * 0.3; low.rotation.x = 0.4; inn.add(low); }
    else { const lid = new THREE.Mesh(new THREE.TorusGeometry(r * 1.0, r * 0.07, 6, 26, Math.PI), std("#3a2a30", 0.5)); lid.position.z = r * 0.15; lid.rotation.x = -0.35; inn.add(lid);
      for (let k = 0; k < 5; k++){ const a = Math.PI * (0.18 + k * 0.16), ls = new THREE.Mesh(new THREE.ConeGeometry(r * 0.05, r * 0.42, 6), std("#1d1518", 0.5));
        ls.position.set(Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02, r * 0.25); ls.rotation.z = a - Math.PI / 2 + (Math.cos(a) > 0 ? -0.25 : 0.25); ls.rotation.x = -0.6; inn.add(ls); } }
    eyes.push(inn); return e; };
  if (pink){ eyeAt(20, -20, 0.072, [-0.08, 0.02]); eyeAt(20, 20, 0.072, [0.06, 0.02]); }
  else { eyeAt(20, -21, 0.08, [-0.1, 0.12]); eyeAt(21, 20, 0.077, [0.12, 0.16]); }
  // og'iz
  const mouth = new THREE.Group(); const mq = onBall(Rb * (pink ? 1.02 : 0.99), pink ? -6 : -8, pink ? 3 : -2); mouth.position.copy(mq.p); mouth.lookAt(mouth.position.clone().add(mq.n)); ball.add(mouth);
  const cream = std("#f1e3bf", 0.35);
  if (!pink){
    const hole = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), std("#5b1619", 0.8)); hole.scale.set(0.14, 0.075, 0.06); mouth.add(hole);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 8, 40), std("#c97a7c", 0.6)); lip.scale.set(0.142, 0.078, 0.08); lip.position.z = 0.03; lip.position.z = 0.012; mouth.add(lip);
    const tong = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), std("#e46b7b", 0.5)); tong.scale.set(0.07, 0.03, 0.02); tong.position.set(0.01, -0.035, 0.045); mouth.add(tong);
    for (const [xx, yy, up, sz] of [[-0.075, 0.05, false, 1.2], [0.08, 0.05, false, 1.1], [-0.045, -0.055, true, 0.8], [0.05, -0.05, true, 0.75], [0.0, 0.058, false, 0.7]]){
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.012 * sz, 0.032 * sz, 8), cream); t.position.set(xx, yy - (up ? -0.012 : 0.012) * sz, 0.055); if (!up) t.rotation.z = Math.PI; mouth.add(t); }
    c.mouthOpen = hole;
  } else {
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.016, 8, 32, Math.PI * 0.9), std("#4a1622", 0.6)); smile.rotation.z = Math.PI + Math.PI * 0.05; smile.scale.y = 0.55; smile.position.y = 0.02; mouth.add(smile);
    const inside = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), std("#5b1a26", 0.8)); inside.scale.set(0.07, 0.022, 0.012); inside.position.set(0, -0.022, 0.004); mouth.add(inside);
    for (const xx of [-0.035, 0.035]){ const t = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.028, 8), cream); t.position.set(xx, -0.012, 0.02); mouth.add(t); }
    // yashil-firuza bantik (o'ng qulog'ida)
    const bow = new THREE.Group(), bm = std("#38b5a0", 0.45); ears[0].add(bow); bow.position.set(-0.02, 0.01, 0.05); bow.rotation.z = -0.45; bow.scale.setScalar(0.85);
    for (const s of [1, -1]){ const lobe = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), bm); lobe.scale.set(0.06, 0.04, 0.025); lobe.position.x = s * 0.055; lobe.rotation.z = s * 0.25; lobe.castShadow = true; bow.add(lobe);
      const tail = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), bm); tail.scale.set(0.018, 0.04, 0.012); tail.position.set(s * 0.025, -0.045, 0); tail.rotation.z = s * 0.5; bow.add(tail); }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), std("#2e9c89", 0.45)); bow.add(knot);
  }
  // qo'llar va oyoqlar (kalta, tukli)
  for (const sd of ["L", "R"]){ const s = sd === "L" ? 1 : -1;
    const arm = furBall(col, tip, 0.16, 9, [4, 4], [24, 16]); arm.scale.set(0.07, 0.11, 0.065); add(j["sh" + sd], arm, s * 0.06, -0.06, 0.02);
    const hand = furBall(col, tip, 0.18, 8, [3, 3], [20, 14]); hand.scale.set(0.055, 0.055, 0.055); add(j["el" + sd], hand, s * 0.06, -0.01, 0.02);
    const leg = furBall(col, tip, 0.16, 8, [3, 3], [20, 14]); leg.scale.set(0.068, 0.07, 0.068); add(j["kn" + sd], leg, 0, -0.01, 0);
    const foot = furBall(col, tip, 0.16, 8, [4, 3], [24, 16]); foot.scale.set(0.075, 0.048, 0.09); add(j["an" + sd], foot, 0, 0.0, 0.025); }
  // ko'z pirpiratish
  let nextBlink = 1 + Math.random() * 3, bt = -1;
  c.anim.push(() => { if (bt < 0 && now > nextBlink){ bt = now; } if (bt >= 0){ const u = (now - bt) / 0.16, k = u < 1 ? 1 - Math.sin(Math.min(1, u) * Math.PI) * 0.92 : 1; eyes.forEach(e => e.scale.y = k); if (u >= 1){ bt = -1; nextBlink = now + 2 + Math.random() * 4; } } });
  if (c.mouthOpen) c.anim.push(cc => { c.mouthOpen.scale.y = 0.075 * (1 + 0.12 * Math.sin(now * 3.1)); });
  regPicks(c);   // ushlab ko'chirish uchun barcha bo'laklar bosiladigan bo'lsin
}
const PAXMOQ_DEF = { letter:"P", fluffy:"gray", name:"Paxmoq (kulrang momiq)", tint:0xb7b8bd, ink:0x3a3a40, scale:1.6, headR:0.06, neck:[0.02,0.02], chest:[0.2,0.12,0.12], waist:[0.08,0.1], hips:[0.15,0.1,0.1], sh:0.3, up:[0.1,0.05,0.05], fo:[0.07,0.05,0.05], hand:0.04, hipX:0.12, th:[0.08,0.05,0.05], sn:[0.07,0.05,0.05], foot:[0.08,0.06,0.05], extra: buildFluffy };
const ROZI_DEF = Object.assign({}, PAXMOQ_DEF, { letter:"R", fluffy:"pink", name:"Rozi (pushti momiq)", tint:0xe98fb2, ink:0x5a2a3a });
DEFS.push(PAXMOQ_DEF, ROZI_DEF);

/* S / T: Blender'da yasalgan vinil o'yinchoqlar (own/*.txt — base64 GLB). Bo'laklar (tana, bosh, qo'l, oyoq) skelet bo'g'imlariga ulanadi,
   shuning uchun boshqa personajlar kabi yuradi, yuguradi, qo'l silkitadi. GLB'da har bo'lakning markazi = bo'g'im joyi (Blender: Z tepaga). */
const TOY_GLB = {};
function toyGlb(file){
  if (!TOY_GLB[file]) TOY_GLB[file] = fetch(file).then(r => r.text()).then(t => new Promise((res, rej) => {
    const bin = atob(t.trim()), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    new THREE.GLTFLoader().parse(buf.buffer, "", g => res(g.scene), rej); }));
  return TOY_GLB[file];
}
function buildToy(x){
  const { c, j, d } = x;
  const kill = []; c.body.traverse(o => { if (o.isMesh) kill.push(o); });
  for (const o of kill){ if (o.parent) o.parent.remove(o); const k = pickMeshes.indexOf(o); if (k >= 0) pickMeshes.splice(k, 1); }
  // bo'g'imning tinch holatdagi joyi (tana koordinatasida, oyoq ostidan)
  const rest = jn => { const p = V3(); for (let g = jn; g && g !== c.hips; g = g.parent) p.add(g.position); p.y += c.hipH; return p; };
  toyGlb(d.toyFile).then(scn => {
    const src = scn.clone(true), parts = {}; src.updateMatrixWorld(true); src.traverse(o => { if (o.name) parts[o.name] = o; });
    const at = (name, jn) => { const o = parts[d.toyPre + "_" + name]; if (!o || !jn) return null; const piv = V3(); o.getWorldPosition(piv);
      o.parent.remove(o); o.position.copy(piv.sub(rest(jn))); o.rotation.set(0, 0, 0); jn.add(o); return o; };
    for (const [n, jn] of d.toyMap(j)) at(n, jn);
    c.body.traverse(o => { if (o.isMesh){ o.castShadow = true; o.receiveShadow = false; const m = o.material;   // silliq vinil: o'z soyasidan chiziqlar chiqmasin
       if (m && m.map) m.map.encoding = THREE.sRGBEncoding; } });
    regPicks(c);
    // ko'z pirpiratish
    const eyes = ["eyeL", "eyeR"].map(n => { let e = null; c.body.traverse(o => { if (o.name === d.toyPre + "_" + n) e = o; }); return e; }).filter(Boolean);
    let nextBlink = 1 + Math.random() * 3, bt = -1;
    c.anim.push(() => { if (bt < 0 && now > nextBlink) bt = now; if (bt >= 0){ const u = (now - bt) / 0.16, k = u < 1 ? 1 - Math.sin(Math.min(1, u) * Math.PI) * 0.9 : 1; eyes.forEach(e => e.scale.y = k); if (u >= 1){ bt = -1; nextBlink = now + 2 + Math.random() * 4; } } });
  }).catch(e => console.warn("toy model", d.letter, e));
}
const TOY_BASE = Object.assign({}, PAXMOQ_DEF, { fluffy: "toy", extra: buildToy, scale: 1.25, hand: 0.035, foot: [0.07, 0.06, 0.05], hips: [0.12, 0.08, 0.08] });
const SUTCHA_DEF = Object.assign({}, TOY_BASE, { letter: "S", name: "Sutcha (krem o'yinchoq)", tint: 0xede3d2, ink: 0x3a352c, toyFile: "own/sutcha.txt", toyPre: "QZ",
  headR: 0.2366, neck: [0.03, 0.03], chest: [0.2, 0.09, 0.09], waist: [0.12, 0.1], sh: 0.19, up: [0.1, 0.04, 0.04], fo: [0.08, 0.04, 0.04], hipX: 0.083, th: [0.04, 0.05, 0.05], sn: [0.03, 0.05, 0.05],
  toyMap: j => [["head", j.head], ["body", j.spine], ["armL", j.shL], ["armR", j.shR], ["legL", j.hipL], ["legR", j.hipR]] });
const BARGCHA_DEF = Object.assign({}, TOY_BASE, { letter: "T", name: "Bargcha (yashil o'yinchoq)", tint: 0xa9c49c, ink: 0x3d5a33, toyFile: "own/bargcha.txt", toyPre: "BG",
  headR: 0.2275, neck: [0.03, 0.03], chest: [0.24, 0.09, 0.09], waist: [0.12, 0.1], sh: 0.25, up: [0.1, 0.04, 0.04], fo: [0.08, 0.04, 0.04], hipX: 0.1, th: [0.05, 0.05, 0.05], sn: [0.04, 0.05, 0.05],
  toyMap: j => [["body", j.spine], ["armL", j.shL], ["armR", j.shR], ["legL", j.hipL], ["legR", j.hipR]] });
DEFS.push(SUTCHA_DEF, BARGCHA_DEF);

/* K1–K15: yuzli kubik personajlar (mato teksturali, har birining o'z ifodasi) */
let KUB_TEX = null;
function kubTex(){
  if (KUB_TEX) return KUB_TEX;
  const S = 512, cv = document.createElement("canvas"); cv.width = cv.height = S; const g = cv.getContext("2d"), id = g.createImageData(S, S), d = id.data, R = seeded(91);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++){ const i = (y * S + x) * 4, w = 0.5 + 0.5 * Math.sin(x * 1.6) * Math.sin(y * 1.6), n = R();
    const v = 175 + w * 45 + n * 35; d[i] = d[i + 1] = d[i + 2] = Math.min(255, v); d[i + 3] = 255; }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return KUB_TEX = t;
}
const kcl = (v, a, b) => Math.max(a, Math.min(b, v));
function roundedBox(size, r, n){
  const geo = new THREE.BoxGeometry(1, 1, 1, n, n, n), P = geo.attributes.position, N = geo.attributes.normal, rr = r / size, v = V3(), inn = V3();
  for (let i = 0; i < P.count; i++){ v.fromBufferAttribute(P, i); inn.set(kcl(v.x, -0.5 + rr, 0.5 - rr), kcl(v.y, -0.5 + rr, 0.5 - rr), kcl(v.z, -0.5 + rr, 0.5 - rr));
    const dv = v.clone().sub(inn); if (dv.lengthSq() < 1e-12) dv.copy(V3(N.getX(i), N.getY(i), N.getZ(i))); dv.normalize();
    const p = inn.clone().addScaledVector(dv, rr).multiplyScalar(size); P.setXYZ(i, p.x, p.y, p.z); N.setXYZ(i, dv.x, dv.y, dv.z); }
  P.needsUpdate = true; N.needsUpdate = true; return geo;
}
const KUBS = [
  { name: "Ayyor",       col: "#8b5fc4", eye: 0.085, gap: 0.2,  iris: "#3d8a4a", look: [0.55, 0.1], lid: 0.3,  tilt: 0,    brow: { c: "#4a2a78", t: 0, y: 0.05, w: 1.15 }, mouth: { t: "smirk", w: 0.2, y: -0.12 } },
  { name: "Qahqaha",     col: "#f29a1a", eye: 0.06,  gap: 0.2,  iris: "#3d8a4a", look: [0, 0], lid: 0.97, tilt: 0.25, brow: { c: "#3a2410", t: 0.5, y: 0.03, w: 1.2 }, mouth: { t: "open", w: 0.34, h: 0.16, y: -0.07, tongue: true, top: true } },
  { name: "Shum",        col: "#f0a422", eye: 0.06,  gap: 0.22, iris: "#3d8a4a", look: [0, 0], lid: 0.92, tilt: 0.45, brow: { c: "#2a1a10", t: 0.6, y: 0.03, w: 1.3 }, mouth: { t: "teeth", w: 0.3, h: 0.08, y: -0.08 } },
  { name: "Uyquchi",     col: "#9cc33b", eye: 0.08,  gap: 0.2,  iris: "#2c2c2c", look: [0.1, -0.2], lid: 0.5, tilt: -0.1, brow: { c: "#4f6b1a", t: -0.25, y: 0.07, w: 1.0 }, mouth: { t: "none" } },
  { name: "Quvnoq",      col: "#f5a11f", eye: 0.11,  gap: 0.22, iris: "#3d9a55", look: [0, 0], lid: 0.12, tilt: 0,   brow: { c: "#2a1a10", t: -0.1, y: 0.06, w: 1.1 }, mouth: { t: "open", w: 0.36, h: 0.17, y: -0.11, tongue: true, top: true } },
  { name: "Sovuqqon",    col: "#3a99d6", eye: 0.07,  gap: 0.21, iris: "#2b6fa8", look: [0.6, 0], lid: 0.48, tilt: 0,   brow: null, mouth: { t: "smile", w: 0.34, y: -0.1, k: 0.25 } },
  { name: "Jahldor",     col: "#f2b51c", eye: 0.072, gap: 0.21, iris: "#2c2c2c", look: [0, 0.1], lid: 0.35, tilt: 0.45, brow: { c: "#2f5a1c", t: 0.5, y: 0.04, w: 1.2 }, mouth: { t: "open", w: 0.3, h: 0.1, y: -0.1, top: true, bot: true } },
  { name: "Tabassum",    col: "#e8647a", eye: 0.1,   gap: 0.22, iris: "#3a7fd0", look: [0.1, 0], lid: 0.08, tilt: 0,   brow: null, mouth: { t: "teeth", w: 0.36, h: 0.07, y: -0.1, curve: 0.4 } },
  { name: "Xavotirchi",  col: "#62a9c9", eye: 0.08,  gap: 0.2,  iris: "#2c2c2c", look: [0.1, 0.1], lid: 0.3, tilt: -0.35, brow: null, mouth: { t: "frown", w: 0.12, y: -0.13, k: 0.3 } },
  { name: "Zerikkan",    col: "#ec561e", eye: 0.075, gap: 0.2,  iris: "#3d9a55", look: [0, 0], lid: 0.42, tilt: 0,   brow: null, mouth: { t: "none" } },
  { name: "Mehribon",    col: "#f5a21f", eye: 0.1,   gap: 0.21, iris: "#3d9a55", look: [0.05, -0.05], lid: 0.06, tilt: 0, brow: null, mouth: { t: "smile", w: 0.18, y: -0.14, k: 0.4 } },
  { name: "Charchoq",    col: "#3a78cf", eye: 0.08,  gap: 0.2,  iris: "#2b5fa0", look: [0, -0.3], lid: 0.45, tilt: -0.1, brow: { c: "#20365a", t: -0.15, y: 0.06, w: 1.1 }, mouth: { t: "none" } },
  { name: "Xafa",        col: "#9c7bd8", eye: 0.1,   gap: 0.2,  iris: "#2f8f55", look: [0, 0.05], lid: 0.12, tilt: -0.2, brow: { c: "#4a3578", t: -0.3, y: 0.05, w: 0.6 }, mouth: { t: "frown", w: 0.14, y: -0.16, k: 0.35 } },
  { name: "Qovog'isoliq", col: "#a43c92", eye: 0.08, gap: 0.21, iris: "#3a3a3a", look: [0, 0], lid: 0.5, tilt: 0.5,  brow: { c: "#3a1236", t: 0.5, y: 0.03, w: 1.25 }, mouth: { t: "frown", w: 0.2, y: -0.15, k: 0.2 } },
  { name: "Tishli",      col: "#5cb53a", eye: 0.075, gap: 0.2,  iris: "#2f8f8f", look: [0, 0], lid: 0.45, tilt: 0.1,  brow: null, mouth: { t: "open", w: 0.34, h: 0.13, y: -0.1, top: true, bot: true } }
];
function buildKub(x){
  const { c, add, j, d } = x, K = d.kub;
  const kill = []; c.body.traverse(o => { if (o.isMesh) kill.push(o); });
  for (const o of kill){ if (o.parent) o.parent.remove(o); const k = pickMeshes.indexOf(o); if (k >= 0) pickMeshes.splice(k, 1); }
  const S = 0.46, F = S / 2, lin = h => new THREE.Color(h).convertSRGBToLinear();
  const std = (h, r) => new THREE.MeshStandardMaterial({ color: lin(h), roughness: r == null ? 0.5 : r, metalness: 0 });
  const tex = kubTex().clone(); tex.needsUpdate = true; tex.repeat.set(5, 5);
  const felt = new THREE.MeshStandardMaterial({ color: lin(K.col), map: tex, bumpMap: tex, bumpScale: 0.012, roughness: 0.97, metalness: 0 });
  const hold = new THREE.Group(); add(j.spine, hold, 0, F - 0.27 + 0.005, 0);   // kub pastki tomoni yerga tegadi
  const cube = new THREE.Group(); hold.add(cube);
  const box = new THREE.Mesh(roundedBox(S, 0.055, 10), felt); box.castShadow = true; box.receiveShadow = true; cube.add(box);
  const face = new THREE.Group(); face.position.z = F; cube.add(face);
  const dark = new THREE.Color(K.col).multiplyScalar(0.55).getStyle();
  // ko'zlar
  const eyes = [];
  for (const s of [-1, 1]){
    const r = K.eye, e = new THREE.Group(); e.position.set(s * K.gap / 2 * S / 0.46, 0.045, -r * 0.15); e.scale.z = 0.6; face.add(e);
    const inner = new THREE.Group(); e.add(inner);
    if (K.lid >= 0.85){   // kulib yumilgan ko'z: ∩ yoy
      const arc = new THREE.CatmullRomCurve3([V3(-r * 0.85, -r * 0.15 - s * K.tilt * r * 0.25, 0), V3(0, r * 0.35, 0), V3(r * 0.85, -r * 0.15 + s * K.tilt * r * 0.25, 0)]);
      const cl = new THREE.Mesh(new THREE.TubeGeometry(arc, 16, r * 0.13, 8, false), std("#2b1612", 0.6)); cl.position.z = 0.012; inner.add(cl);
    } else {
    inner.add(new THREE.Mesh(new THREE.SphereGeometry(r, 30, 20), std("#f7f5ef", 0.15)));
    const lx = K.look[0] * r * 0.38, ly = K.look[1] * r * 0.38;
    const iris = new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 24, 16), std(K.iris, 0.25)); iris.scale.z = 0.3; iris.position.set(lx, ly, r * 0.9); inner.add(iris);
    const pup = new THREE.Mesh(new THREE.SphereGeometry(r * 0.27, 18, 12), std("#111318", 0.2)); pup.scale.z = 0.3; pup.position.set(lx, ly, r * 0.96); inner.add(pup);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(r * 0.08, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); hl.position.set(lx + r * 0.14, ly + r * 0.16, r * 1.02); inner.add(hl);
    if (K.lid > 0.02){ const lid = new THREE.Mesh(new THREE.SphereGeometry(r * 1.07, 30, 16, 0, Math.PI * 2, 0, Math.PI * K.lid), felt); lid.rotation.z = -s * K.tilt; inner.add(lid);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 1.06 * Math.sin(Math.PI * K.lid), r * 0.06, 6, 30), std(dark, 0.8)); rim.rotation.x = Math.PI / 2; rim.position.y = r * 1.07 * Math.cos(Math.PI * K.lid); const rg = new THREE.Group(); rg.add(rim); rg.rotation.z = -s * K.tilt; inner.add(rg); }
    eyes.push(inner); }
    if (K.brow){ const b = K.brow, w = r * b.w, y0 = r + b.y * S / 0.46 * 0.6;
      const pts = [V3(-w, y0 + s * b.t * r * 0.45 * -1, 0), V3(0, y0 + r * 0.12, 0), V3(w, y0 + s * b.t * r * 0.45, 0)];
      if (s < 0){ pts[0].y = y0 + b.t * r * 0.45 * -1 * -1; pts[2].y = y0 - b.t * r * 0.45 * -1 * -1; }
      const lo = Math.min(...pts.map(p => p.y));
      const curve = new THREE.CatmullRomCurve3(s > 0 ? [V3(-w, y0 - b.t * r * 0.5, 0), V3(0, y0 + r * 0.1 - b.t * r * 0.15, 0), V3(w, y0 + b.t * r * 0.35, 0)] : [V3(-w, y0 + b.t * r * 0.35, 0), V3(0, y0 + r * 0.1 - b.t * r * 0.15, 0), V3(w, y0 - b.t * r * 0.5, 0)]);
      void lo; const br = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, r * 0.11, 8, false), std(b.c, 0.85)); br.position.set(e.position.x, e.position.y, 0.012); face.add(br); }
  }
  // og'iz
  const M = K.mouth, my = M.y * S / 0.46 * 0.8, line = (pts, th) => face.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, th, 8, false), std("#2b1612", 0.6)));
  if (M.t === "smile" || M.t === "frown" || M.t === "smirk"){
    const w = M.w * S / 0.46 / 2, k = (M.k || 0.3) * 0.12 * (M.t === "frown" ? -1 : 1);
    const pts = M.t === "smirk" ? [V3(-w, my - 0.005, 0.006), V3(0, my - 0.012, 0.008), V3(w, my + 0.02, 0.006)] : [V3(-w, my + k * 0.6, 0.006), V3(0, my - k * 0.4, 0.008), V3(w, my + k * 0.6, 0.006)];
    line(pts, 0.007);
  } else if (M.t === "open" || M.t === "teeth"){
    const w = M.w * S / 0.46 / 2, h = (M.h || 0.1) * S / 0.46, cv = M.curve || 0;
    const sh = new THREE.Shape(); sh.moveTo(-w, 0); sh.quadraticCurveTo(0, -h * 0.15 * cv * 3 + h * 0.05, w, 0);
    sh.bezierCurveTo(w * 0.95, -h * 1.1, -w * 0.95, -h * 1.1, -w, 0);
    const g = new THREE.Group(); g.position.set(0, my + h * 0.45, 0.004); face.add(g);
    const hole = new THREE.Mesh(new THREE.ShapeGeometry(sh, 24), std(M.t === "teeth" ? "#fbf7ec" : "#4a1414", 0.6)); g.add(hole);
    const rim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sh.getPoints(40).map(p => V3(p.x, p.y, 0.002)), true), 60, 0.006, 6, true), std("#2b1612", 0.6)); g.add(rim);
    const tooth = std("#fbf7ec", 0.35);
    if (M.t === "teeth"){ for (let i = 1; i < 7; i++){ const xx = -w + (2 * w) * i / 7; const ln = new THREE.Mesh(new THREE.BoxGeometry(0.003, h * 0.8, 0.002), std("#b9b2a0", 0.6)); ln.position.set(xx, -h * 0.4, 0.003); g.add(ln); }
      const mid = new THREE.Mesh(new THREE.BoxGeometry(w * 1.8, 0.003, 0.002), std("#b9b2a0", 0.6)); mid.position.set(0, -h * 0.42, 0.003); g.add(mid); }
    else {
      const n = Math.max(3, Math.round(w / 0.026)), tw = (2 * w * 0.82) / n;
      if (M.top) for (let i = 0; i < n; i++){ const t = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.9, h * 0.26, 0.01), tooth); t.position.set(-w * 0.82 + tw * (i + 0.5), -h * 0.13 - Math.abs(i - (n - 1) / 2) * 0.002, 0.005); g.add(t); }
      if (M.bot) for (let i = 0; i < n - 1; i++){ const t = new THREE.Mesh(new THREE.BoxGeometry(tw * 0.85, h * 0.22, 0.01), tooth); t.position.set(-w * 0.7 + tw * 0.86 * (i + 0.5) * (n / (n - 1)) * 0.95, -h * 0.72, 0.005); g.add(t); }
      if (M.tongue){ const tg = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), std("#e06b78", 0.5)); tg.scale.set(w * 0.45, h * 0.22, 0.008); tg.position.set(0, -h * 0.68, 0.004); g.add(tg); }
    }
    c.kubMouth = g;
  }
  // tirik harakat: pirpiratish, yurganda sakrab-sakrab borish, nafas
  let nextBlink = 1 + Math.random() * 4, bt = -1, hopT = 0;
  c.anim.push(cc => {
    if (bt < 0 && now > nextBlink) bt = now;
    if (bt >= 0){ const u = (now - bt) / 0.15, k = u < 1 ? 1 - Math.sin(u * Math.PI) * 0.9 : 1; eyes.forEach(e => e.scale.y = k); if (u >= 1){ bt = -1; nextBlink = now + 2.5 + Math.random() * 4; } }
    const moving = cc.action && /^(walk|run)$/.test(cc.action.tag || "");
    if (moving){ hopT += 1 / 60 * (cc.action.tag === "run" ? 13 : 8.5); const h = Math.abs(Math.sin(hopT)); cube.position.y = h * (cc.action.tag === "run" ? 0.09 : 0.055); const sq = 1 - (1 - h) * 0.08; cube.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq)); }
    else { hopT = 0; cube.position.y *= 0.8; const b = 1 + Math.sin(now * 2 + cc.letter.length * 1.7 + (+cc.letter.slice(1) || 0)) * 0.012; cube.scale.set(1 / Math.sqrt(b), b, 1 / Math.sqrt(b)); }
    // oyoqsiz kub: tana egilishini kamaytiramiz
    hold.rotation.x = -(cc.j.spine ? cc.j.spine.rotation.x : 0) * 0.7;
  });
  regPicks(c);   // ushlab ko'chirish uchun kub va yuz bo'laklari bosiladigan bo'lsin
}
const KUB_DEFS = KUBS.map((K, i) => ({ letter: "K" + (i + 1), tag: "K" + (i + 1), group: "kub", kub: K, name: K.name, tint: parseInt(K.col.slice(1), 16), ink: 0x2a2d33, scale: 1.4, headR: 0.06, neck:[0.02,0.02], chest:[0.2,0.12,0.12], waist:[0.08,0.1], hips:[0.15,0.1,0.1], sh:0.2, up:[0.1,0.04,0.04], fo:[0.07,0.04,0.04], hand:0.03, hipX:0.1, th:[0.08,0.05,0.05], sn:[0.07,0.05,0.05], foot:[0.08,0.06,0.05], hFactor: 0.97, extra: buildKub }));
DEFS.push(...KUB_DEFS);

class Char {
  constructor(d, x, z){
    this.d = d; this.letter = d.letter; this.isChar = true; this.isMonster = !!d.monster; this.sc = d.scale || 1; this.r = 0.35 * this.sc * (d.bulk || 1);
    this.heavy = this.sc > 1.2;
    this.root = new THREE.Group(); this.root.rotation.order = "YXZ";
    this.body = new THREE.Group(); this.body.scale.setScalar(this.sc); this.root.add(this.body);
    this.hips = new THREE.Group(); this.body.add(this.hips);
    this.j = {}; this.anim = []; this.post = d.post || {};
    this.inkHex = d.ink != null ? d.ink : shade(d.tint, 0.45);
    INK_NOW = new THREE.MeshBasicMaterial({ color: this.inkHex, side: THREE.BackSide });
    const mat = toon(d.tint), headMat = d.headBox ? mat : toon(0xffffff, headTexture(d.tint, this.inkHex));
    const B = !!d.boxy;
    const ell = (rx, ry, rz) => B ? boxMesh(mat, rx * 1.75, ry * 1.75, rz * 1.75, 1.07) : ellipsoid(mat, rx, ry, rz);
    const limb = (len, a, b) => { if (!B) return tube(mat, len, a, b); const g = new THREE.Group(); const w = Math.max(a, b) * 1.9;
      const bx = boxMesh(mat, w, len, w * 0.9, 1.06); bx.position.y = -len / 2; g.add(bx); const jn = boxMesh(mat, w * 0.8, w * 0.8, w * 0.8, 1.08); g.add(jn); return g; };
    const add = (parent, obj, x=0, y=0, z=0) => { obj.position.set(x, y, z); parent.add(obj); obj.traverse(o => { if (o.isMesh && !o.userData.isInk){ o.userData.pick = this; pickMeshes.push(o); } }); return obj; };
    const joint = (name, parent, x=0, y=0, z=0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); if (name) this.j[name] = g; return g; };
    this.hipH = d.th[0] + d.sn[0] + 0.06;
    this.height = (this.hipH + d.waist[0] + d.chest[1] * 1.55 + d.neck[0] + d.headR * 2.2 + 0.06) * this.sc * (d.hFactor || 1);
    add(this.hips, ell(d.hips[0], d.hips[1], d.hips[2]), 0, 0.02, 0);
    const spine = joint("spine", this.hips, 0, 0.06, 0);
    add(spine, limb(d.waist[0], d.waist[1] * 0.9, d.waist[1]).rotateX(Math.PI));
    const chest = joint("chest", spine, 0, d.waist[0], 0);
    add(chest, ell(d.chest[0], d.chest[1], d.chest[2]), 0, d.chest[1] * 0.75, 0);
    const neck = joint("neck", chest, 0, d.chest[1] * 1.55, 0);
    add(neck, limb(d.neck[0], d.neck[1], d.neck[1]).rotateX(Math.PI));
    const head = joint("head", neck, 0, d.neck[0], 0);
    const hs = d.headShape || [1, 1.12, 1.02];
    if (d.headBox){ add(head, boxMesh(mat, d.headR * 2 * hs[0], d.headR * 2 * hs[1], d.headR * 2 * hs[2], 1.07), 0, d.headR * 1.05, 0); }
    else { const hm = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), headMat); hm.scale.set(d.headR * hs[0], d.headR * hs[1], d.headR * hs[2]); add(head, outline(hm, 1.09), 0, d.headR * 1.05, 0); }
    for (const [side, s] of [["L", 1], ["R", -1]]){
      const sh = joint("sh" + side, chest, s * d.sh, d.chest[1] * 1.25, 0);
      add(sh, ell(d.up[1] * 1.25, d.up[1] * 1.25, d.up[1] * 1.25));
      add(sh, limb(d.up[0], d.up[1], d.up[2]));
      const el = joint("el" + side, sh, 0, -d.up[0], 0);
      add(el, limb(d.fo[0], d.fo[1], d.fo[2]));
      const wr = joint("wr" + side, el, 0, -d.fo[0], 0);
      add(wr, ell(d.hand * 0.9, d.hand * 1.15, d.hand), 0, -d.hand * 0.8, 0);
      const hp = joint("hip" + side, this.hips, s * d.hipX, -0.02, 0);
      add(hp, limb(d.th[0], d.th[1], d.th[2]));
      const kn = joint("kn" + side, hp, 0, -d.th[0], 0);
      if (!B) add(kn, ellipsoid(mat, d.th[2] * 0.75, d.th[2] * 0.55, d.th[2] * 0.35), 0, 0, d.th[2] * 0.7);
      add(kn, limb(d.sn[0], d.sn[1], d.sn[2]));
      const an = joint("an" + side, kn, 0, -d.sn[0], 0);
      add(an, ell(d.foot[1], d.foot[2], Math.max(d.foot[0], 0.06)), 0, -0.03, d.foot[0] * 0.45);
    }
    if (d.extra) d.extra({ c: this, d, mat, ink: INK_NOW, add, joint, ell, limb, j: this.j });
    INK_NOW = INK;
    this.root.position.set(x, 0, z);
    this.home = { x, z, yaw: 0 };
    this.onStage = false; this.root.visible = false;
    this.label = document.createElement("div"); this.label.className = "label" + (this.isMonster ? " mon" : ""); this.label.textContent = d.tag || d.letter;
    this.label.style.borderColor = "#" + this.inkHex.toString(16).padStart(6, "0"); this.label.style.color = "#" + this.inkHex.toString(16).padStart(6, "0");
    $("labels").appendChild(this.label);
    scene.add(this.root);
    this.reset();
  }
  hipsY(h){ return h / (this.hipH * this.sc) - 1; }
  get pos(){ return this.root.position; }
  get name(){ return this.letter; }
  forward(){ const y = this.root.rotation.y; return V3(Math.sin(y), 0, Math.cos(y)); }
  yawTo(p){ return Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  faceTo(t){ if (t) this.yawTarget = this.yawTo(t.pos); }
  dist(t){ return Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z); }
  busy(){ return !!this.action || this.queue.length > 0 || !!this.flying; }
  handsPoint(){ const a = V3(), b = V3(); this.j.wrL.getWorldPosition(a); this.j.wrR.getWorldPosition(b); return a.add(b).multiplyScalar(0.5); }
  reset(){
    this.queue = []; this.action = null; this.lying = false; this.sitting = null; this.holding = null; this.carriedBy = null; this.flying = null; this.inCar = null; this.clipT = null;
    this.knock = V3(); this.jumpY = 0; this.dodging = false; this.blocking = false; this.yawTarget = null; this.lastFight = -99; this.gy = 0; this.vy = 0;
    this.root.position.set(this.home.x, 0, this.home.z); this.root.rotation.set(0, this.home.yaw, 0);
    this.cur = S.IDLE; this.apply();
  }
  idlePose(t){
    if (this.carriedBy || this.flying) return S.FLAIL;
    if (this.lying) return S.LIE;
    if (this.sitting) return over(S.SIT, { y: this.hipsY(this.sitting.seatH + 0.04) });
    const fight = t - this.lastFight < 4, base = fight ? S.GUARD : S.IDLE, ph = this.letter.charCodeAt(0) + (this.letter.charCodeAt(1) || 0), b = Math.sin(t * 2.2 + ph) * 2;
    return over(base, { spine:[base.spine[0] + b * 0.6, base.spine[1], base.spine[2]], y: base.y + Math.sin(t * (fight ? 6 : 2.2) + ph) * (fight ? 0.012 : 0.004) });
  }
  update(dt, t){
    if ((this.flying || this.carriedBy) && this.inCar) ejectFromCar(this);
    if (this.carriedBy){ this.cur = mix(this.cur, S.FLAIL, 1 - Math.exp(-dt * 10)); this.applyJoints();
      const c = this.carriedBy; this.root.rotation.set(-90 * DEG, c.root.rotation.y + Math.PI / 2, 0);
      this.root.updateMatrixWorld(true); const hp = V3(); this.hips.getWorldPosition(hp);
      const target = c.handsPoint().add(V3(0, 0.12, 0)); this.root.position.add(target.sub(hp)); return; }
    if (this.flying){ this.cur = mix(this.cur, S.FLAIL, 1 - Math.exp(-dt * 10)); this.applyJoints(); flyBody(this, dt); return; }
    if (!this.action && this.queue.length){ this.action = this.queue.shift(); this.action.start && this.action.start(this); }
    let pose = null, snap = false, ownArms = false;
    if (this.action){ pose = this.action.update(this, dt, t); snap = !!this.action.snap; ownArms = !!this.action.ownArms; if (this.action.done) this.action = null; }
    if (!pose) pose = this.idlePose(t);
    const carMove = this.action && this.action.isCarMove;
    if (this.inCar && !carMove){ const sit = over(S.SIT, { y: this.hipsY(this.inCar.car.k.seatTop + 0.04) });
      pose = ownArms ? over(sit, { chest: pose.chest, head: pose.head, shL: pose.shL, elL: pose.elL, shR: pose.shR, elR: pose.elR })
        : this.inCar.seat === 0 ? over(sit, { shL:[-62,0,10], elL:[-48,0,0], shR:[-62,0,-10], elR:[-48,0,0], head:[-4, Math.sin(t * 0.7) * 10, 0] }) : over(sit, { head:[-4, Math.sin(t * 0.5 + 1) * 18, 0] }); }
    if (this.action && this.action.exact){ this.cur = pose; snap = true; }
    if (this.holding && !ownArms) pose = over(pose, { shL: S.CARRY.shL, elL: S.CARRY.elL, shR: S.CARRY.shR, elR: S.CARRY.elR, wrL:[0,0,0], wrR:[0,0,0] });
    if (!(this.action && this.action.exact)) this.cur = mix(this.cur, pose, 1 - Math.exp(-dt * (snap ? 26 : 13)));
    if (this.inCar && !carMove){ const { car, seat } = this.inCar; const p = seatWorld(car, seat); this.pos.set(p.x, car.pos.y, p.z); this.root.rotation.y = car.mesh.rotation.y; this.knock.set(0, 0, 0); this.yawTarget = null; this.apply(); return; }
    if (this.yawTarget !== null){
      let d = this.yawTarget - this.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.root.rotation.y += d * Math.min(1, dt * 12); if (Math.abs(d) < 0.01) this.yawTarget = null;
    }
    if (this.knock.lengthSq() > 1e-4){
      this.pos.addScaledVector(this.knock, dt);
      const sp = this.knock.length();
      for (const th of things){ if (th.state === "broken" || th.state === "held") continue;
        const d = Math.hypot(th.pos.x - this.pos.x, th.pos.z - this.pos.z);
        if (d < th.r + 0.3 && sp > 0.8) bump(th, this.knock.clone(), sp, this);
      }
      this.knock.multiplyScalar(Math.exp(-dt * 4.5));
    }
    if (!this.lying && !this.sitting){
      for (const o of cast){ if (o === this || o.lying || o.carriedBy || o.flying) continue;
        const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, dd = Math.hypot(dx, dz), min = 0.55;
        if (dd < min && dd > 1e-4){ const push = (min - dd) * 0.5; this.pos.x += dx / dd * push; this.pos.z += dz / dd * push; } }
    }
    this.ground(dt);
    this.apply();
  }
  ground(dt){
    // step up onto anything up to waist height, fall (with gravity) when walking off an edge
    const s = supportAt(this.pos.x, this.pos.z, Math.max(0.12, this.r * 0.45), (this.gy || 0) + STEP_UP, this);
    let g = this.gy || 0;
    if (s > g + 0.002){ g = Math.min(s, g + dt * 5.5); this.vy = 0; }
    else if (s < g - 0.002){ this.vy = (this.vy || 0) - G * dt; g = Math.max(s, g + this.vy * dt); if (g <= s + 1e-4) this.vy = 0; }
    else this.vy = 0;
    this.gy = g;
  }
  applyJoints(){ const po = this.post; for (const n of J){ const v = this.cur[n], o = po[n]; if (o) this.j[n].rotation.set((v[0] + o[0]) * DEG, (v[1] + o[1]) * DEG, (v[2] + o[2]) * DEG); else this.j[n].rotation.set(v[0] * DEG, v[1] * DEG, v[2] * DEG); }
    this.hips.position.y = this.hipH * (1 + this.cur.y) + (po.drop || 0); for (const f of this.anim) f(this); }
  apply(){
    this.applyJoints();
    this.root.rotation.x = this.cur.rx * DEG;
    const seat = this.sitting && Math.abs(this.cur.rx) < 1 ? 0 : 0;
    this.root.position.y = (this.gy || 0) + (-this.cur.rx / 90) * 0.13 + this.jumpY + seat;
  }
  react(from, kind, dirIn){
    if (this.carriedBy || this.flying || this.inCar) return false;
    if (this.dodging){ fx(this.pos, this.height, "WHOOSH!", 0x2f63c9); return false; }
    const dir = dirIn ? dirIn.clone().setY(0).normalize() : this.pos.clone().sub(from.pos).setY(0).normalize();
    if (this.blocking && kind !== "heavy"){ fx(this.pos, this.height, "BLOK!", 0x2f63c9); this.knock.copy(dir).multiplyScalar(1.2); return true; }
    if (from && from.pos) this.faceTo(from);
    if (this.holding) dropHeld(this, V3());
    this.sitting = null;
    if (this.lying){ this.knock.copy(dir).multiplyScalar(1.0); return true; }
    const strong = kind === "kick" || kind === "heavy";
    this.lastFight = now;
    if (this.duelUntil && now < this.duelUntil){
      // uzoq jang: zarbalar ko'pincha faqat gandiraklatadi, ba'zan yiqitadi (keyin o'zi turadi)
      const fall = strong && Math.random() < (this.duelFall || 0.25);
      this.knock.copy(dir).multiplyScalar(fall ? 4.2 : strong ? 3.2 : 2.0);
      const a = fall ? actFall(true) : actHit(); a.start && a.start(this);
      if (this.duelCtl && this.action === this.duelCtl) this.duelCtl.setSub(this, a, "hurt"); else { this.action = a; this.queue = []; }
      return true;
    }
    this.knock.copy(dir).multiplyScalar(strong ? 5.0 : 2.4);
    this.action = strong ? actFall(true) : actHit();
    this.action.start && this.action.start(this);
    return true;
  }
}

