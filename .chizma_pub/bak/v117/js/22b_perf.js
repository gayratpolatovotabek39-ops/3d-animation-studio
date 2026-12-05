/* ================= ⚡ Tezlik: ko'p obyektli sahnada qotmaslik =================
   1) Ekrandan (va quyosh soyasi maydonidan) tashqaridagi daraxt, mashina, o't-gul, monster endi chizilmaydi.
      Avval bular `frustumCulled = false` edi — sahnaning narigi chetidagi narsa ham har kadrda 2 marta (rasm + soya) chizilardi.
   2) 🌳 O'simlik ekish va 🛣 yo'l chizishda yer balandligini topish tezlashtirildi: nur endi faqat «yer bo'la oladigan»
      oddiy meshlarga otiladi (personaj, narsa, minglab o't nusxalari, skelet modellar emas) va avval qutisi bo'yicha saralanadi.
      Ekinda har bir o'simlik uchun alohida o'lchash o'rniga 0.5 m to'r bo'yicha eslab qolinadi. */
const PERF = { seen: new WeakSet(), geo: new WeakSet(), t: 0, gnd: null, gndT: -1e9 };

/* ---- 1) ko'rinmaydigan narsalarni chizmaslik ---- */
function perfCullable(o){
  if (!o.isMesh || o.isSkinnedMesh || o.frustumCulled) return false;
  if (o.renderOrder < 0) return false; // osmon sferalari
  const g = o.geometry; if (!g || !g.attributes || !g.attributes.position) return false;
  if (g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length) return false;
  if (o.isInstancedMesh && o.instanceMatrix && o.instanceMatrix.usage === THREE.DynamicDrawUsage) return false; // har kadrda o'zgaradigan effektlar
  for (let q = o; q; q = q.parent){ const u = q.userData || {}; if (u.isChar || u.noCull) return false; }
  return true;
}
function perfCullPass(){
  scene.traverse(o => {
    if (!o.isMesh || PERF.seen.has(o)) return; PERF.seen.add(o);
    if (!perfCullable(o)) return;
    const g = o.geometry;
    try {
      if (o.isInstancedMesh){
        o.computeBoundingSphere(); const s = o.boundingSphere; if (!s || !isFinite(s.radius) || s.radius > 600) return;
        s.radius = s.radius * 1.2 + 0.5;
      } else {
        if (!PERF.geo.has(g)){ PERF.geo.add(g); g.computeBoundingSphere(); const s = g.boundingSphere; if (s && isFinite(s.radius)) s.radius = s.radius * 1.25 + (g.attributes.aWind ? 0.3 : 0.05); }
        const s = g.boundingSphere; if (!s || !isFinite(s.radius) || s.radius > 600) return;
      }
      o.frustumCulled = true;
    } catch (e){}
  });
}

/* ---- 2) yer balandligini tez topish ---- */
// «yer» bo'la oladigan meshlar ro'yxati (dunyo qutisi bilan); 0.7 s davomida qayta ishlatiladi
function gndCands(){
  const t = performance.now(); if (PERF.gnd && t - PERF.gndT < 700) return PERF.gnd;
  scene.updateMatrixWorld();
  const out = [], giz = typeof camGizmos !== "undefined" ? camGizmos : null;
  const walk = (o, inRoad) => {
    if (!o.visible) return;
    if (o === PL.group || o === PL.handles || o === RD.handles || o === giz) return;
    const u = o.userData || {}; if (u.pick || u.isChar) return;
    const road = inRoad || o === RD.group;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.renderOrder >= 0){
      const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox.clone().applyMatrix4(o.matrixWorld);
      if (isFinite(b.min.x) && b.max.x - b.min.x < 5000) out.push({ o, b, road, ground: o === GROUND });
    }
    for (const c of o.children) walk(c, road);
  };
  for (const c of scene.children) walk(c, false);
  PERF.gnd = out; PERF.gndT = t; return out;
}
function gndReset(){ PERF.gnd = null; }
// 🌳 ekin: tepadan pastga nur, faqat shu nuqta ustidagi meshlarga
const plDown = new THREE.Raycaster(), plDownDir = V3(0, -1, 0);
// asosiy yer (GROUND) — 205 ming uchburchakli to'r: nur otmasdan, yer shakli formulasidan
function gndY(x, z){ return GROUND.position.y + (typeof terH === "function" ? terH(x, z) : 0); }
plGroundY = function(x, z, fallback){
  const C = gndCands(), list = []; let yG = -Infinity;
  for (const c of C){ const b = c.b; if (x >= b.min.x - 0.01 && x <= b.max.x + 0.01 && z >= b.min.z - 0.01 && z <= b.max.z + 0.01){ if (c.ground) yG = gndY(x, z); else list.push(c.o); } }
  let y = yG;
  if (list.length){ plDown.set(V3(x, 400, z), plDownDir); plDown.far = 800; const h = plDown.intersectObjects(list, false)[0]; if (h && h.point.y > y) y = h.point.y; }
  return y > -Infinity ? y : fallback;
};
// kamera nurining yer bilan kesishishi (tekislik + yer shakli bo'yicha bir necha aniqlashtirish)
function gndRay(r){
  const p = V3(), pl = new THREE.Plane(V3(0, 1, 0), -GROUND.position.y);
  if (!r.intersectPlane(pl, p)) return null;
  for (let i = 0; i < 6; i++){ pl.constant = -gndY(p.x, p.z); if (!r.intersectPlane(pl, p)) return null; }
  return p;
}
// to'r bo'yicha eslab qolish (bitta ekinni qurish davomida)
{ const base = plSpots; plSpots = function(p){
    const memo = new Map(), raw = plGroundY;
    plGroundY = function(x, z, fb){ const k = Math.round(x * 2) + "," + Math.round(z * 2); let y = memo.get(k);
      if (y === undefined){ y = raw(Math.round(x * 2) / 2, Math.round(z * 2) / 2, NaN); memo.set(k, y); }
      return isNaN(y) ? raw(x, z, fb) : y; };
    gndReset();
    try { return base(p); } finally { plGroundY = raw; }
  }; }
// 🛣/🌳 sichqoncha bosilgan yer nuqtasi: avval qutilar bo'yicha saralash
rdGroundHit = function(){
  const C = gndCands(), list = [], r = ray.ray; let ground = false;
  for (const c of C){ if (c.road) continue; if (c.ground){ ground = true; continue; } if (r.intersectsBox(c.b)) list.push(c.o); }
  const g = ground ? gndRay(r) : null, gd = g ? g.distanceTo(r.origin) : Infinity;
  const hits = list.length ? ray.intersectObjects(list, false) : [];
  for (const h of hits){ if (h.distance > gd) break; const o = h.object;
    const n = h.face ? h.face.normal.clone().transformDirection(o.matrixWorld) : V3(0, 1, 0); if (n.y < 0.5) continue;
    return h.point; }
  if (g) return g;
  const p = V3(); return ray.ray.intersectPlane(groundPlane, p) ? p : null;
};
// yangi ekin qurilayotganda eski ro'yxat ishlatilmasin
{ const base = plBuild; plBuild = function(p){ gndReset(); return base(p); }; }

/* ---- har soniyada yangi paydo bo'lgan meshlarni ko'rib chiqish ---- */
{ const base = updateWeather; updateWeather = function(dt){ const r = base(dt); const t = performance.now(); if (t - PERF.t > 800){ PERF.t = t; try { perfCullPass(); } catch (e){} } return r; }; }
