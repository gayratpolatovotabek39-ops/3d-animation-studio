/* ================= 👹 Monsterlar harakati, yiqilishi va jarohati =================
   Palitradagi "👹 Monsterlar" (bloodfang, skelet, yuzsiz, o'rgimchak...) endi:
   - ssenariyda ega bo'ladi: "bloodfang 1 A ga yursin", "skelet B ga hujum qilsin", "yuzsiz 1 yiqilsin" ...
   - yuradi/yuguradi (qadam tebranishi, egilish), o'giriladi, sakraydi, chetlanadi, bo'kiradi;
   - tuzoq, musht/tepki, otilgan narsa, portlash va balanddan yiqilishdan jon (❤) yo'qotadi;
   - olovli tuzoqqa tegsa yoki "yonsin" deyilsa — bir necha soniya yonadi (sekin jon kamayadi);
   - joni tugasa yiqiladi (hushidan ketadi), 5 soniyadan keyin o'zi turadi. */
const MONM = { list: [], flameTex: null, cd: new Map() };
const isMon = th => !!(th && th.isThing && th.k && th.k.mymon && !th.k.house && th.state !== "broken" && things.includes(th));
const monSz = th => Math.max(0.6, Math.min(1.6, (th.h || 2) / 2));
function monInit(th){
  if (th.mon) return th.mon;
  const yaw = th.mesh.rotation.y;
  th.mesh.rotation.set(0, yaw, 0);
  th.mon = { hp: 100, q: [], act: null, vy: 0, air: false, fallen: 0, down: false, downUntil: 0, fallDir: V3(0, 0, 1), landed: true,
    burnT: 0, burnTick: 0, hurtT: 0, kb: V3(), spd: 0, gait: 0, yaw, lean: 0, side: 0, bar: null, barUntil: 0, flames: null, clip: "" };
  if (!MONM.list.includes(th)) MONM.list.push(th);
  return th.mon;
}
function monClear(th){
  const m = th.mon; if (!m) return;
  if (m.bar) th.mesh.remove(m.bar.s); if (m.flames) th.mesh.remove(m.flames.g);
  const inst = th._monInst; if (inst){ inst.position.set(0, 0, 0); inst.rotation.set(0, 0, 0); }
  th.mon = null; th.kin = 0; const i = MONM.list.indexOf(th); if (i >= 0) MONM.list.splice(i, 1);
}
{ const r0 = Thing.prototype.reset; Thing.prototype.reset = function(){ if (this.mon) monClear(this); return r0.call(this); }; }
const monFwd = th => V3(Math.sin(th.mon ? th.mon.yaw : th.mesh.rotation.y), 0, Math.cos(th.mon ? th.mon.yaw : th.mesh.rotation.y));
function monBusy(th){ const m = th.mon; if (!m) return false; return !!(m.act || m.q.length || m.air || (m.down && m.fallen < 0.99) || (!m.down && m.fallen > 0.02)); }
function monGround(th, x, z, top){ const dr = th.dragging; th.dragging = true;   // o'zining ustiga "chiqib" ketmasin
  try { return typeof supportAt === "function" ? supportAt(x, z, Math.min(0.35, th.r * 0.5), top, null) : 0; } catch (e){ return 0; } finally { th.dragging = dr; } }

/* ---------- jon chizig'i ---------- */
function monBar(th){
  const m = monInit(th); let B = m.bar;
  if (!B){ const cv = document.createElement("canvas"); cv.width = 128; cv.height = 18; const tex = new THREE.CanvasTexture(cv);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); s.renderOrder = 999; th.mesh.add(s); B = m.bar = { s, cv, tex }; }
  const g = B.cv.getContext("2d"), f = Math.max(0, m.hp) / 100;
  g.clearRect(0, 0, 128, 18); g.fillStyle = "rgba(0,0,0,.65)"; g.fillRect(0, 0, 128, 18);
  g.fillStyle = f > 0.5 ? "#3ccf4e" : f > 0.25 ? "#f2c230" : "#e2412b"; g.fillRect(3, 3, 122 * f, 12); B.tex.needsUpdate = true;
  const sc = th.mesh.scale.y || 1; B.s.position.set(0, (th.h + 0.35) / sc, 0); B.s.scale.set(0.9 / sc, 0.12 / sc, 1);
  B.s.visible = !(typeof HURT !== "undefined" && HURT && !HURT.bars); m.barUntil = now + 3;
}

/* ---------- olov ---------- */
function monFlameTex(){
  if (MONM.flameTex) return MONM.flameTex;
  const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d"), gr = g.createRadialGradient(32, 36, 2, 32, 32, 30);
  gr.addColorStop(0, "rgba(255,245,180,1)"); gr.addColorStop(0.3, "rgba(255,170,40,.95)"); gr.addColorStop(0.65, "rgba(230,70,15,.6)"); gr.addColorStop(1, "rgba(150,25,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (MONM.flameTex = new THREE.CanvasTexture(cv));
}
function monFlames(th){
  const m = th.mon; if (m.flames) return m.flames;
  const g = new THREE.Group(), P = [], N = 30;
  for (let i = 0; i < N; i++){ const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: monFlameTex(), transparent: true, depthWrite: false, color: i % 3 ? 0xffffff : 0xffd27a }));
    s.renderOrder = 5; g.add(s); P.push({ s, t: Math.random(), x: 0, z: 0, y0: 0 }); }
  th.mesh.add(g); return (m.flames = { g, P });
}
function monSetFire(th, sec){
  const m = monInit(th); const was = m.burnT > 0; m.burnT = Math.max(m.burnT, sec || 4);
  if (!was){ fx(th.pos, th.h + 0.2, "VUSH!", 0xff7a1a); sfx("whoosh", 0.8); }
}
function monFireTick(th, m, dt){
  if (m.burnT <= 0){ if (m.flames) m.flames.g.visible = false; return; }
  m.burnT -= dt; const F = monFlames(th); F.g.visible = m.burnT > 0;
  const sc = th.mesh.scale.y || 1, H = th.h / sc, R = Math.max(0.25, th.r) / sc, fade = Math.min(1, m.burnT / 0.8);
  for (const p of F.P){ p.t += dt * (1.4 + Math.random() * 0.6);
    if (p.t >= 1){ p.t -= 1; const a = Math.random() * 6.28, r = R * (0.3 + Math.random() * 0.6); p.x = Math.cos(a) * r; p.z = Math.sin(a) * r; p.y0 = H * (m.fallen > 0.5 ? 0.05 : Math.random() * 0.8); }
    const u = p.t, sz = (0.7 - u * 0.5) * Math.max(0.6, H / 2) / sc;
    p.s.position.set(p.x * (1 - u * 0.4), p.y0 + u * H * 0.45, p.z * (1 - u * 0.4)); p.s.scale.set(sz, sz * 1.5, 1); p.s.material.opacity = (1 - u) * 0.9 * fade; }
  m.burnTick -= dt;
  if (m.burnTick <= 0 && m.burnT > 0){ m.burnTick = 0.5; monDamage(th, 3, null, { quiet: true, burn: true }); }
}

/* ---------- jarohat ---------- */
function monDamage(th, dmg, dir, o){
  o = o || {}; if (!isMon(th)) return; const m = monInit(th);
  dmg = Math.max(0, Math.round(dmg)); if (!dmg) return;
  if (m.down && m.hp <= 0) return;   // hushsiz yotibdi
  m.hp = Math.max(0, m.hp - dmg); monBar(th);
  if (!dir){ dir = V3(Math.random() - 0.5, 0, Math.random() - 0.5); } dir = dir.clone().setY(0); if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0); dir.normalize();
  if (!o.quiet){
    const at = th.pos.clone().add(V3(-dir.x * th.r * 0.6, th.h * (0.45 + Math.random() * 0.35), -dir.z * th.r * 0.6));
    if (typeof hurtSpray === "function") hurtSpray({ pos: th.pos, gy: th.pos.y }, at, dir, 10 + dmg);
    if (!m.down){ m.hurtT = 0.4; m.kb.copy(dir).multiplyScalar(Math.min(3, 0.8 + dmg * 0.05)); }
    sfx(dmg >= 25 ? "thud" : "punch", 0.8);
  }
  if (m.hp <= 0){ fx(th.pos, th.h, "HUSHIDAN KETDI!", 0xd8452f); monFall(th, dir, 5); sfx("roar", 0.7); }
  else fx(th.pos, th.h, "-" + dmg, o.burn ? 0xff8a1a : 0xd8452f);
}
function monFall(th, dir, sec){
  const m = monInit(th); m.q = []; m.act = null; m.down = true; m.landed = false;
  m.fallDir.copy(dir || monFwd(th).negate()).setY(0).normalize(); m.downUntil = sec ? now + sec : Infinity;
}
function monHitChar(th, c, dmg, heavy){
  if (!c || !c.onStage || c.flying || c.carriedBy || c.inCar) return false;
  const dir = c.pos.clone().sub(th.pos).setY(0); if (dir.lengthSq() < 1e-4) dir.copy(monFwd(th)); dir.normalize();
  if (c.hp == null) c.hp = 100;
  const ko = !c.lying && c.hp - dmg <= 0;
  const landed = c.react({ pos: th.pos.clone() }, ko || heavy ? "heavy" : "punch", dir);
  if (landed === false) return false;
  if (c.blocking && !heavy) dmg = Math.round(dmg * 0.3);
  c.hp = Math.max(0, c.hp - dmg);
  const at = V3(c.pos.x - dir.x * 0.18, c.pos.y + (c.height || 1.7) * 0.7, c.pos.z - dir.z * 0.18);
  if (typeof hurtSpray === "function") hurtSpray(c, at, dir, 12 + dmg); if (typeof hurtBar === "function") hurtBar(c);
  c._trapDown = now + (c.hp <= 0 ? 4.5 : 2.2);
  fx(c.pos, c.height, c.hp <= 0 ? "HUSHIDAN KETDI!" : ["ZARB!", "GURS!", "BAM!"][Math.floor(Math.random() * 3)], 0xd8452f);
  shake = Math.max(shake, heavy ? 0.3 : 0.18); return true;
}

/* ---------- harakatlar ---------- */
function monMove(T, mode, o){
  o = o || {}; let goal = null, t = 0;
  return { kind: "move", start(th){ const m = th.mon;
      if (!T){ const f = monFwd(th), a = o.turn || 0, d = V3(f.x * Math.cos(a) + f.z * Math.sin(a), 0, -f.x * Math.sin(a) + f.z * Math.cos(a));
        goal = th.pos.clone().addScaledVector(o.back ? d.negate() : d, o.dist || 2); } },
    upd(th, m, dt){ t += dt; if (T && (T.isThing ? !things.includes(T) || T.state === "broken" : !T.onStage)) return true;
      const P = T ? T.pos : goal, stop = T ? (T.r || 0.35) + th.r * 0.8 + 0.35 : 0.08;
      const dx = P.x - th.pos.x, dz = P.z - th.pos.z, d = Math.hypot(dx, dz);
      if (d <= stop + 0.03 || t > 40){ m.spd = 0; return true; }
      const want = o.back && !T ? m.yaw : Math.atan2(dx, dz);
      let dy = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)); m.yaw += Math.sign(dy) * Math.min(Math.abs(dy), dt * (mode === "run" ? 5 : 3.5));
      const vmax = (mode === "run" ? 3.3 : 1.25) * monSz(th) * (o.back ? 0.6 : 1), face = Math.max(0.15, Math.cos(Math.min(Math.PI / 2, Math.abs(dy))));
      m.spd = Math.min(vmax * face, m.spd + dt * vmax * 2.5, Math.max(0.5, d - stop + 0.3) * 2);
      let mv = Math.min(m.spd * dt, d - stop); const ux = dx / d, uz = dz / d;
      // yo'lda turgan odamni yonidan aylanib o'tadi (nishonning o'zi bo'lsa — yetib to'xtaydi)
      let ax = ux, az = uz; for (const c of cast){ if (c === T || c.flying || c.carriedBy || c.inCar) continue; const ox = c.pos.x - th.pos.x, oz = c.pos.z - th.pos.z, od = Math.hypot(ox, oz);
        if (od < th.r + c.r + 0.6 && ox * ux + oz * uz > 0){ const k = (ox * -uz + oz * ux) > 0 ? -1 : 1; ax += -uz * k * 0.9; az += ux * k * 0.9; } }
      const al = Math.hypot(ax, az) || 1; th.mesh.position.x += ax / al * mv; th.mesh.position.z += az / al * mv;
      if (typeof WCOL !== "undefined" && WCOL.on) wcPush(th.mesh.position, Math.max(0.25, th.r * 0.7), th.pos.y, 0.6);
      return false; } };
}
function monFace(T, ang){
  let want = null, t = 0;
  return { kind: "turn", start(th){ const m = th.mon; want = T ? Math.atan2(T.pos.x - th.pos.x, T.pos.z - th.pos.z) : m.yaw + (ang == null ? Math.PI : ang); },
    upd(th, m, dt){ t += dt; const dy = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)); m.yaw += Math.sign(dy) * Math.min(Math.abs(dy), dt * 4); m.side = -dy * 0.15; return Math.abs(dy) < 0.03 || t > 2; } };
}
function monStrike(T, dmg, heavy){
  let t = 0, hit = false; const dur = heavy ? 0.9 : 0.7;
  return { kind: "strike", start(th){ sfx("whoosh", 0.6); },
    upd(th, m, dt){ t += dt; const u = t / dur;
      if (T && T.pos){ const want = Math.atan2(T.pos.x - th.pos.x, T.pos.z - th.pos.z), dy = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)); m.yaw += dy * Math.min(1, dt * 8); }
      m.lean = (u < 0.3 ? -0.18 * (u / 0.3) : u < 0.5 ? -0.18 + 0.6 * ((u - 0.3) / 0.2) : 0.42 * (1 - (u - 0.5) / 0.5)) * (th._monRig && !th._monRig.glide ? 0.35 : 1);
      if (!hit && u >= 0.45){ hit = true; const reach = th.r + 1.0 * monSz(th), f = monFwd(th);
        // lunge
        th.mesh.position.addScaledVector(f, 0.25 * monSz(th));
        let V = T && (T.isChar ? T.onStage : things.includes(T)) ? T : null;
        if (!V){ for (const c of cast){ const v = c.pos.clone().sub(th.pos).setY(0); if (v.length() < reach + c.r && v.normalize().dot(f) > 0.4){ V = c; break; } } }
        if (V){ const d = Math.hypot(V.pos.x - th.pos.x, V.pos.z - th.pos.z);
          if (d <= reach + (V.r || 0.35)){
            if (V.isChar) monHitChar(th, V, dmg, heavy);
            else if (isMon(V)) monDamage(V, dmg, V.pos.clone().sub(th.pos));
            else if (V.isThing) { bump(V, V.pos.clone().sub(th.pos), heavy ? 8 : 6, { heavy: true }); fx(V.pos, V.h + 0.2, "TARAQ!"); } } } }
      m.atkU = Math.min(1, u); m.atkHeavy = !!heavy;
      if (u >= 1){ m.lean = 0; m.atkU = null; m.atkSide = m.atkSide === "L" ? "R" : "L"; return true; } return false; } };
}
function monRoar(){ let t = 0;
  return { kind: "roar", start(th){ sfx("roar", 1); fx(th.pos, th.h + 0.3, "AAARGH!", 0x8a2be2); shake = Math.max(shake, 0.15); },
    upd(th, m, dt){ t += dt; const u = t / 1.5; m.lean = -0.35 * Math.sin(Math.min(1, u) * Math.PI) * (th._monRig && !th._monRig.glide ? 0.3 : 1); m.side = Math.sin(t * 22) * 0.04 * (1 - u);
      m.roarW = Math.min(1, u * 5) * Math.min(1, (1 - u) * 4); if (u >= 1){ m.lean = 0; m.side = 0; m.roarW = 0; return true; } return false; } };
}
function monHop(dist){ let t = 0, f = null;
  return { kind: "jump", start(th){ const m = th.mon; f = monFwd(th); if (!m.air){ m.vy = 4.2 + Math.min(2, (dist || 0) * 0.4); m.air = true; } sfx("whoosh", 0.5); },
    upd(th, m, dt){ t += dt; if (m.air) th.mesh.position.addScaledVector(f, (dist || 0) / 0.85 * dt); m.lean = m.air ? 0.15 : 0; return t > 0.2 && !m.air; } };
}
function monDodge(){ let t = 0, s = null;
  return { kind: "dodge", start(th){ const f = monFwd(th), k = Math.random() < 0.5 ? 1 : -1; s = V3(f.z * k, 0, -f.x * k); fx(th.pos, th.h, "WHOOSH!", 0x2f63c9); },
    upd(th, m, dt){ t += dt; if (t < 0.35) th.mesh.position.addScaledVector(s, 3.4 * dt); m.side = (t < 0.35 ? 0.25 : 0.25 * (1 - (t - 0.35) / 0.25)) * Math.sign(s.x * Math.cos(m.yaw) - s.z * Math.sin(m.yaw)); if (t > 0.6){ m.side = 0; return true; } return false; } };
}
function monWait(sec){ let t = 0; return { kind: "wait", upd(th, m, dt){ t += dt; return t >= sec; } }; }
function monFallAct(){ return { kind: "fall", start(th){ monFall(th, null, 0); }, upd(th, m){ return m.fallen > 0.99; } }; }
function monGetup(){ return { kind: "getup", start(th){ const m = th.mon; if (m.down){ m.down = false; if (m.hp <= 0) m.hp = 100; } }, upd(th, m){ return m.fallen < 0.02; } }; }

function monCommand(th, cmd){
  const m = monInit(th); if (th.state === "held") return;
  const res = r => { const x = resolve(r, th); if (x && x.isChar && !x.onStage) putOnStage(x); return x === th ? null : x; };
  const O = res(cmd.obj), D = res(cmd.dest), T = O || D, acts = [];
  const near = (X, mode) => X ? [monMove(X, mode || (Math.hypot(X.pos.x - th.pos.x, X.pos.z - th.pos.z) > 6 ? "run" : "walk"))] : [];
  switch (cmd.verb){
    case "walk": acts.push(T ? monMove(T, "walk") : monMove(null, "walk", { dist: cmd.dist || 2, back: cmd.back, turn: cmd.turn })); break;
    case "run": acts.push(T ? monMove(T, "run") : monMove(null, "run", { dist: cmd.dist || 4, back: cmd.back, turn: cmd.turn })); break;
    case "goto": acts.push(T ? monMove(T) : monMove(null, "walk", { dist: cmd.dist || 2, turn: cmd.turn })); break;
    case "attack": if (T) acts.push(...near(T, "run"), monStrike(T, 20), monStrike(T, 20), monStrike(T, 30, true)); else acts.push(monStrike(null, 20), monStrike(null, 30, true)); break;
    case "punch": case "smash": case "push": acts.push(...near(T), monStrike(T, 22)); break;
    case "kick": case "launch": acts.push(...near(T), monStrike(T, 32, true)); break;
    case "turn": acts.push(monFace(T, cmd.turn != null ? cmd.turn : null)); break;
    case "fall": if (!m.down) acts.push(monFallAct()); break;
    case "getup": if (m.down || m.fallen > 0.02) acts.push(monGetup()); break;
    case "victory": acts.push(monRoar()); break;
    case "jump": acts.push(monHop(cmd.dist || 0)); break;
    case "dodge": acts.push(monDodge()); break;
    case "burn": monSetFire(th, cmd.secs || 5); acts.push(monWait(0.3)); break;
    default: acts.push(monWait(cmd.secs || 1));
  }
  if (m.down && !["getup", "fall", "wait", "burn"].includes(cmd.verb)) acts.unshift(monGetup());
  m.q.push(...acts);
}

/* ---------- har kadr ---------- */
function monTick(dt){
  if (dt <= 0) return;
  for (const th of MONM.list.slice()){
    if (!isMon(th)){ if (!things.includes(th)) { const i = MONM.list.indexOf(th); if (i >= 0) MONM.list.splice(i, 1); } continue; }
    const m = th.mon; if (!m) continue;
    if (th.state === "held"){ m.q = []; m.act = null; continue; }
    if (th.state === "flying"){ th.state = "rest"; }
    th.kin = now + 0.3;   // fizika ergashadi (kinematik), o'zi qulab tushmaydi
    if (m.lastQ && !th.mesh.quaternion.equals(m.lastQ) && m.fallen < 0.01){ m.yaw = new THREE.Euler().setFromQuaternion(th.mesh.quaternion, "YXZ").y; }   // foydalanuvchi o'zi burgan
    // navbatdagi harakat
    if (!m.down && m.fallen < 0.02){
      if (!m.act && m.q.length){ m.act = m.q.shift(); m.act.start && m.act.start(th); }
      if (m.act && m.act.upd(th, m, dt)) m.act = null;
    } else if (m.act && (m.act.kind === "fall" || m.act.kind === "getup" || m.act.kind === "wait")){ if (m.act.upd(th, m, dt)) m.act = null; }
    else if (!m.act && m.q.length && (m.q[0].kind === "getup" || m.q[0].kind === "wait")){ m.act = m.q.shift(); m.act.start && m.act.start(th); }
    if (!m.act || m.act.kind !== "move") m.spd = Math.max(0, m.spd - dt * 6);
    // turtki (zarbadan orqaga surilish)
    if (m.kb.lengthSq() > 1e-4){ th.mesh.position.addScaledVector(m.kb, dt); m.kb.multiplyScalar(Math.max(0, 1 - dt * 6)); }
    // gravitatsiya: zinadan chiqadi, chetdan yiqiladi, baland joydan tushsa jarohatlanadi
    const y = th.mesh.position.y, gnd = monGround(th, th.pos.x, th.pos.z, y + 0.6);
    if (m.air || y > gnd + 0.05){
      if (!m.air){ m.air = true; m.vy = 0; m.fallFrom = y; }
      m.vy -= G * dt; th.mesh.position.y = y + m.vy * dt;
      if (th.mesh.position.y <= gnd && m.vy <= 0){ const imp = -m.vy; th.mesh.position.y = gnd; m.air = false; m.vy = 0;
        if (imp > 7.5){ fx(th.pos, 0.6, "GURS!", 0x8a5a2b); shake = Math.max(shake, 0.3); monDamage(th, (imp - 7.5) * 12, monFwd(th), {}); if (m.hp > 0 && imp > 10) monFall(th, monFwd(th), 2.5); }
        else if (imp > 3) { sfx("thud", 0.5); } }
    } else th.mesh.position.y += (gnd - y) * Math.min(1, dt * 14);
    // yiqilish / turish
    if (m.down){ m.fallen = Math.min(1, m.fallen + dt * (0.6 + m.fallen * 3.2));
      if (m.fallen >= 1 && !m.landed){ m.landed = true; shake = Math.max(shake, 0.25); sfx("thud", 1); fx(th.pos.clone().addScaledVector(m.fallDir, th.h * 0.7), 0.4, "GURS!"); }
      if (now > m.downUntil && !m.act){ m.down = false; if (m.hp <= 0) m.hp = 100; fx(th.pos, 0.8, "...", 0x777777); } }
    else m.fallen = Math.max(0, m.fallen - dt * 1.3);
    // jon chizig'i
    if (m.bar && m.bar.s.visible && now > m.barUntil) m.bar.s.visible = false;
    monFireTick(th, m, dt);
    monPose(th, m, dt); m.lastQ = (m.lastQ || new THREE.Quaternion()).copy(th.mesh.quaternion);
  }
}
function monPose(th, m, dt){
  const sz = monSz(th), mv = Math.min(1, m.spd / (1.2 * sz));
  m.gait += m.spd * dt * 2.6 / sz;
  m.hurtT = Math.max(0, m.hurtT - dt);
  const hurt = m.hurtT > 0 ? -0.35 * Math.sin((1 - m.hurtT / 0.4) * Math.PI) : 0;
  const burnFlail = m.burnT > 0 && !m.down ? Math.sin(now * 17) * 0.08 : 0;
  // gavda: yo'nalish + yiqilish
  const qY = new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), m.yaw);
  if (m.fallen > 0.001){ const e = m.fallen * m.fallen * (3 - 2 * m.fallen), ax = V3(m.fallDir.z, 0, -m.fallDir.x).normalize();
    th.mesh.quaternion.copy(new THREE.Quaternion().setFromAxisAngle(ax, e * 86 * DEG).multiply(qY)); }
  else th.mesh.quaternion.copy(qY);
  const inst = th._monInst; if (!inst) return;
  const run = m.spd > 2 * sz, rig = th._monRig && !th._monRig.glide;   // skeleti bor: qadamni suyaklar qiladi, tana yog'ochdek chayqalmaydi
  inst.position.y = rig ? 0 : Math.abs(Math.sin(m.gait)) * 0.06 * sz * mv / (th.mesh.scale.y || 1);
  inst.rotation.z = (rig ? 0 : Math.sin(m.gait) * (run ? 0.05 : 0.07) * mv + burnFlail) + m.side;
  inst.rotation.x = (rig ? 0.03 * mv : (run ? 0.16 : 0.06) * mv) + m.lean + hurt * (rig ? 0.3 : 1);
  // animatsiya kliplari bo'lsa: yurish/yugurish/turish
  const A = th._monA; if (A && A.clips.length > 1){
    const want = run ? (A.pick(/run|sprint|gallop|charge/i) || A.pick(/walk|move|crawl/i)) : mv > 0.15 ? A.pick(/walk|move|crawl/i) : (A.pick(/idle|stand|breath/i) || A.clips[0]);
    if (want && want !== A.cur){ const na = A.mx.clipAction(want); na.reset().play(); A.act.crossFadeTo(na, 0.25, false); A.act = na; A.cur = want; }
    if (A.act) A.act.timeScale = mv > 0.15 && A.cur !== A.clips[0] ? Math.max(0.6, Math.min(1.8, m.spd / (run ? 3.3 * sz : 1.25 * sz))) : 1; }
}
{ const base = simStep; simStep = function(dt){ base(dt); monTick(dt); }; }
// ssenariy kutadi: monster harakatini tugatguncha keyingi qatorga o'tmaydi
{ const base = runnerTick; runnerTick = function(dt){ if (runner.active && runner.cur && MONM.list.some(monBusy)) runner.waitT = Math.max(runner.waitT, dt + 0.001); return base(dt); }; }

/* ---------- tashqi zarbalar ---------- */
// musht/tepki va uchib kelgan odam: monster uchib ketmaydi — jon yo'qotadi va gandiraklaydi
{ const base = bump; bump = function(th, dir, speed, by){
    if (!isMon(th)) return base(th, dir, speed, by);
    const m = monInit(th); if (now - (m.lastBump || -9) < 0.25) return; m.lastBump = now;
    monDamage(th, 6 + speed * 3, dir || (by && by.pos ? th.pos.clone().sub(by.pos) : null)); }; }
// tuzoqlar, olov, portlash
{ const base = hzHit; hzHit = function(p, r, src, boom){
    base(p, r, src, boom);
    if (src && trp2Types()[src.type] && !trp2Types()[src.type].dmg) return;
    const dmg0 = trp2Dmg(src), fire = boom || (src && /olov|raketa|bomba/.test(src.type || ""));
    for (const th of things){ if (!isMon(th)) continue;
      const y = Math.max(th.pos.y, Math.min(th.pos.y + th.h, p.y)), d = Math.hypot(th.pos.x - p.x, y - p.y, th.pos.z - p.z);
      if (d > r + th.r) continue;
      let cm = MONM.cd.get(th); if (!cm){ cm = new Map(); MONM.cd.set(th, cm); } const key = src || "kn";
      if (now < (cm.get(key) || 0)) continue; cm.set(key, now + 0.8);
      const dmg = boom ? dmg0 * (1 - Math.min(0.6, d / (r * 2))) : dmg0;
      monDamage(th, dmg, th.pos.clone().sub(p));
      if (fire) monSetFire(th, boom ? 3 : 4);
      if (boom && th.mon && th.mon.hp > 0 && dmg >= 35) monFall(th, th.pos.clone().sub(p), 2.5);
    } }; }
// uloqtirilgan narsa tegsa
{ const base = physAfter; physAfter = function(){
    for (const h of PH.queue){ const o = h.o && h.o.th; if (!isMon(o) || h.th === o || isMon(h.th)) continue;
      if (h.rel > 3 && (h.th.state === "flying" || h.th.thrower)){ const m = monInit(o); if (now - (m.lastBump || -9) < 0.3) continue; m.lastBump = now; monDamage(o, h.rel * (h.th.heavy ? 4 : 2.5), h.v); } }
    return base(); }; }
// mashina urib ketsa
{ const base = trCarTick; trCarTick = function(dt){ base(dt);
    for (const d of TRC.drives){ if (d.v < 2.5) continue; const car = d.th, f = V3(Math.sin(car.mesh.rotation.y), 0, Math.cos(car.mesh.rotation.y)), fr = car.pos.clone().addScaledVector(f, Math.max(1, car.r * 0.9));
      for (const th of things){ if (!isMon(th)) continue; if (Math.hypot(th.pos.x - fr.x, th.pos.z - fr.z) < th.r + 0.8){ const m = monInit(th); if (now - (m.lastBump || -9) < 1) continue; m.lastBump = now;
          monDamage(th, d.v * 4, f.clone()); if (th.mon.hp > 0) monFall(th, f.clone(), 2.5); shake = Math.max(shake, 0.3); } } } }; }
if ($("hurtClean")) $("hurtClean").addEventListener("click", () => { for (const th of MONM.list) if (th.mon){ th.mon.hp = 100; th.mon.burnT = 0; } });

/* ---------- ssenariy: monster ega bo'ladi ---------- */
const MONP = { last: null };
function monNameList(){
  const out = [];
  for (const kind in KINDS){ const k = KINDS[kind]; if (!k.mymon || k.house) continue;
    for (const n of new Set([k.uz, ...k.al])) out.push({ kind, n: normText(n).toLowerCase() }); }
  return out.sort((a, b) => b.n.length - a.n.length);
}
function monLead(text){
  const t = normText(text), low = t.toLowerCase(), esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "'?");
  const ordRe = "(?:(\\d+)\\s*-?\\s*(?:chi\\s+)?|(birinchi|ikkinchi|uchinchi|to'rtinchi|beshinchi)\\s+)?";
  for (const { kind, n } of monNameList()){
    const re = new RegExp("^" + ordRe + esc(n) + "(?:\\s*-?\\s*(\\d+)(?![\\d.,]|\\s*-?\\s*(?:m|metr|soniya|sekund|s|qadam|marta)\\b))?(?:-?(?:ning|ni|ga|dan))?(?=\\s|$)", "i");
    const mm = low.match(re); if (!mm) continue;
    const idx = mm[3] ? +mm[3] : mm[1] ? +mm[1] : mm[2] ? ORD[mm[2]] : null;
    return { ref: { kind, idx }, rest: t.slice(mm[0].length).trim() };
  }
  return null;
}
function monClause(ref, rest, ctx){
  const low = rest.toLowerCase();
  if (/(qo'sh|qosh|paydo|yarat|\badd\b|spawn)/.test(low)) return { add: ref.kind };
  const sec = low.match(/(\d+(?:[.,]\d+)?)\s*(?:soniya|sekund|s)\b/), secs = sec ? parseFloat(sec[1].replace(",", ".")) : null;
  if (/(yonsin|yonib|yonadi|yonsa|yonsinlar|o't ?ol|alangalan|kuysin|olovga tush|burn)/.test(low)) return { mon: ref, verb: "burn", secs };
  if (/(o'kir|okir|xirilla|irilla)/.test(low) && !/(ga|ni)\s/.test(low)) return { mon: ref, verb: "victory" };
  const ph = (chars[0] && chars[0].letter) || "A";
  const r = parseClause.__base(ph + " " + (rest || "kutsin"), ctx);
  if (!r) return null; if (r.err) return { err: r.err.replace(/kim bajarishi yozilmagan.*$/, "monster nima qilishi tushunilmadi") };
  if (!r.verb) return r;
  const ok = ["walk", "run", "goto", "attack", "punch", "smash", "push", "kick", "launch", "turn", "fall", "getup", "victory", "jump", "dodge", "wait", "block"];
  if (!ok.includes(r.verb)) return { err: KINDS[ref.kind].uz + " bunday harakat qila olmaydi (" + r.verb + "). Mumkin: yursin, yugursin, hujum qilsin, ursin, tepsin, o'girilsin, yiqilsin, tursin, sakrasin, chetlansin, bo'kirsin, yonsin" };
  return { mon: ref, verb: r.verb, obj: r.obj, dest: r.dest, dist: r.dist, secs: r.secs, back: r.back, turn: r.turn };
}
{ const base = parseClause; parseClause = function(raw, ctx){
    const L = monLead(raw);
    if (L){ MONP.last = L.ref; return monClause(L.ref, L.rest, ctx); }
    // "bloodfang 1 yursin keyin yiqilsin": nomsiz bo'lak oxirgi monsterga tegishli
    if (MONP.last){ const tk = tokenize(monsterNorm(normText(raw))), t0 = tk[0], c0 = t0 && charOf(t0, true);
      const caseNext = tk[1] && /^-?(ga|ni|ning|dan|ka|qa|gacha)$/.test(tk[1].low), mk = t0 && matchKind(t0.low);
      const unitNext = /^\d/.test(t0 ? t0.low : "") && tk[1] && UNIT_RE.test(tk[1].low);
      const ownSubj = (c0 && !c0.cs && !caseNext && !unitNext) || (mk && !KINDS[mk.kind].mymon && !mk.suffix && !caseNext && /^(hamma|barcha)/.test(t0.low));
      if (!ownSubj) return monClause(MONP.last, normText(raw), ctx); }
    return base(raw, ctx); };
  parseClause.__base = base; }
{ const base = parseLine; parseLine = function(l, no, ctx){ MONP.last = null; const r = base(l, no, ctx); MONP.last = null; return r; }; }
{ const base = launchStep; launchStep = function(step){
    const mons = step.cmds.filter(c => c.mon), rest = step.cmds.filter(c => !c.mon);
    const r = base(mons.length ? Object.assign({}, step, { cmds: rest }) : step);
    for (const cmd of mons){ let th = resolve(cmd.mon, null);
      if (!th){ const p = freeSpot(null); th = new Thing(cmd.mon.kind, p.x, p.z, 0, !!runner.active || recording); fx(th.pos, th.h, "PUF!", 0x2f63c9); }
      monCommand(th, cmd); }
    return r; }; }
// Claude ham monsterni ega qilib yozishni bilsin
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
    const on = things.filter(isMon).map(t => t.k.uz + " " + t.n).join(", ");
    const names = Object.values(KINDS).filter(k => k.mymon && !k.house).map(k => k.al[0]).join(", ");
    const add = `👹 Monster-narsalar ham o'zi harakat qiladi — ega sifatida nomi (+raqami) bilan yoz: "bloodfang 1 A ga yursin", "skelet 2 B ga hujum qilsin", "yuzsiz 1 yugursin 5 metr", "o'rgimchak 1 A ni tepsin", "ajal 1 bo'kirsin", "bloodfang 1 yiqilsin", "bloodfang 1 tursin", "skelet 1 yonsin" (o't oladi), "insektoid 1 sakrasin", "yuzsiz 1 chetlansin", "shoxli 1 A ga o'girilsin". Odam monsterni ham ura oladi: "A bloodfang 1 ga musht ursin". Monster nomlari: ${names}. Sahnadagi monsterlar: ${on || "yo'q"}.\n\n`;
    return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }

/* ---------- 🧭 Traektoriya bo'ylab monster yurishi ----------
   who: "MO:kind:n" (sahnadagi monster) · "MN:kind" (yo'q bo'lsa boshida paydo bo'ladi) */
function monPathAct(pts, mode){
  let i = 1;
  return { kind: "move", upd(th, m, dt){
      while (i < pts.length && Math.hypot(pts[i].x - th.pos.x, pts[i].z - th.pos.z) < (i === pts.length - 1 ? 0.1 : 0.45)) i++;
      if (i >= pts.length){ m.spd = 0; return true; }
      const P = pts[i], dx = P.x - th.pos.x, dz = P.z - th.pos.z, d = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz), dy = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw));
      m.yaw += Math.sign(dy) * Math.min(Math.abs(dy), dt * (mode === "run" ? 6 : 4.5));
      const vmax = (mode === "run" ? 3.3 : 1.25) * monSz(th), face = Math.max(0.3, Math.cos(Math.min(Math.PI / 2, Math.abs(dy))));
      const left = i === pts.length - 1 ? d : 9; m.spd = Math.min(vmax * face, m.spd + dt * vmax * 2.5, Math.max(0.4, left) * 2);
      const mv = Math.min(m.spd * dt, d); th.mesh.position.x += dx / d * mv; th.mesh.position.z += dz / d * mv;
      if (typeof WCOL !== "undefined" && WCOL.on) wcPush(th.mesh.position, Math.max(0.25, th.r * 0.7), th.pos.y, 0.6);
      return false; } };
}
function monKinds(){ return Object.keys(KINDS).filter(k => KINDS[k].mymon && !KINDS[k].house); }
function trMonWalk(t, run){
  const S = rdSamples(t); if (S.length < 2) return 0;
  const pts = S.map(s => s.p), p = t.who.split(":"); let th = null;
  if (p[0] === "MO") th = things.find(x => x.kind === p[1] && x.n === +p[2] && x.state !== "broken");
  if (!th && KINDS[p[1]]) th = things.find(x => x.kind === p[1] && x.state !== "broken") || new Thing(p[1], pts[0].x, pts[0].z, Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z));
  if (!th) return 0;
  const m = monInit(th); m.q = []; m.act = null; if (m.down){ m.down = false; if (m.hp <= 0) m.hp = 100; }
  th.mesh.position.x = pts[0].x; th.mesh.position.z = pts[0].z; m.yaw = Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z);
  m.q.push(monPathAct(pts, run ? "run" : "walk"));
  let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]);
  return L / ((run ? 3.3 : 1.25) * monSz(th)) + 0.5;
}
{ const base = trWalk; trWalk = function(t, run){ if (/^M[ON]:/.test(t.who)) return trMonWalk(t, run != null ? run : t.run); return base(t, run); }; }
{ const base = trWhoOpts; trWhoOpts = function(){
    const on = things.filter(isMon);
    let a = base();
    if (on.length) a += `<optgroup label="👹 Sahnadagi monsterlar">` + on.map(t => `<option value="MO:${t.kind}:${t.n}">${t.k.uz} ${t.n}</option>`).join("") + `</optgroup>`;
    return a + `<optgroup label="👹 Yangi monster">` + monKinds().map(k => `<option value="MN:${k}">${KINDS[k].uz}</option>`).join("") + `</optgroup>`; }; }
{ const base = trWhoName; trWhoName = function(l){ if (/^M[ON]:/.test(l)){ const p = l.split(":"), k = KINDS[p[1]]; return (k ? k.uz : p[1]) + (p[2] ? " " + p[2] : ""); } return base(l); }; }
// "2-traektoriya bo'ylab yursin" (monster chizilgan yo'l) va "bloodfang 1 2-traektoriya bo'ylab yugursin"
{ const base = parseLine; parseLine = function(l, no, ctx){
    const L = monLead(l), src = L ? L.rest : l;
    const m = src.match(/^\s*(?:(\d+)\s*-?\s*)?tra[ye]kt?oriya\S*\s*(?:bo['‘’`]?ylab\s+)?(yur|yugur|chop)\S*/i);
    if (m){
      let t = m[1] ? TR.list.find(x => x.id === +m[1]) : null;
      if (L && !t) t = TR.list.filter(x => /^M[ON]:/.test(x.who) && x.who.split(":")[1] === L.ref.kind && x.place === rdPlace()).pop();
      if (t && (L || /^M[ON]:/.test(t.who))){
        let who = t.who;
        if (L){ const th = resolve(L.ref, null); who = th ? "MO:" + th.kind + ":" + th.n : "MN:" + L.ref.kind; }
        return { steps: [{ cmds: [{ monTr: t.id, monWho: who, run: !/^yur/i.test(m[2]) }], line: no }], errors: [] }; }
      if (L) return { steps: [], errors: [no + "-qator: " + KINDS[L.ref.kind].uz + " uchun traektoriya chizilmagan («Traektoriya» bo'limida chizing)"], hard: true };
    }
    return base(l, no, ctx); }; }
{ const base = launchStep; launchStep = function(step){
    const tr = step.cmds.filter(c => c.monTr), r = base(tr.length ? Object.assign({}, step, { cmds: step.cmds.filter(c => !c.monTr) }) : step);
    for (const c of tr){ const t = TR.list.find(x => x.id === c.monTr); if (!t) continue; const w = t.who; t.who = c.monWho; trMonWalk(t, c.run); t.who = w; }
    return r; }; }
if (typeof trWhoRefresh === "function") trWhoRefresh(); if (typeof trList === "function") trList();
{ const m = $("trMsg"); if (m) m.textContent += " 👹 Monsterlar ham ro'yxatda: «bloodfang 1 2-traektoriya bo'ylab yursin»."; }
