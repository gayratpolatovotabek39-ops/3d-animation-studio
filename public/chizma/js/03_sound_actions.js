/* ================= sound effects: synthesised with Web Audio (no files), recorded into the video too ================= */
const SND = { ctx: null, on: true, events: null, dest: null, noise: new WeakMap() };
function sndCtx(){ if (!SND.ctx){ try { SND.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e){ SND.ctx = null; } } return SND.ctx; }
function noiseBuf(ctx){ let b = SND.noise.get(ctx); if (b) return b; b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; SND.noise.set(ctx, b); return b; }
function synth(ctx, out, t, name, vol){
  const env = (node, a, peak, dec) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + a); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * vol), t + a + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); node.connect(g); g.connect(out); return g; };
  const tone = (type, f0, f1, a, peak, dec) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t + a); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + dec); env(o, a, peak, dec); o.start(t + a); o.stop(t + a + dec + 0.05); };
  const hiss = (ftype, f, q, a, peak, dec, f1) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx); const fl = ctx.createBiquadFilter(); fl.type = ftype; fl.frequency.setValueAtTime(f, t + a); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + a + dec); fl.Q.value = q; s.connect(fl); env(fl, a, peak, dec); s.start(t + a, Math.random()); s.stop(t + a + dec + 0.05); };
  switch (name){
    case "punch": tone("sine", 150, 50, 0, 0.9, 0.16); hiss("lowpass", 2200, 0.7, 0, 0.55, 0.09); break;
    case "kick": tone("sine", 110, 38, 0, 1.0, 0.22); hiss("bandpass", 900, 0.8, 0, 0.6, 0.13); break;
    case "bonk": tone("triangle", 420, 180, 0, 0.5, 0.12); hiss("highpass", 1500, 0.7, 0, 0.2, 0.05); break;
    case "block": tone("square", 700, 500, 0, 0.18, 0.06); hiss("highpass", 3000, 0.7, 0, 0.35, 0.07); break;
    case "whoosh": hiss("bandpass", 350, 1.2, 0, 0.5, 0.38, 2400); break;
    case "thud": tone("sine", 85, 32, 0, 1.0, 0.35); hiss("lowpass", 450, 0.7, 0, 0.7, 0.3); break;
    case "metal": [310, 467, 689, 911].forEach((f, i) => tone(i % 2 ? "square" : "triangle", f, f * 0.93, 0, 0.16, 0.7 + i * 0.1)); hiss("highpass", 2500, 0.5, 0, 0.5, 0.25); tone("sine", 70, 35, 0, 0.9, 0.4); break;
    case "superhit": tone("sine", 140, 40, 0, 1.0, 0.25); tone("sine", 65, 28, 0.02, 1.0, 0.8); hiss("lowpass", 3000, 0.7, 0, 0.8, 0.3); hiss("bandpass", 300, 1, 0.03, 0.5, 0.5, 2500); break;
    case "crash": tone("sine", 70, 30, 0, 1.0, 0.8); hiss("lowpass", 3500, 0.6, 0, 0.9, 1.1); for (let i = 0; i < 9; i++) hiss("bandpass", 1500 + Math.random() * 3000, 3, 0.05 + Math.random() * 0.9, 0.35, 0.08); break;
    case "collapse": tone("sine", 60, 25, 0, 1.0, 1.4); hiss("lowpass", 3500, 0.6, 0, 1.0, 1.0); hiss("lowpass", 260, 0.8, 0.1, 1.0, 3.2); for (let i = 0; i < 22; i++) hiss("bandpass", 900 + Math.random() * 3500, 3, 0.1 + Math.random() * 2.4, 0.4, 0.09); for (let i = 0; i < 5; i++) tone("sine", 90, 35, 0.3 + Math.random() * 2, 0.6, 0.3); break;
    case "roar": hiss("bandpass", 260, 2, 0, 0.8, 1.4, 160); tone("sawtooth", 95, 70, 0, 0.3, 1.3); tone("sawtooth", 142, 100, 0.05, 0.18, 1.2); break;
    case "step": hiss("lowpass", 600, 0.7, 0, 0.2, 0.06); break;
  }
}
function sndOut(){ const c = sndCtx(); if (!c) return null; if (!SND.bus){ SND.bus = c.createGain(); SND.bus.gain.value = 0.8; SND.bus.connect(c.destination); } return c; }
function sfx(name, vol){
  vol = vol == null ? 1 : vol; if (!SND.on) return;
  if (SND.events){ SND.events.push([now, name, vol]); return; }
  const c = sndOut(); if (!c) return; if (c.state === "suspended") c.resume().catch(() => {});
  synth(c, SND.bus, c.currentTime + 0.01, name, vol);
}
const FX_SND = { "POW!": "punch", "BAM!": "punch", "WHAM!": "punch", "KRAK!": "kick", "BONK!": "bonk", "BUM!": "thud", "GURS!": "thud", "TARAQ!": "thud", "CRASH!": "crash", "SHATAK!": "crash", "BLOK!": "block", "WHOOSH!": "whoosh" };
async function renderAudio(events, t0, dur){
  const sr = 48000, n = Math.ceil(sr * (dur + 0.5)), oc = new OfflineAudioContext(2, n, sr), bus = oc.createGain(); bus.gain.value = 0.8; bus.connect(oc.destination);
  for (const [t, name, vol] of events){ const tt = t - t0; if (tt >= 0 && tt < dur + 0.2) synth(oc, bus, tt, name, vol); }
  return oc.startRendering();
}
async function encodeAudio(buf, muxer){
  // one encode, the same chunks go into every video (muxer may be a list)
  const list = Array.isArray(muxer) ? muxer : [muxer];
  const enc = new AudioEncoder({ output: (ch, meta) => list.forEach(m => m.addAudioChunk(ch, meta)), error: e => console.warn("audio", e) });
  enc.configure(list.some(m => !window.MBMux || !(m instanceof MBMux)) ? { codec: "opus", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 } : AUDIO_CFG());
  const L = buf.getChannelData(0), R = buf.getChannelData(1), step = 4800;
  for (let i = 0; i < buf.length; i += step){ const k = Math.min(step, buf.length - i), d = new Float32Array(k * 2); d.set(L.subarray(i, i + k), 0); d.set(R.subarray(i, i + k), k);
    const ad = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: k, numberOfChannels: 2, timestamp: Math.round(i / 48000 * 1e6), data: d }); enc.encode(ad); ad.close(); }
  await enc.flush(); enc.close();
}
let AUDIO_OK = null, AUDIO_CODEC = "opus";
// AAC — hamma pleyer va montaj dasturlari (CapCut, Premiere, telefonlar) o'qiydi; brauzer qila olmasa — Opus
const AUDIO_CFG = () => AUDIO_CODEC === "aac" ? { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 } : { codec: "opus", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 };
async function audioOk(){ if (AUDIO_OK != null) return AUDIO_OK; try { AUDIO_OK = !!(window.AudioEncoder && window.OfflineAudioContext && (await AudioEncoder.isConfigSupported({ codec: "opus", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })).supported); } catch (e){ AUDIO_OK = false; }
  try { if (window.MBMux && window.AudioEncoder && window.OfflineAudioContext && (await AudioEncoder.isConfigSupported({ codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 })).supported){ AUDIO_CODEC = "aac"; AUDIO_OK = true; } } catch (e){} return AUDIO_OK; }

function updateFx(dt){
  for (let i = fxList.length - 1; i >= 0; i--){ const f = fxList[i]; f.t += dt;
    const s = f.t < 0.12 ? f.t / 0.12 : 1; f.sp.scale.set(1.3 * s, 0.65 * s, 1); f.sp.position.y += dt * 0.4;
    f.sp.material.opacity = f.t > 0.55 ? Math.max(0, 1 - (f.t - 0.55) / 0.3) : 1;
    if (f.t > 0.9){ scene.remove(f.sp); f.sp.material.map.dispose(); f.sp.material.dispose(); fxList.splice(i, 1); } }
}

/* ================= actions ================= */
function evalKeys(keys, f){
  if (f <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++){ const [a, pa] = keys[i], [b, pb] = keys[i + 1];
    if (f <= b){ let u = (f - a) / (b - a); u = u * u * (3 - 2 * u); return mix(pa, pb, u); } }
  return keys[keys.length - 1][1];
}
function keyAct(keys, dur, o = {}){
  return { t: 0, dur, done: false, snap: o.snap, ownArms: o.ownArms,
    start(c){ o.start && o.start(c, this); },
    update(c, dt){ this.t += dt; const f = Math.min(1, this.t / this.dur); o.tick && o.tick(c, this, f, dt);
      const p = evalKeys(keys, f); if (this.t >= this.dur){ this.done = true; o.end && o.end(c, this); } return p; } };
}
const alive = t => t && !(t.isThing && t.state === "broken");
function strike(c, target, kind, reach){
  c.lastFight = now;
  if (target && target.isThing){
    if (target.state === "broken") return;
    const d = Math.hypot(target.pos.x - c.pos.x, target.pos.z - c.pos.z);
    if (d <= target.r + reach){ const dir = c.forward(); if (kind === "smash" && target.fragile) breakThing(target, dir, 8); else bump(target, dir, kind === "kick" ? 7 : 4.5, c);
      if (target.state !== "broken" && !(target.k.tree && target.state === "toppled")) fx(target.pos, target.h + 0.2, kind === "kick" ? "KRAK!" : "BONK!"); }
    return;
  }
  let victim = target;
  if (!victim || c.dist(victim) > reach){
    victim = null; const f = c.forward();
    for (const o of cast){ if (o === c || o.carriedBy || o.flying) continue; const d = c.dist(o); if (d > reach) continue;
      const v = o.pos.clone().sub(c.pos).setY(0).normalize(); if (v.dot(f) > 0.5){ victim = o; break; } }
  }
  if (victim && kind === "launch"){ launchChar(victim, c); return; }
  if (victim){ const landed = victim.react(c, kind); if (landed !== false){ fdEvent(kind === "punch" ? "jab" : "hit", c, victim); fx(victim.pos, victim.height, kind === "kick" ? "KRAK!" : ["POW!","BAM!","WHAM!"][Math.floor(Math.random()*3)]); shake = kind === "kick" ? 0.3 : 0.18; } }
}
function launchChar(v, by){
  if (v.carriedBy || v.inCar || v.flying) return;
  if (v.holding) dropHeld(v, V3());
  const dir = v.pos.clone().sub(by.pos).setY(0); if (dir.lengthSq() < 1e-4) dir.copy(by.forward()); dir.normalize();
  v.action = null; v.queue = []; v.lying = false; v.sitting = null; v.lastFight = now; by.lastFight = now;
  v.flying = { v: dir.multiplyScalar(15).add(V3(0, 5, 0)), by, yaw: Math.atan2(-dir.x, -dir.z), t: 0, launched: true };
  fdEvent("fly", by, v); sfx("superhit"); fx(v.pos, v.height, "BOOM!", 0xff7a00); shake = Math.max(shake, 0.45);
}
function actPunch(target, kind){
  let hit = false;
  return keyAct([[0, S.GUARD], [0.28, S.PWIND], [0.45, S.PHIT], [0.62, S.PHIT], [1, S.GUARD]], 0.7, { snap: true, ownArms: true,
    start(c){ c.faceTo(target); c.lastFight = now; fdEvent("wind", c, target); }, tick(c, a, f){ if (!hit && f >= 0.45){ hit = true; strike(c, target, kind || "punch", 1.35); } } });
}
function actKick(target){
  let hit = false;
  return keyAct([[0, S.GUARD], [0.3, S.KWIND], [0.48, S.KHIT], [0.68, S.KHIT], [1, S.GUARD]], 0.85, { snap: true,
    start(c){ c.faceTo(target); c.lastFight = now; fdEvent("wind", c, target); }, tick(c, a, f){ if (!hit && f >= 0.48){ hit = true; strike(c, target, "kick", 1.55); } } });
}
function actKickToward(th, dest){
  let hit = false;
  return keyAct([[0, S.IDLE], [0.3, S.KWIND], [0.48, S.KHIT], [0.68, S.KHIT], [1, S.IDLE]], 0.85, { snap: true,
    start(c){ c.faceTo(dest || th); },
    tick(c, a, f){ if (!hit && f >= 0.48){ hit = true; if (!alive(th)) return; const d = Math.hypot(th.pos.x - c.pos.x, th.pos.z - c.pos.z);
      if (d > th.r + 1.3) return;
      const goal = dest ? dest.pos.clone() : c.pos.clone().addScaledVector(c.forward(), 8);
      fx(th.pos, th.h + 0.2, "PAQ!");
      if (th.heavy){ bump(th, goal.clone().sub(th.pos), 4, c); return; }
      th.thrower = c; th.thrownAt = now; launch(th, ballistic(th.pos.clone().add(V3(0, 0.3, 0)), goal.add(V3(0, dest && dest.isChar ? 1.0 : 0.3, 0)), 13)); } } });
}
function actHit(){ return keyAct([[0, S.HIT], [0.6, S.HIT], [1, S.GUARD]], 0.55, { snap: true }); }
function actFall(fromHit){
  return keyAct([[0, S.HIT], [0.35, S.FALL1], [1, S.LIE]], fromHit ? 0.8 : 1.0, { snap: true,
    start(c){ c.lastFight = now; c.sitting = null; fdEvent("fall", null, c); }, end(c){ c.lying = true; shake = Math.max(shake, 0.12); } });
}

/* Uzoq jang (duel): "J M9 bilan 30 soniya jang qilsin" — ikkala tomon navbat bilan hujum qiladi, to'sadi, chetlanadi,
   yiqilsa turib davom etadi; oxirida X g'olib (yoki "durang" bo'lsa — ikkalasi to'xtaydi). */
function actGuard(sec){ return keyAct([[0, S.GUARD], [0.5, S.GUARD], [1, S.GUARD]], sec, { snap: false }); }
function actDuel(T, dur, draw, nonstop){
  const R = Math.random, gw = nonstop ? 0.45 : 1;
  const ctl = { done: false, t: 0, sub: null, subKind: "", combo: [], turn: "c", T, end: 0, finale: 0, tag: "duel",
    get snap(){ return this.sub ? this.sub.snap : false; }, get ownArms(){ return this.sub ? this.sub.ownArms : false; },
    setSub(c, a, kind){ this.sub = a; this.subKind = kind || ""; if (a && a.start && kind !== "hurt") a.start(c); },
    start(c){ c.duelCtl = this; this.end = now + dur; c.duelFall = T.duelFall = nonstop ? 0.12 : 0.25; c.duelUntil = this.end; T.duelUntil = this.end; T.queue = []; c.lastFight = T.lastFight = now; c.faceTo(T); },
    tDo(a){ if (T.lying && !/getup/.test(a.kind || "")) return; T.action = a; a.start && a.start(T); },
    tFree(){ return !T.action || T.action.done; },
    update(c, dt, t){
      this.t += dt; c.lastFight = now;
      if (!alive(T) || !T.onStage){ return this.finish(c, t); }
      // yiqilganlar turadi
      if (T.lying && this.tFree() && !this.finale){ T.lieT = T.lieT || now; if (now - T.lieT > (nonstop ? 0.45 : 0.9)){ T.lieT = 0; const g = actGetup(); g.kind = "getup"; T.action = g; g.start(T); } }
      if (c.lying && (!this.sub || this.sub.done)){ c.lieT = c.lieT || now; if (now - c.lieT > (nonstop ? 0.45 : 0.9)){ c.lieT = 0; this.setSub(c, actGetup(), "getup"); } else { return S.LIE; } }
      // vaqt tugadi — final
      if (now >= this.end && !this.finale){
        this.finale = 1; c.duelUntil = 0; T.duelUntil = 0; this.combo = [];
        if (draw){ this.setSub(c, actGuard(0.8), "guard"); if (this.tFree() && !T.lying) this.tDo(actGuard(0.8)); }
        else { if (T.lying && this.tFree()){ const g = actGetup(); T.action = g; g.start(T); } this.combo = ["punch", "kick"]; this.sub = null; }
      }
      if (this.sub && !this.sub.done){ const p = this.sub.update(c, dt, t); if (this.subKind === "guard" || this.subKind === "getup") c.faceTo(T); return p; }
      // keyingi qadam
      if (this.finale){
        if (this.combo.length && c.dist(T) > 1.2){ this.setSub(c, actMove("walk", { target: T, stop: 0.95 }), "move"); return this.sub.update(c, dt, t); }
        if (this.combo.length){ const k = this.combo.shift(); if (!T.lying && T.action && /block|dodge/.test(T.action.kind || "")) T.action = null; T.blocking = false; T.dodging = false; if (T.lying && k === "punch") { this.combo = []; } else { this.setSub(c, k === "kick" ? actKick(T) : actPunch(T, "punch"), "atk"); return this.sub.update(c, dt, t); } }
        if (this.finale === 1){ this.finale = 2; if (!draw){ this.setSub(c, actVictory(), "vic"); return this.sub.update(c, dt, t); } }
        return this.finish(c, t);
      }
      const d = c.dist(T);
      if (d > 1.55){ this.setSub(c, actMove(d > 4 ? "run" : "walk", { target: T, stop: 1.05 }), "move"); return this.sub.update(c, dt, t); }
      if (d < 0.7){ this.setSub(c, actMove("walk", { dist: 0.45, back: true }), "move"); return this.sub.update(c, dt, t); }
      if (T.lying || (T.action && !T.action.done && /getup/.test(T.action.kind || ""))){ this.setSub(c, actGuard(0.6), "guard"); return this.sub.update(c, dt, t); }
      if (this.combo.length){
        const k = this.combo.shift();
        if (k === "dodge"){ this.setSub(c, actDodge(), "def"); }
        else { this.setSub(c, k === "kick" ? actKick(T) : actPunch(T, "punch"), "atk");
          if (this.tFree() && !T.lying){ const r = R(); if (r < 0.3) this.tDo(Object.assign(actBlock(0.75), { kind: "block" })); else if (r < 0.48) this.tDo(Object.assign(actDodge(), { kind: "dodge" })); } }
        return this.sub.update(c, dt, t);
      }
      // navbat almashadi
      if (this.turn === "c"){
        const combos = [["punch", "punch"], ["punch", "kick"], ["punch", "punch", "kick"], ["kick"], ["dodge", "punch"], ["punch"]];
        this.combo = combos[Math.floor(R() * combos.length)].slice();
        this.turn = R() < 0.6 ? "T" : "c";
        this.setSub(c, actGuard((0.25 + R() * 0.35) * gw), "guard"); return this.sub.update(c, dt, t);
      } else {
        // T hujum qiladi, c himoyalanadi
        if (this.tFree() && !T.lying){ T.faceTo(c); const r = R(); this.tDo(r < 0.6 ? actPunch(c, "punch") : actKick(c));
          const q = R(); this.setSub(c, q < 0.35 ? actBlock(0.8) : q < 0.55 ? actDodge() : actGuard(nonstop ? 0.55 : 0.9), q < 0.55 ? "def" : "guard");
          if (R() < 0.45){ this.tAgain = true; } else this.turn = "c"; }
        else this.setSub(c, actGuard(nonstop ? 0.2 : 0.35), "guard");
        if (this.tAgain){ this.tAgain = false; this.turn = "T"; }
        return this.sub.update(c, dt, t);
      }
    },
    finish(c, t){ this.done = true; c.duelCtl = null; c.duelUntil = 0; if (T) T.duelUntil = 0; return c.idlePose(t); }
  };
  return ctl;
}
function actGetup(){ return keyAct([[0, S.LIE], [0.45, S.KNEEL], [1, S.GUARD]], 1.3, { start(c){ c.lying = false; } }); }
function actStand(){ return keyAct([[0, S.SIT], [1, S.IDLE]], 0.6, { start(c){ c.sitting = null; } }); }
function actJump(dist){
  let start = null;
  return keyAct([[0, S.IDLE], [0.22, S.CROUCH], [0.34, S.AIR], [0.72, S.AIR], [0.84, S.CROUCH], [1, S.IDLE]], 1.15, {
    start(c){ start = c.pos.clone(); },
    tick(c, a, f){ const u = (f - 0.3) / 0.48; c.jumpY = u > 0 && u < 1 ? Math.sin(Math.PI * u) * 0.9 : 0;
      if (dist && u > 0 && u < 1){ const p = start.clone().addScaledVector(c.forward(), dist * u); c.pos.x = p.x; c.pos.z = p.z; } },
    end(c){ c.jumpY = 0; } });
}
function actVictory(){ return keyAct([[0, S.IDLE], [0.15, S.VIC], [0.85, S.VIC], [1, S.IDLE]], 2.2, { ownArms: true,
  tick(c, a, f){ c.jumpY = f > 0.15 && f < 0.85 ? Math.abs(Math.sin((f - 0.15) / 0.7 * Math.PI * 3)) * 0.25 : 0; }, end(c){ c.jumpY = 0; } }); }
function actWave(){ const k = [[0, S.IDLE]]; for (let i = 1; i <= 6; i++) k.push([i / 7, i % 2 ? S.WAVEA : S.WAVEB]); k.push([1, S.IDLE]); return keyAct(k, 2.2, { ownArms: true }); }
function actDodge(){
  let side = null;
  return keyAct([[0, S.GUARD], [0.3, S.DODGE], [0.75, S.DODGE], [1, S.GUARD]], 0.8, { snap: true,
    start(c){ c.dodging = true; const f = c.forward(); side = V3(f.z, 0, -f.x); }, tick(c, a, f, dt){ if (f < 0.6) c.pos.addScaledVector(side, dt * 1.6); }, end(c){ c.dodging = false; } });
}
function actBlock(dur){ return keyAct([[0, S.GUARD], [0.15, S.BLOCK], [0.85, S.BLOCK], [1, S.GUARD]], dur || 1.6, { ownArms: true, start(c){ c.blocking = true; c.lastFight = now; }, end(c){ c.blocking = false; } }); }
function actTurn(target, dir){
  return { done: false, t: 0, start(c){ if (target) c.faceTo(target); else if (dir) c.yawTarget = c.root.rotation.y + dir; },
    update(c, dt, t){ this.t += dt; if (this.t > 0.45) this.done = true; return c.idlePose(t); } };
}
function actWait(sec){ return { done: false, t: 0, update(c, dt, t){ this.t += dt; if (this.t >= sec) this.done = true; return c.idlePose(t); } }; }
function cyclePose(mode, ph, back){
  const run = mode === "run", A = run ? 46 : 24, K = run ? 95 : 38, s = back ? -1 : 1;
  const leg = p => { const h = -A * Math.sin(p) * s; const kn = 8 + K * Math.max(0, Math.sin(p + Math.PI * 0.55 * s)); return [h, kn, run ? -10 + 18 * Math.sin(p) : -4]; };
  const R = leg(ph), L = leg(ph + Math.PI);
  return P({ spine:[run ? 16 : 5, 0, 0], chest:[0, (run ? 9 : 5) * Math.sin(ph), 0], head:[run ? -14 : -5, 0, 0],
    shR:[A * 0.85 * Math.sin(ph) * s, 0, -8], elR:[run ? -95 : -22, 0, 0], shL:[-A * 0.85 * Math.sin(ph) * s, 0, 8], elL:[run ? -95 : -22, 0, 0],
    hipR:[R[0], 0, -3], knR:[R[1], 0, 0], anR:[R[2], 0, 0], hipL:[L[0], 0, 3], knL:[L[1], 0, 0], anL:[L[2], 0, 0], y: -(run ? 0.05 : 0.02) * Math.abs(Math.cos(ph)) });
}
function actMove(mode, o){
  const freq = mode === "run" ? 11.5 : 6.8;
  return { done: false, ph: 0, moved: 0,
    start(c){ if (c.sitting) c.sitting = null; if (o.target) c.faceTo(o.target); else if (o.turn) c.yawTarget = c.root.rotation.y + o.turn; },
    update(c, dt){
      if (c.inCar){ this.done = true; return null; }
      const speed = (mode === "run" ? 4.2 : 1.45) * (c.holding && c.holding.heavy ? 0.6 : 1);
      let remain;
      if (o.target){ if (!alive(o.target)){ this.done = true; return S.IDLE; } c.yawTarget = c.yawTo(o.target.pos); remain = c.dist(o.target) - (o.stop != null ? o.stop : (o.target.r || 0.35) + 0.65); }
      else remain = (o.dist || 3) - this.moved;
      if (remain <= 0.01){ this.done = true; return mode === "run" && !c.holding ? S.GUARD : S.IDLE; }
      const step = Math.min(speed * dt, remain);
      c.pos.addScaledVector(c.forward(), o.back ? -step : step); this.moved += step;
      this.ph += dt * freq; if (mode === "run") c.lastFight = now;
      return cyclePose(mode, this.ph, o.back);
    } };
}
/* --- car: get in, get out, drive --- */
function seatWorld(car, i, y){ const sl = car.k.seats[i]; return car.mesh.localToWorld(V3(sl[0], y || 0, sl[1])); }
function doorWorld(car, i){ const sl = car.k.seats[i]; return car.mesh.localToWorld(V3(Math.sign(sl[0]) * 1.1, 0, sl[1] + 0.05)); }
function freeSeat(car, c){ for (let i = 0; i < car.k.seats.length; i++) if (!car.riders[i] || car.riders[i] === c) return i; return -1; }
function setDoor(car, i, a){ const d = car.mesh.userData.doors; if (!d || car.k.seats[i][1] < -0.3) return; const side = car.k.seats[i][0] < 0 ? 0 : 1; d[side].rotation.y = (side ? 1 : -1) * a * 1.15; }
function ejectFromCar(c){ const ic = c.inCar; if (!ic) return; if (ic.car.riders[ic.seat] === c) ic.car.riders[ic.seat] = null; c.inCar = null; }
function actEnter(car){
  let seat = -1, from = null;
  return { done: false, t: 0, isCarMove: true,
    start(c){ if (c.inCar || car.state !== "rest"){ this.done = true; return; } seat = freeSeat(car, c); if (seat < 0){ fx(c.pos, c.height, "JOY YO'Q!", 0x2f63c9); this.done = true; return; }
      car.riders[seat] = c; from = c.pos.clone(); c.sitting = null; c.yawTarget = null; },
    update(c, dt){ if (this.done) return null; this.t += dt; const u = Math.min(1, this.t / 1.2);
      setDoor(car, seat, u < 0.25 ? u / 0.25 : u > 0.75 ? 1 - (u - 0.75) / 0.25 : 1);
      const sw = seatWorld(car, seat), k = Math.min(1, Math.max(0, (u - 0.2) / 0.5)), kk = k * k * (3 - 2 * k);
      c.pos.lerpVectors(from, sw, kk); c.pos.y = car.pos.y * kk + Math.sin(kk * Math.PI) * 0.18;
      const cy = car.mesh.rotation.y; let dy = cy - c.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.root.rotation.y += dy * Math.min(1, dt * 8);
      if (u >= 1){ this.done = true; c.inCar = { car, seat }; }
      return mix(S.CROUCH, over(S.SIT, { y: c.hipsY(car.k.seatTop + 0.04) }), kk); } };
}
function actExit(){
  let car = null, seat = 0, to = null, y0 = 0;
  return { done: false, t: 0, isCarMove: true,
    start(c){ if (!c.inCar){ this.done = true; return; } ({ car, seat } = c.inCar); to = doorWorld(car, seat); y0 = car.mesh.rotation.y; },
    update(c, dt){ if (this.done) return null; this.t += dt; const u = Math.min(1, this.t / 1.1);
      setDoor(car, seat, u < 0.25 ? u / 0.25 : u > 0.75 ? 1 - (u - 0.75) / 0.25 : 1);
      const sw = seatWorld(car, seat), k = Math.min(1, Math.max(0, (u - 0.2) / 0.5)), kk = k * k * (3 - 2 * k);
      c.pos.lerpVectors(sw, to, kk); c.pos.y = car.pos.y * (1 - kk) + Math.sin(kk * Math.PI) * 0.18;
      c.root.rotation.y = y0 + (car.k.seats[seat][0] < 0 ? -1 : 1) * Math.PI / 2 * kk;
      if (u >= 1){ this.done = true; ejectFromCar(c); c.pos.y = 0; }
      return mix(over(S.SIT, { y: c.hipsY(car.k.seatTop + 0.04) }), S.IDLE, kk); } };
}
function actDrive(car, target, dist, back){
  let v = 0, moved = 0;
  return { done: false, t: 0,
    start(c){ if (!c.inCar || c.inCar.car !== car || car.state !== "rest") this.done = true; },
    update(c, dt){ if (this.done) return null; this.t += dt;
      if (!c.inCar || car.state !== "rest"){ this.done = true; return null; }
      const f = V3(Math.sin(car.mesh.rotation.y), 0, Math.cos(car.mesh.rotation.y));
      let remain;
      if (target && alive(target)){ const dx = target.pos.x - car.pos.x, dz = target.pos.z - car.pos.z, want = Math.atan2(dx, dz);
        let dy = want - car.mesh.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); car.mesh.rotation.y += Math.max(-1, Math.min(1, dy * 3)) * dt * 1.8 * Math.min(1, v / 2 + 0.3);
        remain = Math.hypot(dx, dz) - (car.r + (target.r || 0.35) + (target.isChar ? -0.2 : 0.35)); }
      else remain = (dist || 8) - moved;
      const vmax = target && target.isChar ? 7 : 5.5; v = Math.min(vmax, v + dt * 4.5, Math.max(1.2, remain * 2.2));
      if (remain <= 0.02 || this.t > 25){ this.done = true; return null; }
      const step = Math.min(v * dt, remain); car.pos.addScaledVector(f, back ? -step : step); moved += step; car.kin = now + 0.25;
      car.pos.x = Math.max(-LIM, Math.min(LIM, car.pos.x)); car.pos.z = Math.max(-LIM, Math.min(LIM, car.pos.z));
      (car.mesh.userData.wheels || []).forEach(w => w.rotation.x += (back ? -step : step) / 0.24);
      const front = car.pos.clone().addScaledVector(f, back ? -1.0 : 1.0);
      for (const o of cast){ if (car.riders.includes(o) || o.flying || o.carriedBy) continue;
        if (Math.hypot(o.pos.x - front.x, o.pos.z - front.z) < 0.75 && v > 1.5){ o.react(c, "heavy", f.clone().multiplyScalar(back ? -1 : 1)); fx(o.pos, o.height, "BUM!"); shake = Math.max(shake, 0.3); } }
      for (const th of things){ if (th === car || th.state === "broken" || th.state === "held") continue;
        if (Math.hypot(th.pos.x - front.x, th.pos.z - front.z) < th.r + 0.45 && v > 1.5) bump(th, f.clone(), v * 1.2, car); }
      return null; } };
}
function actDance(sec){
  return { done: false, t: 0, ownArms: true, update(c, dt){ this.t += dt; if (this.t >= sec) this.done = true; const p = this.t * 6.5, s = Math.sin(p), q = Math.sin(p * 0.5);
    c.jumpY = this.done ? 0 : Math.abs(Math.sin(p)) * 0.06;
    return P({ spine:[2, 0, 10 * s], chest:[0, 18 * q, -6 * s], head:[-4, 0, -12 * s],
      shL:[-30 + 40 * q, 0, 60 + 60 * Math.max(0, s)], elL:[-60, 0, 0], shR:[-30 - 40 * q, 0, -60 - 60 * Math.max(0, -s)], elR:[-60, 0, 0],
      hipL:[-10 - 10 * s, 0, 6], knL:[20 + 20 * Math.max(0, s), 0, 0], hipR:[-10 + 10 * s, 0, -6], knR:[20 + 20 * Math.max(0, -s), 0, 0], y: -0.04 }); } };
}
/* --- object interactions --- */
function ballistic(from, to, speed){
  const d = to.clone().sub(from); const flat = Math.hypot(d.x, d.z);
  const t = Math.max(0.35, flat / speed);
  return V3(d.x / t, (d.y + 0.5 * G * t * t) / t, d.z / t);
}
function actPick(obj){
  let got = false;
  return keyAct([[0, S.IDLE], [0.4, S.REACH], [0.55, S.REACH], [1, over(S.IDLE, { shL: S.CARRY.shL, elL: S.CARRY.elL, shR: S.CARRY.shR, elR: S.CARRY.elR })]], obj.heavy || obj.isChar ? 1.3 : 0.9, { ownArms: true,
    start(c, a){ c.faceTo(obj); if (c.holding) dropHeld(c, V3()); },
    tick(c, a, f){ if (!got && f >= 0.5){ got = true;
      const d = Math.hypot(obj.pos.x - c.pos.x, obj.pos.z - c.pos.z);
      if (!alive(obj) || d > (obj.r || 0.35) + 1.4){ a.done = true; return; }
      if (obj.isChar){ if (obj.carriedBy || obj.flying) return; if (obj.inCar) ejectFromCar(obj); obj.queue = []; obj.action = null; obj.sitting = null; obj.lying = false; obj.carriedBy = c; c.holding = obj; obj.knock.set(0, 0, 0); if (obj.holding) dropHeld(obj, V3()); }
      else { if (obj.holder && obj.holder !== c) obj.holder.holding = null; obj.state = "held"; obj.holder = c; c.holding = obj; obj.vel.set(0, 0, 0); obj.spin.set(0, 0, 0); }
      if (obj.heavy) fx(c.pos, c.height + 0.8, "HUP!", 0x2f63c9); } } });
}
function release(c, vel){
  const h = c.holding; if (!h) return; c.holding = null;
  if (h.isChar){ h.carriedBy = null; h.flying = { v: vel.clone(), by: c, yaw: c.root.rotation.y + Math.PI / 2, t: 0 }; }
  else { h.holder = null; h.thrower = c; h.thrownAt = now; launch(h, vel); }
}
function dropHeld(c, vel){ release(c, vel || V3()); }
function actThrow(dest){
  let thrown = false;
  return keyAct([[0, over(S.IDLE, { shL: S.CARRY.shL, elL: S.CARRY.elL, shR: S.CARRY.shR, elR: S.CARRY.elR })], [0.38, S.TWIND], [0.55, S.TREL], [0.75, S.TREL], [1, S.GUARD]], 0.85, { snap: true, ownArms: true,
    start(c){ if (dest) c.faceTo(dest); c.lastFight = now; },
    tick(c, a, f){ if (!thrown && f >= 0.52){ thrown = true; const h = c.holding; if (!h) return;
      const from = h.isChar ? c.handsPoint() : h.pos.clone();
      let goal;
      if (dest && alive(dest)) goal = dest.pos.clone().add(V3(0, dest.isChar ? 0.9 : Math.min(dest.h * 0.5, 1.2), 0));
      else goal = c.pos.clone().addScaledVector(c.forward(), h.heavy || h.isChar ? 6 : 8);
      const v = ballistic(from, goal, h.heavy || h.isChar ? 9 : 12);
      release(c, v); fx(c.pos, c.height + 0.5, "HAYT!", 0x2f63c9); } } });
}
function actDrop(){
  return keyAct([[0, over(S.IDLE, { shL: S.CARRY.shL, elL: S.CARRY.elL, shR: S.CARRY.shR, elR: S.CARRY.elR })], [0.6, S.REACH], [1, S.IDLE]], 0.8, { ownArms: true,
    tick(c, a, f){ if (f >= 0.6 && c.holding) release(c, c.forward().multiplyScalar(0.8).add(V3(0, 0.5, 0))); } });
}
function actPush(th, o){
  return { done: false, ph: 0, moved: 0, ownArms: true,
    start(c){ c.faceTo(o.dest || th); },
    update(c, dt){
      if (!alive(th) || th.state === "held"){ this.done = true; return S.IDLE; }
      const speed = th.heavy ? 1.0 : 1.4, goalDist = o.dest ? Math.max(0, c.dist(o.dest) - (o.dest.r || 0.35) - th.r * 2 - 0.6) : (o.dist || 3) - this.moved;
      if (o.dest) c.yawTarget = c.yawTo(o.dest.pos);
      if (goalDist <= 0.01){ this.done = true; if (o.dest && o.dest.isChar){ o.dest.react(c, th.heavy ? "heavy" : "punch", c.forward()); fx(o.dest.pos, o.dest.height, "BUM!"); } return S.IDLE; }
      const step = Math.min(speed * dt, goalDist); c.pos.addScaledVector(c.forward(), step); this.moved += step;
      const p = c.pos.clone().addScaledVector(c.forward(), th.r + 0.42); th.mesh.position.x = p.x; th.mesh.position.z = p.z; th.kin = now + 0.2;
      this.ph += dt * 6;
      return over(cyclePose("walk", this.ph), { spine: S.PUSH.spine, head: S.PUSH.head, shL: S.PUSH.shL, elL: S.PUSH.elL, shR: S.PUSH.shR, elR: S.PUSH.elR });
    } };
}
function actSit(th){
  return keyAct([[0, S.IDLE], [1, over(S.SIT, {})]], 0.7, {
    start(c){ c.yawTarget = th.mesh.rotation.y; },
    tick(c, a, f){ if (f > 0.2 && !c.sitting){ c.pos.x = th.pos.x; c.pos.z = th.pos.z; c.sitting = th; } },
    end(c){ c.sitting = th; } });
}

