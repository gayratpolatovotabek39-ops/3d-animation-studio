/* ================= 🍂 Daraxtlar: uchayotgan barglar, urilganda tebranish, singan shox =================
   • Shamol kuchaysa (ayniqsa tornado yoki bo'ronda) daraxtlardan barg uziladi: havoda aylanib, shamol tomonga uchib,
     yerga tushadi va bir necha soniyadan keyin yo'qoladi. Kuzgi/oltin daraxtlardan ko'proq, sariq-qizg'ish barg tushadi.
   • Mashina yoki narsa daraxtga sekin urilsa — daraxt tanasi bilan silkinib, prujina kabi tebranib to'xtaydi
     (o'rtacha zarbada bitta shox sinib tushadi, barglar to'kiladi). Kuchli zarbada avvalgidek yiqiladi.
   Hammasi sahna vaqtida yuradi — kadrma-kadr va jonli videoda bir xil silliq. «🍂 Barglar» katagi ob-havo qatorida. */
const LEAF = { on: true, max: 360, n: 0, items: [], mesh: null, acc: new Map(), bbox: new WeakMap(), bboxT: new WeakMap() };
try { const s = JSON.parse(localStorage.getItem("chizma_leaves_v1") || "null"); if (s) LEAF.on = s.on !== false; } catch (e){}
(function leafInit(){
  const g = new THREE.PlaneGeometry(0.11, 0.07); g.translate(0, 0.0, 0);
  // barg shakli: chetlarini toraytirib ellips qilamiz
  const p = g.attributes.position; for (let i = 0; i < p.count; i++){ const x = p.getX(i), y = p.getY(i); p.setY(i, y * (1 - Math.abs(x) / 0.11)); }
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, vertexColors: false });
  LEAF.mesh = new THREE.InstancedMesh(g, m, LEAF.max); LEAF.mesh.count = 0; LEAF.mesh.frustumCulled = false; LEAF.mesh.castShadow = true;
  LEAF.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  LEAF.mesh.setColorAt(0, new THREE.Color(1, 1, 1)); LEAF.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  LEAF.mesh.userData.noPick = true; scene.add(LEAF.mesh);
})();
const LEAF_AUTUMN = /kuzgi|oltin|saksovul|quiver/;
const _lq = new THREE.Quaternion(), _le = new THREE.Euler(), _lm = new THREE.Matrix4(), _ls = new THREE.Vector3(), _lc = new THREE.Color();
function leafTrees(){ return things.filter(t => t.k && t.k.tree && t.kind !== "chiroq" && t.state !== "broken" && t.state !== "toppled" && t.mesh && t.mesh.visible && !/lamp|street/.test(t.k.glb || "")); }
function leafBox(th){
  // daraxt qutisi (1–2 soniyada bir yangilanadi): barg toji — yuqori 45%
  const t = LEAF.bboxT.get(th) || -1e9; let b = LEAF.bbox.get(th);
  if (!b || now - t > 1.5 || now < t){ b = new THREE.Box3().setFromObject(th.mesh); LEAF.bbox.set(th, b); LEAF.bboxT.set(th, now); }
  return b;
}
function leafColor(th, out){
  const au = LEAF_AUTUMN.test(th.kind + " " + (th.k.glb || ""));
  if (au){ const r = Math.random(); return out.setHSL(0.05 + r * 0.08, 0.85, 0.45 + Math.random() * 0.12); }
  const c = out.setHex(th.k.color || 0x5f7442); const hsl = {}; c.getHSL(hsl);
  // yashil daraxtdan asosan yashil, ba'zan sarg'ish (quruq) barg
  if (Math.random() < 0.25) return out.setHSL(0.12 + Math.random() * 0.06, 0.6, 0.45);
  return out.setHSL(Math.min(0.4, Math.max(0.18, hsl.h + (Math.random() - 0.5) * 0.05)), Math.min(0.8, hsl.s + 0.1), Math.max(0.25, hsl.l));
}
function leafSpawn(th, n, burst){
  const b = leafBox(th), sy = b.max.y - b.min.y; if (!(sy > 0.3)) return;
  for (let i = 0; i < n; i++){
    if (LEAF.items.length >= LEAF.max){ const k = LEAF.items.findIndex(l => l.rest); if (k >= 0) LEAF.items.splice(k, 1); else return; }
    const x = b.min.x + Math.random() * (b.max.x - b.min.x), z = b.min.z + Math.random() * (b.max.z - b.min.z), y = b.min.y + sy * (0.55 + Math.random() * 0.4);
    const v = burst ? V3((Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3) : V3(0, 0, 0);
    LEAF.items.push({ p: V3(x, y, z), v, rot: V3(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: V3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
      ph: Math.random() * 6.28, c: leafColor(th, new THREE.Color()), s: 0.8 + Math.random() * 0.6, rest: false, t: 0 });
  }
}
function leafGround(x, z){ try { if (typeof terH === "function"){ const y = terH(x, z); if (isFinite(y)) return y; } } catch (e){} return 0; }
function leafTick(dt){
  if (!LEAF.mesh) return;
  const str = typeof WIND !== "undefined" && WIND.on ? WIND.str : 0, wx = typeof WNOW !== "undefined" ? WNOW : { tornado: 0, rain: 0 };
  const dir = typeof windDir !== "undefined" ? windDir : V3(1, 0, 0);
  // uzilish: shamol ~0.22 dan oshganda boshlanadi, kuchayishi bilan tez ortadi
  if (LEAF.on && (str > 0.22 || wx.tornado > 0.05)){
    for (const th of leafTrees()){
      const au = LEAF_AUTUMN.test(th.kind + " " + (th.k.glb || "")) ? 4 : 1;
      let tr = 0; if (wx.tornado > 0.05 && typeof tor !== "undefined"){ const d = Math.hypot(th.pos.x - tor.pos.x, th.pos.z - tor.pos.z); tr = Math.max(0, 1 - d / 16) * wx.tornado * 18; }
      const rate = (Math.max(0, str - 0.22) * 6 * au + tr) * Math.min(1.5, (th.k.h || 3) / 3);
      const a = (LEAF.acc.get(th) || 0) + rate * dt; const k = Math.floor(a); LEAF.acc.set(th, a - k); if (k > 0) leafSpawn(th, Math.min(k, 6), false);
    }
  }
  // harakat: shamol oqimi + havo qarshiligi + aylanib tebranish (barg «suzib» tushadi)
  const wv = dir.clone().multiplyScalar(0.4 + str * 3.2);
  let m = 0;
  for (let i = LEAF.items.length - 1; i >= 0; i--){
    const L = LEAF.items[i]; L.t += dt;
    if (!L.rest){
      const flut = Math.sin(now * 3.1 + L.ph), flut2 = Math.cos(now * 2.3 + L.ph * 1.7);
      let ax = (wv.x - L.v.x) * 1.6 + flut * 1.2, az = (wv.z - L.v.z) * 1.6 + flut2 * 1.2, ay = -9.8 + (-0.7 - L.v.y) * 8 + Math.abs(flut) * 6;
      if (wx.tornado > 0.05 && typeof tor !== "undefined"){ const dx = L.p.x - tor.pos.x, dz = L.p.z - tor.pos.z, d = Math.hypot(dx, dz) + 0.5, f = Math.max(0, 1 - d / 14) * wx.tornado;
        ax += (-dz / d * 9 - dx / d * 2) * f; az += (dx / d * 9 - dz / d * 2) * f; ay += 14 * f; }
      L.v.x += ax * dt; L.v.y += ay * dt; L.v.z += az * dt; L.p.addScaledVector(L.v, dt);
      L.rot.addScaledVector(L.w, dt);
      const gy = leafGround(L.p.x, L.p.z) + 0.01;
      if (L.p.y <= gy){ L.p.y = gy; L.rest = true; L.t = 0; L.rot.x = -Math.PI / 2 + (Math.random() - 0.5) * 0.3; L.rot.z = (Math.random() - 0.5) * 0.3; }
      if (L.p.y > 60 || L.t > 40){ LEAF.items.splice(i, 1); continue; }
    } else if (L.t > 6){ LEAF.items.splice(i, 1); continue; }
    if (m >= LEAF.max) continue;
    const fade = L.rest ? Math.max(0, 1 - Math.max(0, L.t - 4.5) / 1.5) : 1;
    _le.set(L.rot.x, L.rot.y, L.rot.z); _lq.setFromEuler(_le); _ls.setScalar(L.s * fade + 1e-4);
    _lm.compose(L.p, _lq, _ls); LEAF.mesh.setMatrixAt(m, _lm); LEAF.mesh.setColorAt(m, L.c); m++;
  }
  LEAF.mesh.count = m; LEAF.mesh.instanceMatrix.needsUpdate = true; if (LEAF.mesh.instanceColor) LEAF.mesh.instanceColor.needsUpdate = true;
  treeWobbleTick(dt);
}
{ const base = updateWeather; updateWeather = function(dt){ const r = base(dt); try { leafTick(Math.min(dt, 0.1)); } catch (e){ console.warn("leaf", e); } return r; }; }
// sahna qayta boshlanganda (video boshidan) — barglar tozalansin
{ const base = resetScene; resetScene = function(){ const r = base.apply(this, arguments); LEAF.items.length = 0; if (LEAF.mesh) LEAF.mesh.count = 0; return r; }; }

/* ---- urilish: daraxt tanasi bilan silkinadi (massa-prujina), o'rtacha zarbada shox sinadi ---- */
const WOB = new Map();
function treeWobble(th, dir, speed){
  if (!th.mesh) return; const w = WOB.get(th);
  const ax = V3(dir.z, 0, -dir.x).normalize(), imp = Math.min(0.5, 0.08 + speed * 0.09) * (th.k.h > 4 ? 0.8 : 1);
  if (w){ w.v += imp * 6; w.ax.lerp(ax, 0.5).normalize(); return; }
  WOB.set(th, { ax, a: 0, v: imp * 6, q0: th.mesh.quaternion.clone(), f: th.k.h > 4 ? 1.1 : 1.6 });
  leafSpawn(th, Math.round(4 + speed * 5), true);
  if (speed > 1.1){ // shox sinib tushadi
    const b = leafBox(th), at = V3((b.min.x + b.max.x) / 2 + dir.x * 0.4, b.min.y + (b.max.y - b.min.y) * 0.6, (b.min.z + b.max.z) / 2 + dir.z * 0.4);
    try { spawnChunks(at, 0x6b4a2e, 1, dir, 1.5, 0.28); spawnChunks(at, th.k.color || 0x5f7442, 3, dir, 1.8, 0.16); } catch (e){}
    leafSpawn(th, 10, true);
  }
}
function treeWobbleTick(dt){
  for (const [th, w] of WOB){
    if (!th.mesh || th.state === "toppled" || th.state === "broken" || !things.includes(th)){ WOB.delete(th); continue; }
    const om = 6.2832 * w.f, n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let i = 0; i < n; i++){ w.v += (-om * om * w.a - 2 * 0.18 * om * w.v) * h; w.a += w.v * h; }
    _lq.setFromAxisAngle(w.ax, w.a); th.mesh.quaternion.copy(w.q0).premultiply(_lq);
    if (Math.abs(w.a) < 2e-4 && Math.abs(w.v) < 2e-3){ th.mesh.quaternion.copy(w.q0); WOB.delete(th); }
  }
}
{ const base = bump; bump = function(th, dir, speed, by){
    if (th && th.k && th.k.tree && th.kind !== "chiroq" && !(speed > 2.2 || (by && by.heavy)) && !(now - th.lastHit < 0.25)){
      const d = dir.clone().setY(0); if (d.lengthSq() < 1e-6) d.set(1, 0, 0); d.normalize();
      treeWobble(th, d, speed || 1); }
    return base.apply(this, arguments); }; }
{ const base = topple; topple = function(th, dir){ WOB.delete(th); const r = base.apply(this, arguments); try { if (th && th.k && th.k.tree && th.kind !== "chiroq") leafSpawn(th, 24, true); } catch (e){} return r; }; }

/* ---- boshqaruv: ob-havo qatorida «🍂 Barglar» ---- */
(function leafUi(){
  const sp = document.getElementById("windCtl"); if (!sp || document.getElementById("leafOn")) return;
  const l = document.createElement("label"); l.title = "Kuchli shamol, bo'ron va tornadoda daraxtlardan barg uzilib uchsin; urilganda ham to'kilsin";
  l.innerHTML = `<input type="checkbox" id="leafOn"${LEAF.on ? " checked" : ""}> 🍂 Barglar uchsin`; sp.appendChild(l);
  document.getElementById("leafOn").onchange = e => { LEAF.on = e.target.checked; try { localStorage.setItem("chizma_leaves_v1", JSON.stringify({ on: LEAF.on })); } catch (er){} };
})();
