/* ================= 👻 "horor 3d model" papkasidagi modellar =================
   Foydalanuvchining kompyuteridagi "horor 3d model" papkasidan olingan modellar, fayl nomi bilan.
   Har biri brauzer uchun yengillashtirilgan (teksturalar 1024 px, juda og'ir to'rlar soddalashtirilgan).
   t: "m" — maxluq (yuradi, hujum qiladi: "alien_monster 1 A ga yursin")
      "p" — buyum/bino (qimirlamaydi, ichidan o'tib bo'lmaydi)
      "x" — xona/fon (ichiga kirib suratga olsa bo'ladi, to'qnashmaydi)
   h: sahnadagi balandligi (metr); 4-qiymat bo'lsa — eng uzun tomoni (qanotli ajdar kabi). */
const HOR_LIST = [
  ["alien_monster", "m", 1.6], ["monster", "m", 2.2], ["monster (1)", "m", 2.0], ["monster_2", "m", 2.3], ["monster_ignan", "m", 2.6],
  ["smily_horror_monster", "m", 1.7], ["scary_monster", "m", 1.5], ["swamp_monster", "m", 2.3],
  ["monster_starfish", "m", 0.5], ["red_dragon", "m", 3.5, 9], ["spinosaurus", "m", 5], ["crocodile_3d_model_free", "m", 0.6], ["nile_crocodile_swimming", "m", 0.8],
  ["hand_monster", "p", 2.0], ["home_monster", "p", 4], ["monster_plant", "p", 2.2], ["man_eating_venus_fly_trap", "p", 1.6], ["ultimate_monsters_pack", "p", 2.5, 9],
  ["animated_fire", "p", 1.0], ["car_burned_in_the_fire_old_car_samand", "p", 1.5], ["colorfull_water_well", "p", 2.2],
  ["door", "p", 2.2], ["door (1)", "p", 2.2], ["door__metal_30mb", "p", 2.4], ["door__prison_door_metal_old_-12mb", "p", 2.3], ["door_metal_door_window", "p", 2.2], ["wood_door_old_3d_scan", "p", 2.2],
  ["spike_trap_01", "p", 0.3], ["swing_trap", "p", 3], ["tank_trap", "p", 1.2], ["wooden__spike__barricad_3d_model_free", "p", 1.2],
  ["tree", "p", 6], ["water_tower", "p", 14], ["windmill_near_water", "p", 10], ["wall_yard_home-_17mb", "p", 3.5], ["generic_civil_service_vehicles_pack", "p", 3],
  ["snail_in_the_water", "p", 2.6], ["dragon_gate_inn_with_neon", "p", 10], ["hong_kong_monster_building_3", "p", 25], ["old_building", "p", 12], ["old_building_3d_scan", "p", 6],
  ["the_bathroom_free", "x", 4.3], ["the_billiards_room", "x", 6], ["the_great_drawing_room", "x", 5.7], ["the_morning_room", "x", 5.1], ["the_room", "x", 3.2],
  ["the_small_drawing_room", "x", 6.5], ["the_smoking_room", "x", 4.7], ["interogation_room", "x", 2.8], ["building_hallway", "x", 3.5],
  ["attic_monster_high", "x", 4], ["library_monster_high", "x", 5], ["swimming_pool_swim_water_sport", "x", 2.5],
  ["ocean_wave", "x", 3], ["texture_of_water_lilies_-_nenufares", "x", 0.3], ["free_-_skybox_fantasy_town", "x", 300]
];
const HOR_BLOB = {
  "alien_monster": "/_blob/401bc0bebe87a90291f2fb38f7440a6a",
  "animated_fire": "/_blob/be43b78af21607ffad0f281fdfe68c84",
  "attic_monster_high": "/_blob/4272a9edbb8a6f6b99245de59061b28a",
  "building_hallway": "/_blob/d86b6e7797316e4b7811335b4fa00bf3",
  "car_burned_in_the_fire_old_car_samand": "/_blob/d69fbff23b86811593981a7bb436dbc7",
  "colorfull_water_well": "/_blob/89008e8179e8ff420c173ae47a890226",
  "crocodile_3d_model_free": "/_blob/7fd21794f2344a32f6f699816511b7c1",
  "door": "/_blob/b52269b480af1db84ce1e492f299021e",
  "door (1)": "/_blob/b840810ed4ee649aed9723cb47113add",
  "door__metal_30mb": "/_blob/a4c270af3853857e65a979a64fe85044",
  "door__prison_door_metal_old_-12mb": "/_blob/19b89e43960ff5d9208fb48784df1090",
  "door_metal_door_window": "/_blob/afbbbbd1cd964731f1e9126543abab87",
  "dragon_gate_inn_with_neon": "/_blob/01acb7106294c5c8ee9c751bbf534ed3",
  "free_-_skybox_fantasy_town": "/_blob/6cfdd8aaca2ec28dc5c66aff1b6243f1",
  "generic_civil_service_vehicles_pack": "/_blob/362cea89f6a617634d34ff8e25d420f3",
  "hand_monster": "/_blob/abcc2cb63458f3dd972062d69e5a5547",
  "home_monster": "/_blob/f5e2ac222c76b3861778deaea79bedb2",
  "hong_kong_monster_building_3": "/_blob/3c10d8f2398179a9721027d37bd58290",
  "interogation_room": "/_blob/0e3b4f341e2968db0540b55fa0e46a30",
  "library_monster_high": "/_blob/4b3fd7b4323007366d8c7c8968a7a5d0",
  "man_eating_venus_fly_trap": "/_blob/b2f708a97bd48d6f72e3ce11b20c8035",
  "monster": "/_blob/3e26c66a9b63723ef2023829e72e9ed9",
  "monster (1)": "/_blob/49f7bf0e104f8eeeeea95e392988f370",
  "monster_2": "/_blob/5f0dbd623a3875dcea2f2b8f5c8424df",
  "monster_ignan": "/_blob/9734c0f19e095d7d01ee301eaa574d68",
  "monster_plant": "/_blob/db87ad57944b360dc8d56292f451e5bd",
  "monster_starfish": "/_blob/ffa8d9e6b304275df3a182a221ab7f91",
  "nile_crocodile_swimming": "/_blob/a67f0dd67214eae79c55d63a2460116d",
  "ocean_wave": "/_blob/52f0148f59125d061dd58e57b9a59ac8",
  "old_building": "/_blob/79ec2aa6d600983f457ef4b9cc021738",
  "old_building_3d_scan": "/_blob/52d4eb52b9af939562673b307f4cf647",
  "red_dragon": "/_blob/9a2d0bed9ab3834d0cde8f89b81e453c",
  "scary_monster": "/_blob/876c961e3dd717eb35637bae59e7cf83",
  "smily_horror_monster": "/_blob/ca7001e62f5d82439e5c18bcf12b04e8",
  "snail_in_the_water": "/_blob/7239798afe3de88b3adfa7842afa31e8",
  "spike_trap_01": "/_blob/88a4dbcba83019c06efc6fd18889ad29",
  "spinosaurus": "/_blob/43dd0ca42931ecc4bd360815c4562815",
  "swamp_monster": "/_blob/61c207eba013ff492e8c9366c1e0761c",
  "swimming_pool_swim_water_sport": "/_blob/2ab724c43af17a5062b384537ef83e69",
  "swing_trap": "/_blob/011040a31915f203fc3d1447113ef881",
  "tank_trap": "/_blob/2c6b45d11004e6fb67e33093663ad92d",
  "texture_of_water_lilies_-_nenufares": "/_blob/c1c2407d88b7b9f6b8e1c928c6f311c7",
  "the_bathroom_free": "/_blob/ac00612c67bae0138b2412fdac61f03f",
  "the_billiards_room": "/_blob/d57448220fdee6bc983307d50c17363d",
  "the_great_drawing_room": "/_blob/6abf5d7598ee95577ef805a267ace235",
  "the_morning_room": "/_blob/ae17e2a9a0f4f1900460b1d26c92fc74",
  "the_room": "/_blob/9244c3befe733098a63b4244f520a3a2",
  "the_small_drawing_room": "/_blob/7229bd1b1c889be121e9a1f50593f306",
  "the_smoking_room": "/_blob/d024dbb8fbee60461896231b1a9399f6",
  "tree": "/_blob/7ae0ff04b083d316d60dbbc4ade475a6",
  "ultimate_monsters_pack": "/_blob/56a104bb662533c2174c496bf5b8d3a1",
  "wall_yard_home-_17mb": "/_blob/eb7d6c638448cb3b6055fe62b1ee873f",
  "water_tower": "/_blob/7b85167c5be2348ff083ea0095c8daae",
  "windmill_near_water": "/_blob/a42e422a57de80d862d801246baa3cf0",
  "wood_door_old_3d_scan": "/_blob/01050f1f2d85b1262c69e8e1c7ed3ca7",
  "wooden__spike__barricad_3d_model_free": "/_blob/b87aaada68f75e25e284aa2c9c5a2740"
};   // fayl nomi -> yuklangan fayl manzili
/* ---------- papkalardan model qo'shish (umumiy) ----------
   grp: palitra papkasi; pre: kalit prefiksi (nomlar papkalar orasida takrorlansa ham to'qnashmaydi) */
const FOLD3D = [];
function fold3dAdd(grp, title, pre, list, blobs){
  FOLD3D.push([grp, title]);
  for (const [name, t, h, L] of list){
    const file = pre + ":" + name, key = (pre === "h" ? "hor" : pre) + "_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (!blobs[name] || KINDS[key]) continue;
    MYMON_BLOB[file] = blobs[name];
    const spaced = name.replace(/[_\-]+/g, " ").replace(/\s+/g, " ").trim();
    const al = [...new Set([name, spaced, name.replace(/[()]/g, "").trim(), spaced.replace(/[()]/g, "").replace(/\s+/g, " ").trim()])];
    KINDS[key] = { uz: name, en: [name], al, r: t === "m" ? 0.6 : 1.5, h, heavy: true, fragile: false, color: t === "m" ? 0x553344 : 0x6a6458, real: true,
      mymon: file, monH: h, monL: L || 0, house: t !== "m", walkin: t === "x", fold3d: grp };
  }
}
// palitra: har papka alohida bo'lim
{ const base = palFolder; palFolder = function(kind){ const k = KINDS[kind];
  if (!k || !k.fold3d) return base(kind);
  const id = "palF_" + k.fold3d; let d = document.getElementById(id);
  if (!d){ const root = $("palette"), title = (FOLD3D.find(f => f[0] === k.fold3d) || [0, k.fold3d])[1];
    d = document.createElement("details"); d.className = "cfold"; d.id = id; d.open = false;
    d.innerHTML = `<summary>${title} <small></small></summary><div class="palette"></div>`;
    const prev = [...root.children].filter(c => FOLD3D.some(f => "palF_" + f[0] === c.id)).pop();
    root.insertBefore(d, prev ? prev.nextSibling : root.firstChild); }
  return d; }; }
{ const pf = palFolders; palFolders = function(){ return FOLD3D.map(f => [f[0], f[1]]).concat(pf()); }; }

fold3dAdd("horror", "👻 horor 3d model", "h", HOR_LIST, HOR_BLOB);

/* ---------- 🏙 "shaxaxr 3d" papkasi ---------- */
const SHX_LIST = [
  ["littlest_neo_tokyo", "p", 4, 6], ["sketchfab_3d_editor_challenge_littlest_tokyo", "p", 4, 6], ["vaporwave_littlest_tokyo_-_3d_editor_challenge", "p", 4, 6],
  ["restaurant_in_the_morning_-_tokyo_japan", "x", 8], ["room", "x", 5], ["gaming_room", "x", 4, 9],
  ["futuristic_cable_car", "p", 3, 9], ["flak_18-36_88mm_anti-aircraft_cannon", "p", 2.2, 6], ["voc_ship_cannon", "p", 1, 2.2],
  ["moto_vespa", "p", 1.1], ["vespa_moto", "p", 1.1], ["tokyo_mailbox", "p", 1.5], ["the_handrails_for_a_elementary_school_in_tokyo", "p", 1.0],
  ["antique_bookcase_filled_with_items", "p", 2.2], ["chain_link_fence_low_poly_version", "p", 2.2], ["chain", "p", 0.3, 2], ["realistic_chain", "p", 0.2, 1.5],
  ["tree", "p", 8], ["tree (1)", "p", 6], ["tree (2)", "p", 7], ["tree_gn", "p", 10], ["tree_animate", "p", 4, 10], ["fantasy_tree_1", "p", 7]
];
const SHX_BLOB = {
  "antique_bookcase_filled_with_items": "/_blob/571978b52cf8a36c54fddc1a1c93c9ed",
  "chain": "/_blob/41b5364f79fafecb267a2a1a1e63a145",
  "chain_link_fence_low_poly_version": "/_blob/8323ed5b0a031b104556ebf58fcda2ea",
  "fantasy_tree_1": "/_blob/7217eec1c2ad1372f151148fde531636",
  "flak_18-36_88mm_anti-aircraft_cannon": "/_blob/04695b0fa271582753bd5a1b7f0e24ba",
  "futuristic_cable_car": "/_blob/9f30008a7b9e36e8034592ef61ed3459",
  "gaming_room": "/_blob/9a1836f4be3addc90de71f0919f80675",
  "littlest_neo_tokyo": "/_blob/9b299b4a9262f351616363f073567255",
  "moto_vespa": "/_blob/75357624bf6f6effb79cb2155b94486c",
  "realistic_chain": "/_blob/487d55d7d28967b941b1dfa88338131f",
  "restaurant_in_the_morning_-_tokyo_japan": "/_blob/a214add300f5188d6a2789bb2566e075",
  "room": "/_blob/320d684eaee6725891de796d0284e11f",
  "sketchfab_3d_editor_challenge_littlest_tokyo": "/_blob/8faabfea2928d4c13c0044610ed30ef2",
  "the_handrails_for_a_elementary_school_in_tokyo": "/_blob/def71e6d76ff0358c6dc8a88111b1e3c",
  "tokyo_mailbox": "/_blob/d692abff3bcbfa64c9b539609c96e233",
  "tree": "/_blob/c52b3bd301a00850884dd158b36731b2",
  "tree (1)": "/_blob/7f4040784f198d1504a10aafc8225542",
  "tree (2)": "/_blob/ffc92ef4f2dfc3a8658c2b20b3197e75",
  "tree_animate": "/_blob/1720e41fe9334a4629fdf708f6435c80",
  "tree_gn": "/_blob/1ab71ff257f6254f2eff98d6aad615e9",
  "vaporwave_littlest_tokyo_-_3d_editor_challenge": "/_blob/25faf9e1e4a424c04b3f2fcd99efa653",
  "vespa_moto": "/_blob/d9b4272e83fd06e78a841cd4e736d0a6",
  "voc_ship_cannon": "/_blob/844087776b988a83591197a19db68fa6"
};
fold3dAdd("shaxar", "🏙 shaxaxr 3d", "s", SHX_LIST, SHX_BLOB);

/* ---------- 🎨 "cartoon 3d" papkasi ---------- */
const CRT_LIST = [
  ["cartoon_cat", "m", 1.0], ["grog_the_adventurer", "m", 1.2],
  ["cartoon_plane", "p", 3, 8], ["cartoon_rifle", "p", 0.3, 1.0], ["cartoon_bushes", "p", 1, 6]
];
const CRT_BLOB = {
  "cartoon_bushes": "/_blob/dcd924faa12cfc4f00456285b56799fa",
  "cartoon_cat": "/_blob/d84f218f3d184eadc676f753cc2a14f9",
  "cartoon_plane": "/_blob/20306832c8280c63235fe95c43bd398f",
  "cartoon_rifle": "/_blob/5dd66e4546e492ba333fd7f16c76c952",
  "grog_the_adventurer": "/_blob/4757a9e762451403f1bf439c6caa1c4d"
};
fold3dAdd("cartoon", "🎨 cartoon 3d", "c", CRT_LIST, CRT_BLOB);

/* ---------- 🎵 "Sprunki" papkasi ----------
   Foydalanuvchi yuborgan 13 ta Sprunki modeli. Og'irlari (45–88 MB) soddalashtirilgan (~100k uchburchak, teksturalar 1024 px),
   yonga qaragan 4 tasi oldinga burilgan. Hammasi "m": yuradi, traektoriya bo'ylab harakatlanadi ("oren sprunki 1 A ga yursin"). */
const SPR_LIST = [
  ["oren_sprunki_1", "m", 1.4], ["raddy_sprunki_2", "m", 1.45], ["fun_bot_sprunki_4", "m", 1.4], ["simon_sprunki", "m", 1.5],
  ["sky_from_sprunki", "m", 1.4], ["sprunki_sus_sinner_edition_but_vineria", "m", 1.45], ["sprunki_3d_model_free", "m", 1.4],
  ["3d_sprunki_model_by_me", "m", 1.4], ["black_sprunki", "m", 1.7, 2.4], ["black_sprunki_1", "m", 1.5],
  ["sprunki_-_orange_oren_horror", "m", 1.5], ["sprunki_-_silver_clukr_horror", "m", 1.5], ["tunner_from_sprunki_toxic_3d", "m", 1.4, 2.0]
];
const SPR_BLOB = {
  "3d_sprunki_model_by_me": "/_blob/cdb83ba55d72bdbb8a68958c3efd6748",
  "black_sprunki": "/_blob/302f95b04bb317233f972d6345fa167e",
  "black_sprunki_1": "/_blob/61e37c37ce1602eddd4f0de873478885",
  "fun_bot_sprunki_4": "/_blob/483541918b03f83eedfaa9890ccac65d",
  "oren_sprunki_1": "/_blob/c31efcbfc3648a16cf68f2e9553e0ff8",
  "raddy_sprunki_2": "/_blob/9ad79e08dd04ea8d3d8482723c9cb1d6",
  "simon_sprunki": "/_blob/ec65fe0d0d2e6206247f7789242658e5",
  "sky_from_sprunki": "/_blob/400381cca228b5b3a5b26140d877e577",
  "sprunki_-_orange_oren_horror": "/_blob/c34091cfe174de7efd6f8a185d8e0649",
  "sprunki_-_silver_clukr_horror": "/_blob/a06e4d53cdd05861e159a819a1affa56",
  "sprunki_3d_model_free": "/_blob/774a9ca2d590710863d277599e707c2c",
  "sprunki_sus_sinner_edition_but_vineria": "/_blob/91114c478c961a6e83d44c77da168add",
  "tunner_from_sprunki_toxic_3d": "/_blob/2aebeb84f3ebb79f7d4be9d0b54cdffd"
};
fold3dAdd("sprunki", "🎵 Sprunki", "sp", SPR_LIST, SPR_BLOB);

/* ---------- 🏙 shahar, bino, uy va xona modellari — bitta papkada ---------- */
const BINO_FILES = ["h:home_monster", "h:dragon_gate_inn_with_neon", "h:hong_kong_monster_building_3", "h:old_building", "h:old_building_3d_scan", "h:water_tower", "h:windmill_near_water",
  "h:wall_yard_home-_17mb", "h:free_-_skybox_fantasy_town", "h:the_bathroom_free", "h:the_billiards_room", "h:the_great_drawing_room", "h:the_morning_room", "h:the_room", "h:the_small_drawing_room",
  "h:the_smoking_room", "h:interogation_room", "h:building_hallway", "h:attic_monster_high", "h:library_monster_high", "h:swimming_pool_swim_water_sport",
  "s:littlest_neo_tokyo", "s:sketchfab_3d_editor_challenge_littlest_tokyo", "s:vaporwave_littlest_tokyo_-_3d_editor_challenge", "s:restaurant_in_the_morning_-_tokyo_japan", "s:room", "s:gaming_room",
  "b_building", "b_buildings", "b_derelict", "b_highrise", "b_scan"];
FOLD3D.unshift(["bino", "🏙 Shahar, binolar, uylar va xonalar"]);
for (const kind of Object.keys(KINDS)){ const k = KINDS[kind]; if (k.mymon && BINO_FILES.includes(k.mymon)) k.fold3d = "bino"; }
{ const old = document.getElementById("palF_myhouse"); if (old) old.remove(); }   // eski "🏠 Uylar" papkasi endi shu yerga qo'shildi
/* ---------- ⚠ tuzoqqa o'xshash modellar — "Tuzoqlar" bo'limiga ---------- */
const TRAP_FILES = ["h:tank_trap", "h:spike_trap_01", "h:swing_trap", "h:wooden__spike__barricad_3d_model_free"];
for (const kind of Object.keys(KINDS)){ const k = KINDS[kind]; if (k.mymon && TRAP_FILES.includes(k.mymon)){ k.trapModel = true; k.fold3d = null; } }
{ const base = palFolder; palFolder = function(kind){ const k = KINDS[kind];
  if (!k || !k.trapModel) return base(kind);
  let d = document.getElementById("palF_trapmodel");
  if (!d){ const pal = $("trpPal"), host = pal ? pal.closest("details") : null; d = document.createElement("details"); d.className = "cfold"; d.id = "palF_trapmodel"; d.open = false;
    d.innerHTML = `<summary>📁 Tuzoq 3D modellari <small></small></summary><div class="palette"></div>`;
    if (host) host.after(d); else $("palette").appendChild(d); }
  return d; }; }
for (const kind of Object.keys(KINDS)) if (KINDS[kind].fold3d || KINDS[kind].trapModel) paletteBtn(kind);

/* ---------- 🧭 Traektoriya: yangi maxluqlar papka bo'yicha + qidiruv ---------- */
{ const base = trWhoOpts; trWhoOpts = function(){
    const kindsOf = f => Object.keys(KINDS).filter(k => KINDS[k].mymon && !KINDS[k].house && (f ? KINDS[k].fold3d === f : !KINDS[k].fold3d));
    const grp = (label, ks) => ks.length ? `<optgroup label="${label}">` + ks.map(k => `<option value="MN:${k}">${KINDS[k].uz}</option>`).join("") + `</optgroup>` : "";
    let a = base().replace(/<optgroup label="👹 Yangi monster">[\s\S]*?<\/optgroup>/, "");
    a += grp("👹 Yangi monster", kindsOf(null));
    for (const [f, title] of FOLD3D) a += grp(title + " — maxluqlar", kindsOf(f));
    return a; }; }
const TRQ = { q: "" };
const trNorm = s => String(s || "").toLowerCase().replace(/[_\-()'‘’`]+/g, " ").replace(/\s+/g, " ").trim();
function trFilter(){
  const s = $("trWho"); if (!s) return; const q = trNorm(TRQ.q), prev = s.value;
  let n = 0;
  if (q){ for (const o of [...s.querySelectorAll("option")]){ const txt = trNorm(o.textContent + " " + (o.parentElement.label || "")); if (q.split(" ").every(w => txt.includes(w))) n++; else o.remove(); }
    for (const g of [...s.querySelectorAll("optgroup")]) if (!g.children.length) g.remove(); }
  else n = s.options.length;
  s.value = prev; if (!s.value && s.options.length) s.selectedIndex = 0;
  const c = $("trQn"); if (c) c.textContent = q ? (n ? n + " ta" : "topilmadi") : "";
  s.dispatchEvent(new Event("trfilter"));
}
{ const base = trWhoRefresh; trWhoRefresh = function(){ base(); trFilter(); }; }
{ const s = $("trWho"), lab = s && s.parentElement;
  if (lab){ const box = document.createElement("label"); box.className = "trk"; box.style.cssText = "display:inline-flex;align-items:center;gap:4px";
    box.innerHTML = `🔍 <input id="trQ" type="search" placeholder="Qidirish: monster, cat, tree…" style="width:170px" aria-label="Kim ro'yxatidan qidirish"> <small id="trQn" style="opacity:.7"></small>`;
    lab.parentElement.insertBefore(box, lab);
    const inp = box.querySelector("input");
    inp.addEventListener("input", () => { TRQ.q = inp.value; trWhoRefresh(); });
    inp.addEventListener("keydown", e => { if (e.key === "Enter"){ e.preventDefault(); s.focus(); } if (e.key === "Escape"){ inp.value = ""; TRQ.q = ""; trWhoRefresh(); } });
    // ro'yxat ochilganda eski kod uni qayta quradi — filtrni yana qo'llaymiz
    s.addEventListener("focus", trFilter); s.addEventListener("pointerdown", trFilter); }
  trWhoRefresh(); if (typeof trList === "function") trList(); }
