/* ================= 🔫 «Qurollar» papkasi (Narsalar bo'limida) =================
   Foydalanuvchi yuborgan qurollar (brauzer uchun yengillashtirilgan, yerda tabiiy yotadigan qilib burilgan) +
   boshqa papkalardagi qurolga o'xshash modellar (cartoon_rifle, to'plar, keyin yuklanganlar ham) shu yerga ko'chiriladi.
   Qurollar qimirlamaydigan buyum (prop): sahnaga qo'yiladi, personaj qo'liga oladi — "A desert eagle 1 ni olsin".
   Foydalanuvchi 📂 bilan o'zi boshqa papkaga ko'chirgan bo'lsa — uning tanlovi saqlanadi. */
const WPN_LIST = [
  // [kalit, nom, eng uzun tomoni (m), blob, taxalluslar]
  ["q_desert_eagle", "Desert Eagle to'pponcha", 0.27, "f69c512f827597c9b73cf399e3c83bcf", ["desert eagle", "desert_eagle_gun", "deagle", "to'pponcha"]],
  ["q_walther_p88", "Walther P88 to'pponcha", 0.19, "e73c1299e900eee743e2680f36c560f8", ["walther", "walther p88", "walther_p88_gun", "pistolet"]],
  ["q_laser_gun", "Lazer qurol", 0.36, "c4db9a4610344c0c2a277554988f6633", ["laser gun", "laser_gun", "lazer", "blaster"]],
  ["q_m4a1", "M4A1 avtomat", 0.86, "4d584117a104b3c7b90948f8f1b75e87", ["m4a1", "gun_m4a1", "avtomat", "miltiq"]],
  ["q_tommy_gun", "Tommy gun", 0.85, "85657b487c9802103c5b86e92c75de92", ["tommy gun", "tactical tommy gun", "tactical_tommy_gun", "tommi"]],
  ["q_cool_sword", "Lazer qilich (cool sword)", 1.1, "b0d88875c2c263e2abb052bcc58afd01", ["cool sword", "cool_sword", "yashil qilich"]],
  ["q_persian_sword", "Fors qilichi", 1.0, "d6031bad60bf1ae9a8835ccda49097f4", ["persian sword", "persian_sword", "shamshir", "qilich"]],
  ["q_m9_bayonet", "M9 bayonet pichoq", 0.31, "f51e6019488d525ecddd0e23e161c232", ["m9 bayonet", "m9_bayonet_knife", "bayonet", "pichoq", "xanjar"]],
  ["q_m9_gold", "M9 bayonet (oltin bosh suyak)", 0.31, "11df13ea6fe87181dae3a7a5382ce203", ["m9 bayonet gold", "gold bayonet", "oltin pichoq", "m9_bayonet_gold_scull_standoff2"]]
];
FOLD3D.unshift(["qurol", "🔫 Qurollar"]);
for (const [key, uz, L, blob, al] of WPN_LIST){
  if (KINDS[key]) continue; const file = "q:" + key; MYMON_BLOB[file] = "/_blob/" + blob;
  KINDS[key] = { uz, en: [al[0]], al: [...new Set([uz, ...al])], r: Math.max(0.15, L / 2), h: 0.08, heavy: false, fragile: false, color: 0x3a3d42, real: true,
    mymon: file, monH: 0.08, monL: L, house: true, walkin: false, fold3d: "qurol", weapon: true };
  paletteBtn(key);
}
// boshqa papkalardagi qurollar: nomi qurolga o'xshasa (tuzoq va yuradigan maxluqlar bundan mustasno)
const WPN_RE = /\b(gun|guns|pistol|rifle|revolver|shotgun|sniper|smg|ak ?47|m4a1|m16|uzi|glock|deagle|desert eagle|tommy|musket|sword|katana|knife|dagger|bayonet|machete|blade|axe|cannon|blaster|bazooka|rpg|grenade|qilich|pichoq|miltiq|to'?pponcha|pistolet|avtomat|xanjar|shamshir|qurol|bolta|zambarak|to'p otar)\b/i;
function wpnLike(kind){
  const k = KINDS[kind]; if (!k || k.weapon) return !!(k && k.weapon);
  if (k.trapModel || k.car || k.tree || (k.mymon && !k.house)) return false;
  const txt = [k.uz, ...(k.en || []), ...(k.al || []), k.mymon || ""].join(" ").toLowerCase().replace(/^[a-z]+:/, "").replace(/[_\-]+/g, " ");
  return WPN_RE.test(txt);
}
function wpnMark(kind){ const k = KINDS[kind]; if (!k) return false; if (!wpnLike(kind)) return false; k.weapon = true; k.fold3d = "qurol"; return true; }
// keyin qo'shiladigan (bulutdan yuklangan) modellar ham
{ const base = palFolder; palFolder = function(kind){ if (!(PMV.moves && PMV.moves[kind])) wpnMark(kind); return base(kind); }; }
// hozir boshqa papkada turgan tugmalarni ko'chiramiz
function wpnMoveExisting(){
  const qf = palFolder("q_desert_eagle"), box = qf && qf.querySelector(".palette"); if (!box) return 0;
  let n = 0;
  for (const kind of Object.keys(KINDS)){
    if (KINDS[kind].weapon && KINDS[kind].mymon && KINDS[kind].mymon.startsWith("q:")) continue;
    if (PMV.moves && PMV.moves[kind]) continue;          // foydalanuvchi o'zi joylagan
    if (!wpnMark(kind)) continue;
    const b = document.querySelector(`#palette button[data-kind="${CSS.escape(kind)}"]`);
    if (!b || b.parentElement === box) continue;
    const from = b.closest("details.cfold"); box.appendChild(b); n++;
    if (from && typeof pmvCount === "function") pmvCount(from);
  }
  if (typeof pmvCount === "function") pmvCount(qf);
  return n;
}
wpnMoveExisting();
setTimeout(wpnMoveExisting, 4000);   // bulutdan kech kelgan modellar uchun
// Claude ssenariyda qurollarni bilsin
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
    const names = Object.keys(KINDS).filter(k => KINDS[k].weapon).map(k => KINDS[k].al[1] || KINDS[k].uz).join(", ");
    const add = `🔫 Qurollar (buyum — o'zi harakat qilmaydi, personaj qo'liga oladi): ${names}. Masalan: "A desert eagle 1 ni olsin", "B persian sword 1 ni olsin", "A m4a1 1 ni B ga uloqtirsin".\n\n`;
    return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }
