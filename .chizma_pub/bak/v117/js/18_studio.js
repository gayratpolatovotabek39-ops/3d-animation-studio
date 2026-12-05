/* ================= 🎨 Rangli studiya: cheksiz rangli fon (cyclorama) ================= */
const STU = { on: false, group: null, col: "#4a8048", save: null, t: 0 };
const STU_PRESETS = [["#4a8048", "Yashil"], ["#3f6fb0", "Ko'k"], ["#2f8f8a", "Firuza"], ["#7a52b8", "Binafsha"], ["#c95a8a", "Pushti"], ["#b84a42", "Qizil"], ["#d0803a", "To'q sariq"], ["#c9a83a", "Sariq"], ["#8a9098", "Kulrang"], ["#dfe3e6", "Oq"], ["#2a2c31", "Qora"]];
function stuShades(hex){
  const c = new THREE.Color(hex), hsl = {}; c.getHSL(hsl);
  const mk = (l, s) => new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * s), Math.max(0, Math.min(1, l)));
  const L = hsl.l;
  return { horizon: mk(L * 1.08 + 0.03, 1.0), top: mk(L * 0.42, 1.05), floor: mk(L * 0.62, 1.0), deep: mk(L * 0.3, 1.1), light: mk(Math.min(0.92, L * 0.4 + 0.55), 0.35) };
}
function stuPaint(){
  if (!STU.group) return;
  const S = stuShades(STU.col), lin = c => c.clone().convertSRGBToLinear();
  const top = lin(S.top), hor = lin(S.horizon), deep = lin(S.deep), glow = lin(S.horizon).lerp(lin(S.light), 0.18);
  const g = STU.sky.geometry, P = g.attributes.position, C = g.attributes.color, v = V3();
  for (let i = 0; i < P.count; i++){
    v.fromBufferAttribute(P, i).normalize(); const y = v.y; let c;
    const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    if (y >= 0){ c = hor.clone().lerp(glow, sm(0, 0.06, y) * (1 - sm(0.06, 0.22, y))).lerp(top, sm(0.08, 0.62, y)); }
    else { const k = Math.min(1, -y / 0.35); c = hor.clone().lerp(deep, k); }
    C.setXYZ(i, c.r, c.g, c.b);
  }
  C.needsUpdate = true;
  STU.floor.material.color.copy(S.floor).convertSRGBToLinear();
  WX.studio.bg = S.horizon.getHex(); WX.studio.ground = S.floor.getHex();
  WX.studio.sunCol = new THREE.Color("#fff6ea").getHex();
  hemi.color.copy(S.light).convertSRGBToLinear(); hemi.groundColor.copy(S.floor).convertSRGBToLinear();
  if (weatherMode === "studio") setWeather("studio", true);
  document.querySelectorAll("#stuSw button").forEach(b => b.setAttribute("aria-pressed", b.dataset.c === STU.col ? "true" : "false"));
  const ci = $("stuCol"); if (ci) ci.value = STU.col;
}
function stuEnter(){
  if (STU.on) stuLeave(); STU.on = true;
  const G = new THREE.Group(); G.name = "stu_world";
  const sg = new THREE.SphereGeometry(560, 72, 48); sg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(sg.attributes.position.count * 3), 3));
  STU.sky = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  STU.sky.renderOrder = -10; STU.sky.frustumCulled = false; G.add(STU.sky);
  STU.floor = new THREE.Mesh(new THREE.CircleGeometry(240, 96), new THREE.MeshStandardMaterial({ color: 0x335533, roughness: 0.92, metalness: 0 }));
  STU.floor.rotation.x = -Math.PI / 2; STU.floor.receiveShadow = true; G.add(STU.floor);
  // yumshoq markaziy yorug'lik dog'i (studiya prozhektori)
  STU.spot = new THREE.SpotLight(0xffffff, 1.1, 60, 0.62, 0.9, 1.4); STU.spot.position.set(0, 18, 9); STU.spot.target.position.set(0, 0, 0); STU.spot.visible = $("stuSpot") ? $("stuSpot").checked : true; G.add(STU.spot, STU.spot.target);
  KIT.group.add(G); STU.group = G;
  STU.save = STU.save || { hs: hemi.color.getHex(), hg: hemi.groundColor.getHex(), sh: { l: sun.shadow.camera.left, r: sun.shadow.camera.right, t: sun.shadow.camera.top, b: sun.shadow.camera.bottom, f: sun.shadow.camera.far }, maxD: controls.maxDistance, rad: sun.shadow.radius };
  SUN_OFF.set(-7, 14, 9); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 80 }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.radius = 6;
  setLimit(60); controls.maxDistance = 90;
  baseWeather = "studio"; stuPaint(); setWeather("studio", true);
  $("stuRow").hidden = false;
  camera.position.set(6.5, 2.3, 9.5); controls.target.set(0, 0.9, 0); camera.lookAt(controls.target); controls.update && controls.update();
}
function stuTick(dt){ STU.t += dt; if (STU.sky) STU.sky.position.set(camera.position.x, 0, camera.position.z); }
function stuLeave(){
  if (!STU.on) return; STU.on = false; if (STU.group && STU.group.parent) STU.group.parent.remove(STU.group); STU.group = null;
  if (STU.save){ hemi.color.setHex(STU.save.hs); hemi.groundColor.setHex(STU.save.hg); Object.assign(sun.shadow.camera, { left: STU.save.sh.l, right: STU.save.sh.r, top: STU.save.sh.t, bottom: STU.save.sh.b, far: STU.save.sh.f }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.radius = STU.save.rad; controls.maxDistance = STU.save.maxD; STU.save = null; }
  $("stuRow").hidden = true; SUN_OFF.set(5, 10, 7); if (baseWeather === "studio") baseWeather = "clear"; setWeather("clear");
}
WX.studio = { bg: 0x4a8048, fogN: 12, fogF: 58, hemi: 0.78, sun: 1.05, sunCol: 0xfff6ea, ground: 0x335533, clouds: 0, sunDisc: 0 };
(function stuUI(){
  const sw = $("stuSw"); if (!sw) return;
  for (const [c, n] of STU_PRESETS){ const b = document.createElement("button"); b.className = "small"; b.dataset.c = c; b.title = n; b.setAttribute("aria-pressed", c === STU.col ? "true" : "false");
    b.style.cssText = `width:26px;height:22px;padding:0;background:${c};border:2px solid rgba(0,0,0,.25);border-radius:6px;margin-right:3px;vertical-align:middle`;
    b.onclick = () => { STU.col = c; stuPaint(); setMsg("envMsg", "Fon rangi: " + n, "ok"); }; sw.appendChild(b); }
  $("stuCol").addEventListener("input", e => { STU.col = e.target.value; stuPaint(); });
  $("stuSpot").addEventListener("change", e => { if (STU.spot) STU.spot.visible = e.target.checked; });
})();
function setPix(on){ PIX.on = !!on; const b = $("pixOn"); if (b) b.checked = PIX.on; $("pixRow2").hidden = !PIX.on; }

const faceTo = (x, z, cx, cz) => Math.atan2(-(cx - x), -(cz - z));
const KIT_SCENES = {
  city(add, R){
    const S = 6.5;
    for (let x = -58.5; x <= 58.5; x += S) add("city", Math.abs(x) < 1 ? "road-crossroad-line" : "road-straight", x, -9.5, Math.abs(x) < 1 ? 0 : Math.PI / 2);
    for (let z = -16; z >= -68; z -= S) add("city", "road-straight", 0, z, 0);
    const shops = ["building-a", "building-b", "building-c", "building-d", "building-e", "building-f", "building-g", "building-h", "building-i", "building-k", "building-l"];
    for (const sg of [-1, 1]){
      let x = 6.5;
      while (x < 60){ const n = shops[Math.floor(R() * shops.length)], w = n === "building-e" || n === "building-k" ? 13.5 : n === "building-i" || n === "building-l" ? 9 : 6.5;
        add("city", n, sg * (x + w / 2), -17.5, Math.PI, 1, false); x += w + 0.3; }
      for (let z = -24; z > -70; z -= 8){ const n = shops[Math.floor(R() * shops.length)]; add("city", n, sg * 8.5, z, sg > 0 ? Math.PI / 2 : -Math.PI / 2); }
      for (let k = 0; k < 6; k++) add("city", ["building-skyscraper-a", "building-skyscraper-b", "building-skyscraper-c"][Math.floor(R() * 3)], sg * (16 + k * 9 + R() * 3), -30 - R() * 18, Math.PI);
      for (let z = -4; z <= 12; z += 8) add("city", shops[Math.floor(R() * shops.length)], sg * 24, z, sg > 0 ? Math.PI / 2 : -Math.PI / 2);
      for (let x = 9; x < 60; x += 13) add("city", "light-curved", sg * x, -13.2, 0);
      add("city", "traffic-light", sg * 4.2, -13.3, Math.PI);
    }
    add("city", "road-sign-stop", 4.2, -5.6, 0); add("city", "dumpster", -12, -4, Math.PI / 2, 1, true);
    for (const [x, z] of [[8, -5.5], [9.2, -5.6], [10.4, -5.7]]) add("city", "construction-cone", x, z, 0);
    add("city", "construction-barrier", -9, -6, Math.PI / 2, 1, true);
  },
  mahalla(add, R){
    const houses = ["building-type-a", "building-type-b", "building-type-c", "building-type-d", "building-type-e", "building-type-f", "building-type-h", "building-type-k", "building-type-m", "building-type-o", "building-type-r", "building-type-t"];
    for (let i = -3; i <= 3; i++){ const x = i * 12 + (R() - 0.5) * 1.5;
      add("mahalla", houses[Math.floor(R() * houses.length)], x, -17, Math.PI);
      for (let fx = -5.2; fx <= 5.2; fx += 3.1) if (Math.abs(fx) > 1.5) add("mahalla", "fence", x + fx, -11.2, Math.PI);
      for (let pz = -12; pz > -15; pz -= 2.6) add("mahalla", "path-stones-long", x, pz, 0);
      add("mahalla", R() > 0.5 ? "tree-large" : "tree-small", x + 6, -13.5, R() * 6);
      add("mahalla", "planter", x - 2.6, -12.2, Math.PI); }
    for (const sg of [-1, 1]) for (let z = -2; z <= 14; z += 12){ add("mahalla", houses[Math.floor(R() * houses.length)], sg * 22, z, sg > 0 ? Math.PI / 2 : -Math.PI / 2);
      add("mahalla", "tree-large", sg * 17, z - 5, R() * 6); }
    for (let k = 0; k < 8; k++) add("mahalla", houses[Math.floor(R() * houses.length)], -42 + k * 12 + R() * 3, -32 - R() * 6, Math.PI);
  },
  qishloq(add, R){
    add("qishloq", "fountain-round-detail", 0, -9, 0, 1.3, true);
    for (const [n, x, z] of [["stall-green", -9, -7], ["stall-red", 9, -7], ["stall-red", -11.5, -0.5], ["stall-green", 11.5, -0.5], ["stall", -6, -14], ["stall-green", 6, -14.5]])
      add("qishloq", n, x, z, faceTo(x, z, 0, -2), 1, true);
    for (const [x, z] of [[-7.6, -4.6], [7.6, -4.6], [-10, 2.2], [10, 2.2]]) add("qishloq", "stall-stool", x, z, R() * 6, 1, true);
    add("qishloq", "stall-bench", -3.5, -12.5, Math.PI / 2, 1, true); add("qishloq", "stall-bench", 3.5, -12.5, -Math.PI / 2, 1, true);
    add("qishloq", "cart", -13, -11, 0.6, 1, true); add("qishloq", "cart-high", 13.5, -10, -0.5, 1, true);
    for (const [x, z] of [[-4.5, -4.5], [4.5, -4.5], [-4.5, -14], [4.5, -14], [-13, 5], [13, 5]]) add("qishloq", "lantern", x, z, 0, 1, true);
    for (const [x, z] of [[-9.2, -7], [9.2, -7]]) add("qishloq", "banner-red", x, z - 1, 0);
    for (let x = -26; x <= 26; x += 1.8) add("qishloq", "hedge-large", x, -19, Math.PI / 2);
    for (let k = 0; k < 26; k++){ const a = R() * Math.PI * 2, r = 17 + R() * 14, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z > 6 && Math.abs(x) < 16) continue;
      add("qishloq", ["tree", "tree-high", "tree-crooked", "tree-high-round"][Math.floor(R() * 4)], x, z, R() * 6, 0.9 + R() * 0.4); }
    for (let k = 0; k < 6; k++) add("qishloq", R() > 0.5 ? "rock-large" : "rock-wide", -30 + k * 12 + R() * 4, -24 - R() * 6, R() * 6, 1 + R());
  },
  tabiat(add, R){
    add("tabiat", "campfire-stones", -2.5, -4, 0, 1, true); add("tabiat", "campfire-logs", -2.5, -4, 0.5);
    add("tabiat", "log", -2.5, -1.4, Math.PI / 2, 1.5, true); add("tabiat", "log", -5.4, -4.2, 0, 1.5, true); add("tabiat", "log", 0.4, -4.4, 0.2, 1.5, true);
    for (const [n, x, z] of [["tent-detailedOpen", -9, -9], ["tent-smallClosed", 2, -11], ["tent-detailedClosed", 9, -7.5]]) add("tabiat", n, x, z, faceTo(x, z, -2.5, -4), 1, true);
    add("tabiat", "log-stack", 12, -2, 0.4, 1, true); add("tabiat", "stump-round", 6, -3, 0, 1, true); add("tabiat", "canoe", 13, -12, 0.8, 1, true);
    add("tabiat", "sign", 7.5, 1.5, -0.3); add("tabiat", "pot-large", -6, -1.5, 0, 1, true);
    for (let x = -40; x <= 40; x += 3){ const h = R() > 0.5 ? 2 : 1;
      for (let y = 0; y < h; y++){ const m = add("tabiat", R() > 0.3 ? "cliff-block-stone" : "cliff-large-stone", x, -24 - R() * 0.6, Math.PI, 1); if (m) m.position.y += y * 3; } }
    const trees = ["tree-oak", "tree-default", "tree-detailed", "tree-fat", "tree-pineTallA-detailed", "tree-pineRoundC", "tree-cone"];
    for (let k = 0; k < 60; k++){ const a = R() * Math.PI * 2, r = 14 + R() * 18, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z > 5 && Math.abs(x) < 15) continue; if (z < -23) continue;
      add("tabiat", trees[Math.floor(R() * trees.length)], x, z, R() * 6, 0.9 + R() * 0.6); }
    for (let k = 0; k < 10; k++){ const x = (R() - 0.5) * 50, z = -12 - R() * 10; add("tabiat", ["stone-largeA", "stone-largeB", "stone-largeD", "stone-tallA"][Math.floor(R() * 4)], x, z, R() * 6, 1 + R() * 0.8); }
    for (let k = 0; k < 40; k++){ const a = R() * Math.PI * 2, r = 5 + R() * 13, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z > 3 && Math.abs(x) < 8) continue;
      add("tabiat", ["mushroom-redGroup", "mushroom-tanGroup", "flower-redA", "flower-yellowA", "flower-purpleA", "grass-large", "plant-bushDetailed", "plant-bushLarge"][Math.floor(R() * 8)], x, z, R() * 6); }
    add("tabiat", "statue-head", -18, -16, 0.5, 1.2); add("tabiat", "statue-obelisk", 18, -17, 0, 1.3);
  }
};
async function buildKitScene(id, kits){
  const tok = KIT.tok = (KIT.tok || 0) + 1;
  const libs = {}; for (const k of kits) libs[k] = await kitLoad(k);
  if (tok !== KIT.tok) return;
  kitClear();
  const add = (kit, name, x, z, yaw, s, collide) => kitAdd(libs[kit], kit, name, x, z, yaw, s, collide);
  KIT_SCENES[id](add, seeded(7));
}

const PLACES = {
  bosh:   { name: "Bo'sh", ground: "chizma" },
  dala:   { name: "Dala", ground: "ot", things: [["chinor", 2, 9, 13], ["buta", 4, 6, 12]], decor: [["maysa", 420, 0, 0, 16, 2.5], ["o't", 160, 0, 0, 16, 0], ["gul", 90, 0, 0, 15, 2.5], ["toshcha", 8, 0, 0, 14, 5]] },
  ormon:  { name: "O'rmon", ground: "ormon", things: [["chinor", 5, 7, 13], ["archa", 7, 6, 13], ["kunda", 2, 4.5, 8], ["g'o'la", 2, 4.5, 9], ["buta", 4, 4.5, 11]], decor: [["qirqquloq", 70, 0, 0, 15, 3], ["maysa", 120, 0, 0, 15, 2.5], ["gul", 30, 0, 0, 14, 3], ["toshcha", 10, 0, 0, 14, 4], ["butacha", 20, 0, 0, 14, 4]] },
  chol:   { name: "Cho'l", ground: "qum", things: [["saksovul", 5, 6, 13], ["qoya", 4, 6, 12]], decor: [["toshcha", 40, 0, 0, 15, 2], ["o't", 40, 0, 0, 15, 3]] },
  tog:    { name: "Tog'", ground: "toshloq", things: [["qoya", 8, 5, 13], ["archa", 5, 7, 13]], decor: [["toshcha", 30, 0, 0, 15, 2], ["maysa", 70, 0, 0, 15, 3], ["butacha", 15, 0, 0, 14, 4]] },
  qish:   { name: "Qishki o'rmon", ground: "qor", things: [["archa", 9, 5.5, 13], ["qoya", 2, 6, 11], ["kunda", 2, 5, 9]], decor: [["toshcha", 8, 0, 0, 14, 4]], weather: "snow" },
  shahar: { name: "Shahar markazi", ground: "asfalt", kit: "city" },
  mahalla: { name: "Mahalla", ground: "ot", kit: "mahalla", decor: [["maysa", 260, 0, 0, 15, 2.5], ["gul", 50, 0, 0, 14, 3]] },
  bozor: { name: "Ertak bozori", ground: "toshloq", kit: "qishloq", decor: [["maysa", 80, 0, 0, 16, 5]] },
  lager: { name: "O'rmondagi lager", ground: "ot", kit: "tabiat", decor: [["maysa", 260, 0, 0, 15, 2.5], ["o't", 80, 0, 0, 15, 2]] },
  kubik: { name: "Kubik o'rmon", ground: "kubik", vox: "kubik", weather: "sunny" },
  sirli: { name: "Sirli kubik o'rmon", ground: "kubik", vox: "sirli", weather: "fog" },
  mc: { name: "⛏ Katta kubik olam", mc: true },
  kosmos: { name: "🌌 Kosmik dala", cosmos: true },
  studiya: { name: "🎨 Rangli studiya", studio: true },
  sinov: { name: "🚧 To'siq sinovi", course: true },
  w_kocha: { name: "Mahalla ko'chasi", world: [3, 20], weather: "sunny" },
  w_shahar: { name: "Shahar markazi (bloklar)", world: [0, 135], weather: "sunny" },
  w_qishloq: { name: "Qishloq", world: [135, 185], weather: "sunny" },
  w_park: { name: "Bog' va maydon", world: [-145, 160], weather: "sunny" },
  w_chol: { name: "Cho'l lageri", world: [0, 300], weather: "sunny" },
  w_chol2: { name: "Cho'l", world: [-40, 240], weather: "sunny" }
};
function setPlace(id){
  const P = PLACES[id]; if (!P || recording || runner.active) return;
  for (const t of things.slice()) if (t.env) t.remove();
  if (MC.on && !P.mc) mcLeave();
  if (COS.on && !P.cosmos) cosLeave();
  if (STU.on && !P.studio) stuLeave();
  if (CRS.on && !P.course) crsLeave();
  clearDecor(); setGround(P.ground || "chizma"); kitClear(); KIT.tok = (KIT.tok || 0) + 1;
  window.FOG_MUL = P.course ? 6 : P.cosmos || P.studio ? 1 : P.mc ? 6 : P.real ? 40 : P.world ? 12 : P.kit ? 2.4 : P.vox === "sirli" ? 1.7 : P.vox ? 2 : 1.6;
  worldMode(!!P.world || !!P.mc || !!P.cosmos || !!P.studio || !!P.course);
  if (P.world){ setMsg("envMsg", P.name + " yuklanmoqda… (katta shahar modeli, birinchi marta bir necha soniya)"); buildWorld(P.world).then(() => setMsg("envMsg", P.name + " tayyor. Bu sizning shahar modelingizning bir qismi; boshqa tumanlarni yuqoridagi tugmalardan tanlang.", "ok")).catch(e => setMsg("envMsg", "Yuklab bo'lmadi: " + e.message, "err")); }
  if (P.real){ setMsg("envMsg", P.name + " yuklanmoqda…"); const id2 = id.slice(2);
    Promise.all([setSky(P.sky, P.skyO), buildRealScene(id2)]).then(() => setMsg("envMsg", P.name + " tayyor: haqiqiy panorama va Poly Haven modellari.", "ok")).catch(e => setMsg("envMsg", "Yuklab bo'lmadi: " + e.message, "err")); }
  else setSky(null);
  if (P.cosmos){ COS.on = false; setMsg("envMsg", P.name + " tayyorlanmoqda…");
    cosEnter().then(ok => { if (ok) setMsg("envMsg", "🌌 Kosmik dala tayyor: yulduzli osmon, ufqdan ko'tarilgan sayyora, shamolda tebranayotgan o'tlar, yaltiroq qo'ng'izlar va gullar. Piksel uslubi yoqildi — uni «Video» bo'limida o'chirish yoki piksel kattaligini o'zgartirish mumkin.", "ok"); })
      .catch(e => { console.error(e); setMsg("envMsg", "Joyni qurib bo'lmadi: " + e.message, "err"); }); }
  if (P.course){ crsEnter(); setMsg("envMsg", "🚧 To'siq sinovi: tepalikdan tushadigan yo'l va tuzoq. Pastdagi paneldan tuzoq, mashinalar va sonini tanlab ▶ Boshlash yoki ⏺ Yozib olish (9:16) ni bosing.", "ok"); }
  if (P.studio){ stuEnter(); setMsg("envMsg", "🎨 Rangli studiya tayyor: cheksiz rangli fon (devor va pol bir-biriga silliq qo'shilgan), yumshoq studiya yorug'ligi va soyalar. Fon rangini pastdagi tugmalardan yoki 🎨 bilan tanlang. Mashina yoki personajni o'rtaga qo'yib, kamerani aylantirib suratga oling.", "ok"); }
  if (P.mc){ MC.on = false; setMsg("envMsg", P.name + " qurilmoqda… (birinchi marta 5–10 soniya)");
    mcEnter().then(b => { if (b) setMsg("envMsg", "⛏ Kubik olam tayyor: oltin xiyobon oxirida tog' ko'li va kulba (shimol), qorli archazor (shimoli-g'arb), sharsharali tog' vodiysi (shimoli-sharq), tosh tunnel va qo'ziqorin qishlog'i (g'arb), daraxt uylari (sharq), oynali bog' zali, yashil minora. Personajlar bel balandligigacha bo'lgan narsalarga chiqa oladi. Vaqtni pastdagi tugmalardan tanlang.", "ok"); })
      .catch(e => { console.error(e); MC.err = String(e.stack || e); setMsg("envMsg", "Olamni qurib bo'lmadi: " + e.message, "err"); }); }
  if (P.vox){ setMsg("envMsg", P.name + " yuklanmoqda…"); buildVoxScene(P.vox).then(() => setMsg("envMsg", P.name + " tayyor: kubik daraxtlar, tepaliklar, toshlar va gullar.", "ok")); }
  if (P.kit){ setMsg("envMsg", P.name + " yuklanmoqda…"); const kits = P.kit === "qishloq" ? ["qishloq"] : [P.kit];
    buildKitScene(P.kit, kits).then(() => setMsg("envMsg", P.name + " tayyor. Binolar va jihozlar Kenney (CC0) to'plamidan.", "ok")).catch(e => setMsg("envMsg", "Yuklab bo'lmadi: " + e.message, "err")); }
  document.querySelectorAll("#placeRow button, #placeRowReal button, #placeRowWorld button").forEach(b => b.setAttribute("aria-pressed", b.dataset.p === id ? "true" : "false"));
  for (const [kind, n, r0, r1] of P.things || []){
    for (let i = 0; i < n; i++){ let x, z, ok = false;
      for (let tries = 0; tries < 30 && !ok; tries++){ const a = Math.random() * Math.PI * 2, r = rand(r0, r1); x = Math.cos(a) * r; z = Math.sin(a) * r - (z > 0 ? 0 : 0);
        ok = !(z > 2 && Math.abs(x) < 9) && things.every(t => Math.hypot(t.pos.x - x, t.pos.z - z) > t.r + KINDS[kind].r + 0.6) && cast.every(c => Math.hypot(c.pos.x - x, c.pos.z - z) > 1.5); }
      const t = new Thing(kind, x, z, Math.random() * 6.28); t.env = true; } }
  for (const d of P.decor || []) addDecor(d[0], d[1], d[2], d[3], d[4], d[5]);
  if (P.weather){ baseWeather = P.weather; setWeather(P.weather); }
  if (!P.kit && !P.real && !P.vox && !P.world && !P.mc && !P.cosmos && !P.studio && !P.course) setMsg("envMsg", P.name + " tayyor. Daraxt, qoya va butalarni sudrab joyini o'zgartirishingiz mumkin.", "ok");
}
(function envUI(){
  const pr = $("placeRow"), gr = $("groundRow");
  const rr = $("placeRowReal");
  const wr = $("placeRowWorld");
  for (const id in PLACES){ const b = document.createElement("button"); b.className = "small"; b.dataset.p = id; b.textContent = PLACES[id].name; b.setAttribute("aria-pressed", id === "bosh" ? "true" : "false"); b.onclick = () => setPlace(id); (PLACES[id].real && rr ? rr : PLACES[id].world || PLACES[id].mc || PLACES[id].cosmos || PLACES[id].studio || PLACES[id].course ? wr : pr).appendChild(b); }
  document.querySelectorAll("#mcTimeRow button").forEach(b => b.onclick = () => mcApplyTime(b.dataset.t));
  for (const id in GROUNDS){ const b = document.createElement("button"); b.className = "small"; b.dataset.g = id; b.textContent = GROUNDS[id]; b.setAttribute("aria-pressed", id === "chizma" ? "true" : "false"); b.onclick = () => { if (window.__skyOn) setSky(null); setGround(id); }; gr.appendChild(b); }
  const dr = $("decorRow");
  for (const [id, label] of [["maysa", "＋ maysa"], ["o't", "＋ o't"], ["gul", "＋ gul"], ["qirqquloq", "＋ qirqquloq"], ["butacha", "＋ butacha"], ["toshcha", "＋ toshcha"]]){
    const b = document.createElement("button"); b.className = "small"; b.textContent = label;
    b.onclick = () => { const c = selected ? selected.pos : controls.target; addDecor(id, id === "toshcha" ? 8 : 40, c.x, c.z, 3.5, 0); setMsg("envMsg", label.slice(2) + " qo'shildi " + (selected ? selected.name + " atrofiga." : "kamera qarab turgan joyga."), "ok"); };
    dr.appendChild(b); }
  const cl = document.createElement("button"); cl.className = "small"; cl.textContent = "O'simliklarni tozalash"; cl.onclick = () => { clearDecor(); setMsg("envMsg", "Maysa va gullar olib tashlandi.", "ok"); }; dr.appendChild(cl);
})();

/* tag actions so the Mutant can pick a matching clip */
{ const tg = (name, f) => function(...a){ const r = f.apply(this, a); if (r) r.tag = name; return r; };
  actPunch = tg("punch", actPunch); actKick = tg("kick", actKick); actKickToward = tg("kick", actKickToward); actHit = tg("hit", actHit);
  actFall = tg("fall", actFall); actGetup = tg("getup", actGetup); actStand = tg("stand", actStand);
  { const j0 = actJump; actJump = function(d){ const r = j0(d); r.tag = "jump"; r.dist = d; return r; }; }
  actVictory = tg("victory", actVictory); actWave = tg("wave", actWave); actDodge = tg("dodge", actDodge); actBlock = tg("block", actBlock);
  { const m0 = actMove; actMove = function(mode, o){ const r = m0(mode, o); r.tag = mode === "run" ? "run" : "walk"; return r; }; }
  actEnter = tg("enter", actEnter); actExit = tg("exit", actExit); actDrive = tg("drive", actDrive); actDance = tg("dance", actDance);
  actPick = tg("pick", actPick); actThrow = tg("throw", actThrow); actDrop = tg("drop", actDrop); actPush = tg("push", actPush); actSit = tg("sit", actSit);
  actClip = tg("video", actClip); }
