(() => {
"use strict";
const DEG = Math.PI / 180, G = 9.8;
const $ = id => document.getElementById(id);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* ================= renderer / scene ================= */
const canvas = $("c"), frame = $("frame"), stage = $("stage");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xffffff);
scene.fog = new THREE.Fog(0xffffff, 22, 45);
const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 200);
camera.position.set(0, 2.6, 11);
const controls = new THREE.OrbitControls(camera, canvas);
controls.target.set(0, 0.9, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 1.5; controls.maxDistance = 70;
const hemi = new THREE.HemisphereLight(0xffffff, 0xaab3be, 0.5); scene.add(hemi);
let GROUND = null;
const sun = new THREE.DirectionalLight(0xffffff, 0.62);
sun.position.set(5, 10, 7); sun.castShadow = true;
var SUN_OFF = new THREE.Vector3(5, 10, 7), LIM = 60;   // sun offset from the spot it lights; how far people may walk from the centre
var SHADOW_N = 2048; sun.shadow.mapSize.set(SHADOW_N, SHADOW_N);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 });
sun.shadow.bias = -0.0008;
scene.add(sun); scene.add(sun.target);
(function ground(){
  const cv = document.createElement("canvas"); cv.width = cv.height = 512;
  const g = cv.getContext("2d");
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "#dde3ea"; g.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64){ g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(80, 80); tex.anisotropy = 8; tex.encoding = THREE.sRGBEncoding;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshLambertMaterial({ map: tex }));
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; scene.add(m); GROUND = m;
})();

/* ================= sketch materials ================= */
const grad = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.LuminanceFormat);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const INK = new THREE.MeshBasicMaterial({ color: 0x1c222b, side: THREE.BackSide });
let INK_NOW = INK;
function shade(hex, f){ const c = new THREE.Color(hex); c.multiplyScalar(f); return c.getHex(); }
const matCache = {};
const toon = (hex, map) => { if (!map && matCache[hex]) return matCache[hex]; const m = new THREE.MeshToonMaterial({ color: hex, gradientMap: grad, map: map || null }); if (!map) matCache[hex] = m; return m; };
function headTexture(hex, lineHex){
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128; const g = cv.getContext("2d");
  g.fillStyle = "#" + hex.toString(16).padStart(6, "0"); g.fillRect(0, 0, 256, 128);
  g.strokeStyle = "#" + (lineHex || 0x1c222b).toString(16).padStart(6, "0"); g.lineWidth = 3;
  g.beginPath(); g.moveTo(64, 6); g.lineTo(64, 122); g.stroke();
  g.beginPath(); g.moveTo(8, 66); g.quadraticCurveTo(64, 74, 120, 66); g.stroke();
  const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; return t;
}
function outline(mesh, k){ const o = new THREE.Mesh(mesh.geometry, INK_NOW); o.userData.isInk = true; o.scale.setScalar(k || 1.08); mesh.add(o); mesh.castShadow = true; mesh.receiveShadow = true; return mesh; }
function ellipsoid(mat, rx, ry, rz, k){ const m = new THREE.Mesh(new THREE.SphereGeometry(1, 26, 16), mat); m.scale.set(rx, ry, rz); return outline(m, k || 1.11); }
function tube(mat, len, rTop, rBot){
  const g = new THREE.CylinderGeometry(rTop, rBot, len, 18, 1); g.translate(0, -len / 2, 0);
  const grp = new THREE.Group();
  const m = new THREE.Mesh(g, mat); m.castShadow = true; grp.add(m);
  const og = new THREE.CylinderGeometry(rTop + 0.017, rBot + 0.017, len, 18, 1); og.translate(0, -len / 2, 0);
  const om = new THREE.Mesh(og, INK_NOW); om.userData.isInk = true; grp.add(om);
  grp.add(ellipsoid(mat, rTop, rTop, rTop));
  const b = ellipsoid(mat, rBot, rBot, rBot); b.position.y = -len; grp.add(b);
  return grp;
}
function boxMesh(mat, w, h, d, k){ return outline(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), k || 1.04); }
function cylMesh(mat, rT, rB, h, seg){ return outline(new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, h, seg || 18), mat), 1.06); }

/* ================= poses ================= */
const J = ["spine","chest","neck","head","shL","elL","wrL","shR","elR","wrR","hipL","knL","anL","hipR","knR","anR"];
const ARMS = ["shL","elL","wrL","shR","elR","wrR"];
function P(o){ const p = { y: o.y || 0, rx: o.rx || 0 }; for (const j of J){ const v = o[j]; p[j] = v ? [v[0]||0, v[1]||0, v[2]||0] : [0,0,0]; } return p; }
function over(base, o){ const p = { y: base.y, rx: base.rx }; for (const j of J) p[j] = base[j].slice(); for (const k in o){ if (k === "y" || k === "rx") p[k] = o[k]; else p[k] = [o[k][0]||0, o[k][1]||0, o[k][2]||0]; } return p; }
function mix(a, b, t){ const p = { y: a.y + (b.y - a.y) * t, rx: a.rx + (b.rx - a.rx) * t }; for (const j of J){ const A = a[j], B = b[j]; p[j] = [A[0]+(B[0]-A[0])*t, A[1]+(B[1]-A[1])*t, A[2]+(B[2]-A[2])*t]; } return p; }
const S = {};
S.IDLE  = P({ spine:[3,0,0], head:[-3,0,0], shL:[0,0,7], elL:[-14,0,0], shR:[0,0,-7], elR:[-14,0,0], hipL:[0,0,3], hipR:[0,0,-3] });
S.GUARD = P({ spine:[8,0,0], chest:[0,-10,0], head:[-6,0,0], shL:[-62,0,14], elL:[-118,0,0], shR:[-42,0,-14], elR:[-112,0,0],
              hipL:[-26,0,7], knL:[32,0,0], anL:[-6,0,0], hipR:[0,0,-8], knR:[26,0,0], anR:[-16,0,0], y:-0.06 });
S.PWIND = over(S.GUARD, { spine:[12,0,0], chest:[0,-30,0], shR:[12,0,-14], elR:[-128,0,0] });
S.PHIT  = P({ spine:[14,0,0], chest:[0,32,0], head:[-10,0,0], shR:[-92,0,-4], elR:[-4,0,0], shL:[-55,0,14], elL:[-125,0,0],
              hipL:[-42,0,6], knL:[44,0,0], anL:[-4,0,0], hipR:[18,0,-8], knR:[12,0,0], anR:[10,0,0], y:-0.08 });
S.KWIND = P({ spine:[-6,0,0], shL:[-30,0,32], elL:[-90,0,0], shR:[-30,0,-32], elR:[-90,0,0], hipR:[-35,0,-6], knR:[100,0,0], anR:[20,0,0], hipL:[-6,0,6], knL:[16,0,0], y:-0.03 });
S.KHIT  = P({ spine:[-18,0,0], shL:[10,0,48], elL:[-40,0,0], shR:[10,0,-48], elR:[-40,0,0], hipR:[-98,0,-6], knR:[6,0,0], anR:[30,0,0], hipL:[-8,0,6], knL:[14,0,0], y:-0.02 });
S.HIT   = P({ spine:[-22,0,0], chest:[-12,0,0], neck:[10,0,0], head:[24,0,0], shL:[25,0,58], elL:[-30,0,0], shR:[25,0,-58], elR:[-30,0,0],
              hipL:[-26,0,8], knL:[46,0,0], anL:[15,0,0], hipR:[-8,0,-8], knR:[26,0,0], anR:[15,0,0], y:-0.05 });
S.CROUCH= P({ spine:[25,0,0], chest:[8,0,0], head:[-14,0,0], shL:[30,0,12], elL:[-50,0,0], shR:[30,0,-12], elR:[-50,0,0],
              hipL:[-75,0,6], knL:[115,0,0], anL:[-40,0,0], hipR:[-75,0,-6], knR:[115,0,0], anR:[-40,0,0], y:-0.24 });
S.REACH = P({ spine:[45,0,0], chest:[10,0,0], head:[-30,0,0], shL:[-70,0,14], elL:[-10,0,0], shR:[-70,0,-14], elR:[-10,0,0],
              hipL:[-60,0,8], knL:[95,0,0], anL:[-35,0,0], hipR:[-60,0,-8], knR:[95,0,0], anR:[-35,0,0], y:-0.22 });
S.AIR   = P({ spine:[-5,0,0], shL:[-150,0,22], elL:[-20,0,0], shR:[-150,0,-22], elR:[-20,0,0], hipL:[-30,0,6], knL:[55,0,0], anL:[30,0,0], hipR:[-10,0,-6], knR:[65,0,0], anR:[30,0,0] });
S.FALL1 = over(S.HIT, { rx:-35, y:-0.12 });
S.LIE   = P({ spine:[-4,0,0], neck:[8,0,0], head:[-10,0,25], shL:[-20,0,70], elL:[-30,0,0], shR:[-10,0,-60], elR:[-40,0,0],
              hipL:[-12,0,12], knL:[30,0,0], anL:[20,0,0], hipR:[-3,0,-10], knR:[10,0,0], anR:[20,0,0], rx:-90 });
S.FLAIL = P({ spine:[-10,0,0], head:[-20,0,0], shL:[-160,0,40], elL:[-40,0,0], shR:[-140,0,-50], elR:[-30,0,0], hipL:[-50,0,15], knL:[60,0,0], hipR:[-20,0,-15], knR:[30,0,0], rx:-90 });
S.KNEEL = P({ spine:[30,0,0], chest:[5,0,0], head:[-18,0,0], shL:[-50,0,12], elL:[-60,0,0], shR:[-20,0,-14], elR:[-40,0,0],
              hipR:[-95,0,-5], knR:[95,0,0], hipL:[0,0,6], knL:[115,0,0], anL:[30,0,0], y:-0.40 });
S.DODGE = P({ spine:[18,0,24], chest:[5,0,10], head:[-10,0,-10], shL:[-62,0,22], elL:[-110,0,0], shR:[-30,0,-42], elR:[-90,0,0],
              hipL:[8,0,30], knL:[20,0,0], hipR:[-55,0,-10], knR:[80,0,0], anR:[-20,0,0], y:-0.16 });
S.BLOCK = over(S.GUARD, { spine:[10,0,0], chest:[0,0,0], head:[-14,0,0], shL:[-88,0,26], elL:[-118,0,0], shR:[-88,0,-26], elR:[-118,0,0] });
S.VIC   = P({ spine:[-6,0,0], head:[-16,0,0], shL:[0,0,160], elL:[0,0,12], shR:[0,0,-160], elR:[0,0,-12], hipL:[0,0,6], hipR:[0,0,-6] });
S.WAVEA = over(S.IDLE, { head:[-4,0,-6], shR:[0,0,-150], elR:[0,0,-28] });
S.WAVEB = over(S.IDLE, { head:[-4,0,-6], shR:[0,0,-150], elR:[0,0,26] });
S.CARRY = P({ shL:[-172,0,14], elL:[-25,0,0], shR:[-172,0,-14], elR:[-25,0,0] });
S.TWIND = P({ spine:[-18,0,0], chest:[-8,0,0], head:[-10,0,0], shL:[-195,0,14], elL:[-45,0,0], shR:[-195,0,-14], elR:[-45,0,0],
              hipL:[-30,0,6], knL:[30,0,0], hipR:[10,0,-6], knR:[20,0,0], anR:[10,0,0], y:-0.05 });
S.TREL  = P({ spine:[28,0,0], chest:[8,0,0], head:[-16,0,0], shL:[-95,0,12], elL:[-5,0,0], shR:[-95,0,-12], elR:[-5,0,0],
              hipL:[-45,0,6], knL:[45,0,0], hipR:[20,0,-6], knR:[10,0,0], anR:[15,0,0], y:-0.08 });
S.PUSH  = P({ spine:[28,0,0], chest:[5,0,0], head:[-22,0,0], shL:[-80,0,10], elL:[-35,0,0], shR:[-80,0,-10], elR:[-35,0,0] });
S.SIT   = P({ spine:[2,0,0], head:[-4,0,0], shL:[-20,0,10], elL:[-60,0,0], shR:[-20,0,-10], elR:[-60,0,0], hipL:[-88,0,8], knL:[88,0,0], hipR:[-88,0,-8], knR:[88,0,0] });


// klaviatura: faqat matn kiritiladigan joyda (matn maydoni, ro'yxat, slayder) yorliqlar o'chadi.
// Katakcha, tugma, rang tanlash fokusda bo'lsa ham Delete, G/R/S, A va boshqalar ishlayveradi.
var kbText = function(a){ a = a || document.activeElement; if (!a) return false; if (a.isContentEditable) return true;
  if (a.tagName === "TEXTAREA" || a.tagName === "SELECT") return true;
  if (a.tagName !== "INPUT") return false;
  return !/^(checkbox|radio|button|submit|reset|color|file|image)$/i.test(a.type || "text"); };
