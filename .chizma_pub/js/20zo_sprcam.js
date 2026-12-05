/* ================= 🎵 Sprunki modellari kamera harakatida =================
   Sprunki'lar personaj emas, «narsa» (skeletsiz model). Endi kamera ularni ham personaj kabi taniydi:
   • 🎥 Kamera turlari (yaqindan, keng, tepadan, yonidan…) — «kimni» ro'yxatida 🎵 sprunki'lar: kamera ularni kuzatib boradi.
   • 🎯 Qarash kalitlari, 🛤 kamera yo'li «Qaraydi», 🗓 Kamera rejasi — sprunki'ga qarash (u yursa/raqs tushsa ham ergashadi).
   • 🎯 Rejim (K) da sprunki'ni bosish — unga qarash kaliti.
   Ichki tomondan: har sprunki uchun «soyaviy personaj» (letter = "SPR:<tur>#<raqam>") yasaladi; kamera kodi personajni
   chars.find(… letter …) bilan qidirganda, topilmasa — shu soyalardan qaraydi. Ko'z bilan (pov) — yaqindan kadrga aylanadi. */
const SPC = { px: new Map() };
const spcKey = th => "SPR:" + th.kind + "#" + th.n;
const spcName = th => { const k = th.k || {}; let n = k.name || k.label || String(th.kind).replace(/^sp_/, "").replace(/_/g, " "); n = String(n).replace(/^[^\wА-яЁёʻ'’]+/u, "").trim(); return "🎵 " + n + (th.n > 1 ? " " + th.n : ""); };
const spcList = () => things.filter(t => typeof isSpr === "function" ? isSpr(t) : (t.k && t.k.fold3d === "sprunki"));
function spcProxy(th){
  const key = spcKey(th); let p = SPC.px.get(key);
  if (!p){ p = { letter: key, isMonster: true, isSprProxy: true, inCar: false, d: {},
      get onStage(){ return !!(this.th && this.th.mesh && this.th.mesh.parent && things.includes(this.th)); },
      get pos(){ return this.th.mesh.position; }, get root(){ return this.th.mesh; },
      get height(){ const h = this.th.h || (this.th.k && (this.th.k.monH || this.th.k.h)) || 1.4; return Math.max(0.6, +h * (this.th.mesh.scale.y || 1)); },
      forward(){ const y = this.th.mesh.rotation.y; return V3(Math.sin(y), 0, Math.cos(y)); } };
    SPC.px.set(key, p); }
  p.th = th; p.d.name = spcName(th).replace(/^🎵 /, ""); p.d.tag = "🎵"; return p;
}
// chars.find(...) — haqiqiy personaj topilmasa, «letter» bo'yicha qidiruvlar uchun sprunki soyalari ham tekshiriladi
{ const own = Array.prototype.find;
  chars.find = function(fn, that){ const r = own.call(this, fn, that); if (r || typeof fn !== "function" || !/letter/.test(String(fn))) return r;
    for (const th of spcList()){ const p = spcProxy(th); try { if (fn.call(that, p, -1, this)) return p; } catch (e){} } return undefined; }; }
// ko'z bilan (pov) — sprunki'da bosh suyagi yo'q: yaqindan kadr
{ const base = camGoal; camGoal = function(k){ if (k && k.mode === "pov" && /^SPR:/.test(k.who || "")) return base(Object.assign({}, k, { mode: "close" })); return base(k); }; }

/* ---- ro'yxatlarga 🎵 sprunki'larni qo'shish ---- */
function spcOpts(sel, kind){
  const L = spcList(); if (!sel) return;
  for (const o of [...sel.querySelectorAll("option[data-spr]")]) if (!L.some(th => o.value.endsWith(spcKey(th)))) o.remove();
  for (const th of L){ const key = spcKey(th), v = kind === "c" ? "c:" + key : kind === "lk" ? "char:" + key : key;
    if ([...sel.options].some(o => o.value === v)) continue;
    const o = document.createElement("option"); o.value = v; o.dataset.spr = "1"; o.textContent = spcName(th) + (kind === "who" ? "" : " ga"); sel.appendChild(o); }
}
function spcScan(){
  spcOpts($("cW"), "who"); spcOpts($("cpLook"), "look"); spcOpts($("caW"), "c");
  document.querySelectorAll("select").forEach(s => { if (s.querySelector('option[value="pan"]') && s.querySelector('option[value="fwd"]')) spcOpts(s, "lk"); });
}
// ochilganda: avval sayt o'zi to'ldiradi, keyin biz qo'shamiz va tanlangan qiymatni tiklaymiz
document.addEventListener("focusin", e => { const s = e.target; if (!s || s.tagName !== "SELECT") return; const prev = s.value; setTimeout(() => { spcScan(); if (prev && [...s.options].some(o => o.value === prev)) s.value = prev; }, 0); }, true);
setInterval(spcScan, 800);
// mavjud kalit / kamera sprunki'ga qarasa, oyna ochilganda shu tanlangan bo'lib tursin
{ const base = ckAimPop; ckAimPop = function(i0, aim){ const r = base.apply(this, arguments); spcScan(); const s = $("caW"); if (s && aim && /^SPR:/.test(aim.who || "")) s.value = "c:" + aim.who; return r; }; }
{ const base = ctlPop; ctlPop = function(cut, ev, i0){ const r = base.apply(this, arguments); spcScan(); const s = $("cW"), k = cams[cut ? cut.c : (i0 != null && i0 >= 0 ? i0 : camSel >= 0 ? camSel : 0)]; if (s && k && /^SPR:/.test(k.who || "")) s.value = k.who; return r; }; }
if (typeof cprLkName === "function"){ const base = cprLkName; cprLkName = function(r){ const lk = r && r.lk || ""; if (lk.startsWith("char:SPR:")){ const p = chars.find(x => x.letter === lk.slice(5)); return (p ? p.d.name : "sprunki") + " ga qarab"; } return base(r); }; }
