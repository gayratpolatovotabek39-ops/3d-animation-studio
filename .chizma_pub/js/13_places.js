/* ================= Poly Haven nature: loader, things, decor (instanced), ground textures ================= */

const CARD = /grass|shrub|fern|dandelion|flower|celandine|leaves|twig/i;
function natureLoad(name){
  if (NAT.cache[name]) return NAT.cache[name];
  NAT.cache[name] = fetch(new URL("nature/" + name + ".txt", document.baseURI).href).then(r => { if (!r.ok) throw new Error(name + " " + r.status); return r.text(); }).then(t => new Promise((res, rej) => {
    const bin = atob(t.trim()), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    new THREE.GLTFLoader().parse(buf.buffer, "", g => {
      const root = g.scene; root.updateMatrixWorld(true);
      const variants = [];
      for (const node of root.children){
        const parts = []; const box = new THREE.Box3();
        node.traverse(o => { if (!o.isMesh) return; const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); geo.computeBoundingBox(); box.union(geo.boundingBox);
          const mt = o.material; if (mt.map) mt.map.encoding = THREE.sRGBEncoding;
          if (mt.transparent || mt.alphaTest > 0 || CARD.test(mt.name || "") || CARD.test(name)){ mt.transparent = false; mt.alphaTest = 0.45; mt.depthWrite = true; mt.side = THREE.DoubleSide; }
          mt.metalness = 0; mt.roughness = Math.max(0.75, mt.roughness || 0.9);
          parts.push({ geo, mat: mt }); });
        if (!parts.length) continue;
        const c = box.getCenter(V3()); for (const p of parts){ p.geo.translate(-c.x, -box.min.y, -c.z); p.geo.computeBoundingSphere(); }
        variants.push({ parts, size: box.getSize(V3()), name: node.name || "", box: box.clone() });
      }
      // all nodes together as one object (a crate with its lid and latch), recentred the same way
      const wb = new THREE.Box3(); variants.forEach(v => wb.union(v.box)); const wc = wb.getCenter(V3());
      const whole = { parts: [], size: wb.getSize(V3()) };
      variants.forEach(v => { const c = v.box.getCenter(V3()); for (const p of v.parts){ const g2 = p.geo.clone(); g2.translate(c.x - wc.x, v.box.min.y - wb.min.y, c.z - wc.z); g2.computeBoundingSphere(); whole.parts.push({ geo: g2, mat: p.mat }); } });
      res({ variants, whole });
    }, e => rej(e));
  }));
  NAT.cache[name].catch(e => console.warn("nature", name, e));
  return NAT.cache[name];
}
function natureAttach(th){
  const k = th.k;
  natureLoad(k.glb).then(a => {
    if (!a.variants.length || !th.mesh.parent && !things.includes(th)) return;
    const v = k.whole ? a.whole : (k.vname && a.variants.find(x => x.name.includes(k.vname))) || a.variants[(th.n - 1) % a.variants.length], g = new THREE.Group();
    for (const p of v.parts){ const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.userData.pick = th; pickMeshes.push(m);
      if (p.mat.alphaTest > 0 && p.mat.map) m.customDepthMaterial = p.depth || (p.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: p.mat.map, alphaTest: p.mat.alphaTest, side: THREE.DoubleSide }));
      g.add(m); }
    g.scale.setScalar(k.fitH ? k.fitH / Math.max(0.05, v.size.y) : (k.sc || 1));
    th.mesh.children.filter(o => o.userData.placeholder).forEach(o => { th.mesh.remove(o); const i = pickMeshes.indexOf(o); if (i >= 0) pickMeshes.splice(i, 1); });
    th.mesh.add(g); th.h = Math.max(0.3, k.fitH || v.size.y * (k.sc || 1));
    { const sc = g.scale.x; physResize(th, v.size.x * sc, v.size.y * sc, v.size.z * sc); }
  }).catch(() => {});
}
// decor: grass, flowers, ferns, small rocks — drawn with one InstancedMesh per part, not interactive
const DECOR = { maysa: ["grass_medium_01", "grass_medium_02"], "o't": ["grass_bermuda_01"], gul: ["flower_gazania", "dandelion_01", "celandine_01"],
  qirqquloq: ["fern_02"], butacha: ["shrub_04"], toshcha: ["rock_moss_set_01", "stone_01"] };
const DECOR_SC = { grass_medium_01: 1.6, grass_medium_02: 1.5, grass_bermuda_01: 1.5, flower_gazania: 1.0, dandelion_01: 1.0, celandine_01: 1.1, fern_02: 0.9, shrub_04: 1.6, rock_moss_set_01: 0.35, stone_01: 3.0 };
function rand(a, b){ return a + Math.random() * (b - a); }
async function addDecor(kind, count, cx, cz, rad, avoidR){
  const names = DECOR[kind]; if (!names) return;
  for (const name of names){
    let a; try { a = await natureLoad(name); } catch (e){ continue; }
    const n = Math.max(1, Math.round(count / names.length)), per = a.variants.map(() => []);
    for (let i = 0; i < n; i++){
      let x, z, tries = 0; do { const ang = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * rad; x = cx + Math.cos(ang) * r; z = cz + Math.sin(ang) * r; tries++; } while (avoidR && (Math.hypot(x, z) < avoidR || ((name === "rock_moss_set_01" || name === "shrub_04" || name === "fern_02") && z > 4 && Math.abs(x) < 7)) && tries < 12);
      const vi = Math.floor(Math.random() * a.variants.length), s = (DECOR_SC[name] || 1) * rand(0.75, 1.25);
      per[vi].push(new THREE.Matrix4().compose(V3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), Math.random() * 6.283), V3(s, s, s)));
    }
    a.variants.forEach((v, vi) => { const mats = per[vi]; if (!mats.length) return;
      for (const p of v.parts){ const im = new THREE.InstancedMesh(p.geo, p.mat, mats.length); mats.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true;
        im.castShadow = !/grass|flower|dandelion|celandine/.test(name); im.receiveShadow = true; im.frustumCulled = false; scene.add(im); NAT.decor.push(im); } });
  }
}
function clearDecor(){ for (const m of NAT.decor){ scene.remove(m); m.dispose && m.dispose(); } NAT.decor = []; }
const GROUNDS = { kubik: "Kubik o't", chizma: "Oq chizma", ot: "O't", ormon: "O'rmon", barg: "Xazon", tuproq: "Tuproq", qum: "Qum", toshloq: "Toshloq", qor: "Qor", asfalt: "Asfalt" };
const GROUND_REP = { kubik: 15, ot: 10, ormon: 14, barg: 14, tuproq: 14, qum: 12, toshloq: 12, qor: 12, asfalt: 16 };
let chizmaTex = null;
const GM = () => window.__skyGM || GROUND.material;
function setGround(id){
  if (!chizmaTex) chizmaTex = GM().map;
  NAT.ground = id; document.querySelectorAll("#groundRow button").forEach(b => b.setAttribute("aria-pressed", b.dataset.g === id ? "true" : "false"));
  if (id === "chizma"){ GM().map = chizmaTex; GM().needsUpdate = true; return; }
  const apply = t => { if (NAT.ground !== id) return; GM().map = t; GM().needsUpdate = true; };
  if (NAT.groundTex[id]) return apply(NAT.groundTex[id]);
  new THREE.TextureLoader().load(new URL("nature/ground/" + id + ".jpg", document.baseURI).href, t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; { const rp = (GROUND_REP[id] || 12) * (typeof TR_SZ !== "undefined" ? TR_SZ / 60 : 1); t.repeat.set(rp, rp); } t.anisotropy = 8; if (id === "kubik"){ t.magFilter = THREE.NearestFilter; } t.encoding = THREE.sRGBEncoding; NAT.groundTex[id] = t; apply(t); });
}
// ready-made places

/* ===== Kenney environment kits (CC0, kenney.nl): city, neighbourhood, fairy-tale village, camp ===== */
const KIT = { cache: {}, group: new THREE.Group(), bodies: [] }; scene.add(KIT.group);
const KIT_SCALE = { city: 6.5, mahalla: 6.5, qishloq: 1.8, tabiat: 3 };
function kitLoad(kit){
  if (KIT.cache[kit]) return KIT.cache[kit];
  KIT.cache[kit] = fetch(new URL("kits/" + kit + ".txt", document.baseURI).href).then(r => { if (!r.ok) throw new Error(kit + " " + r.status); return r.text(); }).then(t => new Promise((res, rej) => {
    const bin = atob(t.trim()), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    new THREE.GLTFLoader().parse(buf.buffer, "", g => {
      const lib = {}; g.scene.updateMatrixWorld(true);
      for (const node of g.scene.children){
        node.traverse(o => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true;
          const mt = o.material; if (mt.map){ mt.map.encoding = THREE.sRGBEncoding; mt.map.anisotropy = 4; } else if (!mt.userData.lin){ mt.color.convertSRGBToLinear(); mt.userData.lin = true; } mt.metalness = 0; mt.roughness = Math.max(0.7, mt.roughness || 0.9); });
        const box = new THREE.Box3().setFromObject(node); node.position.set(0, 0, 0); node.rotation.set(0, 0, 0); node.scale.set(1, 1, 1);
        lib[node.name] = { node, minY: box.min.y, h: box.max.y - box.min.y };
      }
      res(lib); }, rej); }));
  return KIT.cache[kit];
}
function kitClear(){
  for (const o of KIT.group.children.slice()) KIT.group.remove(o);
  if (PH) for (const b of KIT.bodies) PH.w.removeBody(b); KIT.bodies.length = 0;
}
function kitAdd(lib, kit, name, x, z, yaw, s, collide){
  const it = lib[name]; if (!it) return null;
  const sc = KIT_SCALE[kit] * (s || 1), m = it.node.clone();
  m.scale.setScalar(sc); m.position.set(x, -it.minY * sc, z); m.rotation.y = yaw || 0; KIT.group.add(m);
  if (collide && PH && Math.abs(x) < LIM + 20 && Math.abs(z) < LIM + 20){
    m.updateMatrixWorld(true); const bx = new THREE.Box3().setFromObject(m), c = bx.getCenter(V3()), e = bx.getSize(V3()).multiplyScalar(0.45);
    const b = new CANNON.Body({ mass: 0, material: PH.mGround }); b.addShape(new CANNON.Box(new CANNON.Vec3(Math.max(0.05, e.x), Math.max(0.05, e.y), Math.max(0.05, e.z))));
    b.position.set(c.x, c.y, c.z); PH.w.addBody(b); KIT.bodies.push(b); }
  return m;
}
function seeded(s){ return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/* ===== realistic places: a Poly Haven panorama projected onto the ground + real-scale Poly Haven props ===== */
const SKY = { mesh: null, cur: null, tex: {}, env: {}, pmrem: null, groundMat: null };
const SKY_VS = "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }";
const SKY_FS = `varying vec3 vW; uniform sampler2D map; uniform float radius; uniform float height; uniform float rot;
float diskHit(vec3 ro, vec3 rd, vec3 c, vec3 n, float r){ float d = dot(rd, n); if (d > 0.0) return 1e6; vec3 o = ro - c; float t = -dot(n, o) / d; vec3 q = o + rd * t; return dot(q, q) < r * r ? t : 1e6; }
float sphereHit(vec3 ro, vec3 rd, float ra){ float b = dot(ro, rd); float c = dot(ro, ro) - ra * ra; float h = b * b - c; if (h < 0.0) return -1.0; return -b + sqrt(h); }
void main(){
  vec3 p = normalize(vW - cameraPosition); vec3 cp = cameraPosition; cp.y -= height;
  float t = sphereHit(cp, p, radius);
  if (t > 0.0){ float t2 = diskHit(cp, p, vec3(0.0, -height, 0.0), vec3(0.0, 1.0, 0.0), radius); p = normalize((cp + min(t, t2) * p) / radius); } else p = vec3(0.0, 1.0, 0.0);
  float a = atan(p.z, p.x) + rot;
  vec2 uv = vec2(a * 0.15915494 + 0.5, asin(clamp(p.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  gl_FragColor = texture2D(map, uv);
}`;
function loadTex(url){ return new Promise((res, rej) => new THREE.TextureLoader().load(new URL(url, document.baseURI).href, res, undefined, rej)); }
function sunFromImage(img){
  const cv = document.createElement("canvas"), W = 256, H = 128; cv.width = W; cv.height = H; const g = cv.getContext("2d"); g.drawImage(img, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H / 2).data; let best = -1, bi = 0;
  for (let i = 0; i < W * H / 2; i++){ const l = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; if (l > best){ best = l; bi = i; } }
  const x = bi % W, y = Math.floor(bi / W), u = (x + 0.5) / W, v = 1 - (y + 0.5) / H;
  const a = (u - 0.5) * Math.PI * 2, lat = Math.max(0.35, (v - 0.5) * Math.PI);
  return V3(Math.cos(lat) * Math.cos(a), Math.sin(lat), Math.cos(lat) * Math.sin(a));
}
async function setSky(name, o){
  o = o || {};
  if (!name){
    if (SKY.mesh){ scene.remove(SKY.mesh); SKY.mesh = null; } scene.environment = null; SKY.cur = null;
    if (GROUND && SKY.groundMat){ GROUND.material = SKY.groundMat; SKY.groundMat = null; } window.__skyGM = null; window.__skyOn = false;
    SUN_OFF.set(5, 10, 7); return;
  }
  SKY.cur = name;
  const [bg, env] = await Promise.all([SKY.tex[name] || (SKY.tex[name] = loadTex("sky/" + name + ".jpg")), SKY.env[name] || (SKY.env[name] = loadTex("sky/" + name + "_env.jpg"))]);
  if (SKY.cur !== name) return;
  bg.minFilter = THREE.LinearFilter; bg.generateMipmaps = false; bg.anisotropy = 8;
  const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: bg }, radius: { value: o.radius || 70 }, height: { value: o.height || 1.7 }, rot: { value: o.rot || 0 } },
    vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false });
  if (SKY.mesh) scene.remove(SKY.mesh);
  SKY.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 12), mat); SKY.mesh.scale.setScalar(150); SKY.mesh.renderOrder = -10; SKY.mesh.frustumCulled = false; scene.add(SKY.mesh);
  if (!SKY.pmrem){ SKY.pmrem = new THREE.PMREMGenerator(renderer); }
  env.encoding = THREE.sRGBEncoding; env.mapping = THREE.EquirectangularReflectionMapping;
  SKY.pm = SKY.pm || {}; if (!SKY.pm[name]) SKY.pm[name] = SKY.pmrem.fromEquirectangular(env).texture;
  scene.environment = SKY.pm[name];
  window.__skyOn = true; if (GROUND){ if (!SKY.groundMat) SKY.groundMat = GROUND.material; window.__skyGM = SKY.groundMat; GROUND.material = SKY.shadowMat || (SKY.shadowMat = new THREE.ShadowMaterial({ opacity: 0.42 })); }
  const sd = sunFromImage(env.image); if (o.rot){ const a = -o.rot, c = Math.cos(a), s = Math.sin(a); const x = sd.x * c - sd.z * s, z = sd.x * s + sd.z * c; sd.x = x; sd.z = z; }
  SUN_OFF.copy(sd.multiplyScalar(14));
}
async function realAdd(name, x, z, yaw, o){
  o = o || {};
  let a; try { a = await natureLoad(name); } catch (e){ return null; }
  const v = o.v != null ? a.variants[o.v % a.variants.length] : a.whole, g = new THREE.Group();
  for (const p of v.parts){ const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = true; m.receiveShadow = true;
    if (p.mat.alphaTest > 0 && p.mat.map) m.customDepthMaterial = p.depth || (p.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: p.mat.map, alphaTest: p.mat.alphaTest, side: THREE.DoubleSide }));
    g.add(m); }
  const s = o.h ? o.h / Math.max(0.05, v.size.y) : (o.s || 1);
  g.scale.setScalar(s); g.position.set(x, o.y || 0, z); g.rotation.y = yaw || 0;
  if (o.tok != null && o.tok !== KIT.tok) return null;
  KIT.group.add(g);
  if (o.collide && PH && Math.abs(x) < LIM + 20 && Math.abs(z) < LIM + 20){
    g.updateMatrixWorld(true); const bx = new THREE.Box3().setFromObject(g), c = bx.getCenter(V3()), e = bx.getSize(V3()).multiplyScalar(0.45);
    const b = new CANNON.Body({ mass: 0, material: PH.mGround }); b.addShape(new CANNON.Box(new CANNON.Vec3(Math.max(0.05, e.x), Math.max(0.05, e.y), Math.max(0.05, e.z))));
    b.position.set(c.x, c.y, c.z); PH.w.addBody(b); KIT.bodies.push(b); }
  return g;
}
const REAL_SCENES = {
  shahar(A){
    for (const [x, z] of [[-7, -9], [7, -9], [-7, 5], [7, 5]]) A("street_lamp_02", x, z, x < 0 ? Math.PI / 2 : -Math.PI / 2, { collide: true });
    A("fire_hydrant", -5, -3.5, 0.4, { collide: true }); A("metal_trash_can", 5.5, -4, 0, { collide: true, v: 0 }); A("trashbag", 6.2, -3.3, 0.6, { collide: true });
    for (let k = 0; k < 4; k++) A("concrete_road_barrier", -4.5 + k * 3, -12, 0, { collide: true });
    A("covered_car", 10, -8, 0.35, { collide: true }); A("covered_car", -11, -9, -0.25, { collide: true });
    A("concrete_road_barrier_02", -9, -1, Math.PI / 2, { collide: true }); A("planter_box_01", 8.5, 1, 0, { collide: true }); A("potted_plant_02", 8.5, 2.6, 0, { collide: true });
  },
  mahalla(A){
    A("round_wooden_table_01", -6, -5, 0, { collide: true }); A("plastic_monobloc_chair_01", -7, -5.2, Math.PI / 2, { collide: true }); A("plastic_monobloc_chair_01", -5, -4.6, -Math.PI / 2, { collide: true });
    A("potted_plant_01", -8.6, -6.6, 0, { collide: true }); A("planter_box_03", 6, -6, 0, { collide: true }); A("watering_can_metal_01", 7.2, -5.1, 1.2, { collide: true });
    A("compost_bags", 8.5, -3, -0.4, { collide: true }); A("metal_trash_can", 4.5, -8, 0, { collide: true, v: 0 });
    A("island_tree_01", -12, -13, 0.7, { h: 8 }); A("tree_small_02", 12, -13, 2, { h: 6.5 });
    for (const [x, z] of [[-10, -8], [10, -8.5], [-12, -2]]) A("shrub_01", x, z, x, { h: 1.3 });
  },
  bozor(A){
    A("wooden_display_shelves_01", -6, -7, 0.4, { collide: true }); A("wooden_display_shelves_01", 6, -7, -0.4, { collide: true });
    for (const [x, z, y] of [[-7.6, -5.4, 0], [-7.6, -5.4, 0.5], [-8.4, -6.2, 0]]) A("wooden_crate_02", x, z, 0.3, { collide: y === 0, y });
    A("wicker_basket_01", -4.5, -5, 0, { collide: true }); A("wicker_basket_02", -5.2, -4.2, 0.6, { collide: true });
    for (let k = 0; k < 5; k++) A("food_apple_01", -4.5 + (k % 3 - 1) * 0.09, -5 + (k > 2 ? 0.08 : -0.05), k, { y: 0.24 + (k > 2 ? 0.05 : 0) });
    A("wooden_barrels_01", 8, -5, 0.3, { collide: true }); A("round_wooden_table_01", 4.8, -4.8, 0, { collide: true });
    A("ceramic_vase_02", 4.6, -4.8, 0, { y: 0.75 }); A("ceramic_vase_03", 5.0, -4.6, 0, { y: 0.75 }); A("brass_pot_01", 5.0, -5.1, 0, { y: 0.75 });
    A("food_pomegranate_01", 4.6, -5.1, 0, { y: 0.75 });
    A("outdoor_table_chair_set_01", 0, -11, 0, { collide: true }); A("wooden_lantern_01", -7.6, -5.4, 0, { y: 1.0 }); A("wooden_bucket_01", 7, -3.6, 0, { collide: true });
    A("potted_plant_02", -10, -2, 0, { collide: true }); A("potted_plant_02", 10, -2, 0, { collide: true });
  },
  lager(A){
    A("stone_fire_pit", -2, -4, 0, { collide: true });
    A("dead_tree_trunk_02", -2, -1.3, Math.PI / 2, { h: 0.55, collide: true }); A("dead_tree_trunk_02", -5, -4.4, 0, { h: 0.55, collide: true });
    A("tree_stump_02", 1.4, -6, 0, { collide: true }); A("wooden_axe", 1.4, -6, 0.5, { y: 0.45 }); A("folding_wooden_stool", 0.8, -2.2, 0.4, { collide: true });
    A("wooden_bucket_01", -6, -6.5, 0, { collide: true }); A("wooden_lantern_01", -6.4, -6, 0, { collide: true });
    A("wooden_picnic_table", 7, -7, 0.3, { collide: true });
    for (const [x, z, v] of [[-10, -10, 0], [-13, -6, 1], [11, -11, 2], [13, -4, 0], [-8, -14, 2], [4, -15, 1]]) A("fir_sapling_medium", x, z, x * 3, { v, h: 3 + (v % 2) });
    for (const [x, z, v] of [[-9, -3, 0], [9, -2, 1], [5, -10, 2], [-4, -11, 3]]) A("shrub_03", x, z, z, { v, s: 1.4 });
    A("dry_branches_medium_01", 3.5, -3, 0.5, { v: 0 }); A("rock_moss_set_02", -11, -1, 0, { v: 0, s: 1.3, collide: true }); A("rock_moss_set_02", 10.5, -6, 2, { v: 2, s: 1.3, collide: true });
  }
};
/* the big city world from the user's Blender file: one model, moved so the chosen district sits on the stage */
const WORLD = { scenes: {}, group: null };
function worldPart(name){
  return WORLD.scenes[name] || (WORLD.scenes[name] = fetch(new URL("world/" + name + ".txt", document.baseURI).href).then(r => { if (!r.ok) throw new Error(name + " " + r.status); return r.text(); }).then(t => new Promise((res, rej) => {
    const bin = atob(t.trim()), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    new THREE.GLTFLoader().parse(buf.buffer, "", g => { g.scene.traverse(o => { if (o.isMesh){ o.castShadow = name === "near"; o.receiveShadow = true; const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { m.metalness = Math.min(m.metalness || 0, 0.2); }); } }); res(g.scene); }, rej); })));
}
/* solid parts of the city (buildings, cars, trunks, fences, walls): boxes people bump into and things bounce off */
const WCOL = { boxes: [], grid: new Map(), on: false, bodies: new Map(), lastSync: -1 };
const WC_CELL = 8, wcKey = (i, j) => i * 100003 + j;
function wcLoad(){ return WCOL.data || (WCOL.data = fetch(new URL("world/colliders.json", document.baseURI).href).then(r => r.json())); }
function wcSet(list, ox, oz){
  dmgRestore(); wcClear(); WCOL.boxes = list.map(b => ({ x: b[0] + ox, y: b[1], z: b[2] + oz, hx: b[3], hy: b[4], hz: b[5] }));
  WCOL.boxes.forEach((b, n) => { for (let i = Math.floor((b.x - b.hx) / WC_CELL); i <= Math.floor((b.x + b.hx) / WC_CELL); i++) for (let j = Math.floor((b.z - b.hz) / WC_CELL); j <= Math.floor((b.z + b.hz) / WC_CELL); j++){ const k = wcKey(i, j); if (!WCOL.grid.has(k)) WCOL.grid.set(k, []); WCOL.grid.get(k).push(n); } });
  WCOL.on = true;
}
function wcClear(){ if (PH) for (const b of WCOL.bodies.values()) PH.w.removeBody(b); WCOL.bodies.clear(); WCOL.grid.clear(); WCOL.boxes = []; WCOL.on = false; }
function wcNear(x, z, r){ const out = new Set(); for (let i = Math.floor((x - r) / WC_CELL); i <= Math.floor((x + r) / WC_CELL); i++) for (let j = Math.floor((z - r) / WC_CELL); j <= Math.floor((z + r) / WC_CELL); j++){ const a = WCOL.grid.get(wcKey(i, j)); if (a) a.forEach(n => out.add(n)); } return out; }
const STEP_UP = 1.02;   // people climb onto blocks, boxes, benches... up to waist height
const NOT_CLIMB = /^(koptok|konus|idish|to'siq|chiroq)$/;
function climbable(t){ const k = t.k; return t.state === "rest" && !t.dragging && !t.tipped && !k.car && !k.tree && !NOT_CLIMB.test(t.kind) && t.h >= 0.2 && t.h <= STEP_UP && !(t.riders && t.riders.some(Boolean)); }
function supportAt(x, z, r, maxTop, who){
  // the highest floor (block tops, flat-topped things) under a small circle at x,z that is not above maxTop
  let best = 0;
  if (WCOL.on) for (const n of wcNear(x, z, r + 1)){ const b = WCOL.boxes[n]; if (b.dead) continue; const top = b.y + b.hy; if (top <= best || top > maxTop) continue;
    if (Math.abs(x - b.x) <= b.hx + r * 0.6 && Math.abs(z - b.z) <= b.hz + r * 0.6) best = top; }
  for (const t of things){ if (!climbable(t)) continue; const top = t.pos.y + t.h; if (top <= best || top > maxTop) continue;
    if (Math.hypot(t.pos.x - x, t.pos.z - z) < t.r * 0.95 + r) best = top; }
  return best;
}
function wcPush(pos, r, footY, step){
  // keep a circle of radius r (on the ground plane) outside every solid box it touches; returns the box hit, or -1
  let hit = -1;
  for (const n of wcNear(pos.x, pos.z, r + 1)){ const b = WCOL.boxes[n]; if (b.dead || b.y + b.hy <= footY + (step || 0.25) || b.y - b.hy >= footY + 1.6) continue;
    const cx = clampN(pos.x, b.x - b.hx, b.x + b.hx), cz = clampN(pos.z, b.z - b.hz, b.z + b.hz); let dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d < 1e-4){ const px = b.hx - Math.abs(pos.x - b.x), pz = b.hz - Math.abs(pos.z - b.z);
      if (px < pz) pos.x = b.x + Math.sign(pos.x - b.x || 1) * (b.hx + r); else pos.z = b.z + Math.sign(pos.z - b.z || 1) * (b.hz + r); }
    else { pos.x = cx + dx / d * r; pos.z = cz + dz / d * r; }
    hit = n; }
  return hit;
}
function wcSweep(a, b, r, footY, step){
  // fast movers: first box the segment a->b (ground plane) enters, so nobody tunnels through a thin wall
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz); if (len < 0.25 || len > 4) return null;
  let best = null;
  for (const n of wcNear((a.x + b.x) / 2, (a.z + b.z) / 2, len / 2 + r + 1)){ const B = WCOL.boxes[n]; if (B.dead || B.y + B.hy <= footY + (step || 0.25) || B.y - B.hy >= footY + 1.6) continue;
    let t0 = 0, t1 = 1, ok = true;
    for (const [p, d, lo, hi] of [[a.x, dx, B.x - B.hx - r, B.x + B.hx + r], [a.z, dz, B.z - B.hz - r, B.z + B.hz + r]]){
      if (Math.abs(d) < 1e-9){ if (p < lo || p > hi){ ok = false; break; } continue; }
      let u0 = (lo - p) / d, u1 = (hi - p) / d; if (u0 > u1){ const q = u0; u0 = u1; u1 = q; } t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1){ ok = false; break; } }
    if (ok && t0 > 0 && (!best || t0 < best.t)) best = { t: t0, n }; }
  return best;
}
function wcTick(){
  if (!WCOL.on) return;
  for (const c of cast){ if (!c.onStage || c.inCar || c.carriedBy){ c._wp = null; continue; }
    const rr = Math.max(0.22, c.r * 0.8), foot = c.flying ? c.pos.y : (c.gy || 0) + (c.jumpY || 0), st = c.flying ? 0.25 : STEP_UP;
    let hb = -1;
    if (c._wp){ const sw = wcSweep(c._wp, c.pos, rr, foot, st); if (sw){ const t = Math.max(0, sw.t - 0.03); c.pos.x = c._wp.x + (c.pos.x - c._wp.x) * t; c.pos.z = c._wp.z + (c.pos.z - c._wp.z) * t; hb = sw.n; } }
    const hp = wcPush(c.pos, rr, foot, st); if (hp >= 0) hb = hp;
    c._wp = c.pos.clone();
    if (hb >= 0 && c.flying && c.flying.v){ const f = c.flying, sp = Math.hypot(f.v.x, f.v.z);
      if (sp > 5 && !f.hitWall){ f.hitWall = true; buildingHit(hb, c.pos.clone().setY(Math.max(1, c.pos.y + 0.6)), f.v.clone().setY(0).normalize(), c.heavy && sp > 8); }
      f.v.x *= -0.25; f.v.z *= -0.25; } }
  for (const t of things){ if (t.k.car && t.state !== "broken" && t.kin > now) wcPush(t.mesh.position, t.r * 0.9, t.mesh.position.y); }
  // physics: static boxes only around what can move, so the solver stays fast
  if (!PH || now - WCOL.lastSync < 0.25) return; WCOL.lastSync = now;
  const want = new Set(), pts = [controls.target, ...things.filter(t => t.state !== "broken").map(t => t.pos), ...cast.map(c => c.pos)];
  const rad = MC.on ? 4 : 10; for (const p of pts) for (const n of wcNear(p.x, p.z, rad)) want.add(n);
  for (const n of want) if (WCOL.boxes[n].dead) want.delete(n);
  for (const [n, b] of WCOL.bodies) if (!want.has(n)){ PH.w.removeBody(b); WCOL.bodies.delete(n); }
  for (const n of want){ if (WCOL.bodies.has(n)) continue; const B = WCOL.boxes[n];
    const b = new CANNON.Body({ mass: 0, material: PH.mGround }); b.addShape(new CANNON.Box(new CANNON.Vec3(B.hx, B.hy, B.hz))); b.position.set(B.x, B.y, B.z); PH.w.addBody(b); WCOL.bodies.set(n, b); }
}
/* building damage: dents where someone hits a wall, a whole house caving in when a heavy body hits it */
const DMG = { meshes: new Map(), anims: [], dust: [] };
const NOT_BUILDING = /Tree|Leave|Canopy|Bush|Flower|Grass|Lawn|Road|Curb|Sidewalk|Walkway|Ground|Fence|Car_|Truck|Mailbox|Manhole|TrashBin|Lake|Meadow|Mountain|wheel|Shrub|Dune|Boulder/i;
function worldMeshes(){ const out = []; for (const g of KIT.group.children) g.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position && !NOT_BUILDING.test(o.name + " " + (o.parent ? o.parent.name : ""))) out.push(o); }); return out; }
function ownGeo(m){ if (!DMG.meshes.has(m)){ DMG.meshes.set(m, m.geometry); m.geometry = m.geometry.clone(); } return m.geometry; }
function editVerts(box, fn){
  // fn(worldPos) -> new worldPos or null; applied to every vertex of the world model inside box (THREE.Box3)
  const wv = V3(), inv = new THREE.Matrix4(), mb = new THREE.Box3(); let n = 0;
  for (const m of worldMeshes()){ m.updateMatrixWorld(true); const g0 = m.geometry; if (!g0.boundingBox) g0.computeBoundingBox();
    mb.copy(g0.boundingBox).applyMatrix4(m.matrixWorld); if (!mb.intersectsBox(box)) continue;
    const g = ownGeo(m), pa = g.attributes.position; inv.copy(m.matrixWorld).invert(); let touched = false;
    for (let i = 0; i < pa.count; i++){ wv.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld); if (!box.containsPoint(wv)) continue;
      const r = fn(wv.clone(), m, i); if (!r) continue; r.applyMatrix4(inv); pa.setXYZ(i, r.x, r.y, r.z); touched = true; n++; }
    if (touched){ pa.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); } }
  return n;
}
function dustPuff(at, n, size){
  if (!DMG.tex){ const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d"); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, "rgba(205,195,180,0.9)"); gr.addColorStop(1, "rgba(205,195,180,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); DMG.tex = new THREE.CanvasTexture(cv); }
  for (let i = 0; i < n; i++){ const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: DMG.tex, transparent: true, depthWrite: false, opacity: 0.85 }));
    sp.position.copy(at).add(V3((Math.random() - 0.5) * size, Math.random() * size * 0.5, (Math.random() - 0.5) * size)); const s0 = size * (0.4 + Math.random() * 0.4); sp.scale.setScalar(s0); scene.add(sp);
    DMG.dust.push({ sp, t: 0, life: 1.6 + Math.random() * 1.6, s0, v: V3((Math.random() - 0.5) * 1.5, 0.4 + Math.random() * 1.2, (Math.random() - 0.5) * 1.5) }); }
}
function updateDmg(dt){
  for (let i = DMG.dust.length - 1; i >= 0; i--){ const d = DMG.dust[i]; d.t += dt; d.sp.position.addScaledVector(d.v, dt); d.v.multiplyScalar(1 - dt * 0.8);
    d.sp.scale.setScalar(d.s0 * (1 + d.t * 1.4)); d.sp.material.opacity = 0.85 * Math.max(0, 1 - d.t / d.life);
    if (d.t > d.life){ scene.remove(d.sp); d.sp.material.dispose(); DMG.dust.splice(i, 1); } }
  for (let i = DMG.anims.length - 1; i >= 0; i--){ const a = DMG.anims[i]; a.t += dt; const u = Math.min(1, a.t / a.dur), e = u * u;
    for (const s of a.sets){ const pa = s.g.attributes.position; for (let k = 0; k < s.idx.length; k++){ const j = k * 3, f = Math.min(1, e * (1 + s.del[k]));
      pa.setXYZ(s.idx[k], s.from[j] + (s.to[j] - s.from[j]) * f, s.from[j + 1] + (s.to[j + 1] - s.from[j + 1]) * f, s.from[j + 2] + (s.to[j + 2] - s.from[j + 2]) * f); } pa.needsUpdate = true; if (u >= 1) s.g.computeVertexNormals(); }
    if (a.t > a.dur * 0.15 && !a.burst){ a.burst = true; dustPuff(a.c.clone().setY(1), 26, 6); spawnChunks(a.c.clone().setY(2.5), 0xd8cbb4, 26, V3(0, 0, 0), 6, 0.45); spawnChunks(a.c.clone().setY(3.5), 0x9a5a40, 14, V3(0, 0, 0), 5, 0.5); shake = Math.max(shake, 0.6); }
    if (u >= 1) DMG.anims.splice(i, 1); }
}
function buildingHit(n, at, dir, collapse){
  const B = WCOL.boxes[n]; if (!B) return;
  if (!collapse){
    sfx("crash", 0.9); fx(at, 0.4, "TARS!"); shake = Math.max(shake, 0.4); dustPuff(at, 10, 1.6);
    spawnChunks(at.clone(), 0xd8cbb4, 14, dir.clone().negate(), 4, 0.25);
    const bx = new THREE.Box3(at.clone().sub(V3(1.7, 1.7, 1.7)), at.clone().add(V3(1.7, 1.7, 1.7)));
    editVerts(bx, p => { const d = p.distanceTo(at); if (d > 1.7 || p.y < 0.2) return null; return p.addScaledVector(dir, 0.45 * (1 - d / 1.7)); });
    return;
  }
  sfx("collapse", 1); fx(at, 1.5, "GURSS!"); shake = Math.max(shake, 0.7);
  // the whole house: every tall solid box close to the one that was hit
  const reg = new THREE.Box3(), c0 = V3(B.x, 0, B.z);
  WCOL.boxes.forEach((b, k) => { if (b.dead || b.y + b.hy < 1.5) return; if (Math.hypot(b.x - B.x, b.z - B.z) > 7.5) return;
    reg.union(new THREE.Box3(V3(b.x - b.hx, 0, b.z - b.hz), V3(b.x + b.hx, b.y + b.hy, b.z + b.hz))); b.dead = true; const pb = WCOL.bodies.get(k); if (pb){ PH.w.removeBody(pb); WCOL.bodies.delete(k); } });
  reg.expandByScalar(0.5); reg.min.y = 0.12; reg.max.y += 3;
  const c = reg.getCenter(V3()), sets = new Map();
  editVerts(reg, (p, m, i) => { let s = sets.get(m); if (!s){ s = { g: m.geometry, m, idx: [], from: [], to: [], del: [] }; sets.set(m, s); }
    const inv = new THREE.Matrix4().copy(m.matrixWorld).invert(), lp = p.clone().applyMatrix4(inv);
    const h = p.y, out = p.clone().sub(c).setY(0); const tgt = V3(p.x + out.x * 0.25 + dir.x * h * 0.25 + (Math.random() - 0.5) * 0.4, 0.05 + h * 0.07 + Math.random() * 0.25, p.z + out.z * 0.25 + dir.z * h * 0.25 + (Math.random() - 0.5) * 0.4).applyMatrix4(inv);
    s.idx.push(i); s.from.push(lp.x, lp.y, lp.z); s.to.push(tgt.x, tgt.y, tgt.z); s.del.push(Math.random() * 0.3 + (1 - Math.min(1, h / 8)) * 0.2); return lp.applyMatrix4(m.matrixWorld); });
  DMG.anims.push({ t: 0, dur: 1.5, c, sets: [...sets.values()] });
  dustPuff(at, 14, 3);
}
function dmgRestore(){
  for (const [m, g] of DMG.meshes){ m.geometry.dispose(); m.geometry = g; } DMG.meshes.clear(); DMG.anims.length = 0;
  for (const d of DMG.dust){ scene.remove(d.sp); d.sp.material.dispose(); } DMG.dust.length = 0;
  for (const b of WCOL.boxes) b.dead = false;
}
async function buildWorld(center){
  const tok = KIT.tok;
  const [near, far] = await Promise.all([worldPart("near"), worldPart("far").catch(() => null)]);
  if (tok !== KIT.tok) return;
  const g = new THREE.Group(); g.add(near); if (far) g.add(far);
  g.position.set(-center[0], 0, center[1]); KIT.group.add(g);
  try { const list = await wcLoad(); if (tok === KIT.tok) wcSet(list, -center[0], center[1]); } catch (e){ console.warn("colliders", e); }
}
const STAGE_LIM = 60;   // oddiy maydon: markazdan 60 m gacha (120×120 m), yer 160×160 m
function setLimit(n){ LIM = n; if (PH) for (const [b, sx, sz] of PH.walls) b.position.set(sx * (n + 1), 0, sz * (n + 1)); }
function worldMode(on){
  if (GROUND) GROUND.visible = !on;
  setLimit(on ? 420 : STAGE_LIM); if (!on) wcClear();
  for (const cam of [camera, pipCam, recCam]){ cam.far = on ? 1300 : 200; cam.updateProjectionMatrix(); }
}
async function buildVoxScene(id){
  const tok = KIT.tok, R = seeded(id === "sirli" ? 31 : 17), jobs = [], A = (n, x, z, yaw, o) => jobs.push(realAdd(n, x, z, yaw, Object.assign({ tok }, o)));
  const free = (x, z) => !(z > 1.5 && Math.abs(x) < 10) && Math.hypot(x, z) > 6.5;
  const trees = id === "sirli" ? ["vx_pale", "vx_pale", "vx_spruce", "vx_pale", "vx_oak"] : ["vx_oak", "vx_oak", "vx_birch", "vx_spruce", "vx_birch"];
  for (let k = 0; k < (id === "sirli" ? 70 : 55); k++){ const a = R() * Math.PI * 2, r = 8 + R() * 22, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!free(x, z)) continue;
    A(trees[Math.floor(R() * trees.length)], Math.round(x * 2) / 2, Math.round(z * 2) / 2, Math.floor(R() * 4) * Math.PI / 2, { collide: r < 15, s: 0.9 + R() * 0.4 }); }
  for (let k = 0; k < 6; k++) A("vx_hill", -40 + k * 16 + R() * 4, -30 - R() * 6, 0, { s: 1.2 + R() * 0.6 });
  for (let k = 0; k < 12; k++){ const x = (R() - 0.5) * 30, z = -4 - R() * 12; if (!free(x, z)) continue; A(R() > 0.5 ? "vx_bush" : "vx_rock", Math.round(x * 2) / 2, Math.round(z * 2) / 2, 0, { collide: true }); }
  for (let k = 0; k < 90; k++){ const a = R() * Math.PI * 2, r = 2 + R() * 14, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z > 2 && Math.abs(x) < 5) continue;
    A(id === "sirli" ? (R() > 0.6 ? "vx_mush" : "vx_grass") : ["vx_flower", "vx_grass", "vx_grass", "vx_mush"][Math.floor(R() * 4)], x, z, R() * 6); }
  await Promise.all(jobs);
}
async function buildRealScene(id){
  const tok = KIT.tok;
  const jobs = []; REAL_SCENES[id]((n, x, z, yaw, o) => jobs.push(realAdd(n, x, z, yaw, Object.assign({ tok }, o))));
  await Promise.all(jobs);
}

