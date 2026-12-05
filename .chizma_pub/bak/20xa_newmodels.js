/* ================= 📦 Yangi yuklangan modellar va Mixamo harakatlari =================
   Foydalanuvchi yuborgan fayllar (brauzer uchun yengillashtirilgan):
   - spike_trap_with_animation — animatsiyali tikanli tuzoq (tikanlar chiqib-kirib turadi)
   - sci-fi_trap — ilmiy-fantastik tuzoq
   - blastmaw — tosh maxluq (skeleti yo'q → sahnada avto-skelet bilan yuradi)
   - Running, Falling, Falling_Down — Mixamo harakatlari: ssenariyda «A Running», «A Falling», «A Falling Down» */
const NEW3D_LIST = [
  // [nom, tur, balandlik (m), eng uzun tomoni (ixtiyoriy), fayl]
  ["spike_trap_with_animation", "p", 0.6, 2, "/_blob/435b958ddd7eedbb97f4817a98f2ab62"],
  ["sci-fi_trap", "p", 0.4, 1.2, "/_blob/1e41adaef6f4942d1551ef36d280fc29"],
  ["blastmaw", "m", 2.6, 0, "/_blob/b54e709fd91f260c73068ca348c785f5"]
];
const NEW3D_TRAPS = ["spike_trap_with_animation", "sci-fi_trap"];
for (const [name, t, h, L, url] of NEW3D_LIST){
  const file = "n:" + name, key = "n_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  if (KINDS[key]) continue;
  MYMON_BLOB[file] = url;
  const spaced = name.replace(/[_\-]+/g, " ").trim();
  const extra = name === "blastmaw" ? ["blastmaw", "tosh maxluq", "tosh dev", "monsters of rock"] : name === "sci-fi_trap" ? ["sci fi trap", "fantastik tuzoq", "lazer tuzoq"] : ["spike trap animation", "tikanli tuzoq 2", "harakatli tikan"];
  const trap = NEW3D_TRAPS.includes(name);
  KINDS[key] = { uz: name === "blastmaw" ? "blastmaw (tosh maxluq)" : name, en: [name, spaced], al: [...new Set([name, spaced, ...extra])],
    r: t === "m" ? 0.6 : 1.0, h, heavy: true, fragile: false, color: t === "m" ? 0x6a5f55 : 0x777777, real: true,
    mymon: file, monH: h, monL: L || 0, house: t !== "m", walkin: false, fold3d: trap ? null : "horror", trapModel: trap };
  paletteBtn(key);
}

/* ---------- ⚠ tuzoq modellari personajni yiqitadi (tikan, qopqon) ---------- */
const NEW3D_HURT = { n_spike_trap_with_animation: 0.8, n_sci_fi_trap: 0.7, hor_spike_trap_01: 0.8 };
{ const base = simStep; simStep = function(dt){ base(dt);
  for (const th of things){ const f = NEW3D_HURT[th.kind]; if (!f || !th._monInst || !th.mesh.visible) continue;
    const p = th.mesh.position; hzHit(V3(p.x, p.y + Math.min(th.h || 1, 1.2) * 0.5, p.z), Math.max(0.3, th.r * f), th); } }; }

/* ---------- 🕺 Mixamo harakatlari (Running, Falling, Falling_Down) — oldindan o'girilgan kliplar ----------
   Birinchi ochilishda «Harakatlar» ro'yxatiga qo'shiladi. O'chirib tashlansa — qaytib qo'shilmaydi. */
async function newMovesLoad(){
  let done = []; try { done = JSON.parse(localStorage.getItem("chizma_newmoves_v1") || "[]"); } catch (e){}
  const list = await fetch(new URL("models/newmoves.json?v=2", document.baseURI).href).then(r => { if (!r.ok) throw new Error("newmoves " + r.status); return r.json(); });
  const ok = [], who = chars.find(c => c.letter === "A") || null;
  for (const k of list){
    if (done.includes(k.file) || clips.some(c => fbxNorm(c.file) === fbxNorm(k.file))) continue;
    k.id = ++clipSeq; k.name = "klip " + k.id;
    k.tracks.forEach(t => { t.assign = who; t.frames.forEach(f => { f.img = null; f.vis = !!f.vis; }); });
    clips.push(k); ok.push(k); done.push(k.file);
  }
  try { localStorage.setItem("chizma_newmoves_v1", JSON.stringify(done)); } catch (e){}
  if (ok.length){ renderClips(); saveClips(); fbxNames(); if (typeof checkScript === "function") checkScript();
    setMsg("vidMsg", "✔ Yangi harakatlar qo'shildi: " + ok.map(k => "«A " + k.file.replace(/_/g, " ") + "»").join(", ") + " — ssenariyda shunday yozing.", "ok"); }
}
setTimeout(() => { newMovesLoad().catch(e => console.warn("newmoves", e)); }, 1500);
