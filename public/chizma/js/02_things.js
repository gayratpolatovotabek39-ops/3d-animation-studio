/* ================= things (props) ================= */
const KINDS = {
  quti:     { uz:"quti", en:["box","crate"], al:["quti","yashik","korobka"], r:0.42, h:0.6, heavy:false, fragile:true, color:0x9a7a52, glb:"wooden_crate_01", fitH:0.62, whole:true },
  mashina:  { uz:"mashina", en:["car","auto"], al:["mashina","avto","avtomobil","moshina"], r:1.15, h:1.25, heavy:true, fragile:false, color:0x2a9d8f, car:true, seats:[[-0.24, 0.02], [0.24, 0.02], [-0.24, -0.6], [0.24, -0.6]], seatTop:0.66 },
  idish:    { uz:"idish", en:["pot","vase","bowl","jar","bucket"], al:["idish","ko'za","koza","guldon","chelak","tuvak"], r:0.25, h:0.55, heavy:false, fragile:true, color:0xc9b79c, glb:"ceramic_vase_01", fitH:0.55 },
  daraxt:   { uz:"daraxt", en:["tree"], al:["daraxt","terak"], r:0.35, h:3.0, heavy:true, fragile:true, color:0x5f7442, glb:"island_tree_02", fitH:3.3, tree:true },
  "to'siq": { uz:"to'siq", en:["fence","barrier"], al:["to'siq","tosiq","panjara","devor"], r:1.0, h:0.9, heavy:false, fragile:true, color:0x8a6a48, wood:true },
  bochka:   { uz:"bochka", en:["barrel"], al:["bochka"], r:0.36, h:0.9, heavy:true, fragile:false, color:0x7d5a3a, glb:"Barrel_01", fitH:0.95 },
  koptok:   { uz:"koptok", en:["ball"], al:["koptok","to'p","kopto"], r:0.2, h:0.4, heavy:false, fragile:false, color:0xf2f2f2, glb:"football", fitH:0.36, vname:"inflated", bouncy:true },
  stul:     { uz:"stul", en:["chair"], al:["stul","kursi"], r:0.36, h:0.9, heavy:false, fragile:true, color:0x8a6a48, glb:"WoodenChair_01", fitH:0.92, seatH:0.45 },
  tosh:     { uz:"tosh", en:["rock","stone"], al:["tosh"], r:0.38, h:0.5, heavy:true, fragile:false, color:0x8d8b84, glb:"rock_moss_set_01", fitH:0.55 },
  skameyka: { uz:"skameyka", en:["bench"], al:["skameyka","o'rindiq","orindiq"], r:0.9, h:0.8, heavy:true, fragile:true, color:0x7c8f6a, glb:"painted_wooden_bench", fitH:0.82, seatH:0.45 },
  chiroq:   { uz:"chiroq", en:["lamp","lamppost","pole"], al:["chiroq","fonar","ustun"], r:0.15, h:3.0, heavy:true, fragile:true, color:0x3d434b, glb:"street_lamp_01", fitH:3.4, tree:true },
  konus:    { uz:"konus", en:["cone"], al:["konus"], r:0.2, h:0.5, heavy:false, fragile:false, color:0xff6a1a },
  // free 3D car models from Poly Pizza (authors listed in the help), drivable
  sedan: { uz:"oq sedan", en:["sedan", "white sedan"], al:["sedan", "oq sedan", "oq mashina"], r:2.0, sc:1.27, h:1.07, heavy:true, fragile:false, color:0xe8e8e8, car:true, glb:"car_0", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  sportkar: { uz:"sport mashina", en:["sports car"], al:["sportkar", "sport mashina", "sport"], r:2.0, sc:1.27, h:1.01, heavy:true, fragile:false, color:0xe5a06a, car:true, glb:"car_1", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  politsiya: { uz:"politsiya mashinasi", en:["police car", "cop car"], al:["politsiya", "militsiya", "politsiya mashinasi", "patrul"], r:2.0, sc:1.27, h:1.16, heavy:true, fragile:false, color:0x1a1a1a, car:true, glb:"car_2", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  fermer: { uz:"fermer pikapi", en:["pickup truck", "farm truck"], al:["fermer", "fermer pikapi", "ko'k pikap"], r:2.0, sc:1.27, h:1.34, heavy:true, fragile:false, color:0x5b8fc0, car:true, glb:"car_3", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  krossover: { uz:"krossover", en:["suv", "crossover"], al:["krossover", "oq krossover", "suv"], r:2.0, sc:1.27, h:1.26, heavy:true, fragile:false, color:0xdedede, car:true, glb:"car_4", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  xetchbek: { uz:"xetchbek", en:["hatchback"], al:["xetchbek", "qizil mashina", "kichik mashina"], r:2.0, sc:1.27, h:1.42, heavy:true, fragile:false, color:0xd03a33, car:true, glb:"car_5", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  jip: { uz:"jip", en:["jeep", "offroad"], al:["jip", "ochiq jip", "yashil jip"], r:2.0, sc:1.27, h:1.62, heavy:true, fragile:false, color:0x2f5a2c, car:true, glb:"car_6", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  harbiy: { uz:"harbiy mashina", en:["humvee", "military car"], al:["harbiy", "harbiy mashina", "xammer", "hummer"], r:2.0, sc:1.27, h:1.9, heavy:true, fragile:false, color:0xb5a586, car:true, glb:"car_7", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  universal: { uz:"universal", en:["station wagon", "wagon"], al:["universal", "ko'k universal", "oilaviy mashina"], r:2.0, sc:1.27, h:1.54, heavy:true, fragile:false, color:0x3b8bd0, car:true, glb:"car_8", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  retrokar: { uz:"retro sport", en:["retro car", "80s car"], al:["retrokar", "retro", "binafsha mashina"], r:2.0, sc:1.27, h:1.15, heavy:true, fragile:false, color:0x7a55d8, car:true, glb:"car_9", whole:true, real:true, seats:[[-0.4, 0.1], [0.4, 0.1], [-0.4, -0.95], [0.4, -0.95]], seatTop:0.36 },
  // low-poly cars (original designs), all drivable
  muskul:   { uz:"muskul", en:["muscle car","classic car"], al:["muskul","muskulkar","klassik"], r:1.25, h:1.2, heavy:true, fragile:false, color:0xc8322b, car:true, seats:[[-0.25, -0.05], [0.25, -0.05], [-0.25, -0.62], [0.25, -0.62]], seatTop:0.6 },
  poyga:    { uz:"poyga", en:["race car","racer"], al:["poyga","sportkar","bolid","gonka"], r:1.25, h:1.2, heavy:true, fragile:false, color:0x2f6fd9, car:true, seats:[[-0.25, -0.1], [0.25, -0.1]], seatTop:0.56 },
  pikap:    { uz:"pikap", en:["pickup","truck"], al:["pikap","yuk mashinasi","jip"], r:1.35, h:1.6, heavy:true, fragile:false, color:0xc4c9cf, car:true, seats:[[-0.26, 0.25], [0.26, 0.25], [-0.26, -0.35], [0.26, -0.35]], seatTop:0.86 },
  superkar: { uz:"superkar", en:["supercar","sports car"], al:["superkar","superkor"], r:1.25, h:1.0, heavy:true, fragile:false, color:0xeceef1, car:true, seats:[[-0.24, -0.15], [0.24, -0.15]], seatTop:0.42 },
  // Poly Haven nature models (real textures)
  chinor:   { uz:"chinor", en:["oak","big tree"], al:["chinor","yong'oq","tut"], r:0.45, h:3.9, heavy:true, fragile:true, color:0x6f7d4f, tree:true, glb:"island_tree_02", sc:1.15, nature:true },
  kubikdaraxt: { uz:"kubik daraxt", en:["block tree","voxel tree"], al:["kubik daraxt","kubikdaraxt"], r:0.3, h:4.0, heavy:true, fragile:true, color:0x4c8a2f, tree:true, glb:"vx_oak", fitH:4.0, whole:true, nature:true },
  eman:     { uz:"eman", en:["cartoon tree","low poly tree"], al:["eman","multfilm daraxt","yashil daraxt"], r:0.6, h:4.6, heavy:true, fragile:true, color:0x7cc23a, tree:true, glb:"lowpoly_tree", fitH:4.6, whole:true, nature:true },
  burama:   { uz:"burama", en:["twisted tree"], al:["burama","burama daraxt"], r:0.45, h:4.6, heavy:true, fragile:true, color:0x5c9b52, tree:true, glb:"d_burama", fitH:4.6, whole:true, nature:true },
  kuzgi:    { uz:"kuzgi", en:["autumn tree","orange tree"], al:["kuzgi","kuzgi daraxt","bulut daraxt"], r:0.35, h:4.2, heavy:true, fragile:true, color:0xf39a2c, tree:true, glb:"d_kuzgi", fitH:4.2, whole:true, nature:true },
  oltin:    { uz:"oltin", en:["golden tree","yellow tree"], al:["oltin","oltin daraxt"], r:0.35, h:4.4, heavy:true, fragile:true, color:0xf5a21f, tree:true, glb:"d_oltin", fitH:4.4, whole:true, nature:true },
  qoyali:   { uz:"qoyali", en:["tree with rock"], al:["qoyali","qoyali daraxt"], r:0.5, h:4.2, heavy:true, fragile:true, color:0x5f9e35, tree:true, glb:"d_qoyali", fitH:4.2, whole:true, nature:true },
  bargli:   { uz:"bargli", en:["leafy tree","green tree"], al:["bargli","bargli daraxt"], r:0.45, h:4.4, heavy:true, fragile:true, color:0x6fb83e, tree:true, glb:"d_bargli", fitH:4.4, whole:true, nature:true },
  archa:    { uz:"archa", en:["pine","fir"], al:["archa","qarag'ay","qarag'ay"], r:0.3, h:3.1, heavy:true, fragile:true, color:0x4f6b45, tree:true, glb:"pine_sapling_small", sc:2.4, nature:true },
  saksovul: { uz:"saksovul", en:["desert tree"], al:["saksovul"], r:0.3, h:2.9, heavy:true, fragile:true, color:0x9a8a6a, tree:true, glb:"quiver_tree_02", sc:2.0, nature:true },
  kunda:    { uz:"kunda", en:["stump"], al:["kunda","to'nka","tonka"], r:0.45, h:0.55, heavy:true, fragile:false, color:0x7a6248, glb:"tree_stump_01", sc:0.9, nature:true },
  "g'o'la": { uz:"g'o'la", en:["log"], al:["g'o'la","gola","xoda"], r:0.55, h:0.35, heavy:true, fragile:false, color:0x6e5a45, glb:"dead_tree_trunk", sc:0.8, nature:true },
  qoya:     { uz:"qoya", en:["boulder","cliff"], al:["qoya","xarsang"], r:0.75, h:1.0, heavy:true, fragile:false, color:0x8b8b86, glb:"boulder_01", sc:1.0, nature:true },
  buta:     { uz:"buta", en:["bush","shrub"], al:["buta","butazor"], r:0.5, h:1.0, heavy:false, fragile:false, color:0x5d7a43, glb:"shrub_02", sc:1.0, nature:true }
};
/* side-profile extrusion: polygon in (z, y), pushed out sideways to the given width, centred on x */
function prism(mat, pts, width, k){
  const sh = new THREE.Shape(); pts.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
  const geo = new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: false }); geo.rotateY(-Math.PI / 2); geo.translate(width / 2, 0, 0);
  geo.computeBoundingBox(); const c = geo.boundingBox.getCenter(V3()); geo.translate(-c.x, -c.y, -c.z);
  const m = outline(new THREE.Mesh(geo, mat), k || 1.025); m.position.copy(c); return m;
}
const CARS = {
  mashina: { body: [[1.18, 0.3], [1.2, 0.62], [0.55, 0.74], [-0.95, 0.76], [-1.18, 0.72], [-1.2, 0.3]], w: 1.06, roof: 1.24, wsF: 0.55, wsB: 0.05, rF: 0.15, rB: -0.8, bwB: -1.0, roofCol: 0x2a9d8f,
    wheels: [[0.75, 0.25], [-0.75, 0.25]], track: 0.52,
    extra(add, m, dark){ const chrome = toon(0xdfe3e8); add(boxMesh(chrome, 1.08, 0.1, 0.06), 0, 0.4, 1.2); add(boxMesh(chrome, 1.08, 0.1, 0.06), 0, 0.4, -1.21);
      const hl = new THREE.MeshBasicMaterial({ color: 0xfff3c4 }), tl = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
      for (const x of [-0.36, 0.36]){ const a = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), hl); add(a, x, 0.55, 1.205); const b = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.08), tl); b.rotation.y = Math.PI; add(b, x, 0.58, -1.205); }
      add(boxMesh(dark, 0.5, 0.12, 0.04), 0, 0.5, 1.21); } },
  muskul: { body: [[1.32, 0.3], [1.35, 0.62], [0.5, 0.7], [0.3, 0.76], [-1.0, 0.76], [-1.3, 0.74], [-1.36, 0.5], [-1.32, 0.28]], w: 1.08, roof: 1.13, wsF: 0.32, wsB: -0.18, rF: -0.18, rB: -0.72, bwB: -1.0, roofCol: 0xf2f2f0,
    wheels: [[0.86, 0.27], [-0.88, 0.28]], track: 0.55,
    extra(add, m, dark, light, k){ const chrome = toon(0xdfe3e8); add(boxMesh(chrome, 1.1, 0.12, 0.07), 0, 0.42, 1.36); add(boxMesh(chrome, 1.1, 0.12, 0.07), 0, 0.42, -1.38);
      add(boxMesh(dark, 0.92, 0.18, 0.05), 0, 0.55, 1.36); const sc = toon(0xa8b0b8); add(boxMesh(sc, 0.3, 0.12, 0.3), 0, 0.79, 0.7); for (const x of [-0.08, 0, 0.08]) add(cylMesh(sc, 0.04, 0.04, 0.12, 8), x, 0.9, 0.72);
      const tl = new THREE.MeshBasicMaterial({ color: 0xff3b30 }); for (const x of [-0.42, -0.25, 0.25, 0.42]){ const l = new THREE.Mesh(new THREE.CircleGeometry(0.065, 10), tl); l.rotation.y = Math.PI; add(l, x, 0.58, -1.375); }
      for (const s of [-1, 1]) add(boxMesh(toon(0xffffff), 0.02, 0.06, 0.5), s * 0.545, 0.6, -1.05); } },
  poyga: { body: [[1.42, 0.2], [1.45, 0.34], [1.1, 0.5], [0.4, 0.62], [0.15, 0.66], [-1.05, 0.68], [-1.3, 0.66], [-1.35, 0.3], [-1.3, 0.2]], w: 1.2, roof: 1.05, wsF: 0.18, wsB: -0.3, rF: -0.3, rB: -0.8, bwB: -1.05, roofCol: 0x2f6fd9,
    wheels: [[0.92, 0.29], [-0.9, 0.3]], track: 0.62,
    extra(add, m, dark){ add(boxMesh(dark, 1.4, 0.04, 0.4), 0, 0.12, 1.42); for (const s of [-1, 1]){ add(boxMesh(m, 0.16, 0.34, 0.8), s * 0.62, 0.44, 0.9); add(boxMesh(m, 0.16, 0.36, 0.84), s * 0.62, 0.46, -0.9); add(boxMesh(dark, 0.06, 0.5, 0.08), s * 0.45, 1.0, -1.18); }
      add(boxMesh(dark, 1.36, 0.05, 0.34), 0, 1.27, -1.22); for (const s of [-1, 1]) add(boxMesh(m, 0.05, 0.22, 0.4), s * 0.68, 1.2, -1.22);
      add(boxMesh(dark, 0.36, 0.05, 0.26), 0, 0.665, 0.62); const hl = new THREE.MeshBasicMaterial({ color: 0xffe14d }); for (const x of [-0.42, -0.3, 0.3, 0.42]){ const l = new THREE.Mesh(new THREE.CircleGeometry(0.045, 10), hl); add(l, x, 0.46, 1.44); } } },
  pikap: { body: [[1.4, 0.42], [1.42, 0.86], [0.75, 0.92], [-1.4, 0.92], [-1.45, 0.42]], w: 1.2, roof: 1.5, wsF: 0.72, wsB: 0.05, rF: 0.05, rB: -0.6, bwB: -0.7, roofCol: 0xc4c9cf,
    wheels: [[0.95, 0.38], [-0.95, 0.38]], track: 0.6, bigWheel: true,
    extra(add, m, dark){ const led = new THREE.MeshBasicMaterial({ color: 0xf4f8ff }); const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.025, 0.02), led); add(bar, 0, 0.84, 1.425);
      add(boxMesh(dark, 1.16, 0.04, 0.7), 0, 0.94, -1.05); for (const s of [-1, 1]) add(boxMesh(m, 0.05, 0.2, 0.76), s * 0.58, 1.02, -1.05); add(boxMesh(m, 1.2, 0.2, 0.05), 0, 1.02, -1.43);
      const tl = new THREE.MeshBasicMaterial({ color: 0xff3b30 }); add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.03, 0.02), tl), 0, 0.88, -1.46); for (const s of [-1, 1]) add(boxMesh(dark, 0.08, 0.18, 0.7), s * 0.62, 0.62, 0.95); } },
  superkar: { body: [[1.4, 0.18], [1.44, 0.3], [0.7, 0.5], [0.2, 0.56], [-1.2, 0.62], [-1.3, 0.56], [-1.32, 0.2]], w: 1.2, roof: 0.9, wsF: 0.2, wsB: -0.4, rF: -0.4, rB: -0.85, bwB: -1.2, roofCol: 0xeceef1,
    wheels: [[0.92, 0.27], [-0.95, 0.31]], track: 0.6,
    extra(add, m, dark){ for (const s of [-1, 1]){ add(boxMesh(dark, 0.05, 0.16, 0.4), s * 0.6, 0.48, -0.45); add(boxMesh(dark, 0.04, 0.06, 0.12), s * 0.66, 0.72, 0.2); }
      for (const s of [-1, 1]) add(boxMesh(dark, 0.3, 0.05, 0.14), s * 0.35, 0.42, 1.12); add(boxMesh(dark, 1.0, 0.08, 0.04), 0, 0.3, 1.43); add(boxMesh(dark, 0.9, 0.05, 0.3), 0, 0.66, -1.05); } }
};
function buildCar(kind, g, add){
  const C = CARS[kind], k = KINDS[kind], m = toon(k.color), dark = toon(0x2b2f36), light = toon(0xe8edf2), roofM = toon(C.roofCol);
  g.add(prism(m, C.body, C.w));
  // open cabin so riders show: pillars, roof, tinted windscreen
  const hw = C.w / 2 - 0.04, beltY = C.body.reduce((a, p) => Math.max(a, p[0] < C.wsF + 0.05 && p[0] > C.rB - 0.2 ? p[1] : a), 0.5);
  for (const s of [-1, 1]){ const fp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1), dark), a = V3(s * hw, beltY, C.wsF), b = V3(s * hw, C.roof, C.rF);
    fp.scale.z = a.distanceTo(b); fp.position.copy(a.clone().add(b).multiplyScalar(0.5)); fp.lookAt(b); g.add(fp);
    const rp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1), m), c2 = V3(s * hw, beltY, C.bwB), d2 = V3(s * hw, C.roof, C.rB);
    rp.scale.z = c2.distanceTo(d2); rp.position.copy(c2.clone().add(d2).multiplyScalar(0.5)); rp.lookAt(d2); g.add(rp); }
  add(boxMesh(roofM, C.w - 0.06, 0.05, C.rF - C.rB), 0, C.roof, (C.rF + C.rB) / 2);
  const glass = new THREE.MeshBasicMaterial({ color: 0x9fc4d8, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  { const L = Math.hypot(C.wsF - C.rF, C.roof - beltY), ws = new THREE.Mesh(new THREE.PlaneGeometry(C.w - 0.12, L), glass); ws.position.set(0, (beltY + C.roof) / 2, (C.wsF + C.rF) / 2); ws.rotation.x = -Math.atan2(C.wsF - C.rF, C.roof - beltY); g.add(ws); }
  { const L = Math.hypot(C.rB - C.bwB, C.roof - beltY), bw = new THREE.Mesh(new THREE.PlaneGeometry(C.w - 0.12, L), glass); bw.position.set(0, (beltY + C.roof) / 2, (C.rB + C.bwB) / 2); bw.rotation.x = Math.atan2(C.rB - C.bwB, C.roof - beltY); g.add(bw); }
  for (const [x, z] of k.seats){ const sy = k.seatTop - 0.04; add(boxMesh(light, 0.34, 0.08, 0.34), x, sy, z); add(boxMesh(light, 0.34, 0.36, 0.07), x, sy + 0.2, z - 0.2); }
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 20), INK); sw.rotation.x = -0.9; add(sw, k.seats[0][0], k.seatTop + 0.26, k.seats[0][1] + 0.36);
  const doors = []; for (const s of [-1, 1]){ const piv = new THREE.Group(); add(piv, s * (C.w / 2 + 0.01), 0, k.seats[0][1] + 0.36); const dm = boxMesh(m, 0.04, 0.24, 0.62); dm.position.set(0, beltY - 0.14, -0.31); piv.add(dm); doors.push(piv); }
  const wheels = [], tire = toon(0x1e2127), rim = toon(0x9aa3ad);
  for (const [z, r] of C.wheels) for (const s of [-1, 1]){ const hub = new THREE.Group(); add(hub, s * (C.track + (C.bigWheel ? 0.04 : 0)), r, z);
    const w = cylMesh(tire, r, r, C.bigWheel ? 0.26 : 0.2, 14); w.rotation.z = Math.PI / 2; hub.add(w); const rr = cylMesh(rim, r * 0.55, r * 0.55, 0.205, 6); rr.rotation.z = Math.PI / 2; rr.position.x = s * 0.01; hub.add(rr); wheels.push(hub); }
  C.extra(add, m, dark, light, k);
  g.userData.doors = doors; g.userData.wheels = wheels;
}
let WOOD = null;
function woodMat(){ if (WOOD) return WOOD; const t = new THREE.TextureLoader().load(new URL("nature/props/wood.jpg", document.baseURI).href); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1); t.encoding = THREE.sRGBEncoding;
  WOOD = new THREE.MeshLambertMaterial({ map: t, color: 0xffffff }); return WOOD; }
function buildThing(kind){
  const k = KINDS[kind], g = new THREE.Group(), m = toon(k.color), dark = toon(0x5e6670), add = (o, x, y, z) => { o.position.set(x, y, z); g.add(o); return o; };
  if (CARS[kind]){ buildCar(kind, g, (o, x, y, z) => { o.position.set(x, y, z); g.add(o); return o; }); return g; }
  if (k.parts){ for (const d of k.parts) g.add(partMesh(d)); return g; }
  if (k.glb){ const ph = new THREE.Mesh(k.tree ? new THREE.ConeGeometry(Math.max(0.2, k.r), k.h * 0.6, 7) : new THREE.BoxGeometry(k.r * 1.4, k.h, k.r * 1.4), new THREE.MeshLambertMaterial({ color: k.color, transparent: true, opacity: 0.35 })); ph.position.y = k.h * 0.3; ph.userData.placeholder = true; g.add(ph); return g; }
  switch (kind){
    case "quti": add(boxMesh(m, 0.6, 0.6, 0.6), 0, 0.3, 0);
      g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.44, 0.44, 0.602)), new THREE.LineBasicMaterial({ color: 0x1c222b }))).position.y = 0.3; break;
    case "mashina": { const light = toon(0xe8edf2);
      add(boxMesh(m, 1.0, 0.36, 2.3), 0, 0.42, 0);                       // chassis
      add(boxMesh(m, 1.0, 0.18, 0.62), 0, 0.69, 0.84);                   // hood
      add(boxMesh(m, 1.0, 0.2, 0.32), 0, 0.7, -0.99);                    // trunk
      add(boxMesh(dark, 0.86, 0.24, 0.08), 0, 0.72, 0.5);                // dashboard
      const ws = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.46), new THREE.MeshBasicMaterial({ color: 0xcfe0f2, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
      ws.rotation.x = -0.55; add(ws, 0, 1.02, 0.42);
      add(boxMesh(light, 0.94, 0.05, 1.18), 0, 1.24, -0.2);              // roof
      for (const [x, z] of [[-0.46, 0.3], [0.46, 0.3], [-0.46, -0.76], [0.46, -0.76]]) add(boxMesh(dark, 0.05, 0.62, 0.05), x, 0.93, z);
      for (const s of [-1, 1]) add(boxMesh(m, 0.05, 0.28, 0.42), s * 0.5, 0.74, -0.6);   // rear side panels
      for (const [x, z] of [[-0.24, 0.02], [0.24, 0.02], [-0.24, -0.6], [0.24, -0.6]]){ add(boxMesh(light, 0.34, 0.08, 0.34), x, 0.62, z); add(boxMesh(light, 0.34, 0.38, 0.07), x, 0.82, z - 0.2); }
      const sw = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 20), INK); sw.rotation.x = -0.9; add(sw, -0.24, 0.88, 0.38);
      const doors = [];
      for (const s of [-1, 1]){ const piv = new THREE.Group(); add(piv, s * 0.5, 0, 0.36); piv.add(boxMesh(m, 0.05, 0.28, 0.66)); piv.children[0].position.set(0, 0.74, -0.33); doors.push(piv); }
      const wheels = [];
      for (const [x, z] of [[-0.5, 0.75], [0.5, 0.75], [-0.5, -0.75], [0.5, -0.75]]){ const w = cylMesh(dark, 0.24, 0.24, 0.16, 16); w.rotation.z = Math.PI / 2; const hub = new THREE.Group(); add(hub, x, 0.24, z); hub.add(w); wheels.push(hub); }
      g.userData.doors = doors; g.userData.wheels = wheels; break; }
    case "idish": { const pts = [[0,0],[0.17,0],[0.24,0.18],[0.2,0.38],[0.12,0.48],[0.14,0.55],[0.0,0.55]].map(p => new THREE.Vector2(p[0], p[1]));
      add(outline(new THREE.Mesh(new THREE.LatheGeometry(pts, 22), m), 1.07), 0, 0, 0); break; }
    case "daraxt": add(cylMesh(toon(0xb8a998), 0.14, 0.2, 1.6, 12), 0, 0.8, 0);
      add(ellipsoid(m, 0.85, 0.75, 0.85, 1.06), 0, 2.15, 0); add(ellipsoid(m, 0.55, 0.5, 0.55, 1.08), 0.45, 2.6, 0.2); add(ellipsoid(m, 0.5, 0.45, 0.5, 1.08), -0.4, 2.55, -0.2); break;
    case "to'siq": { const wd = woodMat(); for (const x of [-0.9, -0.3, 0.3, 0.9]) add(boxMesh(wd, 0.1, 0.9, 0.1), x, 0.45, 0);
      add(boxMesh(wd, 2.0, 0.1, 0.06), 0, 0.68, 0); add(boxMesh(wd, 2.0, 0.1, 0.06), 0, 0.32, 0); break; }
    case "to'siq_old": for (const x of [-0.9, -0.3, 0.3, 0.9]) add(boxMesh(m, 0.1, 0.9, 0.1), x, 0.45, 0);
      add(boxMesh(m, 2.0, 0.1, 0.06), 0, 0.68, 0); add(boxMesh(m, 2.0, 0.1, 0.06), 0, 0.32, 0); break;
    case "bochka": add(cylMesh(m, 0.33, 0.33, 0.9, 20), 0, 0.45, 0); add(cylMesh(dark, 0.345, 0.345, 0.06, 20), 0, 0.2, 0); add(cylMesh(dark, 0.345, 0.345, 0.06, 20), 0, 0.7, 0); break;
    case "koptok": { const b = ellipsoid(m, 0.2, 0.2, 0.2, 1.08); add(b, 0, 0.2, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.008, 6, 32), INK); ring.rotation.y = Math.PI / 2; add(ring, 0, 0.2, 0); break; }
    case "stul": add(boxMesh(m, 0.5, 0.07, 0.5), 0, 0.45, 0); add(boxMesh(m, 0.5, 0.5, 0.07), 0, 0.72, -0.22);
      for (const [x, z] of [[-0.21, -0.21], [0.21, -0.21], [-0.21, 0.21], [0.21, 0.21]]) add(boxMesh(m, 0.06, 0.45, 0.06), x, 0.22, z); break;
    case "tosh": { const geo = new THREE.IcosahedronGeometry(0.38, 0); const r = outline(new THREE.Mesh(geo, m), 1.06); r.scale.set(1, 0.7, 0.9); add(r, 0, 0.26, 0); break; }
    case "skameyka": add(boxMesh(m, 1.7, 0.08, 0.45), 0, 0.45, 0); add(boxMesh(m, 1.7, 0.32, 0.06), 0, 0.72, -0.2);
      for (const x of [-0.75, 0.75]) add(boxMesh(dark, 0.08, 0.45, 0.4), x, 0.22, 0); break;
    case "chiroq": add(cylMesh(dark, 0.06, 0.08, 2.9, 10), 0, 1.45, 0); add(boxMesh(toon(0xf3f0e4), 0.28, 0.3, 0.28), 0, 3.0, 0); break;
    case "konus": { add(cylMesh(m, 0.02, 0.18, 0.48, 16), 0, 0.26, 0); add(boxMesh(toon(0x2b2f36), 0.38, 0.04, 0.38), 0, 0.02, 0);
      const wm = toon(0xf5f5f5); add(new THREE.Mesh(new THREE.CylinderGeometry(0.083, 0.106, 0.07, 16, 1, true), wm), 0, 0.3, 0); add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.152, 0.07, 16, 1, true), wm), 0, 0.16, 0); break; }
  }
  return g;
}
class Thing {
  constructor(kind, x, z, yaw = 0, scripted = false){
    const k = KINDS[kind]; this.kind = kind; this.k = k; this.isThing = true;
    this.r = k.r; this.h = k.h; this.heavy = k.heavy; this.fragile = k.fragile; this.seatH = k.seatH || 0; this.scripted = scripted;
    this.n = 1 + Math.max(0, ...things.filter(t => t.kind === kind).map(t => t.n));
    this.mesh = buildThing(kind); this.mesh.traverse(o => { if (o.isMesh && !o.userData.isInk){ o.userData.pick = this; pickMeshes.push(o); } });
    this.mesh.position.set(x, 0, z); this.mesh.rotation.y = yaw; scene.add(this.mesh);
    if (k.glb) natureAttach(this);
    this.home = { x, z, yaw };
    physAdd(this);
    this.label = document.createElement("div"); this.label.className = "label thing"; $("labels").appendChild(this.label);
    this.reset(); things.push(this); refreshThingNames();
  }
  get pos(){ return this.mesh.position; }
  get name(){ return this.k.uz + (this.n ? " " + this.n : ""); }
  reset(){
    this.state = "rest"; this.holder = null; this.vel = V3(); this.spin = V3(); this.lastHit = -9; this.riders = [];
    if (this.mesh.userData.doors) this.mesh.userData.doors.forEach(d => d.rotation.y = 0);
    this.mesh.visible = true; this.mesh.position.set(this.home.x, this.home.y || 0, this.home.z); this.mesh.rotation.set(0, this.home.yaw, 0);
    if (this.body !== undefined) physReset(this);
  }
  remove(){ (this.riders || []).forEach(c => c && ejectFromCar(c)); physDrop(this); scene.remove(this.mesh); this.label.remove(); const i = things.indexOf(this); if (i >= 0) things.splice(i, 1);
    for (let i = pickMeshes.length - 1; i >= 0; i--) if (pickMeshes[i].userData.pick === this) pickMeshes.splice(i, 1); refreshThingNames(); }
}
function refreshThingNames(){
  const counts = {}; for (const t of things) counts[t.kind] = (counts[t.kind] || 0) + 1;
  for (const t of things) t.label.textContent = t.k.uz + " " + t.n;
  renderThingList();
}

/* ---- thing physics ---- */
function launch(th, vel, spin){ if (th.riders && th.riders.some(Boolean)) th.riders.slice().forEach(c => { if (!c) return; ejectFromCar(c); c.action = null; c.queue = []; c.flying = { v: vel.clone().multiplyScalar(0.8).add(V3(0, 4, 0)), by: null, yaw: Math.random() * 6.28, t: 0 }; });
  th.state = "flying"; th.vel.copy(vel); th.spin.copy(spin || V3((Math.random()-0.5)*8, (Math.random()-0.5)*8, (Math.random()-0.5)*8));
  if (th.body){ th.kin = 0; physDynamic(th); const b = th.body; b.position.y = Math.max(b.position.y, th.pos.y + th.ph / 2); b.velocity.set(vel.x, vel.y, vel.z); b.angularVelocity.set(th.spin.x, th.spin.y, th.spin.z); b.wakeUp(); th.airT = now; } }
function bump(th, dir, speed, by){
  if (now - th.lastHit < 0.25) return; th.lastHit = now;
  dir = dir.clone().setY(0); if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0); dir.normalize();
  if (th.k.tree){ if (speed > 2.2 || (by && by.heavy)) topple(th, dir); else fx(th.pos, 1.5, "BONK!"); return; }
  if (th.fragile && speed > 3.2){ breakThing(th, dir, speed); return; }
  const m = th.heavy ? 0.35 : 1.0;
  launch(th, dir.multiplyScalar(speed * 1.1 * m).add(V3(0, (th.heavy ? 1.5 : 3.5) * Math.min(1, speed / 4), 0)), th.heavy ? V3(0, (Math.random()-0.5)*2, 0) : null);
}
function topple(th, dir){
  if (th.state === "toppled" || th.state === "broken") return;
  physDrop(th); th.state = "toppled"; th.toppleT = 0; th.toppleAxis = V3(dir.z, 0, -dir.x).normalize(); th.toppleQ0 = th.mesh.quaternion.clone();
  fx(th.pos, 2.0, "KRAK!"); shake = Math.max(shake, 0.25);
  spawnChunks(th.pos.clone().add(V3(0, 2.2, 0)), th.k.color, 10, dir, 3.0, 0.22);
}
function breakThing(th, dir, speed){
  if (th.state === "broken") return;
  if (th.k.tree){ topple(th, dir); return; }
  if (th.holder) { th.holder.holding = null; th.holder = null; }
  physDrop(th); th.state = "broken"; th.mesh.visible = false;
  fx(th.pos, th.h + 0.3, ["CRASH!", "SHATAK!", "KRAK!"][Math.floor(Math.random() * 3)]); shake = Math.max(shake, 0.18);
  spawnChunks(th.pos.clone().add(V3(0, th.h / 2, 0)), th.k.color, th.kind === "skameyka" || th.kind === "to'siq" ? 14 : 10, dir, Math.min(7, 2 + speed * 0.5), Math.max(0.08, th.r * 0.35));
}
function spawnChunks(at, color, n, dir, power, size){
  const mat = toon(color);
  for (let i = 0; i < n; i++){
    const s = size * (0.5 + Math.random());
    const geo = Math.random() < 0.5 ? new THREE.BoxGeometry(s, s * 0.6, s * 0.8) : new THREE.TetrahedronGeometry(s * 0.7);
    const m = outline(new THREE.Mesh(geo, mat), 1.12);
    m.position.copy(at).add(V3((Math.random()-0.5)*0.4, (Math.random()-0.5)*0.4, (Math.random()-0.5)*0.4)); scene.add(m);
    const v = dir.clone().multiplyScalar(power * (0.4 + Math.random() * 0.8)).add(V3((Math.random()-0.5)*power, 1.5 + Math.random() * power * 0.8, (Math.random()-0.5)*power));
    chunks.push({ m, v, spin: V3((Math.random()-0.5)*14, (Math.random()-0.5)*14, (Math.random()-0.5)*14), s, rest: false });
  }
}
function clearChunks(){ for (const c of chunks){ scene.remove(c.m); c.m.geometry.dispose(); } chunks.length = 0; }
function updateChunks(dt){
  for (const c of chunks){ if (c.rest) continue;
    c.v.y -= G * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
    const fl = c.s * 0.3; if (c.m.position.y < fl){ c.m.position.y = fl; c.v.y = Math.abs(c.v.y) > 1.2 ? -c.v.y * 0.3 : 0; c.v.x *= 0.55; c.v.z *= 0.55; c.spin.multiplyScalar(0.5); if (c.v.length() < 0.2) c.rest = true; } }
}
/* ================= rigid-body physics (cannon.js): things collide, roll, stack and tumble ================= */
const PH = (() => {
  if (!window.CANNON) return null;
  const w = new CANNON.World(); w.gravity.set(0, -G, 0); w.broadphase = new CANNON.NaiveBroadphase(); w.solver.iterations = 12; w.allowSleep = true;
  const mGround = new CANNON.Material("ground"), mThing = new CANNON.Material("thing"), mBall = new CANNON.Material("ball"), mBody = new CANNON.Material("body");
  w.addContactMaterial(new CANNON.ContactMaterial(mGround, mThing, { friction: 0.45, restitution: 0.15 }));
  w.addContactMaterial(new CANNON.ContactMaterial(mThing, mThing, { friction: 0.4, restitution: 0.12 }));
  w.addContactMaterial(new CANNON.ContactMaterial(mGround, mBall, { friction: 0.35, restitution: 0.7 }));
  w.addContactMaterial(new CANNON.ContactMaterial(mThing, mBall, { friction: 0.3, restitution: 0.6 }));
  w.addContactMaterial(new CANNON.ContactMaterial(mBody, mThing, { friction: 0.2, restitution: 0.1 }));
  w.addContactMaterial(new CANNON.ContactMaterial(mBody, mBall, { friction: 0.2, restitution: 0.55 }));
  const ground = new CANNON.Body({ mass: 0, material: mGround }); ground.addShape(new CANNON.Plane()); ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); w.addBody(ground);
  // invisible walls at the edge of the stage
  const walls = []; for (const [x, z, ry] of [[LIM + 1, 0, -Math.PI / 2], [-LIM - 1, 0, Math.PI / 2], [0, LIM + 1, Math.PI], [0, -LIM - 1, 0]]){ const b = new CANNON.Body({ mass: 0, material: mGround }); b.addShape(new CANNON.Plane()); b.position.set(x, 0, z); b.quaternion.setFromEuler(0, ry, 0); w.addBody(b); walls.push([b, Math.sign(x), Math.sign(z)]); }
  return { w, mGround, mThing, mBall, mBody, walls, queue: [], proxies: new Map(), lastFx: 0 };
})();
const KIN = window.CANNON ? CANNON.Body.KINEMATIC : 4, DYN = window.CANNON ? CANNON.Body.DYNAMIC : 1;
function physShape(th, w, h, d){
  const k = th.k, b = th.body; while (b.shapes.length) b.shapes.pop(); b.shapeOffsets.length = 0; b.shapeOrientations.length = 0;
  th.ph = h; th.pw = w; th.pd = d;
  if (k.bouncy) b.addShape(new CANNON.Sphere(Math.max(w, h, d) / 2));
  else if (th.kind === "bochka"){ const q = new CANNON.Quaternion(); q.setFromEuler(Math.PI / 2, 0, 0); b.addShape(new CANNON.Cylinder(w / 2, w / 2, h, 10), new CANNON.Vec3(), q); }
  else if (k.car){ b.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h * 0.32, d / 2)), new CANNON.Vec3(0, -h * 0.12, 0)); b.addShape(new CANNON.Box(new CANNON.Vec3(w * 0.45, h * 0.2, d * 0.3)), new CANNON.Vec3(0, h * 0.3, -d * 0.05)); }
  else b.addShape(new CANNON.Box(new CANNON.Vec3(Math.max(0.05, w / 2), Math.max(0.05, h / 2), Math.max(0.05, d / 2))));
  b.updateMassProperties(); b.updateBoundingRadius && b.updateBoundingRadius(); b.aabbNeedsUpdate = true;
}
function physAdd(th){
  th.body = null; if (!PH) return;
  const k = th.k;
  if (k.tree){ // standing trees and lamp posts: a fixed trunk until they fall
    const b = new CANNON.Body({ mass: 0, material: PH.mThing }); b.addShape(new CANNON.Cylinder(k.r * 0.55, k.r * 0.7, Math.min(k.h, 3), 8), new CANNON.Vec3(), new CANNON.Quaternion().setFromEuler(Math.PI / 2, 0, 0));
    th.body = b; b.th = th; th.ph = Math.min(k.h, 3); th.isStatic = true; PH.w.addBody(b); physReset(th); return; }
  const mass = k.car ? 260 : k.heavy ? 60 : k.bouncy ? 0.45 : (th.kind === "idish" ? 2.5 : 6);
  const b = new CANNON.Body({ mass, material: k.bouncy ? PH.mBall : PH.mThing, linearDamping: k.bouncy ? 0.15 : 0.05, angularDamping: k.bouncy ? 0.2 : 0.12 });
  b.allowSleep = true; b.sleepSpeedLimit = 0.25; b.sleepTimeLimit = 0.6; b.th = th; th.body = b;
  const dims = k.car ? (k.real ? [1.95, 1.4, 4.2] : [1.15, 1.2, 2.5]) : [k.r * 1.6, k.h, k.r * 1.6];
  physShape(th, dims[0], dims[1], dims[2]);
  b.addEventListener("collide", e => physHit(th, e));
  PH.w.addBody(b); physReset(th);
}
function physResize(th, w, h, d){ if (!PH || !th.body || th.isStatic) return; if (th.k.car) return; physShape(th, w, h, d); physReset(th); }
function physDrop(th){ if (PH && th.body && th.body.world) PH.w.remove(th.body); }
function physReset(th){
  if (!PH || !th.body) return; const b = th.body;
  if (!b.world && th.state !== "broken") PH.w.addBody(b);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, th.home.yaw, 0)), off = V3(0, (th.ph || th.h) / 2, 0).applyQuaternion(q);
  b.position.set(th.home.x + off.x, off.y + 0.002 + (th.home.y || 0), th.home.z + off.z); b.quaternion.set(q.x, q.y, q.z, q.w);
  b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); if (!th.isStatic){ b.type = DYN; b.updateMassProperties(); b.sleep(); }
}
function physDynamic(th){ const b = th.body; if (!b || th.isStatic) return; if (b.type !== DYN){ b.type = DYN; b.updateMassProperties(); } b.wakeUp(); }
function physHit(th, e){
  // called from inside the solver: only record, handle after the step
  const o = e.body, rel = Math.abs(e.contact.getImpactVelocityAlongNormal());
  if (rel < 2.2) return;
  PH.queue.push({ th, o, rel, v: th.body.velocity.clone ? V3(th.body.velocity.x, th.body.velocity.y, th.body.velocity.z) : V3() });
}
function physAfter(){
  const q = PH.queue; PH.queue = [];
  for (const h of q){ const th = h.th; if (th.state === "broken" || th.state === "held") continue;
    const c = h.o.char;
    if (c){ if (c === th.thrower && now - th.thrownAt < 0.35) continue; if (c.carriedBy || c.flying || c.inCar) continue;
      if (now - (th.lastHit || -9) < 0.3) continue; th.lastHit = now;
      if (h.rel > 3){ if (th.k.car) sfx("metal"); const hit = c.react(th.thrower || th, th.heavy && h.rel > 4 ? "heavy" : "punch", h.v); if (hit !== false){ fx(c.pos, c.height, th.heavy ? "BUM!" : "BONK!"); shake = Math.max(shake, th.heavy ? 0.3 : 0.15); } }
      if (th.fragile && h.rel > 4.5){ breakThing(th, h.v.clone().setY(0).normalize(), h.rel); }
      continue; }
    const other = h.o.th;
    if (other && other.k.tree && h.rel > 5 && th.heavy){ topple(other, h.v.clone().setY(0).normalize()); }
    const brk = t => t.kind === "idish" ? 4 : t.k.car ? 99 : 9;
    if (th.fragile && h.rel > brk(th) * (other ? 1 : 1.15)){ breakThing(th, h.v.clone().setY(0).normalize(), h.rel); continue; }
    if (other && other.fragile && h.rel > brk(other) && (th.heavy || h.rel > brk(other) * 1.4)){ breakThing(other, h.v.clone().setY(0).normalize(), h.rel); }
    if (h.rel > 4.5 && (th.heavy || (other && other.heavy)) && now - PH.lastFx > 0.25){ PH.lastFx = now; shake = Math.max(shake, 0.15); fx(th.pos, th.h * 0.6, ["BUM!", "TARAQ!", "GURS!"][Math.floor(Math.random() * 3)]); }
  }
}
const p0y = c => c.pos.y;
function physChars(dt){
  // characters push things and things bounce off them: each person is a kinematic stack of spheres
  const seen = new Set();
  for (const c of cast){
    if (c.flying || c.carriedBy || c.inCar){ continue; }
    let pr = PH.proxies.get(c);
    if (!pr){ const b = new CANNON.Body({ mass: 70, type: KIN, material: PH.mBody }); const r = c.r * 0.85, H = c.height;
      for (const y of [r, H * 0.45, H - r * 1.2]) b.addShape(new CANNON.Sphere(r), new CANNON.Vec3(0, y, 0));
      b.char = c; pr = { b, prev: V3(c.pos.x, c.pos.y, c.pos.z) }; PH.proxies.set(c, pr); }
    if (!pr.b.world) PH.w.addBody(pr.b);
    const lying = c.lying;
    pr.b.collisionResponse = !lying;
    // near something low enough to climb, the body floats over it instead of shoving it away
    let lift = p0y(c); for (const t of things){ if (!climbable(t)) continue; if (Math.hypot(t.pos.x - c.pos.x, t.pos.z - c.pos.z) < t.r + c.r + 0.35) lift = Math.max(lift, t.pos.y + t.h + 0.02); }
    const p = c.pos; pr.b.velocity.set((p.x - pr.prev.x) / Math.max(dt, 1e-3), 0, (p.z - pr.prev.z) / Math.max(dt, 1e-3)); pr.b.position.set(p.x, Math.max(p.y, lift), p.z); pr.prev.set(p.x, p.y, p.z);
    seen.add(c);
  }
  for (const [c, pr] of PH.proxies) if (!seen.has(c) && pr.b.world) PH.w.remove(pr.b);
}
function updateThings(dt){
  for (const th of things){
    if (th.state === "held" && th.holder){
      const h = th.holder, hp = h.handsPoint();
      th.mesh.position.set(hp.x, hp.y + 0.05, hp.z);
      th.mesh.rotation.set(0, h.root.rotation.y + (th.r > 0.6 ? Math.PI / 2 : 0), 0);
    }
    if (th.state === "toppled"){ th.toppleT = Math.min(1, th.toppleT + dt * 1.6); const u = th.toppleT * th.toppleT;
      const q = new THREE.Quaternion().setFromAxisAngle(th.toppleAxis, u * 88 * DEG); th.mesh.quaternion.copy(q.multiply(th.toppleQ0));
      if (th.toppleT >= 1 && !th.landed){ th.landed = true; shake = Math.max(shake, 0.2); fx(th.pos.clone().add(th.toppleAxis.clone().cross(V3(0, 1, 0)).multiplyScalar(-2)), 0.5, "BUM!"); } }
  }
  // fallback flight for things without a moving body (trees, lamps; or no physics engine)
  for (const th of things){ if (th.state !== "flying" || (PH && th.body && !th.isStatic)) continue;
    if (th.isStatic) physDrop(th);
    th.vel.y -= G * dt; th.mesh.position.addScaledVector(th.vel, dt); th.mesh.rotation.x += th.spin.x * dt; th.mesh.rotation.z += th.spin.z * dt;
    for (const c of cast){ if (c === th.thrower && now - th.thrownAt < 0.35) continue; if (c.carriedBy || c.flying) continue;
      if (Math.hypot(c.pos.x - th.pos.x, c.pos.z - th.pos.z) < th.r + 0.4 && th.pos.y < c.height && now - (th.lastHit || -9) > 0.3){ th.lastHit = now; if (c.react(th.thrower || th, "heavy", th.vel) !== false) fx(c.pos, c.height, "BUM!"); } }
    if (th.pos.y <= 0){ th.mesh.position.y = 0; th.vel.set(0, 0, 0); th.state = "rest"; th.mesh.rotation.x = th.mesh.rotation.z = 0; if (th.k.tree){ th.state = "rest"; topple(th, V3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize()); } } }
  if (!PH){ return; }
  // things moved by the game (carried, driven, dragged, pushed) lead their bodies; the rest follow physics
  for (const th of things){ const b = th.body; if (!b || !b.world) continue;
    if (th.isStatic){ if (th.state === "held") physDrop(th); continue; }
    const led = th.state === "held" || th.dragging || (th.kin && now < th.kin);
    if (led){ if (b.type !== KIN){ b.type = KIN; b.updateMassProperties(); }
      const off = V3(0, th.ph / 2, 0).applyQuaternion(th.mesh.quaternion), tp = th.mesh.position.clone().add(off);
      b.velocity.set((tp.x - b.position.x) / Math.max(dt, 1e-3), (tp.y - b.position.y) / Math.max(dt, 1e-3), (tp.z - b.position.z) / Math.max(dt, 1e-3));
      b.position.set(tp.x, tp.y, tp.z); const mq = th.mesh.quaternion; b.quaternion.set(mq.x, mq.y, mq.z, mq.w); b.angularVelocity.set(0, 0, 0); th.wasLed = true; }
    else if (th.wasLed){ th.wasLed = false; if (th.state !== "flying"){ b.velocity.set(0, 0, 0); } physDynamic(th); }
  }
  physChars(dt);
  PH.w.step(1 / 60, Math.min(dt, 0.05), 4);
  physAfter();
  for (const th of things){ const b = th.body; if (!b || !b.world || th.isStatic || b.type === KIN || th.state === "held" || th.state === "broken" || th.state === "toppled") continue;
    if (b.sleepState === CANNON.Body.SLEEPING && th.state !== "flying") continue;
    const q = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), off = V3(0, -th.ph / 2, 0).applyQuaternion(q);
    th.mesh.quaternion.copy(q); th.mesh.position.set(b.position.x + off.x, b.position.y + off.y, b.position.z + off.z);
    th.vel.set(b.velocity.x, b.velocity.y, b.velocity.z);
    const sp = th.vel.length(), up = V3(0, 1, 0).applyQuaternion(q).y;
    if (th.state === "flying"){ if (sp < 0.5 && now - (th.airT || 0) > 0.25){ th.state = "rest"; } }
    else if (sp > 2.2) th.state = "flying";
    th.tipped = up < 0.6;
  }
}
function flyBody(c, dt){
  const f = c.flying; f.v.y -= G * dt; c.pos.addScaledVector(f.v, dt);
  c.root.rotation.set(-90 * DEG, f.yaw, 0); f.t += dt;
  const sp = f.v.length();
  for (const th of things){ if (th.state === "broken" || th.state === "held") continue;
    const d = Math.hypot(th.pos.x - c.pos.x, th.pos.z - c.pos.z);
    if (d < th.r + 0.45 && c.pos.y < th.h + 0.3 && now - th.lastHit > 0.3){ bump(th, f.v.clone(), Math.max(sp, 4.5), { heavy: true }); f.v.x *= 0.5; f.v.z *= 0.5; } }
  for (const o of cast){ if (o === c || o === f.by || o.carriedBy || o.flying || o.lying) continue;
    const d = Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z);
    if (d < 0.6 && c.pos.y < o.height){ o.react(c, "heavy", f.v); fx(o.pos, o.height, "BAM!"); } }
  const fl = f.t > 0.1 ? supportAt(c.pos.x, c.pos.z, 0.25, c.pos.y + 0.05, c) : 0;
  if (c.pos.y <= fl && f.t > 0.1){
    c.pos.y = fl; c.gy = fl; c.vy = 0; c.flying = null; c.lying = true; c.cur = over(S.LIE, {}); c.root.rotation.set(0, f.yaw, 0);
    c.knock.copy(f.v).setY(0).multiplyScalar(0.25); shake = Math.max(shake, 0.28); fx(c.pos, 0.6, "BUM!");
  }
}

/* ================= hit effects ================= */
const fxList = [];
function fx(at, height, word, color){
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128; const g = cv.getContext("2d");
  g.translate(128, 64); g.fillStyle = "#ffffff"; g.strokeStyle = "#1c222b"; g.lineWidth = 5;
  g.beginPath(); for (let i = 0; i < 22; i++){ const a = i / 22 * Math.PI * 2, r = i % 2 ? 46 : 62; g.lineTo(Math.cos(a) * r * 1.8, Math.sin(a) * r * 0.9); } g.closePath(); g.fill(); g.stroke();
  g.font = "bold 46px 'Patrick Hand', 'Comic Sans MS', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "#" + (color || 0xd9412b).toString(16).padStart(6, "0"); g.fillText(word, 0, 3);
  const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.position.set(at.x, (at.y || 0) + height * 0.85, at.z); sp.renderOrder = 10; scene.add(sp); fxList.push({ sp, t: 0 });
  if (FX_SND[word]) sfx(FX_SND[word]);
}

