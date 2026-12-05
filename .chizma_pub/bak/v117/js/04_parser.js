/* ================= command parser (Uzbek + English) ================= */
const CASE_DAT = ["ga","ka","qa","ge","ning","dan","ning","gacha","ning"], CASE_ACC = ["ni","n"];
const PREP_DAT = ["at","to","into","onto","toward","towards","on","over","near","next"];
const VERBS = [
  ["add",     { pre:["qo'sh","qosh","add","spawn","yarat","paydo"] }],
  ["drive",   { pre:["hayda","drive"] }],
  ["throw",   { pre:["uloqtir","otil","tashla","irg'it","irgit","throw","toss","hurl","fling","lob"], ex:["ot","otsin","otib","otadi","otsinlar","otsa","otishsin"] }],
  ["pick",    { pre:["ko'tar","kotar","ushla","pick","grab","lift","hold","sug'ur","sugur","take","qo'lga","qolga","carry"], ex:["ol","olsin","olib","oladi","olsinlar","tut","tutsin","tutib","tutadi"] }],
  ["drop",    { pre:["qo'y","qoy","qoldir","drop","release","put"] }],
  ["smash",   { pre:["sindir","buz","parchala","yanch","maydala","pachoq","majaqla","yiqit","break","smash","destroy","wreck","crush","shatter"] }],
  ["push",    { pre:["itar","turt","push","shove"], ex:["sur","sursin","surib","suradi"] }],
  ["sit",     { pre:["o'tir","otir","cho'k","chok","sit"] }],
  ["getup",   { pre:["o'rnidan","ornidan","stand","get"], ex:["tur","tursin","turib","turadi","turing","tik"] }],
  ["launch",  { pre:["uchir","kuchli","super","launch","nokaut"] }],
  ["attack",  { pre:["hujum","urish","savash","jang","mushtlash","olish","attack","fight","brawl","assault"] }],
  ["kick",    { pre:["tep","oyoq","kick"] }],
  ["punch",   { pre:["musht","zarba","do'ppos","doppos","savala","kaltak","tarsaki","shapaloq","boks","punch","hit","strike","slap","beat","bash","smack"], ex:["ur","ursin","urib","uradi","ursa","ursinlar"] }],
  ["run",     { pre:["quv","ta'qib","taqib","chase","yugur","chop","yel","shoshil","run","sprint","rush","dash"] }],
  ["goto",    { pre:["go","approach","yaqinlash","kel","jo'na","jona","come","head"], ex:["bor","borsin","borib","boradi","ketsin"] }],
  ["walk",    { pre:["yur","qadam","sayr","walk","step","stroll"] }],
  ["jump",    { pre:["sakra","irg'i","sapchi","hatla","jump","hop","leap"] }],
  ["fall",    { pre:["uxla","sleep","yiqil","qula","yot","fall","collapse","faint"] }],
  ["dodge",   { pre:["qoch","chetla","chetga","dodge","evade","duck"] }],
  ["block",   { pre:["himoya","to'si","qalqon","mudofaa","block","defend","guard","shield"] }],
  ["dance",   { pre:["raqs","o'yna","o'yin","dance","boogie"] }],
  ["wave",    { pre:["gapir","so'zla","sozla","talk","speak","salom","silkit","wave","hello","greet"] }],
  ["victory", { pre:["g'alaba","galaba","xursand","quvon","sevin","baqir","qichqir","na'ra","nara","bo'kir","bokir","victory","celebrate","win","cheer","roar","shout","scream"] }],
  ["turn",    { pre:["o'giril","ogiril","o'gir","ogir","buril","yuzlan","turn","face","look"], ex:["qara","qarasin","qaradi","qarab_tur"] }],
  ["wait",    { pre:["kut","to'xta","toxta","wait","pause","stop"] }],
  ["enter",   { pre:["min","enter"] }],
  ["exit",    { pre:["tush","exit"] }]
];
const NUMW = { bir:1, ikki:2, uch:3, "to'rt":4, tort:4, besh:5, olti:6, one:1, two:2, three:3, four:4, five:5, six:6 };
const ORD = { birinchi:1, ikkinchi:2, uchinchi:3, "to'rtinchi":4, beshinchi:5, first:1, second:2, third:3, fourth:4, fifth:5 };
const UNIT_RE = /^(metr|meter|metres|meters|m|qadam|step|steps|soniya|sekund|second|seconds|sec|s|daqiqa|minut|minute|minutes|min)$/;
function normText(s){ return s.replace(/[’‘`ʻʼ´]/g, "'").replace(/[!?.]+/g, " ").replace(/\s+/g, " ").trim(); }
function caseOf(suffix){ if (!suffix) return null; const s = suffix.replace(/^-/, ""); if (CASE_ACC.includes(s)) return "acc"; if (CASE_DAT.includes(s) || s.endsWith("ga") || s.endsWith("ka") || s.endsWith("qa")) return "dat"; return null; }
function matchKind(tok){
  const t = tok.replace(/'/g, "");
  for (const kind in KINDS){ const k = KINDS[kind];
    for (const a of [...k.al, ...k.en]){ const s = a.replace(/'/g, "");
      if (t === s || t === s + "s" || t === s + "es") return { kind, suffix: "" };
      if (k.al.includes(a) && t.startsWith(s) && t.length - s.length <= 5){ const suf = t.slice(s.length); if (/^(ni|n|ga|ka|qa|ning|dan|gacha|lar|larni|larga|ning)$/.test(suf)) return { kind, suffix: suf }; } } }
  return null;
}
function tokenize(text){
  const raw = normText(text).split(" "), out = [];
  raw.forEach((orig, i) => {
    const low = orig.toLowerCase().replace(/^[,;:]+|[,;:]+$/g, "");
    out.push({ orig, low, i });
  });
  return out;
}
function nearestCar(from){ let best = null, bd = 1e9; for (const t of things){ if (!t.k.car || t.state === "broken") continue; const d = from ? Math.hypot(t.pos.x - from.pos.x, t.pos.z - from.pos.z) : t.n; if (d < bd){ bd = d; best = t; } } return best; }
function nearestThing(kind, from){
  let best = null, bd = 1e9;
  for (const t of things){ if (t.kind !== kind || t.state === "broken") continue; const d = from ? Math.hypot(t.pos.x - from.pos.x, t.pos.z - from.pos.z) : t.n; if (d < bd){ bd = d; best = t; } }
  return best;
}
function monsterNorm(t){
  t = t.replace(/(?<![\w'])(?:voksel|vokselchi|voxel)(ni|ga|ning|dan)?(?![\w'])/gi, (m, sfx) => "V" + (sfx || ""));
  t = t.replace(/(?<![\w'])(?:paxmoq|kulrang momiq)(ni|ga|ning|dan)?(?![\w'])/gi, (m, sfx) => "P" + (sfx || ""));
  t = t.replace(/(?<![\w'])(?:kubik|kub)\s*-?\s*(1[0-5]|[1-9])(?![\d])-?(ni|ga|ning|dan)?/gi, (m, n, sfx) => "K" + n + (sfx || ""));
  t = t.replace(/(?<![\w.])(1[0-5]|[1-9])\s*-?\s*(?:chi\s*)?kub(?:ik)?(ni|ga|ning|dan)?(?![\w'])/gi, (m, n, sfx) => "K" + n + (sfx || ""));
  for (let i = 0; i < KUBS.length; i++){ const nm = KUBS[i].name.replace(/'/g, "['’ʻ]?"); t = t.replace(new RegExp("(?<![\\w'])" + nm + "(ni|ga|ning|dan)?(?![\\w'])", "g"), (m, sfx) => "K" + (i + 1) + (sfx || "")); }   // ism bosh harf bilan yozilsa (Shum, Xafa) — kubik; kichik harf bilan oddiy so'z bo'lib qoladi
  t = t.replace(/(?<![\w'])(?:rozi|pushti momiq)(ni|ga|ning|dan)?(?![\w'])/gi, (m, sfx) => "R" + (sfx || ""));
  t = t.replace(/(?<![\w'])(?:sutcha|krem o['‘’`]?yinchoq)(ni|ga|ning|dan)?(?![\w'])/gi, (m, sfx) => "S" + (sfx || ""));
  t = t.replace(/(?<![\w'])(?:bargcha|yashil o['‘’`]?yinchoq)(ni|ga|ning|dan)?(?![\w'])/gi, (m, sfx) => "T" + (sfx || ""));
  t = t.replace(/(?<![\w'])(?:po'stloq|postloq|po‘stloq)(ni|ga|ning|dan)?(?![\w'])/gi, (m, sfx) => "X" + (sfx || ""));
  t = t.replace(/(?<![\w'])(?:zombi|zombie|зомби)(?:ni|ga|ning|dan)?(?![\w'])/gi, m => "Z" + (m.match(/(ni|ga|ning|dan)$/i) && !/^zombie$/i.test(m) ? m.match(/(ni|ga|ning|dan)$/i)[1] : ""));
  return t.replace(/(?:maxluq|махлук|монстр|monster|yirtqich)\s*-?\s*(?:raqam(?:li)?\s*)?([1-9])(?![\d.,])-?([a-z']*)/gi, (m, n, suf) => "M" + n + suf)
          .replace(/(?<![\w.])([1-9])\s*-?\s*(?:chi\s*)?(?:raqamli\s+maxluq|raqamli|raqam|maxluq|monster)([a-z']*)/gi, (m, n, suf) => "M" + n + suf)
          .replace(/[#№]\s*([1-9])\b/g, "M$1");
}
function parseClause(raw, ctx){
  const text = monsterNorm(normText(raw)); if (!text) return null;
  const low = text.toLowerCase();
  const toks = tokenize(text);
  // camera
  if (/^(kamera|camera|cam)\b/.test(low)){
    const m = low.match(/(\d+)/);
    const who = toks.map(t => charOf(t, false)).find(r => r && r.ref !== "all");
    const pov = /(\b1|birinchi|first)\s*-?\s*(chi\s*)?(shaxs|litso|person)|ko'zi bilan|\bpov\b/.test(low) ? "1"
      : /(\b2|ikkinchi|second)\s*-?\s*(chi\s*)?(shaxs|litso|person)|yuzidan|oldidan/.test(low) ? "2"
      : /(\b3|uchinchi|third)\s*-?\s*(chi\s*)?(shaxs|litso|person)|orqasidan|ortidan/.test(low) ? "3" : null;
    const whos = toks.map(t => charOf(t, false)).filter(r => r && r.ref !== "all").map(r => r.ref);
    const tm = /tepadan|yuqoridan|\btop\b|above/.test(low) ? "top" : /yon(i)?dan|\bside\b/.test(low) ? "side" : /yaqin|close/.test(low) ? "close" : /keng|umumiy|\bwide\b/.test(low) ? "wide" : pov === "1" && whos[1] ? "pov" : null;
    if (/avto|operator|rejissyor|asosiy plan|ikkalasi/.test(low) && whos[0]) return { cam: "fightdir", mode: /asosiy plan|ikkalasi/.test(low) ? "plan" : "auto", who: whos[0], vs: whos[1] || null };
    if (tm && whos[0]) return { cam: "track", mode: tm, who: whos[0], vs: whos[1] || null };
    if (pov) return { cam: "pov", mode: pov, who: who ? who.ref : null };
    if (/kuzat|follow|track/.test(low)) return { cam: "follow", who: who ? who.ref : null };
    if (/erkin|free/.test(low)) return { cam: "free" };
    if (!m) return { err: "kamera raqami yozilmagan (masalan: kamera 2)" };
    const idx = +m[1]; if (!cams[idx - 1]) return { err: "kamera " + idx + " saqlanmagan" };
    const sec = low.match(/(\d+(?:[.,]\d+)?)\s*(soniya|sekund|s|sec|second)/);
    return { cam: /sekin|slow|smooth|silliq/.test(low) ? "move" : "cut", idx: idx - 1, dur: sec ? parseFloat(sec[1].replace(",", ".")) : 1.6 };
  }
  // weather
  const wx = weatherOf(toks);
  if (wx && !toks.some((t, i) => { const c = charOf(t, i === 0); return c && c.ref !== "all"; })) return { weather: wx };
  // quantities
  let dist = null, secs = null; const usedIdx = new Set();
  toks.forEach((t, i) => {
    const nxt = toks[i + 1]; let v = null, unit = null;
    const m = t.low.match(/^(\d+(?:[.,]\d+)?)(m|s)?$/);
    if (m){ v = parseFloat(m[1].replace(",", ".")); unit = m[2] || (nxt && UNIT_RE.test(nxt.low) ? nxt.low : null); }
    else if (NUMW[t.low] && nxt && UNIT_RE.test(nxt.low)){ v = NUMW[t.low]; unit = nxt.low; }
    if (v != null && unit){ usedIdx.add(i); if (!m || !m[2]) usedIdx.add(i + 1);
      if (/^(daqiqa|minut|minute|minutes|min)$/.test(unit)) secs = v * 60; else if (/^(soniya|sekund|second|seconds|sec|s)$/.test(unit)) secs = v; else dist = /qadam|step/.test(unit) ? v * 0.7 : v; }
  });
  // references: characters + things, with grammatical case
  const refs = [];
  toks.forEach((t, i) => {
    if (usedIdx.has(i)) return;
    const prev = toks[i - 1], nxt = toks[i + 1];
    const cr = charOf(t, i === 0);
    let ref = null, cs = null;
    if (cr){ ref = cr.ref; cs = cr.cs; }
    else { const mk = matchKind(t.low); if (mk){
        let idx = null;
        if (nxt && /^\d+$/.test(nxt.low)){ idx = +nxt.low; usedIdx.add(i + 1); }
        else if (prev && (/^\d+-?$/.test(prev.low) || ORD[prev.low])) idx = ORD[prev.low] || parseInt(prev.low);
        ref = { kind: mk.kind, idx }; cs = caseOf(mk.suffix);
        const after = toks[idx && nxt && /^\d+$/.test(nxt.low) ? i + 2 : i + 1];
        if (!cs && after) cs = caseOf(after.low) && /^(ni|ga|ka|qa|ning|dan|gacha)$/.test(after.low) ? caseOf(after.low) : null;
      } }
    if (!ref) return;
    if (!cs && nxt && /^(ni|ga|ka|qa|ning|dan|gacha|-ga|-ni)$/.test(nxt.low)) cs = caseOf(nxt.low);
    if (!cs && prev && PREP_DAT.includes(prev.low)) cs = "dat";
    refs.push({ ref, cs, i });
  });
  // verb
  const refTok = new Set(refs.map(r => r.i));
  let verb = null, verbIdx = 99;
  for (const [v, def] of VERBS){
    for (const t of toks){ const w = t.low; if (refTok.has(t.i)) continue;
      if (w === "qarab" || w === "oldiga" || w === "oldinga" || w === "orqaga" || w === "yoniga") continue;
      if ((def.ex && def.ex.includes(w)) || def.pre.some(p => w.startsWith(p) || w.replace(/'/g, "").startsWith(p.replace(/'/g, "")))){ verb = v; verbIdx = t.i; break; } }
    if (verb) break;
  }
  if (!verb && /\bget up\b|\bstand up\b/.test(low)) verb = "getup";
  { const carR = refs.find(r => r.ref.kind && KINDS[r.ref.kind].car);
    if (carR && !["drive","throw","pick","push","smash","kick","punch","attack","add"].includes(verb)){
      const tk = toks[carR.i].low, nx = toks[carR.i + 1];
      if ((/dan$/.test(tk) || (nx && nx.low === "dan")) && /(tush|chiq|exit|out|ket)/.test(low)) verb = "exit";
      else if (carR.cs === "dat" && /(o'tir|otir|min|chiq|kir|enter|get in|ichiga)/.test(low)) verb = "enter";
    }
    if (!verb && /\b(get out|get in)\b/.test(low)) verb = /out/.test(low) ? "exit" : "enter"; }
  const subjEntry = refs.find(r => r.ref === "all" || r.ref.isChar);
  let who = subjEntry ? subjEntry.ref : null;
  const rest = refs.filter(r => r !== subjEntry);
  if (verb === "add"){
    const kr = rest.find(r => r.ref.kind) || refs.find(r => r.ref.kind);
    if (!kr) return { err: "qanday narsa qo'shilishi yozilmagan: “" + raw.trim() + "”" };
    const near = refs.find(r => r.ref.isChar);
    return { add: kr.ref.kind, near: near ? near.ref : null };
  }
  if (verb === "wait" && !who) return { wait: secs || dist || 1 };
  if (!verb) return { err: "harakat tushunilmadi: “" + raw.trim() + "”" };
  if (!who){ if (ctx.selected && ctx.selected.isChar) who = ctx.selected; else return { err: "kim bajarishi yozilmagan (A, B yoki C): “" + raw.trim() + "”" }; }
  const acc = rest.find(r => r.cs === "acc") || (rest.length && !rest[0].cs && verbIdx < 99 && rest[0].i > verbIdx ? rest[0] : null) || rest.find(r => !r.cs && r !== rest.find(x => x.cs === "dat"));
  const dat = rest.find(r => r.cs === "dat" && r !== acc) || rest.find(r => r !== acc && !r.cs && acc);
  const back = /\b(orqaga|back|backward|backwards)\b/.test(low);
  let turn = null; if (/\b(chapga|left)\b/.test(low)) turn = Math.PI / 2; if (/\b(o'ngga|ongga|right)\b/.test(low)) turn = -Math.PI / 2;
  return { who, verb, obj: acc ? acc.ref : null, dest: dat ? dat.ref : null, dist, secs, back, turn,
    draw: /durang|teng|yiqilmasin|hech kim yiqilma|yutmasin/.test(low), nonstop: /tinimsiz|to'xtovsiz|toxtovsiz|uzluksiz|nonstop|dam olmasdan/.test(low), long: /uzoq|davomli|cho'zil|chozil|qattiq jang|uzun/.test(low) };
}
function charOf(t, first){
  const L = t.low;
  if (["hammasi","hamma","hammalari","barcha","barchasi","hammangiz","all","everyone","everybody"].includes(L)) return { ref: "all", cs: null };
  let mm = L.match(/^m([1-9])(-?(?:ga|ni|ning|dan|ka|qa|gacha|nga|ning))?$/) || L.match(/^([1-9])(-?(?:ga|ni|ning|dan|ka|qa|gacha))$/) || (first && L.match(/^([1-9])()$/));
  if (mm){ const c = chars.find(c => c.letter === "M" + mm[1]); return c ? { ref: c, cs: caseOf(mm[2]) } : null; }
  const km = L.match(/^k(1[0-5]|[1-9])(-?(?:ga|ni|ning|dan|ka|qa|gacha|nga))?$/);
  if (km){ const c = chars.find(c => c.letter === "K" + km[1]); return c ? { ref: c, cs: caseOf(km[2]) } : null; }
  const m = L.match(/^([a-oqvxzprst])(-?(?:ga|ni|ning|dan|ka|qa|gacha))?$/);
  if (!m) return null;
  if (["a", "i", "o"].includes(m[1]) && !m[2] && t.orig === m[1] && !first) return null;   // English "a"/"i", Uzbek "o" (pronoun) in lower case
  const c = chars.find(c => c.letter.toLowerCase() === m[1]); if (!c) return null;
  return { ref: c, cs: caseOf(m[2]) };
}
function resolve(ref, actor){
  if (!ref) return null;
  if (ref.isChar || ref === "all") return ref;
  if (ref.kind){ if (ref.idx){ return things.find(t => t.kind === ref.kind && t.n === ref.idx && t.state !== "broken") || null; } return nearestThing(ref.kind, actor); }
  return null;
}
function parseLine(l, no, ctx){
  const tk = l.match(/^\s*(?:yozuv|take|takror)\s*-?\s*(\d+)\b/i);
  if (tk){ const id = +tk[1]; if (!RP.takes.find(t => t.id === id)) return { steps: [], errors: [no + "-qator: yozuv " + id + " yo'q («Harakatni yozish» bo'limida yozib oling)"], hard: true };
    return { steps: [{ cmds: [{ take: id }], line: no }], errors: [] }; }
  // "A 2-traektoriya bo'ylab yursin" / "A traektoriyasi bo'ylab yugursin" (raqamsiz — o'sha personajning oxirgi traektoriyasi)
  const tc = typeof TR !== "undefined" && l.match(/^\s*(?:(.*?)\s+)?(\d+)\s*-?\s*tra[ye]kt?oriya\S*\s*(?:bo['‘’`]?ylab\s+)?(yur|yugur|chop|hayda|ket|uch)(\S*)/i);
  if (tc){ const t = TR.list.find(x => x.id === +tc[2]);
    if (t && /^[TK]:/.test(t.who)) return { steps: [{ cmds: [{ trWalk: t.id, trWho: null, run: /^(yugur|chop|uch)/i.test(tc[3]) || /tez/i.test(l) }], line: no }], errors: [] }; }
  const tw = l.match(/^\s*(\S+)\s+(?:(\d+)\s*-?\s*)?tra[ye]kt?oriya\S*\s*(?:bo['‘’`]?ylab\s+)?(yur|yugur|chop)\S*/i);
  if (tw && typeof TR !== "undefined"){ const c = chars.find(x => x.letter.toLowerCase() === tw[1].toLowerCase()) || chars.find(x => x.isMonster && x.d.name.toLowerCase() === tw[1].toLowerCase());
    if (!c) return { steps: [], errors: [no + "-qator: «" + tw[1] + "» degan personaj yo'q"], hard: true };
    const t = tw[2] ? TR.list.find(x => x.id === +tw[2]) : TR.list.filter(x => x.who === c.letter && x.place === rdPlace()).pop();
    if (!t) return { steps: [], errors: [no + "-qator: " + (tw[2] ? tw[2] + "-traektoriya yo'q" : c.letter + " uchun traektoriya chizilmagan") + " («Traektoriya» bo'limida chizing)"], hard: true };
    return { steps: [{ cmds: [{ trWalk: t.id, trWho: c, run: !/^yur/i.test(tw[3]) }], line: no }], errors: [] }; }
  const rw = l.match(/^\s*(\S+)\s+(\d+)\s*-?\s*yo['‘’`]?l\s*bo['‘’`]?ylab\s+(yur|yugur|chop)\S*/i);
  if (rw){ const c = chars.find(x => x.letter.toLowerCase() === rw[1].toLowerCase()) || chars.find(x => x.isMonster && x.d.name.toLowerCase() === rw[1].toLowerCase());
    if (!c) return { steps: [], errors: [no + "-qator: «" + rw[1] + "» degan personaj yo'q"], hard: true };
    if (!RD.roads.find(r => r.id === +rw[2])) return { steps: [], errors: [no + "-qator: " + rw[2] + "-yo'l yo'q («Yo'l chizish» bo'limida chizing)"], hard: true };
    return { steps: [{ cmds: [{ roadWalk: +rw[2], rwWho: c, run: !/^yur/i.test(rw[3]) }], line: no }], errors: [] }; }
  const vm = monsterNorm(l).match(/^(?:video|klip|clip)\s*-?\s*(\d+)\s*(?:dagi|ni|:)?\s*(.*)$/i);
  if (vm){ const id = +vm[1], clip = clips.find(k => k.id === id);
    if (!clip) return { steps: [], errors: [no + "-qator: video " + id + " hali o'qilmagan («Videodan o'rgatish» bo'limida yuklang)"], hard: true };
    const who = new Array(clip.tracks.length).fill(undefined), rest = vm[2], pairRe = /([1-4])\s*-?\s*(?:odam|kishi|person|chi)\S*\s*[=:→-]?\s*(m[1-9]|[a-o])\b/gi; let pm, any = false;
    while ((pm = pairRe.exec(rest))){ any = true; who[+pm[1] - 1] = chars.find(c => c.letter.toLowerCase() === pm[2].toLowerCase()) || null; }
    if (!any) rest.split(/[\s,;:]+/).filter(w => /^(m[1-9]|k(?:1[0-5]|[1-9])|[a-oqvxzprst]|-)$/i.test(w)).forEach((w, i) => { if (i < who.length) who[i] = w === "-" ? null : chars.find(c => c.letter.toLowerCase() === w.toLowerCase()) || null; });
    return { steps: [{ cmds: [{ clip: id, who }], line: no }], errors: [] }; }
  // "keyin / so'ng / then" = one after another; "va / , / and" = at the same time
  const seqs = l.split(/\s*,?\s*(?:undan\s+keyin|shundan\s+so['‘’]?ng|keyin|so['‘’]?ngra|so['‘’]?ng|then|after\s+that)\s+/i).map(s => s.trim()).filter(Boolean);
  const steps = [], errors = []; let lastSubj = "";
  const isName = t => /^(m[1-9]|[a-oqvxz]|hamma|hammasi|barcha|barchasi|zombi|voksel|po'stloq)$/i.test(t) && !/^[aio]$/.test(t);
  const lead = p => { const w = p.split(/\s+/), out = []; for (const t of w){ if (isName(t)) out.push(t); else if (/^(va|and|bilan)$/i.test(t) && out.length) out.push(t); else break; } while (out.length && /^(va|and|bilan)$/i.test(out[out.length - 1])) out.pop(); return out.join(" "); };
  for (const sq of seqs){
    let parts = sq.split(/\s+(?:va|and|hamda)\s+|;|,/i).map(s => s.trim()).filter(Boolean);
    // "A va B yugursin": a part that is only a name shares the verb of the next part
    for (let i = parts.length - 2; i >= 0; i--) if (lead(parts[i]) === parts[i]){ parts[i + 1] = parts[i] + " va " + parts[i + 1]; parts.splice(i, 1); }
    // "A va B yugursin" = each of them runs (not "A runs to B")
    parts = parts.flatMap(p => { const ld = lead(p); if (!ld || /\bbilan\b/i.test(ld) || !/\b(va|and)\b/i.test(ld)) return [p]; const names = ld.split(/\s+/).filter(isName); if (names.length < 2) return [p];
      const rest = p.slice(ld.length).trim(); return rest ? names.map(n => n + " " + rest) : [p]; });
    let rep = 1; parts = parts.map(p => p.replace(/\b(\d{1,2})\s*(?:marta|karra|bor|times|x)\b/i, (m, n) => { rep = Math.max(rep, Math.min(10, +n)); return " "; }).replace(/\s+/g, " ").trim());
    const step = { cmds: [], line: no };
    for (const p of parts){
      let r = parseClause(p, ctx);
      // "A yiqilsin keyin tursin": a part with no name of its own acts on the last one named
      if ((!r || r.err) && lastSubj && !lead(p)){ const r2 = parseClause(lastSubj + " " + p, ctx); if (r2 && !r2.err) r = r2; }
      if (!r) continue; if (r.err){ errors.push(no + "-qator: " + r.err); continue; }
      step.cmds.push(r); const ld = lead(p); if (ld) lastSubj = ld; }
    if (step.cmds.length) for (let r = 0; r < rep; r++) steps.push(r ? { cmds: step.cmds.map(c => Object.assign({}, c)), line: no } : step); }
  return { steps, errors };
}
/* free-language understanding: lines the local parser can't read are sent to Claude, which rewrites them into the strict forms above */
const aiCache = new Map();
const aiKey = l => normText(l).toLowerCase();
const aiOut = new Set();   // lines Claude itself wrote: already in the strict form, never sent back
let aiOff = false;   // Claude is not reachable here: fall back to the built-in parser for lines it can read
function aiAllOn(){ const b = document.getElementById("aiAll"); return !aiOff && (!b || b.checked); }
function parseScript(text, ctx){
  const steps = [], errors = [], pending = [], aiUsed = [];
  text.split("\n").forEach((line, i) => {
    const l = line.replace(/#.*$/, "").trim(); if (!l) return;
    const r = parseLine(l, i + 1, ctx);
    // yuklangan harakat (klip) qatori AI'ga yuborilmaydi — u aniq buyruq, aks holda timeline uni bajarmay qolardi
    const isClip = /^(video|klip|clip)\s*-?\s*\d/i.test(l) || r.steps.some(st => st.cmds && st.cmds.some(c => c.clip != null));
    const viaAI = aiAllOn() && !isClip && !aiOut.has(aiKey(l));
    if (!r.errors.length && !viaAI){ steps.push(...r.steps); return; }
    if (r.hard){ errors.push(...r.errors); return; }
    const ai = aiCache.get(aiKey(l));
    if (ai && ai.length){ const rr = ai.map(x => parseLine(x, i + 1, ctx));
      if (rr.every(x => !x.errors.length)){ rr.forEach(x => steps.push(...x.steps)); aiUsed.push({ line: i + 1, out: ai }); return; } }
    if (ai && !r.errors.length){ steps.push(...r.steps); return; }
    if (ai) errors.push((i + 1) + "-qator: bu gapni sahnada ko'rsatib bo'lmadi: “" + l + "”");
    else pending.push({ line: i + 1, text: l, err: r.errors[0] });
  });
  return { steps, errors, pending, aiUsed };
}
const COLOR_UZ = ["qizil","to'q sariq","sariq","yashil","ko'k","binafsha","pushti","feruza","och binafsha","zaytun","g'ishtrang","to'q ko'k","oltinrang","to'q qizil (bordo)","havorang"];
let samplerP = null;
function getSampler(){ if (!samplerP) samplerP = (window.claude && window.claude.use) ? Promise.resolve(window.claude.use("sample")).catch(() => null) : Promise.resolve(null); return samplerP; }
function aiPrompt(lines){
  const ppl = chars.map((c, i) => c.letter + " — " + (c.isMonster ? c.d.tag + "-maxluq, " + c.d.name : COLOR_UZ[i] || c.d.name) + (c.onStage ? " (sahnada)" : " (hali sahnada emas, chaqirilsa chiqadi)")).join("\n");
  const objs = things.filter(t => t.state !== "broken").map(t => t.k.uz + " " + t.n).join(", ") || "yo'q";
  const sel = selected && selected.isChar ? selected.letter : (cast[0] ? cast[0].letter : "A");
  return `Sen "Chizma Sahna" animatsiya dasturining buyruq tarjimonisan. Foydalanuvchi o'zbekcha (lotin yoki kirill, sheva, imlo xatolari bilan) yoki inglizcha ERKIN gap yozadi. Har bir gapni dastur tushunadigan QAT'IY buyruqlarga aylantir.

Personajlar (harf — rangi):
${ppl}
Sahnadagi narsalar: ${objs}
Qo'shish mumkin bo'lgan narsalar: ${Object.values(KINDS).map(k => k.uz).join(", ")}
Kim bajarishi aytilmasa: ${sel}

QAT'IY shakllar (faqat shu fe'llar bilan yoz; X va Y — personaj: A..O, V (voksel yigit), Q (voksel qiz), P (Paxmoq — kulrang momiq maxluqcha), R (Rozi — bantikli pushti momiq maxluqcha), S (Sutcha — qo'ziqorin boshli krem o'yinchoq), T (Bargcha — boshida bargi bor yashil o'yinchoq), K1..K15 (yuzli kubiklar: ${KUBS.map((k, i) => "K" + (i + 1) + " " + k.name).join(", ")}) yoki maxluq M1..M9, Z (zombi), X (Po'stloq — o'rmon maxluqi), yoki X o'rnida "hammasi"; narsa nomi raqami bilan bo'lishi mumkin: "quti 2"). "3-maxluq", "maxluq 3", "3 raqamli" → M3:
X Y ga musht ursin            (har qanday urish, zarba, shapaloq, do'pposlash)
X Y ni tepsin                 (oyoq bilan urish)
X koptokni Y ga tepsin
X Y ga hujum qilsin           (urishish, jang, savash — bir necha zarba)
kamera avto jang X Y   (jang uchun avto-operator: zarbada yaqin, uchib ketganda uzoq, kadrlar o'zi almashadi; foydalanuvchi "kamerani o'zing boshqar" desa)
kamera asosiy plan X Y   (ikkala jangchi doim kadrda)
X Y bilan N soniya jang qilsin tinimsiz   (to'xtovsiz jang)
X Y bilan N soniya jang qilsin   (UZOQ jang: navbat bilan zarba, to'sish, chetlanish, yiqilsa turib davom etadi, oxirida X g'olib; foydalanuvchi uzoq/cho'zilgan jang yoki aniq vaqt aytsa — shu shaklni ishlat; "durang" qo'shilsa hech kim yiqilmaydi)
X qutini sindirsin
X qutini olsin | X Y ni ko'tarsin
X qutini Y ga otsin | X qutini otsin | X Y ni to'siqqa uloqtirsin
X qo'ysin
X bochkani itarsin | X mashinani Y ga itarsin
X stulga o'tirsin | X o'rnidan tursin
X Y ga yugursin | X oldinga 4 metr yugursin
X Y ga borsin | X oldinga 2 metr yursin | X orqaga 2 metr yursin | X chapga yursin | X o'ngga yursin
X sakrasin | X yiqilsin | X qochsin | X himoyalansin 2 soniya
X raqs tushsin 3 soniya | X qo'l silkitsin | X g'alaba qilsin (quvonish, baqirish, na'ra ham)
X Y ga qarasin | X orqaga qarasin
X mashinaga o'tirsin | X mashinadan tushsin | X mashinani Y ga haydasin | X mashinani oldinga 8 metr haydasin
video 1: A M3        (yuklangan 1-videodagi harakatlarni ijro etish: 1-odam → A, 2-odam → M3 — tartib bilan; faqat "video 1" deyilsa panelda tanlangan rollar)
yozuv 2              (foydalanuvchi o'zi yozib olgan 2-harakat yozuvini takrorlash; foydalanuvchi "yozuvdagidek", "yozib olgan harakatim" desa)
A 1-traektoriya bo'ylab yursin   (mashina traektoriyasi bo'lsa: «2-traektoriya bo'ylab haydasin» yoki «tez haydasin»; chizilgan traektoriya bo'ylab; raqamsiz «A traektoriya bo'ylab yursin» — A ning oxirgi traektoriyasi)
A 1-yo'l bo'ylab yursin   (chizilgan 1-yo'l bo'ylab yurish; "yugursin" — yugurib; yo'l raqami panelda ko'rinadi)
kut 2 soniya
quti qo'sh | A ning yoniga mashina qo'sh
kamera 2 | kamera 1 sekin | kamera A ni kuzat | kamera A 1-shaxs | kamera A 2-shaxs | kamera A 3-shaxs | kamera erkin
yomg'ir yog'sin | qor yog'sin | quyosh chiqsin | kamalak chiqsin | bulutli bo'lsin | shamol essin | tornado kelsin | tuman tushsin | havo ochilsin

Qoidalar:
- Gap allaqachon yuqoridagi qat'iy shaklda bo'lsa, uni o'zgartirmay qaytar.
- Hech qachon rad etma: ma'noni eng yaqin harakatlarga moslashtir (masalan "quchoqlasin" → "X Y ga borsin" keyin "X qo'l silkitsin"; "yugurib kelib ursin" → "X Y ga yugursin" keyin "X Y ga musht ursin").
- Bir vaqtda bo'ladiganlarni bitta qatorda " va " bilan bog'la; ketma-ket bo'ladiganlarni alohida qatorlarga ajrat.
- Ranglar, "u", "uni", "ikkalasi", "qolganlari" kabi so'zlarni aniq harflarga aylantir.
- Harflar doim KATTA (A, B, M3 ...). Har qatorda vergul ishlatma.
${clips.length ? "Yuklangan videolar: " + clips.map((k, i) => "video " + (i + 1) + " (" + k.tracks.length + " odam)").join(", ") : "Yuklangan video yo'q."}

Javob FAQAT JSON: {"results":[{"commands":["...","..."]}]} — har bir kirish gapiga bittadan natija, xuddi shu tartibda.

Gaplar:
${lines.map((l, i) => (i + 1) + ". " + l).join("\n")}`;
}
async function aiUnderstand(lines){
  lines = [...new Set(lines)].filter(l => !aiCache.has(aiKey(l)));
  if (!lines.length) return { ok: true };
  const sample = await getSampler();
  if (!sample){ aiOff = true; return { ok: false, code: "unavailable" }; }
  try {
    const v = await sample.json(aiPrompt(lines), { modelTier: "quick" });
    const arr = Array.isArray(v) ? v : (v && v.results) || [];
    lines.forEach((l, i) => { const o = arr[i]; let out = o && (o.commands || o.out) || o;
      if (typeof out === "string") out = [out]; if (!Array.isArray(out)) out = [];
      const cmds = out.map(x => String(x).replace(/,/g, " ").trim()).filter(Boolean);
      cmds.forEach(x => aiOut.add(aiKey(x))); aiCache.set(aiKey(l), cmds); });
    return { ok: true };
  } catch (e){ if (e && (e.code === "not_granted" || e.code === "unavailable")) aiOff = true; return { ok: false, code: e && e.code }; }
}
function aiFailMsg(a){
  if (!a || a.ok) return "";
  if (a.code === "unavailable") return "Bu gapni tushunish uchun Claude kerak, lekin u bu oynada ulanmagan. Sahifani claude.ai'da oching.";
  if (a.code === "not_granted") return "Claude'dan foydalanishga ruxsat berilmadi. Ruxsat bersangiz, istalgan gapni tushunadi.";
  if (a.code === "rate_limited") return "Claude hozir band. Bir oz kutib, qayta bosing.";
  return "Claude bilan bog'lanib bo'lmadi (" + (a.code || "xato") + "). Qayta urinib ko'ring.";
}
function approach(c, t, mode){ if (!t) return []; const d = c.dist(t), stop = (t.r || 0.35) + (t.isChar ? 0.6 : 0.45); return d > stop + 0.05 ? [actMove(mode || (d > 5 ? "run" : "walk"), { target: t, stop })] : []; }
function actionsFor(c, cmd){
  const O = resolve(cmd.obj, c), D = resolve(cmd.dest, c);
  const T = O || D;
  const sel = x => x === c ? null : x;
  switch (cmd.verb){
    case "run":  return T ? [actMove("run", { target: T })] : [actMove("run", { dist: cmd.dist || 4, back: cmd.back, turn: cmd.turn })];
    case "walk": return T ? [actMove("walk", { target: T })] : [actMove("walk", { dist: cmd.dist || 2, back: cmd.back, turn: cmd.turn })];
    case "goto": return T ? [actMove(c.dist(T) > 5 ? "run" : "walk", { target: T })] : [actMove("walk", { dist: cmd.dist || 2, turn: cmd.turn })];
    case "punch": if (T && T.isThing) return [...approach(c, T), actPunch(T, "smash")]; return [actPunch(sel(T))];
    case "launch": if (T && T.isChar && T !== c) return [...approach(c, T, "run"), actPunch(T, "launch")]; return T ? [...approach(c, T), actPunch(T, "smash")] : [actPunch(null)];
    case "kick":
      if (O && O.isThing) return [...approach(c, O, "walk"), actKickToward(O, D)];
      if (T && T.isThing) return [...approach(c, T, "walk"), actKickToward(T, null)];
      return [actKick(sel(T))];
    case "attack":
      if (T && T.isChar && T !== c && (cmd.secs || cmd.long || cmd.nonstop)) return [...approach(c, T, "run"), actDuel(T, cmd.secs || (cmd.nonstop ? 30 : 20), cmd.draw, cmd.nonstop)];
      return T ? [...approach(c, T, "run"), actPunch(T, T.isThing ? "smash" : "punch"), actPunch(T, T.isThing ? "smash" : "punch"), actKick(T)] : [actPunch(null), actKick(null)];
    case "smash": if (T && T.isThing) return [...approach(c, T), actPunch(T, "smash")]; return T ? [...approach(c, T, "run"), actPunch(T), actKick(T)] : [];
    case "pick": { const what = O || D; if (!what || what === c) return []; return [...approach(c, what), actPick(what)]; }
    case "throw": {
      const seq = [];
      let item = O, dest = D;
      if (!item && c.holding) item = c.holding;
      if (item && item === dest) dest = null;
      if (!item && D && !c.holding) { item = D; dest = null; }
      if (!item) return [];
      if (c.holding !== item) seq.push(...approach(c, item), actPick(item));
      seq.push(actThrow(dest)); return seq;
    }
    case "drop": return [actDrop()];
    case "push": { const th = O || (D && D.isThing ? D : null); if (!th || !th.isThing) return T && T.isChar ? [...approach(c, T), actPunch(T)] : [];
      const dest = th === D ? null : D; return [...approach(c, th), actPush(th, { dest, dist: cmd.dist })]; }
    case "enter": { const car = cmd._car || (T && T.k && T.k.car ? T : nearestCar(c)); if (!car || (c.inCar && c.inCar.car === car)) return [];
      const seat = freeSeat(car, c); if (seat < 0) return []; const dp = doorWorld(car, seat);
      return [...(c.inCar ? [actExit()] : []), actMove(Math.hypot(dp.x - c.pos.x, dp.z - c.pos.z) > 5 ? "run" : "walk", { target: { pos: dp, r: 0 }, stop: 0.08 }), actEnter(car)]; }
    case "exit": return c.inCar ? [actExit()] : [];
    case "drive": { const car = O && O.k && O.k.car ? O : (c.inCar ? c.inCar.car : nearestCar(c)); if (!car) return [];
      const dest = D && D !== car ? D : (O && O !== car ? O : null);
      const pre = c.inCar && c.inCar.car === car ? [] : actionsFor(c, { verb: "enter", obj: null, dest: null, _car: car });
      return [...pre, actDrive(car, dest, cmd.dist || (dest ? null : 8), cmd.back)]; }
    case "sit": { const th = T && T.isThing ? T : nearestThing("stul", c) || nearestThing("skameyka", c); if (!th) return [];
      return [...approach(c, th, "walk"), actSit(th)]; }
    case "jump": return [actJump(cmd.dist || 0)];
    case "fall": return c.lying ? [] : [actFall(false)];
    case "getup": return c.lying ? [actGetup()] : c.sitting ? [actStand()] : [];
    case "dodge": return [actDodge()];
    case "block": return [actBlock(cmd.secs)];
    case "dance": return [actDance(cmd.secs || 4)];
    case "wave": return [actWave()];
    case "victory": if (c.heavy || c.isMonster) sfx("roar"); return [actVictory()];
    case "turn": return [actTurn(T, cmd.turn || (T ? null : Math.PI))];
    case "wait": return [actWait(cmd.secs || 1)];
  }
  return [];
}
function freeSpot(near){
  const base = near ? near.pos.clone().addScaledVector(near.forward(), 1.6) : controls.target.clone().setY(0);
  for (let i = 0; i < 24; i++){ const a = i * 2.4, r = i === 0 ? 0 : 0.6 + i * 0.25; const p = base.clone().add(V3(Math.cos(a) * r, 0, Math.sin(a) * r));
    if (things.every(t => Math.hypot(t.pos.x - p.x, t.pos.z - p.z) > t.r + 0.8) && cast.every(c => Math.hypot(c.pos.x - p.x, c.pos.z - p.z) > 1)) return p; }
  return base;
}
function launchStep(step){
  let waitT = 0;
  for (const cmd of step.cmds){
    if (cmd.cam){ cameraCommand(cmd); if (cmd.cam === "move") waitT = Math.max(waitT, cmd.dur); continue; }
    if (cmd.wait){ waitT = Math.max(waitT, cmd.wait); continue; }
    if (cmd.take){ waitT = Math.max(waitT, rpPlay(cmd.take, true, { script: true }) + 0.1); continue; }
    if (cmd.trWalk){ const t = TR.list.find(x => x.id === cmd.trWalk); if (t && !cmd.trWho){ waitT = Math.max(waitT, trWalk(t, cmd.run) + 0.1); continue; } if (t){ const w = t.who; t.who = cmd.trWho.letter; waitT = Math.max(waitT, trWalk(t, cmd.run) + 0.1); t.who = w; } continue; }
    if (cmd.roadWalk){ waitT = Math.max(waitT, rdWalk(cmd.rwWho, cmd.roadWalk, cmd.run) + 0.1); continue; }
    if (cmd.clip){ waitT = Math.max(waitT, startClip(cmd.clip, cmd.who) + 0.2); continue; }
    if (cmd.weather){ setWeather(cmd.weather); waitT = Math.max(waitT, 0.8); continue; }
    if (cmd.add){ const p = freeSpot(cmd.near && cmd.near.isChar ? cmd.near : null); const t = new Thing(cmd.add, p.x, p.z, 0, !!runner.active || recording); fx(t.pos, t.h, "PUF!", 0x2f63c9); waitT = Math.max(waitT, 0.3); continue; }
    for (const r of [cmd.who, cmd.obj, cmd.dest]) if (r && r.isChar && !r.onStage) putOnStage(r);
    const list = cmd.who === "all" ? cast.slice() : [cmd.who];
    for (const c of list){
      if (c.carriedBy || c.flying) continue;
      let cmdX = cmd;
      if (c.inCar && ["goto","run","walk"].includes(cmd.verb)) cmdX = Object.assign({}, cmd, { verb: "drive", obj: null, dest: cmd.obj || cmd.dest });
      let acts = actionsFor(c, cmdX);
      if (c.inCar && !["drive","goto","run","walk","exit","enter","wait","wave","turn","victory"].includes(cmd.verb)) acts = [actExit()].concat(acts);
      if (c.lying && !["getup","fall","wait"].includes(cmd.verb)) acts = [actGetup()].concat(acts);
      if (c.sitting && !["getup","sit","wait","wave","turn","victory"].includes(cmd.verb)) acts = [actStand()].concat(acts);
      c.queue.push(...acts);
    }
  }
  return { waitT };
}

/* ================= runner ================= */
const runner = { active: false, steps: [], i: 0, cur: null, waitT: 0, onDone: null };
function runSteps(steps, onDone){ Object.assign(runner, { active: true, steps, i: 0, cur: null, waitT: 0, onDone }); blScriptStart(); }
function stopRunner(){ runner.active = false; runner.cur = null; }
function runnerTick(dt){
  if (!runner.active) return;
  if (runner.cur){
    runner.waitT -= dt;
    const busy = cast.some(c => c.busy()) || things.some(t => t.state === "flying" && t.vel.length() > 2.5);
    if (busy || runner.waitT > 0 || camMove) return;
    runner.cur = null;
  }
  if (runner.i >= runner.steps.length){ runner.active = false; const cb = runner.onDone; runner.onDone = null; cb && cb(); return; }
  const st = runner.steps[runner.i++]; const r = launchStep(st); runner.cur = st; runner.waitT = r.waitT;
}

