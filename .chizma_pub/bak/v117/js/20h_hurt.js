/* ================= 🩸 Jarohat, jon (HP), qon sachrashi + yangi tuzoqlar (yulduz arra, elektr, raketa, olov, press, bomba...) ================= */
// NB: only hoisted functions + "var" here are used by 20f/20e before this file runs
var HURT = null;
function trp2Types(){
  return {
    yulduz:     { name: "Yulduz arra", icon: "✴", help: "ustunda tez aylanadigan to'rt tig'li yulduz", dmg: 30 },
    yulduz_uch: { name: "Uchar yulduz", icon: "💫", help: "ustun atrofida aylanib uchadigan yulduz arra", dmg: 30 },
    elektr:     { name: "Elektr to'siq (tik)", icon: "⚡", help: "ikki uchlik orasida chaqmoq yonib-o'chadi", dmg: 25 },
    olov_nur:   { name: "Olov nuri (tik)", icon: "🔥", help: "ikki uchlik orasida olovli nur yonib-o'chadi", dmg: 25 },
    elektr_yon: { name: "Elektr to'siq (yotiq)", icon: "〰", help: "ikki ustun orasida gorizontal chaqmoq", dmg: 25 },
    bolga:      { name: "Osma bolg'a", icon: "🔨", help: "zanjirda tebranuvchi og'ir temir bolg'a", dmg: 40 },
    bochka:     { name: "Osma bochka", icon: "🛢", help: "zanjirda tebranuvchi temir halqali bochka", dmg: 30 },
    raketa:     { name: "Raketa otar", icon: "🚀", help: "oldinga raketa otadi, tekkan joyda portlaydi", dmg: 45 },
    olov:       { name: "Olov qozon", icon: "🏺", help: "vaqti-vaqti bilan baland olov otadi", dmg: 20 },
    press:      { name: "Press (ezgich)", icon: "🧱", help: "og'ir blok tepadan tushib ezadi", dmg: 45 },
    bomba:      { name: "Bomba", icon: "💣", help: "yaqiniga kelsa pilik yonadi va portlaydi", dmg: 50 },
    orgimchak:  { name: "O'rgimchak to'ri", icon: "🕸", help: "yopishqoq to'r va osilgan o'rgimchak", dmg: 10 },
    tikan_konus:{ name: "Tikan minora", icon: "🔺", help: "o'tkir tikanli konus", dmg: 25 },
    tikan_shar: { name: "Tikanli shar", icon: "🦔", help: "oldinga-orqaga dumalaydigan tikanli shar", dmg: 30 },
    mashal:     { name: "Mash'al", icon: "🕯", help: "bezak: yonib turgan mash'al (zarar bermaydi)", dmg: 0 },
    konus:      { name: "Yo'l konusi", icon: "🚧", help: "bezak: to'q sariq yo'l konusi", dmg: 0 }
  };
}
function trp2Dmg(t){
  if (!t) return 15;
  if (t.dmg != null) return t.dmg;
  const T2 = trp2Types()[t.type]; if (T2) return T2.dmg;
  return { arra_yer: 30, arra_ustun: 30, tikan: 20, toqmoq: 35, xoda: 30, bolta: 40, osma_arra: 35 }[t.type] || 25;
}
function trp2Glow(col, op){ return new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op == null ? 0.9 : op, blending: THREE.AdditiveBlending, depthWrite: false }); }
function trp2Shuriken(R){
  const M = trpMats(), sh = new THREE.Shape(), r0 = R * 0.26;
  for (let k = 0; k < 4; k++){ const a = k * Math.PI / 2, P = (r, b) => [Math.cos(b) * r, Math.sin(b) * r];
    const s0 = P(r0, a), tip = P(R, a + 0.75), c1 = P(R * 0.95, a + 0.05), e = P(r0, a + Math.PI / 2), c2 = P(R * 0.42, a + 1.05);
    if (k === 0) sh.moveTo(s0[0], s0[1]); else sh.lineTo(s0[0], s0[1]);
    sh.quadraticCurveTo(c1[0], c1[1], tip[0], tip[1]); sh.quadraticCurveTo(c2[0], c2[1], e[0], e[1]); }
  const hole = new THREE.Path(); hole.absarc(0, 0, R * 0.07, 0, Math.PI * 2, true); sh.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 }); geo.translate(0, 0, -0.015);
  const g = new THREE.Group(); g.add(trpMesh(geo, M.edge));
  const hub = trpMesh(new THREE.CylinderGeometry(R * 0.2, R * 0.2, 0.08, 20), M.iron); hub.rotation.x = Math.PI / 2; g.add(hub);
  const gem = trpMesh(new THREE.SphereGeometry(R * 0.09, 14, 10), new THREE.MeshStandardMaterial({ color: 0x35c6e8, emissive: 0x1a6f8a, metalness: 0.3, roughness: 0.2 })); gem.scale.z = 0.6; g.add(gem);
  return g;
}
function trp2Emitter(col){
  const M = trpMats(), g = new THREE.Group();
  const body = trpMesh(new THREE.CylinderGeometry(0.2, 0.26, 0.24, 16), M.iron); g.add(body);
  const ring = trpMesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 16), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6, roughness: 0.4 })); ring.position.y = 0.05; g.add(ring);
  for (let i = 0; i < 6; i++){ const a = i / 6 * Math.PI * 2, b = trpMesh(new THREE.SphereGeometry(0.025, 6, 4), M.dark); b.position.set(Math.cos(a) * 0.23, -0.05, Math.sin(a) * 0.23); g.add(b); }
  const tip = trpMesh(new THREE.ConeGeometry(0.08, 0.14, 12), M.steel); tip.position.y = 0.18; g.add(tip);
  return g;
}
// a jagged lightning bolt between two local points; returns { group, update(on) }
function trp2Bolt(a, b, col, core){
  const g = new THREE.Group(), N = 22, lines = [];
  for (let k = 0; k < 3; k++){ const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
    const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: k ? col : core, transparent: true, opacity: k ? 0.7 : 1, blending: THREE.AdditiveBlending, depthWrite: false })); l.frustumCulled = false; g.add(l); lines.push(l); }
  const len = a.distanceTo(b), mid = a.clone().lerp(b, 0.5), glow = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, len, 10, 1, true), trp2Glow(col, 0.35));
  glow.position.copy(mid); glow.quaternion.setFromUnitVectors(V3(0, 1, 0), b.clone().sub(a).normalize()); g.add(glow);
  const dir = b.clone().sub(a), side1 = Math.abs(dir.y) > 0.9 * len ? V3(1, 0, 0) : V3(0, 1, 0), side2 = dir.clone().cross(side1).normalize();
  return { group: g, update(on){ g.visible = on; if (!on) return;
    lines.forEach((l, k) => { const p = l.geometry.attributes.position; for (let i = 0; i < N; i++){ const u = i / (N - 1), j = (i === 0 || i === N - 1) ? 0 : (k ? 0.16 : 0.09);
      const q = a.clone().lerp(b, u).addScaledVector(side1, (Math.random() - 0.5) * j).addScaledVector(side2, (Math.random() - 0.5) * j); p.setXYZ(i, q.x, q.y, q.z); } p.needsUpdate = true; });
    glow.material.opacity = 0.2 + Math.random() * 0.25; } };
}
function trp2Flame(h, w){
  const g = new THREE.Group(), parts = [];
  [[0xff4a10, 1, 1, 0.75], [0xff9a20, 0.72, 0.8, 0.8], [0xffe27a, 0.42, 0.55, 0.9]].forEach(([c, s, hh, op]) => { const m = new THREE.Mesh(new THREE.ConeGeometry(w * s, h * hh, 12, 1, true), trp2Glow(c, op)); m.position.y = h * hh / 2; g.add(m); parts.push(m); });
  g.userData.flick = () => parts.forEach((m, i) => { m.scale.set(0.85 + Math.random() * 0.3, 0.8 + Math.random() * 0.4, 0.85 + Math.random() * 0.3); m.rotation.y += 0.3 + i * 0.1; });
  return g;
}
function trp2Build(t, g, A){
  const M = trpMats(), ty = t.type;
  if (ty === "yulduz"){
    const post = trpMesh(new THREE.CylinderGeometry(0.08, 0.1, 1.3, 12), M.iron); post.position.y = 0.65; g.add(post);
    const base = trpMesh(new THREE.CylinderGeometry(0.4, 0.45, 0.1, 20), M.dark); base.position.y = 0.05; g.add(base);
    const s = trp2Shuriken(0.62); s.position.set(0, 1.3, 0.12); g.add(s); A.spin.push({ o: s, axis: "z", w: 16 }); trpHz(s, 0.62, 0, 0, 0);
  } else if (ty === "yulduz_uch"){
    const py = trpMesh(new THREE.CylinderGeometry(0.15, 0.25, 1.6, 12), M.iron); py.position.y = 0.8; g.add(py);
    const top = trpMesh(new THREE.SphereGeometry(0.22, 16, 12), M.steel); top.position.y = 1.65; g.add(top);
    const orb = new THREE.Group(); orb.position.y = 1.15; g.add(orb);
    const arm = trpMesh(new THREE.CylinderGeometry(0.025, 0.025, 2.4, 6), M.dark); arm.rotation.z = Math.PI / 2; arm.position.x = 1.2; orb.add(arm);
    const s = trp2Shuriken(0.5); s.position.x = 2.4; s.rotation.y = Math.PI / 2; orb.add(s); trpHz(s, 0.5, 0, 0, 0);
    A.spin.push({ o: s, axis: "z", w: 20 }); A.tick = (dt) => { orb.rotation.y += dt * 1.6; };
  } else if (ty === "elektr" || ty === "olov_nur"){
    const col = ty === "elektr" ? 0x38b6ff : 0xff7a1a, core = ty === "elektr" ? 0xe8f8ff : 0xfff0a0;
    const e1 = trp2Emitter(col); e1.position.y = 0.12; g.add(e1);
    const e2 = trp2Emitter(col); e2.rotation.x = Math.PI; e2.position.y = 2.55; g.add(e2);
    const arm = trpMesh(new THREE.BoxGeometry(0.9, 0.12, 0.12), M.iron); arm.position.set(0.45, 2.72, 0); g.add(arm);
    const col2 = trpMesh(new THREE.BoxGeometry(0.16, 2.8, 0.16), M.iron); col2.position.set(0.9, 1.4, 0); g.add(col2);
    const bolt = trp2Bolt(V3(0, 0.32, 0), V3(0, 2.35, 0), col, core); g.add(bolt.group);
    const hz = [0.6, 1.1, 1.6, 2.1].map(y => trpHz(g, 0.28, 0, y, 0));
    A.tick = (dt, T) => { const on = (T % 3.4) < 2.1; bolt.update(on); hz.forEach(h => h.userData.off = !on); if (on && Math.random() < dt * 3) sfx("whoosh", 0.15); };
  } else if (ty === "elektr_yon"){
    const col = 0x38b6ff;
    for (const s of [-1, 1]){ const p = trpMesh(new THREE.BoxGeometry(0.2, 1.6, 0.2), M.iron); p.position.set(s * 1.7, 0.8, 0); g.add(p);
      for (const y of [0.45, 1.2]){ const e = trp2Emitter(col); e.rotation.z = s * Math.PI / 2; e.position.set(s * 1.5, y, 0); g.add(e); } }
    const bolts = [0.45, 1.2].map(y => { const b = trp2Bolt(V3(-1.3, y, 0), V3(1.3, y, 0), col, 0xe8f8ff); g.add(b.group); return b; });
    const hz = []; for (const y of [0.45, 1.2]) for (const x of [-0.9, -0.3, 0.3, 0.9]) hz.push(trpHz(g, 0.3, x, y, 0));
    A.tick = (dt, T) => { const on = (T % 3) < 1.9; bolts.forEach(b => b.update(on)); hz.forEach(h => h.userData.off = !on); };
  } else if (ty === "bolga" || ty === "bochka"){
    const H = 4.3; g.add(trpFrame(H, 2.4)); const piv = new THREE.Group(); piv.position.y = H - 0.08; g.add(piv); const L = 2.7;
    piv.add(trpChain(L - 0.5)); const w = new THREE.Group(); w.position.y = -L; piv.add(w);
    if (ty === "bolga"){
      const head = trpMesh(new THREE.CylinderGeometry(0.34, 0.34, 1.1, 24), M.steel); head.rotation.z = Math.PI / 2; w.add(head);
      for (const s of [-1, 1]){ const cap = trpMesh(new THREE.CylinderGeometry(0.4, 0.4, 0.12, 24), M.iron); cap.rotation.z = Math.PI / 2; cap.position.x = s * 0.6; w.add(cap); }
      const neck = trpMesh(new THREE.BoxGeometry(0.2, 0.4, 0.2), M.iron); neck.position.y = 0.45; w.add(neck);
      trpHz(w, 0.5, -0.35, 0, 0); trpHz(w, 0.5, 0.35, 0, 0);
    } else {
      const log = trpLog(0.38, 1.0); w.add(log); [-0.36, 0.36].forEach(y => { const b = trpBand(0.395, 0.1); b.position.y = y; w.add(b); trpRivets(0.4, y, 10, w); });
      const hook = trpMesh(new THREE.TorusGeometry(0.1, 0.025, 8, 16), M.iron); hook.position.y = 0.6; w.add(hook); trpHz(w, 0.55, 0, 0, 0);
    }
    A.swing = { o: piv, amp: 0.95, L, axis: "x" };
  } else if (ty === "raketa"){
    const base = trpMesh(new THREE.BoxGeometry(1.0, 0.3, 1.0), M.iron); base.position.y = 0.15; g.add(base);
    const tube = trpMesh(new THREE.CylinderGeometry(0.2, 0.2, 1.3, 16, 1, true), M.dark); tube.material = tube.material.clone(); tube.material.side = THREE.DoubleSide; tube.rotation.x = Math.PI / 2; tube.position.set(0, 0.75, 0.1); g.add(tube);
    const st = trpMesh(new THREE.BoxGeometry(0.2, 0.45, 0.2), M.iron); st.position.y = 0.5; g.add(st);
    const stripe = trpMesh(new THREE.BoxGeometry(1.02, 0.08, 1.02), M.warn, false); stripe.position.y = 0.26; g.add(stripe);
    const rockets = [], bodyM = new THREE.MeshStandardMaterial({ color: 0xd0d4da, metalness: 0.6, roughness: 0.35 }), redM = new THREE.MeshStandardMaterial({ color: 0xd8452f, roughness: 0.5 });
    const mkRocket = () => { const r = new THREE.Group();
      const b = trpMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.6, 12), bodyM); b.rotation.x = Math.PI / 2; r.add(b);
      const n = trpMesh(new THREE.ConeGeometry(0.11, 0.25, 12), redM); n.rotation.x = Math.PI / 2; n.position.z = 0.42; r.add(n);
      for (let i = 0; i < 4; i++){ const f = trpMesh(new THREE.BoxGeometry(0.02, 0.16, 0.18), redM); const a = i * Math.PI / 2; f.position.set(Math.cos(a) * 0.13, Math.sin(a) * 0.13, -0.24); f.rotation.z = a; r.add(f); }
      const fl = trp2Flame(0.45, 0.09); fl.rotation.x = -Math.PI / 2; fl.position.z = -0.3; r.add(fl); r.userData.fl = fl; return r; };
    let next = 1.0; const wp = V3();
    A.tick = (dt, T, tt) => { next -= dt;
      if (next <= 0){ next = 2.8; const r = mkRocket(); r.position.set(0, 0.75, 0.4); g.add(r); rockets.push({ o: r, d: 0 }); sfx("whoosh", 0.6); }
      for (let i = rockets.length - 1; i >= 0; i--){ const R = rockets[i]; R.d += dt * 10; R.o.position.z = 0.4 + R.d; R.o.userData.fl.userData.flick();
        R.o.getWorldPosition(wp); let boom = R.d > 18;
        for (const c of cast){ if (!c.onStage) continue; if (Math.hypot(c.pos.x - wp.x, c.pos.z - wp.z) < 0.5 && wp.y > c.pos.y - 0.2 && wp.y < c.pos.y + (c.height || 1.7)) boom = true; }
        if (boom){ g.remove(R.o); rockets.splice(i, 1); hurtBoom(wp.clone(), 1.9, tt); } }
      return false; };
  } else if (ty === "olov" || ty === "mashal"){
    const gold = new THREE.MeshStandardMaterial({ color: 0xc89a48, metalness: 0.7, roughness: 0.35 });
    if (ty === "olov"){
      const foot = trpMesh(new THREE.CylinderGeometry(0.75, 0.9, 0.12, 24), gold); foot.position.y = 0.06; g.add(foot);
      const leg = trpMesh(new THREE.CylinderGeometry(0.22, 0.35, 0.5, 16), gold); leg.position.y = 0.37; g.add(leg);
      const bowl = trpMesh(new THREE.CylinderGeometry(0.55, 0.32, 0.5, 20, 1, true), gold); bowl.material = gold.clone(); bowl.material.side = THREE.DoubleSide; bowl.position.y = 0.85; g.add(bowl);
      const rim = trpMesh(new THREE.TorusGeometry(0.55, 0.04, 8, 28), new THREE.MeshStandardMaterial({ color: 0xa8321e, roughness: 0.5 })); rim.rotation.x = Math.PI / 2; rim.position.y = 1.08; g.add(rim);
      const coal = trpMesh(new THREE.CircleGeometry(0.5, 20), new THREE.MeshStandardMaterial({ color: 0x401008, emissive: 0xff4a10, emissiveIntensity: 0.8 })); coal.rotation.x = -Math.PI / 2; coal.position.y = 0.98; g.add(coal);
      const small = trp2Flame(0.45, 0.35); small.position.y = 0.98; g.add(small);
      const big = trp2Flame(2.0, 0.5); big.position.y = 0.98; g.add(big);
      const hz = [1.4, 2.1].map(y => trpHz(g, 0.45, 0, y, 0));
      A.tick = (dt, T) => { const u = T % 3.2, on = u > 2.0; small.userData.flick(); big.visible = on; if (on){ big.userData.flick(); const k = Math.min(1, (u - 2.0) / 0.15); big.scale.y *= k; } hz.forEach(h => h.userData.off = !on);
        if (on && !A._f){ A._f = true; sfx("whoosh", 0.5); } if (!on) A._f = false; };
    } else {
      const st = trpMesh(new THREE.CylinderGeometry(0.05, 0.07, 1.4, 10), M.wood); st.position.y = 0.7; g.add(st);
      const cup = trpMesh(new THREE.CylinderGeometry(0.12, 0.07, 0.18, 12), M.iron); cup.position.y = 1.45; g.add(cup);
      const f = trp2Flame(0.45, 0.12); f.position.y = 1.52; g.add(f); A.tick = () => { f.userData.flick(); return false; };
    }
  } else if (ty === "press"){
    const blue = new THREE.MeshStandardMaterial({ color: 0x2f6fd6, metalness: 0.5, roughness: 0.4 });
    for (const s of [-1, 1]){ const p = trpMesh(new THREE.BoxGeometry(0.3, 3.4, 0.3), blue); p.position.set(s * 0.95, 1.7, 0); g.add(p);
      const ft = trpMesh(new THREE.BoxGeometry(0.5, 0.1, 0.6), M.dark); ft.position.set(s * 0.95, 0.05, 0); g.add(ft); }
    const top = trpMesh(new THREE.BoxGeometry(2.3, 0.3, 0.5), M.dark); top.position.y = 3.5; g.add(top);
    const plate = trpMesh(new THREE.BoxGeometry(1.6, 0.04, 1.4), M.warn, false); plate.position.y = 0.02; g.add(plate);
    const ram = new THREE.Group(); g.add(ram);
    const blk = trpMesh(new THREE.BoxGeometry(1.5, 0.7, 1.2), M.steel); ram.add(blk);
    const rod = trpMesh(new THREE.CylinderGeometry(0.1, 0.1, 3, 10), M.iron); rod.position.y = 1.85; ram.add(rod);
    for (const x of [-0.5, 0, 0.5]) for (const z of [-0.4, 0.4]){ const sp = trpMesh(new THREE.ConeGeometry(0.07, 0.25, 8), M.edge); sp.rotation.x = Math.PI; sp.position.set(x, -0.47, z); ram.add(sp); }
    const hz = [-0.45, 0, 0.45].map(x => trpHz(ram, 0.55, x, -0.3, 0));
    A.tick = (dt, T) => { const u = T % 3.0; let y;
      if (u < 1.6) y = 0.35 + (u / 1.6) * 2.4; else if (u < 2.1) y = 2.75; else if (u < 2.25) y = 2.75 - ((u - 2.1) / 0.15) * 2.4; else y = 0.35;
      ram.position.y = y; const low = y < 1.3 && u > 2.1; hz.forEach(h => h.userData.off = !low);
      if (u > 2.25 && !A._s){ A._s = true; sfx("thud", 1); shake = Math.max(shake, 0.12); } if (u < 2.1) A._s = false; };
  } else if (ty === "bomba"){
    const bomb = new THREE.Group(); g.add(bomb);
    const ball = trpMesh(new THREE.SphereGeometry(0.4, 24, 18), new THREE.MeshStandardMaterial({ color: 0x3a3d44, metalness: 0.6, roughness: 0.35 })); ball.position.y = 0.4; bomb.add(ball);
    const neck = trpMesh(new THREE.CylinderGeometry(0.1, 0.12, 0.12, 12), M.iron); neck.position.y = 0.82; bomb.add(neck);
    const fuse = trpMesh(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x8a6a3a })); fuse.position.set(0.06, 0.98, 0); fuse.rotation.z = -0.4; bomb.add(fuse);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), trp2Glow(0xffd040, 1)); spark.position.set(0.12, 1.12, 0); spark.visible = false; bomb.add(spark);
    let fuseT = -1, gone = 0; const wp = V3();
    A.tick = (dt, T, tt) => {
      if (gone > 0){ gone -= dt; if (gone <= 0) bomb.visible = true; return false; }
      bomb.getWorldPosition(wp);
      if (fuseT < 0){ for (const c of cast) if (c.onStage && Math.hypot(c.pos.x - wp.x, c.pos.z - wp.z) < 1.8){ fuseT = 1.3; sfx("whoosh", 0.3); break; } }
      else { fuseT -= dt; spark.visible = true; spark.scale.setScalar(0.7 + Math.random() * 0.9); ball.scale.setScalar(1 + Math.sin(fuseT * 30) * 0.03);
        if (fuseT <= 0){ fuseT = -1; spark.visible = false; bomb.visible = false; gone = 5; wp.y += 0.4; hurtBoom(wp.clone(), 2.3, tt); } }
      return false; };
  } else if (ty === "orgimchak"){
    const H = 2.6, R = 1.0; for (const s of [-1, 1]){ const p = trpMesh(new THREE.BoxGeometry(0.14, H, 0.14), M.wood); p.position.set(s * 1.2, H / 2, 0); g.add(p); }
    const pts = [], C = V3(0, 1.4, 0);
    for (let i = 0; i < 10; i++){ const a = i / 10 * Math.PI * 2; pts.push(C.clone(), C.clone().add(V3(Math.cos(a) * R * 1.15, Math.sin(a) * R * 1.15, 0))); }
    for (let r = 0.15; r <= R; r += 0.14) for (let i = 0; i < 10; i++){ const a = i / 10 * Math.PI * 2, b = (i + 1) / 10 * Math.PI * 2, rr = r * (0.92 + ((i * 7) % 3) * 0.04);
      pts.push(C.clone().add(V3(Math.cos(a) * rr, Math.sin(a) * rr, 0)), C.clone().add(V3(Math.cos(b) * rr, Math.sin(b) * rr, 0))); }
    for (const [x, y] of [[-1.2, 2.4], [1.2, 2.4], [-1.2, 0.4], [1.2, 0.4]]) pts.push(V3(x, y, 0), C.clone().add(V3(Math.sign(x) * 0.8, (y - 1.4) * 0.6, 0)));
    const web = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf0f0f0, transparent: true, opacity: 0.85 })); g.add(web);
    const spider = new THREE.Group(); spider.position.set(0.3, 1.8, 0.15); g.add(spider);
    const pm = new THREE.MeshStandardMaterial({ color: 0x8a3fc2, roughness: 0.5 }), dm = new THREE.MeshStandardMaterial({ color: 0x1c1420 });
    const bd = trpMesh(new THREE.SphereGeometry(0.16, 14, 10), pm); spider.add(bd); const hd = trpMesh(new THREE.SphereGeometry(0.09, 12, 8), pm); hd.position.y = -0.18; spider.add(hd);
    for (const s of [-1, 1]) { const e = trpMesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3a6a })); e.position.set(s * 0.04, -0.2, 0.07); spider.add(e); }
    for (let i = 0; i < 8; i++){ const s = i < 4 ? -1 : 1, k = i % 4, l = trpMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 5), dm); l.position.set(s * 0.18, -0.08 + k * 0.06 - 0.06, 0); l.rotation.z = s * (1.0 + k * 0.15); spider.add(l); }
    const thread = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(0.3, 2.6, 0.15), V3(0.3, 1.9, 0.15)]), new THREE.LineBasicMaterial({ color: 0xdddddd })); g.add(thread);
    trpHz(g, 0.9, 0, 1.4, 0);
    A.tick = (dt, T) => { const y = 1.75 + Math.sin(T * 1.3) * 0.35; spider.position.y = y; const p = thread.geometry.attributes.position; p.setY(1, y + 0.15); p.needsUpdate = true; };
  } else if (ty === "tikan_konus"){
    const base = trpMesh(new THREE.CylinderGeometry(0.8, 0.95, 0.15, 6), M.iron); base.position.y = 0.075; g.add(base);
    const stp = trpMesh(new THREE.CylinderGeometry(0.45, 0.75, 0.35, 6), M.dark); stp.position.y = 0.32; g.add(stp);
    const big = trpMesh(new THREE.ConeGeometry(0.28, 1.3, 6), M.steel); big.position.y = 1.15; g.add(big);
    for (let i = 0; i < 6; i++){ const a = i / 6 * Math.PI * 2, s = trpMesh(new THREE.ConeGeometry(0.08, 0.4, 6), M.edge); s.position.set(Math.cos(a) * 0.62, 0.35, Math.sin(a) * 0.62); s.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); g.add(s); }
    trpHz(g, 0.45, 0, 0.6, 0); trpHz(g, 0.3, 0, 1.4, 0);
  } else if (ty === "tikan_shar"){
    const ball = new THREE.Group(); ball.position.y = 0.55; g.add(ball);
    ball.add(trpMesh(new THREE.IcosahedronGeometry(0.42, 2), new THREE.MeshStandardMaterial({ color: 0x5a5e66, metalness: 0.7, roughness: 0.4 })));
    const sg = new THREE.ConeGeometry(0.07, 0.3, 8), ico = new THREE.IcosahedronGeometry(1, 1).attributes.position, seen = new Set();
    for (let i = 0; i < ico.count; i++){ const v = V3(ico.getX(i), ico.getY(i), ico.getZ(i)).normalize(), k = v.toArray().map(x => x.toFixed(2)).join(); if (seen.has(k)) continue; seen.add(k);
      const s = trpMesh(sg, M.edge); s.position.copy(v).multiplyScalar(0.52); s.quaternion.setFromUnitVectors(V3(0, 1, 0), v); ball.add(s); }
    const trk = trpMesh(new THREE.BoxGeometry(0.5, 0.04, 6), M.dark, false); trk.position.y = 0.02; g.add(trk);
    trpHz(ball, 0.62, 0, 0, 0);
    A.tick = (dt, T) => { const z = 2.5 * Math.sin(T * 0.9), v = 2.5 * 0.9 * Math.cos(T * 0.9); ball.position.z = z; ball.rotation.x += v * dt / 0.55; };
  } else if (ty === "konus"){
    const om = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.6 }), wm = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.5 });
    const b = trpMesh(new THREE.BoxGeometry(0.5, 0.05, 0.5), om); b.position.y = 0.025; g.add(b);
    const c = trpMesh(new THREE.ConeGeometry(0.2, 0.7, 20), om); c.position.y = 0.4; g.add(c);
    for (const [y, r] of [[0.3, 0.155], [0.52, 0.09]]){ const s = trpMesh(new THREE.CylinderGeometry(r * 0.88, r, 0.09, 20), wm); s.position.y = y; g.add(s); }
  }
}
function trp2Cfg(t){
  const box = document.createElement("div"); box.className = "row"; box.style.cssText = "flex-wrap:wrap;gap:6px;padding:4px 0 8px 18px";
  const add = (label, key, min, max, step, def, apply) => { const l = document.createElement("label"); l.className = "trk"; l.style.cssText = "display:flex;align-items:center;gap:4px";
    const v = t[key] != null ? t[key] : def, sp = document.createElement("span"), r = document.createElement("input"); r.type = "range"; r.min = min; r.max = max; r.step = step; r.value = v; r.style.width = "90px";
    sp.textContent = label + ": " + v; r.oninput = () => { t[key] = +r.value; sp.textContent = label + ": " + r.value; apply && apply(); trpSave(); }; l.append(sp, r); box.append(l); };
  add("Kattalik", "sc", 0.4, 3, 0.1, 1, () => t.group && t.group.scale.setScalar(t.sc));
  add("Tezlik", "sp", 0.2, 3, 0.1, 1);
  add("Zarar", "dmg", 0, 100, 5, trp2Dmg(t));
  return box;
}

/* ---------------- jarohat + qon ---------------- */
function hurtInit(){
  if (HURT) return HURT;
  let mode = "qon", bars = true; try { mode = localStorage.getItem("chizma_blood") || "qon"; bars = localStorage.getItem("chizma_hpbar") !== "0"; } catch (e){}
  const N = 900, geo = new THREE.IcosahedronGeometry(0.028, 0), mat = new THREE.MeshStandardMaterial({ color: 0x8e0a0a, roughness: 0.25, metalness: 0.1 });
  const drops = new THREE.InstancedMesh(geo, mat, N); drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage); drops.frustumCulled = false; drops.count = 0; scene.add(drops);
  const decalGeo = new THREE.CircleGeometry(1, 14); decalGeo.rotateX(-Math.PI / 2);
  const decalMat = new THREE.MeshStandardMaterial({ color: 0x5e0606, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const boomG = new THREE.Group(); scene.add(boomG);
  HURT = { mode, bars, drops, p: [], decals: [], decalGeo, decalMat, cd: new Map(), boomG, booms: [], o: new THREE.Object3D(), N };
  hurtColor(); return HURT;
}
function hurtColor(){ const H = hurtInit(); const red = H.mode !== "bola";
  H.drops.material.color.setHex(red ? 0x8e0a0a : 0x5fd13a); H.decalMat.color.setHex(red ? 0x5e0606 : 0x3d9a22); }
function hurtSpray(c, at, dir, amount){
  const H = hurtInit(); if (H.mode === "yoq") return;
  const n = Math.min(80, Math.round(amount)), gy = c.gy != null ? c.gy : c.pos.y;
  for (let i = 0; i < n && H.p.length < H.N; i++){
    const sp = 1 + Math.random() * 3.2, side = V3((Math.random() - 0.5) * 2.2, 0, (Math.random() - 0.5) * 2.2);
    H.p.push({ x: at.x, y: at.y, z: at.z, vx: dir.x * sp + side.x, vy: 1 + Math.random() * 3.2, vz: dir.z * sp + side.z, s: 0.5 + Math.random() * 1.3, gy, life: 3 }); }
  // a few drops stay on the body for a moment: drip straight down
  for (let i = 0; i < 6 && H.p.length < H.N; i++) H.p.push({ x: c.pos.x + (Math.random() - 0.5) * 0.3, y: at.y, z: c.pos.z + (Math.random() - 0.5) * 0.3, vx: 0, vy: 0, vz: 0, s: 0.6, gy, life: 3 });
}
function hurtDecal(x, y, z, r){
  const H = hurtInit();
  for (const d of H.decals) if (Math.hypot(d.position.x - x, d.position.z - z) < d.scale.x * 0.8 && Math.abs(d.position.y - y) < 0.3){ if (d.scale.x < 0.55) d.scale.multiplyScalar(1 + r * 0.6); d.userData.t = now; return; }
  let d; if (H.decals.length >= 160){ d = H.decals.shift(); } else { d = new THREE.Mesh(H.decalGeo, H.decalMat); d.receiveShadow = true; scene.add(d); }
  d.position.set(x, y + 0.012, z); d.scale.set(r * (0.8 + Math.random() * 0.6), 1, r * (0.8 + Math.random() * 0.6)); d.rotation.y = Math.random() * 6.28; d.userData.t = now; d.visible = true; H.decals.push(d);
}
function hurtClean(){ const H = hurtInit(); H.decals.forEach(d => scene.remove(d)); H.decals = []; H.p = []; }
function hurtBar(c){
  const H = hurtInit(); if (!c.root) return;
  if (!c._hpBar){ const cv = document.createElement("canvas"); cv.width = 128; cv.height = 18; const tex = new THREE.CanvasTexture(cv);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); s.scale.set(0.8, 0.11, 1); s.renderOrder = 999; c.root.add(s); c._hpBar = { s, cv, tex }; }
  const B = c._hpBar, g = B.cv.getContext("2d"), f = Math.max(0, c.hp) / 100;
  g.clearRect(0, 0, 128, 18); g.fillStyle = "rgba(0,0,0,.65)"; g.fillRect(0, 0, 128, 18);
  g.fillStyle = f > 0.5 ? "#3ccf4e" : f > 0.25 ? "#f2c230" : "#e2412b"; g.fillRect(3, 3, 122 * f, 12); B.tex.needsUpdate = true;
  const sc = c.root.scale.y || 1; B.s.position.set(0, ((c.height || 1.7) + 0.3) / sc, 0); B.s.visible = H.bars; B.until = now + 3;
}
function hurtBoom(p, r, src){
  const H = hurtInit(); sfx("crash", 1); shake = Math.max(shake, 0.35);
  const fl = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), trp2Glow(0xffa030, 0.95)); fl.position.copy(p); H.boomG.add(fl);
  const sm = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), new THREE.MeshStandardMaterial({ color: 0x3a3a3a, transparent: true, opacity: 0.7, depthWrite: false })); sm.position.copy(p); H.boomG.add(sm);
  H.booms.push({ fl, sm, t: 0, r });
  if (typeof fx === "function") fx(p, 0.5, "BUM!", 0xff7a1a);
  hzHit(p, r, src, true);
}
// replaces the knock-down-only version: damage, HP, blood, knock-out and getting up again
hzHit = function(p, r, src, boom){
  const dmg0 = trp2Dmg(src); if (src && trp2Types()[src.type] && !trp2Types()[src.type].dmg) return;
  const H = hurtInit();
  for (const c of cast){ if (!c.onStage || c.flying || c.carriedBy) continue;
    const y = Math.max(c.pos.y, Math.min(c.pos.y + (c.height || 1.7), p.y)), d = Math.hypot(c.pos.x - p.x, y - p.y, c.pos.z - p.z);
    if (d > r + (c.r || 0.3)) continue;
    let m = H.cd.get(c); if (!m){ m = new Map(); H.cd.set(c, m); } const key = src || "kn";
    if (now < (m.get(key) || 0) || now < (c._hurtAny || 0)) continue; m.set(key, now + 0.8); c._hurtAny = now + 0.25;
    if (c.hp == null) c.hp = 100;
    const dmg = boom ? dmg0 * (1 - Math.min(0.6, d / (r * 2))) : dmg0; if (dmg <= 0) continue;
    c.hp = Math.max(0, c.hp - dmg);
    const dir = V3(c.pos.x - p.x, 0, c.pos.z - p.z); if (dir.lengthSq() < 1e-4) dir.set(Math.random() - 0.5, 0, Math.random() - 0.5); dir.normalize();
    const at = V3(c.pos.x - dir.x * 0.18, Math.max(c.pos.y + 0.35, Math.min(c.pos.y + (c.height || 1.7) * 0.92, p.y)), c.pos.z - dir.z * 0.18);
    hurtSpray(c, at, dir, 14 + dmg * 1.1); hurtBar(c);
    const ko = c.hp <= 0;
    if (!c.lying) c.react({ pos: p.clone() }, ko || dmg >= 35 || boom ? "heavy" : "punch", dir);
    c._trapDown = now + (ko ? 4.5 : 2.2);
    sfx(src && /arra|yulduz/.test(src.type || "") ? "metal" : "thud", 0.9);
    if (typeof fx === "function") fx(c.pos, c.height, ko ? "HUSHIDAN KETDI!" : "-" + Math.round(dmg), 0xd8452f);
  }
};
function hurtTick(dt){
  const H = hurtInit(), o = H.o, P = H.p;
  for (let i = P.length - 1; i >= 0; i--){ const q = P[i]; q.vy -= 9.8 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.life -= dt;
    if (q.y <= q.gy + 0.01){ if (Math.random() < 0.45) hurtDecal(q.x, q.gy, q.z, 0.05 + q.s * 0.07); P[i] = P[P.length - 1]; P.pop(); continue; }
    if (q.life <= 0){ P[i] = P[P.length - 1]; P.pop(); } }
  for (let i = 0; i < P.length; i++){ const q = P[i], v = Math.hypot(q.vx, q.vy, q.vz); o.position.set(q.x, q.y, q.z); o.scale.set(q.s, q.s * (1 + Math.min(2, v * 0.25)), q.s);
    o.quaternion.setFromUnitVectors(V3(0, 1, 0), V3(q.vx, q.vy, q.vz).normalize()); o.updateMatrix(); H.drops.setMatrixAt(i, o.matrix); }
  H.drops.count = P.length; H.drops.instanceMatrix.needsUpdate = true;
  for (const d of H.decals){ const age = now - d.userData.t; d.visible = age < 60; }
  for (let i = H.booms.length - 1; i >= 0; i--){ const b = H.booms[i]; b.t += dt; const u = b.t / 0.9;
    b.fl.scale.setScalar(b.r * Math.min(1, u * 4)); b.fl.material.opacity = Math.max(0, 0.95 - u * 1.6);
    b.sm.scale.setScalar(b.r * (0.5 + u)); b.sm.position.y += dt * 0.8; b.sm.material.opacity = Math.max(0, 0.7 * (1 - u));
    if (u >= 1){ H.boomG.remove(b.fl); H.boomG.remove(b.sm); b.fl.geometry.dispose(); b.sm.geometry.dispose(); H.booms.splice(i, 1); } }
  for (const c of cast){
    if (c._hpBar && c._hpBar.s.visible && (now > c._hpBar.until || c.lying)) c._hpBar.s.visible = false;
    if (c._trapDown && now > c._trapDown){ c._trapDown = 0;
      if (c.hp <= 0) c.hp = 100;
      if (c.lying && !c.action && !c.queue.length && typeof actGetup === "function"){ const g = actGetup(); g.kind = "getup"; c.action = g; g.start(c); } } }
}
{ const base = simStep; simStep = function(dt){ base(dt); hurtTick(dt); }; }
// UI
{ const H = hurtInit(), sel = $("hurtBlood"), bar = $("hurtBar");
  if (sel){ sel.value = H.mode; sel.onchange = () => { H.mode = sel.value; try { localStorage.setItem("chizma_blood", H.mode); } catch (e){} hurtColor(); }; }
  if (bar){ bar.checked = H.bars; bar.onchange = () => { H.bars = bar.checked; try { localStorage.setItem("chizma_hpbar", H.bars ? "1" : "0"); } catch (e){} }; }
  if ($("hurtClean")) $("hurtClean").onclick = () => { hurtClean(); cast.forEach(c => c.hp = 100); };
}
// palette was drawn before the new types existed only if TRP_T changed later — redraw it to be sure
if ($("trpPal")) $("trpPal").innerHTML = Object.entries(TRP_T).map(([k, T]) => `<button class="small" data-t="${k}" title="${T.help}">${T.icon} ${T.name}</button>`).join("");
trpList();
