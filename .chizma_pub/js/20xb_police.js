/* ================= 👮 Police papkasi («Personajlar» bo'limida) =================
   Foydalanuvchi yuborgan modellar (brauzer uchun yengillashtirilgan): politsiyachilar (yuradi, avto-skelet bilan),
   mashinalar, bo'lim binosi (ustida/ichida yurish mumkin), tergov taxtasi. Ssenariyda ismi bilan: «swat 1 A ga yursin». */
const POL_LIST = [
  // [kalit, nom, tur, balandlik, eng uzun tomoni, blob, taxalluslar]
  ["pol_swat", "SWAT politsiyachi", "m", 1.85, 0, "4a446962ac346c5458ee530a4cdb7ecd", ["swat", "spetsnaz", "swat politsiyachi"]],
  ["pol_riot", "OMON politsiyachi", "m", 1.85, 0, "52016afe055b594fc6a64379f138c62f", ["omon", "riot", "riot police", "finnish riot police"]],
  ["pol_police", "Politsiyachi", "m", 1.8, 0, "feed54b61293b406409259a3c7ad29ec", ["police", "politsiyachi", "militsioner"]],
  ["pol_police2", "Politsiyachi 2", "m", 1.8, 0, "c5fdcc8d28f014c301a45c1fa1bd8220", ["police 2", "police_02", "politsiyachi 2"]],
  ["pol_cruiser", "Politsiya mashinasi (Illinois)", "p", 1.5, 5.2, "b06f2c8f4c5544875409b03755f28abc", ["police car", "politsiya mashinasi", "patrul mashina", "cruiser"]],
  ["pol_van", "SWAT furgoni", "p", 2.7, 6, "a749d6cb1aa02b426bbe65c0b4e1ba80", ["swat van", "furgon", "politsiya furgoni"]],
  ["pol_vaz2109", "VAZ-2109 politsiya", "p", 1.4, 4.1, "c106adebeb9871587a647c983ba89839", ["vaz 2109", "2109", "devyatka", "militsiya mashinasi"]],
  ["pol_vaz2101", "VAZ-2101 (Jiguli)", "p", 1.45, 4.1, "921c9bda1e68fb1684d288b534c63a87", ["vaz 2101", "2101", "jiguli", "kopeyka"]],
  ["pol_station", "Politsiya bo'limi binosi", "p", 18, 0, "3175ae1c71f2d52d46cc7008a6817527", ["police station", "politsiya bo'limi", "uchastka", "rpd"]],
  ["pol_board", "Tergov taxtasi", "p", 2, 0, "285a794f84616ef64d48cfe0600d908d", ["investigation board", "tergov taxtasi", "dalillar taxtasi"]]
];
FOLD3D.push(["police", "👮 Police"]);
for (const [key, uz, t, h, L, blob, al] of POL_LIST){
  if (KINDS[key]) continue; const file = "pol:" + key; MYMON_BLOB[file] = "/_blob/" + blob;
  KINDS[key] = { uz, en: [key.slice(4)], al: [...new Set([uz, ...al])], r: t === "m" ? 0.45 : 1.5, h, heavy: true, fragile: false, color: t === "m" ? 0x2a3550 : 0x50565e, real: true,
    mymon: file, monH: h, monL: L || 0, house: t !== "m", walkin: false, fold3d: "police", police: true };
}
// papka «Personajlar» bo'limida
{ const base = palFolder; palFolder = function(kind){ const k = KINDS[kind]; if (!k || !k.police) return base(kind);
  let d = document.getElementById("palF_police");
  if (!d){ d = document.createElement("details"); d.className = "cfold"; d.id = "palF_police"; d.open = false;
    d.innerHTML = `<summary>📁 Police <small></small></summary><div class="palette"></div>`;
    const sec = $("h-chars").closest("section"), folds = sec.querySelectorAll(":scope > details.cfold");
    (folds.length ? folds[folds.length - 1] : $("h-chars")).after(d); }
  return d; }; }
for (const [key] of POL_LIST) paletteBtn(key);

/* ================= 🩺 Doctor papkasi («Personajlar» bo'limida, Police papkasi tagida) =================
   Foydalanuvchi yuborgan shifokor modellari (skeleti yo'q → sahnada avto-skelet bilan yuradi). Ssenariyda: «doctor lab A ga yursin». */
const DOC_LIST = [
  ["doc_lab", "Doctor (lab)", 1.8, "9248126a9d789a2b202f8f150c5267b9", ["doctor lab", "doctor_lab", "laborant"]],
  ["doc_pinch", "Doctor Pinch", 1.75, "6f5cb3d8f3c1434defc0a29c3847c158", ["doctor pinch", "doctor_pinch", "pinch"]],
  ["doc_doutor", "Doutor (doctor)", 1.8, "28a00cccbe98ffa2298b96a7102ced49", ["doutordoctor", "doutor", "doktor"]],
  ["doc_sf", "Doctor (Sketchfab)", 1.8, "2d29d53debb230856c17444a23901b55", ["doctor sketchfab", "doctor weekly", "shifokor"]],
  ["doc_isabel", "Dr. Isabel", 1.7, "7b06a6bf748a6cf6a7afa3748082db11", ["dr isabel", "isabel", "doctor poison"]]
];
for (const [key, uz, h, blob, al] of DOC_LIST){
  if (KINDS[key]) continue; const file = "doc:" + key; MYMON_BLOB[file] = "/_blob/" + blob;
  KINDS[key] = { uz, en: [key.slice(4)], al: [...new Set([uz, "doctor", ...al])], r: 0.45, h, heavy: true, fragile: false, color: 0xe8eef2, real: true,
    mymon: file, monH: h, monL: 0, house: false, walkin: false, doctor: true };
}
{ const base = palFolder; palFolder = function(kind){ const k = KINDS[kind]; if (!k || !k.doctor) return base(kind);
  let d = document.getElementById("palF_doctor");
  if (!d){ d = document.createElement("details"); d.className = "cfold"; d.id = "palF_doctor"; d.open = false;
    d.innerHTML = `<summary>📁 Doctor <small></small></summary><div class="palette"></div>`;
    const pol = document.getElementById("palF_police");
    if (pol) pol.after(d); else $("h-chars").after(d); }
  return d; }; }
for (const [key] of DOC_LIST) paletteBtn(key);

/* ---------- 🏠 Yangi xonalar — «Shahar, binolar, uylar va xonalar» papkasiga (ichiga kirib suratga olsa bo'ladi) ---------- */
const ROOM2_LIST = [
  ["room_backrooms", "Backrooms (VR)", 3, "cb0498883c273ec066efdcf401d299a3", ["backrooms", "backrooms vr", "sariq xonalar"]],
  ["room_unreal01", "VR xona 01", 3.2, "2e72aa3d740c5013ade4d5e3e31bf2f8", ["unreal vr room", "unreal_vr_room_01", "vr xona"]]
];
for (const [key, uz, h, blob, al] of ROOM2_LIST){
  if (KINDS[key]) continue; const file = "rm:" + key; MYMON_BLOB[file] = "/_blob/" + blob;
  KINDS[key] = { uz, en: [key.slice(5)], al: [...new Set([uz, ...al])], r: 1.5, h, heavy: true, fragile: false, color: 0x6a6458, real: true,
    mymon: file, monH: h, monL: 0, house: true, walkin: true, fold3d: "bino" };
  paletteBtn(key);
}
