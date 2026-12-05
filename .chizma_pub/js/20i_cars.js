/* ================= 🏎 Mashinalar (foydalanuvchining Blender modellari): aylanuvchi va buriluvchi g'ildiraklar, kuzov tebranishi, haqiqiy o'lchamdagi to'qnashuv qutisi ================= */
const MYCAR_LIST = [
  { key: "m1009", file: "m1009", uz: "Chevrolet M1009", al: ["m1009", "blazer", "chevrolet jip"], en: ["chevrolet blazer", "k5 blazer"], seatTop: 0.62, color: 0x3d5a3a },
  { key: "furgon", file: "van", uz: "furgon", al: ["furgon", "patriot", "van mashina"], en: ["van", "minivan"], seatTop: 0.62, color: 0xdedede },
  { key: "camaro", file: "camaro", uz: "Chevrolet Camaro", al: ["camaro", "kamaro", "sariq camaro"], en: ["camaro", "chevrolet camaro"], seatTop: 0.38, color: 0xf2c230 },
  { key: "corvette14", file: "corvette_2014", uz: "Corvette 2014", al: ["corvette 2014", "korvet 2014"], en: ["corvette 2014"], seatTop: 0.32, color: 0xd8452f },
  { key: "corvette7", file: "corvette_c7", uz: "Corvette C7 Stingray", al: ["corvette c7", "stingray", "korvet c7"], en: ["stingray", "corvette c7"], seatTop: 0.32, color: 0xb0b4ba },
  { key: "corvette8", file: "corvette_c8", uz: "Corvette C8", al: ["corvette", "korvet", "corvette c8", "korvet c8"], en: ["corvette", "corvette c8"], seatTop: 0.32, color: 0xe0e0e0 },
  { key: "lumina", file: "lumina", uz: "Chevrolet Lumina", al: ["lumina", "lumina ss"], en: ["lumina", "chevrolet lumina"], seatTop: 0.38, color: 0x2a3f8a },
  { key: "bmwm4", file: "bmw_m4", uz: "BMW M4", al: ["bmw m4", "m4", "bmw"], en: ["bmw m4", "m4 competition"], seatTop: 0.36, color: 0xeeeeee },
  { key: "bmwm8", file: "bmw_m8", uz: "BMW M8", al: ["bmw m8", "m8"], en: ["bmw m8", "m8 competition"], seatTop: 0.36, color: 0x222428 },
  { key: "sedan", file: "sedan", uz: "sport sedan", al: ["sedan", "sport sedan"], en: ["sedan", "sport sedan"], seatTop: 0.38, color: 0x9a9fa6 },
  { key: "grgt", file: "gr_gt", uz: "Toyota GR GT", al: ["gr gt", "toyota gr", "grgt"], en: ["toyota gr gt", "gr gt"], seatTop: 0.32, color: 0xc8c8c8 },
  { key: "landcruiser", file: "land_cruiser", uz: "Land Cruiser", al: ["land cruiser", "lend kruzer", "kruzak", "toyota jip", "prado"], en: ["land cruiser", "toyota land cruiser"], seatTop: 0.62, color: 0x18181b }
];
const MYCAR = { cache: {}, list: [] };
for (const C of MYCAR_LIST){
  KINDS[C.key] = { uz: C.uz, en: C.en, al: C.al, r: 2.1, h: 1.4, heavy: true, fragile: false, color: C.color, car: true, real: true, mycar: C.file,
    seats: [[-0.42, 0.1], [0.42, 0.1], [-0.42, -0.95], [0.42, -0.95]], seatTop: C.seatTop };
}
function mycarLoad(file){
  if (MYCAR.cache[file]) return MYCAR.cache[file];
  return (MYCAR.cache[file] = fetch(new URL("cars/" + file + (/\.glb$/.test(file) ? "" : ".txt"), document.baseURI).href).then(r => { if (!r.ok) throw new Error(file + " " + r.status); return /\.glb$/.test(file) ? r.arrayBuffer() : r.text(); }).then(t => new Promise((res, rej) => {
    let buf; if (typeof t !== "string") buf = new Uint8Array(t); else { const bin = atob(t.trim()); buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i); }
    new THREE.GLTFLoader().parse(buf.buffer, "", g => {
      const root = g.scene; root.updateMatrixWorld(true);
      const env = typeof trpEnv === "function" ? trpEnv() : null;
      root.traverse(o => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.encoding = THREE.sRGBEncoding; if (m.emissiveMap) m.emissiveMap.encoding = THREE.sRGBEncoding;
          if (env && m.isMeshStandardMaterial){ m.envMap = env; m.envMapIntensity = m.metalness > 0.5 ? 1.0 : 0.6; }
          if (m.transparent){ m.depthWrite = false; } m.needsUpdate = true; }); });
      // body + four wheels (named by the exporter: wheel_FL, wheel_FR, wheel_BL, wheel_BR)
      const wheels = [], body = [];
      for (const n of root.children.slice()){ if (/^wheel_/i.test(n.name)) wheels.push(n); else body.push(n); }
      const wc = n => new THREE.Box3().setFromObject(n).getCenter(V3());
      const F = wheels.filter(w => /_F/i.test(w.name)).map(wc), B = wheels.filter(w => /_B/i.test(w.name)).map(wc);
      const avg = a => a.reduce((s, v) => s.add(v), V3()).multiplyScalar(1 / Math.max(1, a.length));
      const fwd = F.length && B.length ? avg(F).sub(avg(B)).setY(0).normalize() : V3(0, 0, 1);
      const yaw = Math.atan2(fwd.x, fwd.z); // rotate so the nose points to +Z
      const holder = new THREE.Group(); holder.rotation.y = -yaw; holder.add(root); holder.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(holder), ctr = box.getCenter(V3());
      holder.position.set(-ctr.x, -box.min.y, -ctr.z); holder.updateMatrixWorld(true);
      // flatten into car space: body group + a pivot per wheel at its centre
      const tpl = new THREE.Group(), bodyG = new THREE.Group(); bodyG.name = "body"; tpl.add(bodyG);
      for (const n of body) bodyG.attach(n);
      const wl = [];
      for (const w of wheels){ const c = wc(w), bb = new THREE.Box3().setFromObject(w), r = (bb.max.y - bb.min.y) / 2;
        const piv = new THREE.Group(); piv.position.copy(c); piv.name = w.name; tpl.add(piv);
        const steer = new THREE.Group(); steer.name = "steer"; piv.add(steer); const spin = new THREE.Group(); spin.name = "spin"; steer.add(spin);
        tpl.updateMatrixWorld(true); spin.attach(w); wl.push({ name: w.name, r: Math.max(0.15, r), front: /_F/i.test(w.name) }); }
      const size = box.getSize(V3());
      res({ tpl, size, wheels: wl });
    }, e => rej(e));
  })));
}
// placeholder until the model arrives
{ const base = buildThing; buildThing = function(kind){ const k = KINDS[kind]; if (!k || !k.mycar) return base(kind);
  const g = new THREE.Group(), ph = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.3, 4.4), new THREE.MeshLambertMaterial({ color: k.color, transparent: true, opacity: 0.35 }));
  ph.position.y = 0.65; ph.userData.placeholder = true; g.add(ph); g.userData.wheels = []; return g; }; }
function mycarAttach(th){
  mycarLoad(th.k.mycar).then(M => {
    if (!things.includes(th)) return;
    const inst = M.tpl.clone(true), bodyG = inst.getObjectByName("body");
    inst.traverse(o => { if (o.isMesh){ o.userData.pick = th; pickMeshes.push(o); } });
    th.mesh.children.filter(o => o.userData.placeholder).forEach(o => { th.mesh.remove(o); const i = pickMeshes.indexOf(o); if (i >= 0) pickMeshes.splice(i, 1); });
    th.mesh.add(inst);
    const ws = M.wheels.map(w => { const piv = inst.getObjectByName(w.name); return { piv, steer: piv.getObjectByName("steer"), spin: piv.getObjectByName("spin"), r: w.r, front: w.front }; });
    th.car = { inst, bodyG, ws, last: th.mesh.position.clone(), lastYaw: th.mesh.rotation.y, v: 0, steer: 0, pitch: 0, roll: 0, pv: 0, rv: 0, size: M.size };
    th.r = Math.max(M.size.x, M.size.z) / 2 * 0.95; th.h = M.size.y;
    const sl = M.size.z / 2 - 0.25; // seats inside the cabin, scaled to the real length
    th.k = Object.assign({}, th.k, { seats: [[-0.38, sl * 0.05], [0.38, sl * 0.05], [-0.38, -sl * 0.45], [0.38, -sl * 0.45]] });
    if (PH && th.body && !th.isStatic){ physShape(th, M.size.x * 0.96, M.size.y, M.size.z * 0.97); if (th.state === "rest" && !th.riders.some(Boolean)) physReset(th); }
  }).catch(e => console.warn("mashina", e));
}
{ const base = physAdd; physAdd = function(th){ base(th); if (th.k && th.k.mycar) mycarAttach(th); }; }
// wheels roll with the distance travelled, the front pair steers with the turn, the body pitches and rolls on soft springs
function mycarTick(dt){
  if (dt <= 0) return;
  for (const th of things){ const C = th.car; if (!C) continue;
    const p = th.mesh.position, yaw = th.mesh.rotation.y, f = V3(Math.sin(yaw), 0, Math.cos(yaw));
    const d = V3(p.x - C.last.x, 0, p.z - C.last.z); let fwd = d.dot(f); if (d.length() > 3) fwd = 0;
    let dy = yaw - C.lastYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    C.last.copy(p); C.lastYaw = yaw;
    const v = fwd / dt, acc = (v - C.v) / dt; C.v += (v - C.v) * Math.min(1, dt * 8);
    const yawRate = dy / dt;
    // steering angle from the turn radius (bicycle model), smoothed
    const wb = Math.max(1.5, C.size.z * 0.6), want = Math.abs(C.v) > 0.3 ? Math.max(-0.55, Math.min(0.55, Math.atan(wb * yawRate / C.v))) : (Math.abs(yawRate) > 0.05 ? Math.sign(yawRate) * 0.45 : C.steer * 0.98);
    C.steer += (want - C.steer) * Math.min(1, dt * 6);
    for (const w of C.ws){ w.spin.rotation.x += fwd / w.r; if (w.front) w.steer.rotation.y = C.steer; }
    // suspension: spring-damper towards the target lean
    const tp = Math.max(-0.05, Math.min(0.05, -acc * 0.006)), tr = Math.max(-0.06, Math.min(0.06, -C.v * yawRate * 0.008));
    C.pv += ((tp - C.pitch) * 60 - C.pv * 9) * dt; C.pitch += C.pv * dt;
    C.rv += ((tr - C.roll) * 60 - C.rv * 9) * dt; C.roll += C.rv * dt;
    C.bodyG.rotation.set(C.pitch, 0, C.roll);
    C.bodyG.position.y = -Math.abs(C.pitch) * 0.3;
  }
}
{ const base = simStep; simStep = function(dt){ base(dt); mycarTick(dt); }; }
// driving: a gentler start, a real turning circle (no turning on the spot) and a short coast to a stop
{ const base = actDrive; actDrive = function(car, target, dist, back){ const a = base(car, target, dist, back); if (!car.car) return a;
  const upd = a.update.bind(a); a.update = function(c, dt){ const y0 = car.mesh.rotation.y, r = upd(c, dt);
    // limit the yaw change to what the wheels allow at this speed
    const C = car.car, sp = Math.abs(C.v), maxRate = sp < 0.5 ? 0.35 : Math.min(1.4, sp / Math.max(1.5, C.size.z * 0.6) * Math.tan(0.55));
    let dy = car.mesh.rotation.y - y0; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const lim = maxRate * dt;
    if (Math.abs(dy) > lim) car.mesh.rotation.y = y0 + Math.sign(dy) * lim;
    return r; }; return a; }; }
// palette: a separate "🏎 Mashinalar" folder for these, the old ones become "🚗 Oddiy mashinalar"
palFolders = function(){ return [["mycar", "🏎 Mashinalar"], ["car", "🚗 Oddiy mashinalar"], ["tree", "🌳 Daraxtlar"], ["nature", "🪨 Tabiat"], ["mine", "🛠 Mening modellarim"], ["misc", "📦 Buyumlar"]]; };
{ const base = palFolder; palFolder = function(kind){ const k = KINDS[kind];
  if (!k || !k.mycar) return base(kind);
  let d = document.getElementById("palF_mycar");
  if (!d){ const root = $("palette"); d = document.createElement("details"); d.className = "cfold"; d.id = "palF_mycar"; d.open = false;
    d.innerHTML = `<summary>🏎 Mashinalar <small></small></summary><div class="palette"></div>`; root.insertBefore(d, root.firstChild); }
  return d; }; }
{ const old = document.querySelector("#palF_car > summary"); if (old && old.firstChild) old.firstChild.textContent = "🚗 Oddiy mashinalar "; }
for (const C of MYCAR_LIST) paletteBtn(C.key);

/* ================= 🧭 Traektoriya bo'ylab mashina haydash ================= */
// who: "A" (personaj) · "T:kind:n" (sahnadagi mashina) · "K:kind" (yo'q bo'lsa boshida paydo bo'ladi)
const TRC = { drives: [] };
function trCarKinds(){ return Object.keys(KINDS).filter(k => KINDS[k].car); }
function trWhoOpts(){
  const a = chars.map(c => `<option value="${c.letter}">${c.isMonster ? c.d.name : c.letter}</option>`);
  const on = things.filter(t => t.k && t.k.car && t.state !== "broken");
  if (on.length) a.push(`<optgroup label="🚗 Sahnadagi mashinalar">` + on.map(t => `<option value="T:${t.kind}:${t.n}">${t.k.uz}${t.n > 1 ? " " + t.n : ""}</option>`).join("") + `</optgroup>`);
  a.push(`<optgroup label="🏎 Yangi mashina">` + trCarKinds().map(k => `<option value="K:${k}">${KINDS[k].uz}</option>`).join("") + `</optgroup>`);
  return a.join("");
}
{ const base = trWhoName; trWhoName = function(l){ if (/^[TK]:/.test(l)){ const p = l.split(":"), k = KINDS[p[1]]; return (k ? k.uz : p[1]) + (p[2] > 1 ? " " + p[2] : ""); } return base(l); }; }
function trThingOf(who, create, at, yaw){
  const p = who.split(":"); let th = null;
  if (p[0] === "T") th = things.find(t => t.kind === p[1] && t.n === +p[2] && t.state !== "broken");
  if (!th && KINDS[p[1]] && create){ th = things.find(t => t.kind === p[1] && t.state !== "broken" && !TRC.drives.some(d => d.th === t)) || new Thing(p[1], at.x, at.z, yaw); }
  return th;
}
function trDriveCar(t, run){
  if (t.pts.length < 2) return 0;
  const S = rdSamples(t); if (S.length < 2) return 0;
  const pts = S.map(s => s.p), dists = [0]; for (let i = 1; i < pts.length; i++) dists.push(dists[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const yaw0 = Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
  const th = trThingOf(t.who, true, pts[0], yaw0); if (!th) return 0;
  TRC.drives = TRC.drives.filter(d => d.th !== th);
  th.mesh.position.set(pts[0].x, th.mesh.position.y, pts[0].z); th.mesh.rotation.y = yaw0;
  if (th.body){ th.body.velocity.set(0, 0, 0); th.body.angularVelocity.set(0, 0, 0); }
  const vmax = run ? 14 : 7, L = dists[dists.length - 1];
  TRC.drives.push({ th, pts, dists, L, s: 0, v: 0, vmax });
  return L / vmax + vmax / 3 + 0.5;
}
function trCarTick(dt){
  if (dt <= 0 || !TRC.drives.length) return;
  TRC.drives = TRC.drives.filter(d => { const th = d.th; if (!things.includes(th) || th.state === "broken" || th.state === "held") return false;
    const remain = d.L - d.s; d.v = Math.min(d.vmax, d.v + dt * 3.5, Math.max(0.6, Math.sqrt(2 * 4 * Math.max(0, remain))));
    d.s = Math.min(d.L, d.s + d.v * dt);
    let i = 1; while (i < d.dists.length - 1 && d.dists[i] < d.s) i++;
    const a = d.pts[i - 1], b = d.pts[i], u = (d.s - d.dists[i - 1]) / Math.max(1e-6, d.dists[i] - d.dists[i - 1]);
    th.mesh.position.x = a.x + (b.x - a.x) * u; th.mesh.position.z = a.z + (b.z - a.z) * u;
    // look a little ahead so the nose follows the curve smoothly
    const ah = Math.min(d.L, d.s + 1.2); let j = 1; while (j < d.dists.length - 1 && d.dists[j] < ah) j++;
    const q = d.pts[j]; let want = Math.atan2(q.x - th.mesh.position.x, q.z - th.mesh.position.z);
    if (Math.hypot(q.x - th.mesh.position.x, q.z - th.mesh.position.z) < 0.05) want = th.mesh.rotation.y;
    let dy = want - th.mesh.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); th.mesh.rotation.y += dy * Math.min(1, dt * 6);
    th.kin = now + 0.25;
    // push people and things out of the way, like ordinary driving
    const f = V3(Math.sin(th.mesh.rotation.y), 0, Math.cos(th.mesh.rotation.y)), front = th.pos.clone().addScaledVector(f, Math.max(1, th.r * 0.9));
    if (d.v > 1.5){ for (const o of cast){ if (th.riders && th.riders.includes(o) || o.flying || o.carriedBy) continue;
        if (Math.hypot(o.pos.x - front.x, o.pos.z - front.z) < 0.8 && now - (o.__trHit || 0) > 1){ o.__trHit = now; o.react(th, "heavy", f.clone()); fx(o.pos, o.height, "BUM!"); shake = Math.max(shake, 0.3); } } }
    return d.s < d.L; });
}
{ const base = simStep; simStep = function(dt){ base(dt); trCarTick(dt); }; }
{ const base = trWalk; trWalk = function(t, run){ if (/^[TK]:/.test(t.who)) return trDriveCar(t, run != null ? run : t.run); return base(t, run); }; }
// selects: characters + cars
{ const base = trList; trList = function(){ base(); const box = $("trList"); if (!box) return;
  const rows = TR.list.filter(t => t.place === rdPlace()); box.querySelectorAll("select").forEach((sel, i) => { const t = rows[i]; if (!t) return; sel.innerHTML = trWhoOpts(); sel.value = t.who;
    if (sel.value !== t.who){ const o = document.createElement("option"); o.value = t.who; o.textContent = trWhoName(t.who); sel.append(o); sel.value = t.who; } });
  box.querySelectorAll("span").forEach((sp, i) => { const t = rows[i]; if (t && /^[TK]:/.test(t.who)) sp.textContent = sp.textContent.replace("yugurib", "tez"); }); }; }
function trWhoRefresh(){ const s = $("trWho"); if (!s) return; const v = s.value; s.innerHTML = trWhoOpts(); s.value = v; if (!s.value) s.selectedIndex = 0; }
trWhoRefresh(); $("trWho").addEventListener("focus", trWhoRefresh); $("trWho").addEventListener("pointerdown", trWhoRefresh);
{ const runL = $("trRun") && $("trRun").parentElement; const upd = () => { if (!runL) return; const car = /^[TK]:/.test($("trWho").value); runL.lastChild.textContent = car ? " tez" : " yugurib"; };
  $("trWho").addEventListener("change", upd); upd(); }
{ const m = $("trMsg"); if (m) m.textContent = "Personaj yoki mashinani tanlang, «Yangi traektoriya»ni bosing va yerga ketma-ket nuqta qo'ying. Mashina yo'lni silliq burilib bosib o'tadi, g'ildiraklari aylanadi. «Hammasi birga» bilan hammasi birga yuradi. Ssenariyda: «A 1-traektoriya bo'ylab yursin», mashina uchun «2-traektoriya bo'ylab haydasin»."; }
{ const h = document.querySelector("#h-traj small"); if (h) h.textContent = "personaj yoki mashina yuradigan yo'lni chizing"; }
trList();
