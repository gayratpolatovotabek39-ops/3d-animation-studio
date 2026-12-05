/* ================= 🎵 Sprunki harakatlari: tebranish, raqs, sakrab yurish =================
   Sprunki modellarida skelet yo'q — tana kodda siqilib-cho'ziladi (squash & stretch), chayqaladi, sakraydi:
   • Tinch turganda — yengil chayqalish va «nafas olish» (o'chirib qo'ysa bo'ladi).
   • Yurganda — sakrab-sakrab, u yoqdan bu yoqqa lapanglab yuradi (yerga tushganda siqiladi).
   • Ssenariyda: "oren sprunki 1 raqsga tushsin 4 soniya", "raddy sprunki 2 tebransin", "simon sprunki aylansin",
     "sky from sprunki kuylasin", "fun bot sprunki 4 silkinsin", "hamma sprunkilar raqsga tushsin 6 soniya".
   • Palitradagi 🎵 Sprunki papkasida tugmalar: tanlangan (yoki hamma) sprunki uchun, «🎶 Hammasi ritmda» — doimiy raqs, BPM.
   Hammasi sahna vaqti (now) bilan yuradi — kadrma-kadr va jonli videoda bir xil. */
const SPR = { idle: true, beat: false, bpm: 120, moves: ["dance", "sway", "spin", "sing", "wobble"] };
try { const s = JSON.parse(localStorage.getItem("chizma_sprunki_v1") || "null"); if (s){ SPR.idle = s.idle !== false; SPR.bpm = +s.bpm || 120; } } catch (e){}
const sprSave = () => { try { localStorage.setItem("chizma_sprunki_v1", JSON.stringify({ idle: SPR.idle, bpm: SPR.bpm })); } catch (e){} };
const isSpr = th => !!(th && th.isThing && th.k && th.k.fold3d === "sprunki" && things.includes(th));
const sprAll = () => things.filter(t => isSpr(t) && t.state !== "broken");
const sprPh = th => (th._sprPh != null ? th._sprPh : (th._sprPh = Math.random() * 6.28));
const SPR_NAMES = { dance: "raqs", sway: "tebranish", spin: "aylanish", sing: "kuylash", wobble: "silkinish" };

/* ---- harakat (monster navbatiga qo'shiladi — ssenariy tugashini kutadi) ---- */
function sprAct(kind, secs){
  const dur = secs || (kind === "spin" ? 1.2 : kind === "wobble" ? 1.4 : kind === "sing" ? 3 : 3);
  let t = 0, y0 = 0, note = 0;
  return { kind: "spr_" + kind,
    start(th){ const m = th.mon; y0 = m.yaw; m.spr = { kind, t: 0, dur }; if (kind === "sing") fx(th.pos, th.h + 0.3, "♪ ♫", 0xe0559a); },
    upd(th, m, dt){ t += dt; m.spr.t = t;
      if (kind === "spin"){ const u = Math.min(1, t / dur), e = u * u * (3 - 2 * u); m.yaw = y0 + e * Math.PI * 2; }
      if (kind === "sing"){ note += dt; if (note > 60 / SPR.bpm * 2){ note = 0; fx(th.pos, th.h + 0.25, Math.random() < 0.5 ? "♪" : "♫", [0xe0559a, 0x2f63c9, 0x2aa84a, 0xf29a1f][Math.floor(Math.random() * 4)]); } }
      if (t >= dur){ if (kind === "spin") m.yaw = y0 + Math.PI * 2; m.spr = null; return true; }
      return false; } };
}
{ const base = monCommand; monCommand = function(th, cmd){
    if (!SPR.moves.includes(cmd.verb)) return base(th, cmd);
    const m = monInit(th); if (th.state === "held") return;
    if (m.down) m.q.push(monGetup());
    m.q.push(sprAct(cmd.verb, cmd.secs));
  }; }

/* ---- ssenariy so'zlari ---- */
function sprVerb(low){
  if (/(raqs|o'yna(sin|b)|oyna(sin|b)|tans|dance|qo'shiqqa\s+tebran)/.test(low)) return "dance";
  if (/(kuyla|qo'shiq\s*ayt|qoshiq\s*ayt|ashula|sing\b|xirgoyi)/.test(low)) return "sing";
  if (/(aylansin|aylanib|charx|gir\s*aylan|spin\b)/.test(low)) return "spin";
  if (/(silkin|qaltira|jilpang|wobble|titra)/.test(low)) return "wobble";
  if (/(tebran|chayqal|lapangla|sway\b)/.test(low)) return "sway";
  return null;
}
const sprSecs = low => { const s = low.match(/(\d+(?:[.,]\d+)?)\s*(?:soniya|sekund|s)\b/); return s ? parseFloat(s[1].replace(",", ".")) : null; };
{ const base = monClause; monClause = function(ref, rest, ctx){
    const low = String(rest || "").toLowerCase(), v = sprVerb(low);
    if (v && (KINDS[ref.kind].fold3d === "sprunki" || v === "spin") && !/(qo'sh|qosh|paydo|yarat)/.test(low)) return { mon: ref, verb: v, secs: sprSecs(low) };
    return base(ref, rest, ctx); }; }
// "hamma sprunkilar raqsga tushsin" — sahnadagi barcha sprunki birga
{ const base = parseClause; parseClause = function(raw, ctx){
    const low = normText(raw).toLowerCase(), mm = low.match(/^(?:hamma|barcha|butun)?\s*sprunk(?:i|iy)(?:lar|ylar)?(?:-?(?:ning|ni))?\s+(.*)$/);
    if (mm){ const v = sprVerb(mm[1]); if (v) return { sprAll: true, verb: v, secs: sprSecs(mm[1]) };
      if (/(yur|yugur|sakra)/.test(mm[1])) return { err: "Hamma sprunki birga faqat raqs/tebranish/aylanish/kuylash/silkinish qila oladi. Yurish uchun bittasini nomi bilan yozing: \"oren sprunki 1 A ga yursin\"." }; }
    return base(raw, ctx); };
  parseClause.__base = base.__base; }   // monClause oddiy gapni shu orqali tahlil qiladi
{ const base = launchStep; launchStep = function(step){
    const all = step.cmds.filter(c => c.sprAll); if (!all.length) return base(step);
    const r = base(Object.assign({}, step, { cmds: step.cmds.filter(c => !c.sprAll) }));
    for (const c of all){ const l = sprAll(); if (!l.length) fx(V3(0, 0, 0), 1, "Sahnada sprunki yo'q", 0x999999);
      for (const th of l) monCommand(th, { verb: c.verb, secs: c.secs }); }
    return r; }; }
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
    const add = `🎵 Sprunki'lar (nomi + raqami bilan, monster kabi) qo'shimcha harakatlar qiladi: "oren sprunki 1 raqsga tushsin 4 soniya", "raddy sprunki 2 tebransin", "simon sprunki 1 aylansin", "sky from sprunki 1 kuylasin", "fun bot sprunki 4 1 silkinsin", hammasi birga: "hamma sprunkilar raqsga tushsin 6 soniya". Yurish, yugurish, sakrash ham bo'ladi: "oren sprunki 1 A ga yursin".\n\n`;
    return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }

/* ---- har kadr: tana pozasi (monPose dan keyin, ustiga qo'shiladi) ---- */
function sprPose(th, dt){
  const inst = th._monInst; if (!inst) return;
  if (inst._sprS == null) inst._sprS = inst.scale.x;
  const S = inst._sprS, m = th.mon, sc = th.mesh.scale.y || 1, H = (th.h || 1.4) / sc;   // inst ichidagi metr → mesh birligi
  let y = m ? inst.position.y : 0, rz = m ? inst.rotation.z : 0, rx = m ? inst.rotation.x : 0, ry = 0, sq = 0;
  const ph = sprPh(th), down = m && (m.down || m.fallen > 0.02), air = m && m.air;
  const beatT = now * SPR.bpm / 60;   // hammasi bir xil ritmda
  const spr = m && m.spr;
  if (!down){
    const mv = m ? Math.min(1, m.spd / 1.2) : 0;
    if (spr && spr.kind === "dance"){
      const b = beatT % 1, hop = Math.sin(b * Math.PI);           // har zarbda sakrash
      const fade = Math.min(1, spr.t * 4, (spr.dur - spr.t) * 4);
      y += hop * 0.09 * H * fade; sq += (b < 0.12 ? -0.16 * (1 - b / 0.12) : 0.07 * hop) * fade;
      rz += Math.sin(beatT * Math.PI) * 0.2 * fade; ry += Math.sin(beatT * Math.PI) * 0.35 * fade; rx += -0.06 * hop * fade;
    } else if (spr && spr.kind === "sway"){
      const fade = Math.min(1, spr.t * 2, (spr.dur - spr.t) * 2);
      rz += Math.sin(spr.t * 3.2) * 0.24 * fade; sq += Math.sin(spr.t * 6.4) * 0.03 * fade; ry += Math.sin(spr.t * 1.6) * 0.15 * fade;
    } else if (spr && spr.kind === "sing"){
      const b = (beatT * 2) % 1, fade = Math.min(1, spr.t * 4, (spr.dur - spr.t) * 4);
      sq += (0.1 * Math.sin(b * Math.PI) - 0.03) * fade; rx += -0.12 * Math.sin(b * Math.PI) * fade; rz += Math.sin(beatT * Math.PI) * 0.08 * fade;
    } else if (spr && spr.kind === "wobble"){
      const k = Math.exp(-spr.t * 2.2), w = Math.sin(spr.t * 26);
      sq += w * 0.18 * k; rz += Math.sin(spr.t * 19) * 0.12 * k;
    } else if (spr && spr.kind === "spin"){
      const u = Math.min(1, spr.t / spr.dur); y += Math.sin(u * Math.PI) * 0.12 * H; sq += 0.08 * Math.sin(u * Math.PI);
    } else if (mv > 0.05 && m && !air){
      // sakrab yurish: har qadamda kichik sakrash, yerga tushganda siqiladi, lapanglab chayqaladi
      const g = m.gait * 1.0, s = Math.abs(Math.sin(g));
      y += s * 0.07 * H * mv; sq += (s < 0.2 ? -0.1 * (1 - s / 0.2) : 0.04 * s) * mv; rz += Math.sin(g) * 0.1 * mv;
    } else if (air){
      sq += Math.max(-0.1, Math.min(0.14, (m.vy || 0) * 0.03));
    } else if (SPR.beat){
      const b = beatT % 1, hop = Math.sin(b * Math.PI);
      y += hop * 0.05 * H; sq += b < 0.12 ? -0.12 * (1 - b / 0.12) : 0.05 * hop; rz += Math.sin(beatT * Math.PI) * 0.12; ry += Math.sin(beatT * Math.PI) * 0.2;
    } else if (SPR.idle){
      rz += Math.sin(now * 2.1 + ph) * 0.035; sq += Math.sin(now * 3.0 + ph * 1.3) * 0.018;
    }
  }
  inst.position.y = y; inst.rotation.set(rx, ry, rz);
  // siqilish: bo'yi kamaysa eni kengayadi (hajm saqlanadi), oyoq yerdan uzilmaydi
  const sy = 1 + sq, sx = 1 / Math.sqrt(Math.max(0.5, sy));
  inst.scale.set(S * sx, S * sy, S * sx);
}
{ const base = simStep; simStep = function(dt){ base(dt);
    for (const th of things){ if (isSpr(th) && th.state !== "held") sprPose(th, dt); } }; }

/* ---- palitra papkasida tugmalar ---- */
function sprPanel(){
  const d = document.getElementById("palF_sprunki"); if (!d || d.querySelector(".sprTools")) return !!d;
  const box = document.createElement("div"); box.className = "sprTools"; box.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:4px 0 6px";
  box.innerHTML = `<small style="width:100%;opacity:.75">Tanlangan sprunki (tanlanmagan bo'lsa — hammasi):</small>
    <button class="small" data-sm="dance">💃 Raqs</button><button class="small" data-sm="sway">〰 Tebranish</button><button class="small" data-sm="spin">🌀 Aylanish</button>
    <button class="small" data-sm="sing">🎤 Kuylash</button><button class="small" data-sm="wobble">🫨 Silkinish</button><button class="small" data-sm="jump">⤴ Sakrash</button>
    <div style="width:100%;display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:2px">
      <button class="small" id="sprBeat" aria-pressed="false">🎶 Hammasi ritmda</button>
      <label title="Ritm tezligi (zarba/daqiqa)">BPM <input type="range" id="sprBpm" min="60" max="180" step="5" style="width:80px"> <b id="sprBpmV"></b></label>
      <label><input type="checkbox" id="sprIdle"> Tinch turganda tebransin</label></div>`;
  d.querySelector("summary").after(box);
  const ui = () => { $("sprBeat").setAttribute("aria-pressed", SPR.beat ? "true" : "false"); $("sprBeat").classList.toggle("on", SPR.beat);
    $("sprBpm").value = SPR.bpm; $("sprBpmV").textContent = SPR.bpm; $("sprIdle").checked = SPR.idle; };
  box.addEventListener("click", e => { const b = e.target.closest("[data-sm]"); if (!b) return;
    const l = isSpr(selected) ? [selected] : sprAll();
    if (!l.length){ fx(V3(0, 0, 0), 1, "Avval sprunki qo'ying", 0x999999); return; }
    for (const th of l) monCommand(th, { verb: b.dataset.sm, dist: b.dataset.sm === "jump" ? 0 : undefined }); });
  $("sprBeat").onclick = () => { SPR.beat = !SPR.beat; ui(); };
  $("sprBpm").oninput = () => { SPR.bpm = +$("sprBpm").value; ui(); sprSave(); };
  $("sprIdle").onchange = () => { SPR.idle = $("sprIdle").checked; sprSave(); };
  ui(); return true;
}
if (!sprPanel()){ const iv = setInterval(() => { if (sprPanel()) clearInterval(iv); }, 1000); }
// sahnalarim: ritm holati sahna bilan birga saqlanmaydi — faqat shu brauzer sozlamasi
