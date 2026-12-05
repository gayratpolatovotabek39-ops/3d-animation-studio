/* ================= 🎞 Timeline (Blender paneli o'rniga) + 🎭 Ketma-ketlik: kim, nima, qachon =================
   • «🧊 Blender» bo'limi (Outliner / Xususiyatlar) olib tashlandi — sahna to'liq kenglikda, pastda faqat Timeline qoladi
     (tugma: «🎞 Timeline»). Kalit qo'yish (I) sahnada tanlangan narsaga ishlayveradi.
   • Timeline tepasida 🎭 Ketma-ketlik qatori: KIM (personaj) → NIMA (harakat) → KIMGA (ixtiyoriy) → QACHON
     («hozirgi kadrda» yoki «oldingi harakatidan N soniya keyin») → ＋ Qo'shish. Har personaj timeline'da o'z qatorida.
     Qo'shilgandan keyin kadr o'sha joyga suriladi — keyingi harakatni darhol qo'shib ketaverasiz.
   • 📋 Ro'yxat — butun ketma-ketlik vaqt bo'yicha: bosing — o'sha kadrga, ▶ — sinash, ✎ — tahrir, ✕ — o'chirish.
   Ma'lumot o'zgarmagan: BL.dir = [{k:"act", f, line}] (20zj_director) — ▶, ssenariy va video yozishda kadrma-kadr ishlaydi. */
const SQ = { gap: 2, after: true, open: false };
try { Object.assign(SQ, JSON.parse(localStorage.getItem("chizma_seq_v1") || "{}")); } catch (e){}
const sqSave = () => { try { localStorage.setItem("chizma_seq_v1", JSON.stringify({ gap: SQ.gap, after: SQ.after, open: SQ.open })); } catch (e){} };
// [ko'rinadigan nom, gap qolipi ({w} — kim, {t} — kimga), kimga kerakmi: 0 yo'q, 1 ixtiyoriy, 2 shart]
const SQ_ACTS = [
  ["👋 qo'l silkitsin", "{w} qo'l silkitsin", 0], ["🦘 sakrasin", "{w} sakrasin", 0], ["🛡 himoyalansin", "{w} himoyalansin", 0], ["✋ … ni itarsin", "{w} {t} ni itarsin", 2], ["😱 … dan qochsin", "{w} {t} dan qochsin", 2],
  ["💃 raqsga tushsin", "{w} raqsga tushsin", 0], ["🤕 yiqilsin", "{w} yiqilsin", 0], ["↩ orqaga qarasin", "{w} orqaga qarasin", 0],
  ["👀 … ga qarasin", "{w} {t} ga qarasin", 2], ["🚶 … ga yursin", "{w} {t} ga yursin", 2], ["🏃 … ga yugursin", "{w} {t} ga yugursin", 2],
  ["👊 … ga musht ursin", "{w} {t} ga musht ursin", 2], ["🦵 … ni tepsin", "{w} {t} ni tepsin", 2], ["⏳ 3 soniya kutsin", "{w} 3 soniya kutsin", 0],
  ["✏ o'zim yozaman…", "", -1]];
const sqWhoName = l => { const c = chars.find(x => x.letter === l); return c ? (c.isMonster ? c.d.name : c.letter) : l; };
const sqWhoOpts = () => cast.filter(c => c.onStage).map(c => `<option value="${c.letter}">${c.isMonster ? "👹 " + c.d.name : "👤 " + c.letter}</option>`).join("");
const sqActs = () => BL.dir.filter(e => e.k === "act").sort((a, b) => a.f - b.f);
const sqSec = f => ((f - Math.min(BL.start, BL.end)) / (BL.fps || 24)).toFixed(1) + " s";

/* ---- gapni tekshirish (ssenariy tahlilchisi; tushunmasa — Claude) ---- */
async function sqCheck(txt){
  let r = parseScript(txt, { selected: null });
  if (r.pending.length){ try { await aiUnderstand(r.pending.map(x => x.text)); } catch (er){} r = parseScript(txt, { selected: null }); }
  if (r.pending.length) return { err: "Tushunilmadi — oddiyroq yozing (masalan: «A B ga musht ursin»)." };
  if (r.errors.length) return { err: r.errors.join(" ") };
  return { line: r.aiUsed && r.aiUsed.length ? r.aiUsed.map(u => u.out.join(" keyin ")).join(" keyin ") : txt };
}

/* ---- Blender yon panelini olib tashlash ---- */
(function sqNoBlender(){
  const side = $("blSide"); if (side) side.hidden = true;   // kod unga murojaat qiladi — o'chirmaymiz, faqat yashiramiz
  const st = document.createElement("style"); st.textContent = `#blSide{display:none!important}
#sqBar{display:flex;align-items:center;gap:5px;padding:4px 8px;flex-wrap:wrap;background:#24301f;border-top:1px solid #1a1a1a;color:var(--bt)}
#sqBar b{color:#8fdc84;font:600 12px var(--body)}#sqBar select,#sqBar input{max-width:170px}#sqBar input[type=number]{width:46px}
#sqBar [hidden]{display:none!important}#sqBar .q{display:flex;align-items:center;gap:4px;color:var(--bm)}#sqMsg{color:var(--bm);font-size:11.5px}
#sqList{max-height:150px;overflow:auto;background:#1f1f1f;border-top:1px solid #1a1a1a;font:12px var(--body);color:var(--bt)}
#sqList .it{display:flex;align-items:center;gap:6px;padding:2px 8px;border-bottom:1px solid #262626;cursor:pointer}
#sqList .it:hover{background:#2c2c2c}#sqList .it.on{background:#33402c}#sqList .t{font-family:monospace;color:#9fd0ff;min-width:92px}
#sqList .w{min-width:60px;color:#f2c46d}#sqList .l{flex:1}#sqList button{padding:0 6px}`;
  document.head.appendChild(st);
  const b = $("blBtn"); if (b){ b.textContent = "🎞 Timeline"; b.title = "Pastdagi timeline: kim, nima, qachon qiladi + kalitlar va kameralar"; }
})();

/* ---- 🎭 Ketma-ketlik qatori ---- */
(function sqBar(){
  const tools = $("tlTools"); if (!tools) return;
  const bar = document.createElement("div"); bar.id = "sqBar";
  bar.innerHTML = `<b>🎭 Ketma-ketlik:</b>
    <label class="q">Kim <select id="sqWho"></select></label>
    <label class="q">nima <select id="sqAct">${SQ_ACTS.map((a, i) => `<option value="${i}">${a[0]}</option>`).join("")}</select></label>
    <label class="q" id="sqTgtL">kimga <select id="sqTgt"></select></label>
    <input type="text" id="sqTxt" placeholder="masalan: A stulga o'tirsin" hidden style="width:200px">
    <label class="q">qachon <select id="sqWhen"><option value="after">oldingi harakatidan keyin</option><option value="now">hozirgi kadrda</option></select></label>
    <label class="q" id="sqGapL"><input type="number" id="sqGap" min="0" step="0.5"> s dan keyin</label>
    <button id="sqAdd" style="background:#4f8a3c;color:#fff">＋ Qo'shish</button>
    <button id="sqListB" title="Butun ketma-ketlik ro'yxati">📋 Ro'yxat</button>
    <span id="sqMsg"></span>`;
  const list = document.createElement("div"); list.id = "sqList"; list.hidden = true;
  tools.before(bar); bar.after(list);
  const who = $("sqWho"), act = $("sqAct"), tgt = $("sqTgt"), when = $("sqWhen"), gap = $("sqGap"), txt = $("sqTxt");
  gap.value = SQ.gap; when.value = SQ.after ? "after" : "now";
  const fill = () => { const w = who.value, t = tgt.value, o = sqWhoOpts();
    who.innerHTML = o || '<option value="">— sahnada personaj yo\'q —</option>'; if (w) who.value = w; if (!who.value && who.options.length) who.selectedIndex = 0;
    tgt.innerHTML = o; if (t) tgt.value = t; if (tgt.value === who.value && tgt.options.length > 1) tgt.selectedIndex = who.selectedIndex === 0 ? 1 : 0; };
  const sync = () => { const a = SQ_ACTS[+act.value]; $("sqTgtL").hidden = a[2] <= 0; txt.hidden = a[2] !== -1; $("sqGapL").hidden = when.value !== "after"; };
  who.addEventListener("focus", fill); who.addEventListener("pointerdown", fill); tgt.addEventListener("focus", fill); tgt.addEventListener("pointerdown", fill);
  act.onchange = () => { sync(); if (SQ_ACTS[+act.value][2] === -1){ txt.value = (who.value || "A") + " "; txt.focus(); } };
  when.onchange = () => { SQ.after = when.value === "after"; sqSave(); sync(); };
  gap.onchange = () => { SQ.gap = Math.max(0, +gap.value || 0); sqSave(); };
  txt.onkeydown = e => { if (e.key === "Enter") $("sqAdd").click(); e.stopPropagation(); };
  $("sqAdd").onclick = async () => {
    const msg = $("sqMsg"), a = SQ_ACTS[+act.value], w = who.value;
    if (!w && a[2] !== -1){ msg.textContent = "Avval «Personajlar» bo'limida personajni sahnaga qo'ying."; return; }
    if (a[2] === 2 && (!tgt.value || tgt.value === w)){ msg.textContent = "«Kimga» uchun boshqa personajni tanlang."; return; }
    let line = a[2] === -1 ? txt.value.trim() : a[1].replace("{w}", w).replace("{t}", tgt.value);
    if (!line){ msg.textContent = "Gap yozing."; return; }
    msg.textContent = "tekshirilmoqda…"; const r = await sqCheck(line);
    if (r.err){ msg.style.color = "#e07a5f"; msg.textContent = r.err; return; } msg.style.color = "";
    const sub = dirSubj(r.line), prev = sqActs().filter(e => dirSubj(e.line) === sub).pop();
    let f = blFrame();
    if (when.value === "after" && prev) f = prev.f + Math.max(1, Math.round((+gap.value || 0) * BL.fps));
    BL.dir.push({ k: "act", f, line: r.line }); BL.dir.sort((x, y) => x.f - y.f);
    dirExtendEnd(f + 2 * BL.fps); dirSave(); TL.sig = ""; BL.playing = false; blSetFrame(f); sqList();
    msg.textContent = `✔ ${sqSec(f)} (${f}-kadr): «${r.line}»`;
    blHint(`🎭 ${f}-kadr: «${r.line}». Keyingi harakatni tanlab yana ＋ bosing.`);
  };
  $("sqListB").onclick = () => { SQ.open = !SQ.open; sqSave(); list.hidden = !SQ.open; sqList(); };
  list.hidden = !SQ.open; fill(); sync();
  setInterval(() => { if (document.activeElement !== who && document.activeElement !== tgt) fill(); }, 2000);
})();

/* ---- 📋 ro'yxat ---- */
function sqList(){
  const L = $("sqList"); if (!L || L.hidden) return; const A = sqActs(), F = blFrame();
  if (!A.length){ L.innerHTML = `<div class="it" style="cursor:default;color:#9a9a9a">Hali harakat yo'q: yuqorida kim, nima, qachonni tanlab ＋ Qo'shish bosing.</div>`; return; }
  L.innerHTML = ""; for (const e of A){
    const d = document.createElement("div"); d.className = "it" + (e.f === F ? " on" : "");
    const s = dirSubj(e.line);
    d.innerHTML = `<span class="t">${sqSec(e.f)} · ${e.f}</span><span class="w">${sqWhoName(s)}</span><span class="l"></span>
      <button title="Hozir sinab ko'rish">▶</button><button title="Tahrirlash (kadr yoki gap)">✎</button><button title="O'chirish">✕</button>`;
    d.querySelector(".l").textContent = e.line;
    const [bT, bE, bX] = d.querySelectorAll("button");
    d.onclick = () => { BL.playing = false; blSetFrame(e.f); };
    bT.onclick = ev => { ev.stopPropagation(); dirRun(e.line); };
    bE.onclick = ev => { ev.stopPropagation(); dirActPop(e, ev); };
    bX.onclick = ev => { ev.stopPropagation(); const i = BL.dir.indexOf(e); if (i >= 0) BL.dir.splice(i, 1); dirSave(); TL.sig = ""; blUi(true); sqList(); };
    L.appendChild(d); }
}
{ const base = dirSave; dirSave = function(){ base(); setTimeout(sqList, 0); }; }
{ const base = blSetFrame; blSetFrame = function(){ const r = base.apply(this, arguments); if (SQ.open) sqList(); return r; }; }

// timeline sayt ochilganda ko'rinib tursin (Blender paneli endi yo'q)
if (!BL.on) blToggle(true);
