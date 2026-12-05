/* ================= Rasmdan model: a photo becomes an editable 3D model ================= */
const IMG = { file: null, bmp: null, w: 0, h: 0, busy: false, ac: null, mode: "hajm", rr: null };
const SHAPE_ALIAS = { roundbox: "yumkub", rounded_box: "yumkub", lathe: "aylanma", revolve: "aylanma", box: "kub", cube: "kub", sphere: "shar", ball: "shar", cylinder: "silindr", cone: "konus", pyramid: "piramida", torus: "halqa", ring: "halqa", capsule: "kapsula", plane: "tekislik", rock: "ikosfera", icosphere: "ikosfera", star: "yulduz" };
function imgLoad(file){
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); im.naturalWidth ? res(im) : rej(new Error("bo'sh rasm")); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error("bu formatdagi rasmni brauzer ocha olmadi (JPG, PNG yoki WEBP yuklang)")); };
    im.src = url;
  });
}
function imgCanvas(src, max){
  const s = Math.min(1, max / Math.max(src.naturalWidth || src.width, src.naturalHeight || src.height));
  const cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round((src.naturalWidth || src.width) * s)); cv.height = Math.max(1, Math.round((src.naturalHeight || src.height) * s));
  cv.getContext("2d").drawImage(src, 0, 0, cv.width, cv.height); return cv;
}
const toBlob = (cv, type, q) => new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error("rasmni tayyorlab bo'lmadi")), type, q));
async function imgPick(file){
  if (!file) return;
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name)){ setMsg("imgMsg", "Bu rasm emas. JPG, PNG yoki WEBP fayl tanlang.", "err"); return; }
  if (file.size > 40e6){ setMsg("imgMsg", "Rasm juda katta (40 MB dan ortiq).", "err"); return; }
  try {
    const im = await imgLoad(file); IMG.file = file; IMG.bmp = im; IMG.w = im.naturalWidth; IMG.h = im.naturalHeight;
    const pv = $("imgPrev"); pv.src = imgCanvas(im, 240).toDataURL("image/jpeg", 0.85); pv.hidden = false;
    $("imgGo").disabled = false; $("modBox").open = true;
    setMsg("imgMsg", "Rasm tayyor (" + IMG.w + "×" + IMG.h + "). «✨ Modelni yasash»ni bosing.", "ok");
  } catch (e){ IMG.bmp = null; $("imgGo").disabled = true; setMsg("imgMsg", "Rasm ochilmadi: " + e.message, "err"); }
}
function imgSetMode(m){ IMG.mode = m; document.querySelectorAll("#imgMode button").forEach(b => b.setAttribute("aria-pressed", b.dataset.m === m)); $("imgAiRow").hidden = m !== "ai";
  setMsg("imgMsg", m === "hajm" ? "Rasmdagi narsa fondan ajratiladi va yumaloq 3D tanaga aylanadi; ustiga rasmning o'zi tushadi — rasmdagidek ko'rinadi va har tomondan hajmli." : m === "ai" ? "Claude rasmga qarab narsani 3D shakllardan (yumaloq kub, aylanma profil, shar…) yig'adi: har bir bo'lagini alohida tahrirlaysiz." : "Rasmning o'zi orqa fonidan qirqib olinib, yupqa 3D kesma (karton figura) qilinadi.", "ok"); }
function imgBusy(on, txt){ IMG.busy = on; $("imgGo").disabled = on || !IMG.bmp; $("imgStop").hidden = !on; $("imgPick").disabled = on; if (txt) setMsg("imgMsg", txt, on ? "" : "ok"); }

/* --- shared: finite numbers, clamps --- */
const fin = (v, d) => (typeof v === "number" && isFinite(v)) ? v : (typeof v === "string" && isFinite(+v) && v.trim() !== "" ? +v : d);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function vec3(a, d, lo, hi){ if (typeof a === "number") a = [a, a, a]; if (!Array.isArray(a)) a = d; return [0, 1, 2].map(i => clamp(fin(a[i], d[i]), lo, hi)); }
function hexCol(c){
  if (Array.isArray(c) && c.length >= 3){ const unit = c.slice(0, 3).every(v => fin(v, 0) <= 1); return "#" + c.slice(0, 3).map(v => clamp(Math.round(fin(v, 0.5) * (unit ? 255 : 1)), 0, 255).toString(16).padStart(2, "0")).join(""); }
  let s = String(c || "").trim().toLowerCase(); if (!s.startsWith("#")) s = "#" + s;
  if (/^#[0-9a-f]{3}$/.test(s)) s = "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
  if (/^#[0-9a-f]{8}$/.test(s)) s = s.slice(0, 7);
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  try { const k = new THREE.Color(String(c)); return "#" + k.getHexString(); } catch (e){ return "#8a8a8a"; }
}
function cleanPart(q){
  if (!q || typeof q !== "object") return null;
  let sh = String(q.shape || q.type || "").toLowerCase().trim(); sh = SHAPE_ALIAS[sh] || sh;
  if (!SHAPES[sh] || SHAPES[sh].hidden && !SHAPES[sh].ai) return null;
  const S = SHAPES[sh], pin = q.p && typeof q.p === "object" ? q.p : {}, p = {};
  if ("seg" in S.p){ const lo = sh === "piramida" || sh === "yulduz" ? 3 : 1, hi = sh === "kub" || sh === "tekislik" ? 8 : sh === "ikosfera" ? 4 : 64; p.seg = Math.round(clamp(fin(pin.seg, S.p.seg), lo, hi)); if (sh === "shar" || sh === "silindr" || sh === "konus" || sh === "halqa" || sh === "aylanma") p.seg = Math.max(p.seg, 24); }
  if ("top" in S.p) p.top = clamp(fin(pin.top, 1), 0, 2);
  if ("tube" in S.p) p.tube = clamp(fin(pin.tube, S.p.tube), 0.05, 0.95);
  if (sh === "aylanma"){ const pr = Array.isArray(pin.prof) ? pin.prof : Array.isArray(q.prof) ? q.prof : null; p.prof = (pr || S.p.prof).slice(0, 24).map(a => Array.isArray(a) ? [+clamp(fin(a[0], 0), 0, 1).toFixed(3), +clamp(fin(a[1], 0), 0, 1).toFixed(3)] : null).filter(Boolean); if (p.prof.length < 2) p.prof = S.p.prof; }
  let sc = vec3(q.scale ?? q.size, [1, 1, 1], -60, 60).map(v => Math.sign(v || 1) * Math.max(0.004, Math.abs(v)));
  let rot = vec3(q.rot ?? q.rotation, [0, 0, 0], -100, 100);
  if (rot.some(v => Math.abs(v) > 6.4)) rot = rot.map(v => v * DEG);           // degrees given by mistake
  return { shape: sh, p, color: hexCol(q.color), rough: clamp(fin(q.rough ?? q.roughness, 0.6), 0, 1), metal: clamp(fin(q.metal ?? q.metalness, 0), 0, 1),
    glow: !!q.glow, opacity: clamp(fin(q.opacity, 1), 0.1, 1), flat: !!q.flat, pos: vec3(q.pos ?? q.position, [0, 0.5, 0], -80, 80), rot, scale: sc };
}
// scale to the wanted height, stand on the ground, centre on x/z, then move to the view centre
function placeParts(list, height, at){
  const tmp = list.map(d => partMesh(d)), g = new THREE.Group(); tmp.forEach(m => g.add(m)); g.updateMatrixWorld(true);
  let b = new THREE.Box3().setFromObject(g); const sz = b.getSize(V3());
  const want = height > 0 ? height : clamp(sz.y || 1, 0.15, 25), k = clamp(want / Math.max(sz.y, 1e-3), 1e-3, 1e3);
  const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
  for (const d of list){ d.pos = [ (d.pos[0] - cx) * k + at.x, (d.pos[1] - b.min.y) * k, (d.pos[2] - cz) * k + at.z ].map(v => +v.toFixed(4)); d.scale = d.scale.map(v => +(v * k).toFixed(4)); d.rot = d.rot.map(v => +v.toFixed(4)); }
  tmp.forEach(m => { m.geometry.dispose(); m.material.dispose(); });
  return { w: sz.x * k, h: sz.y * k, d: sz.z * k };
}
function imgFrame(dim, at){
  const r = Math.max(dim.w, dim.h, dim.d, 0.3), c = V3(at.x, dim.h / 2, at.z), dist = r / Math.tan(camera.fov * DEG / 2) * 0.95 + r * 0.6;
  const blockers = [...cast.map(k => [k.pos, 0.45]), ...things.map(t => [t.pos, (t.r || 0.5)])];
  const segD = (p, q, o) => { const d = q.clone().sub(p), t = clamp(V3(o.x - p.x, 0, o.z - p.z).dot(V3(d.x, 0, d.z)) / Math.max(1e-6, d.x * d.x + d.z * d.z), 0, 1); return Math.hypot(p.x + d.x * t - o.x, p.z + d.z * t - o.z); };
  let best = null, bestScore = -1e9;
  for (const yd of [25, -25, 0, 45, -45, 70, -70, 110, -110, 150, -150, 180]){
    const y = yd * DEG, pos = V3(c.x + Math.sin(y) * dist * 0.94, c.y + dist * 0.33, c.z + Math.cos(y) * dist * 0.94);
    let hit = 0; for (const [p, rr] of blockers) if (Math.hypot(p.x - c.x, p.z - c.z) > 0.2 && segD(pos, c, p) < rr + 0.15) hit++;
    const score = -hit * 10 - Math.abs(yd) / 100; if (score > bestScore){ bestScore = score; best = pos; }
  }
  controls.target.copy(c); camera.position.copy(best); camera.lookAt(c); controls.update && controls.update();
}
function imgSpot(rad){
  const base = controls.target.clone().setY(0);
  for (let i = 0; i < 40; i++){ const a = i * 2.4, r = i === 0 ? 0 : 0.5 + i * 0.3, p = base.clone().add(V3(Math.cos(a) * r, 0, Math.sin(a) * r));
    if (things.every(t => Math.hypot(t.pos.x - p.x, t.pos.z - p.z) > (t.r || 0.5) + rad + 0.25) && cast.every(c => Math.hypot(c.pos.x - p.x, c.pos.z - p.z) > rad + 0.55)
      && MOD.parts.every(m => Math.hypot(m.position.x - p.x, m.position.z - p.z) > rad + 0.2 + Math.max(Math.abs(m.scale.x), Math.abs(m.scale.z)) * 0.5)) return p; }
  return base;
}
function imgCommit(list, name, height){
  const dim = placeParts(list, height, V3(0, 0, 0)), at = imgSpot(Math.max(dim.w, dim.d) / 2);
  for (const d of list){ d.pos[0] = +(d.pos[0] + at.x).toFixed(4); d.pos[2] = +(d.pos[2] + at.z).toFixed(4); }
  modPush(); const keep = MOD.parts.map(m => partData(m));
  modLoad(keep.concat(list)); modSelect(null); modUi();
  if (name && !$("modName").value.trim()) $("modName").value = String(name).slice(0, 40);
  imgFrame(dim, at); $("modBox").open = true;
  return dim;
}

/* --- mode 1: Claude looks at the photo and builds it from primitives --- */
const IMG_SHAPES_DOC = `Primitivlar (birlik o'lchamlari, scale ularni ko'paytiradi; hammasi markazda turadi):
- "kub": 1×1×1 quti. p.seg 1-8 (odatda 1).
- "shar": diametri 1 shar. p.seg 20-48.
- "silindr": diametri 1, balandligi 1, o'qi Y. p.top = tepa radiusi nisbati (0 = konus, 1 = silindr, 0.6 = kesik konus). p.seg 20-48 (6 = olti qirrali).
- "konus": asos diametri 1, balandligi 1, uchi +Y tomonda. p.seg.
- "piramida": p.seg qirrali asos (4 = to'rtburchak), asos radiusi 0.6, balandligi 1, uchi +Y.
- "halqa": tor (bublik), markaziy radiusi 0.4, XY tekisligida turgan (teshigi Z bo'ylab), naycha radiusi 0.4*p.tube. Masalan g'ildirak shinasi: rot [0, 1.5708, 0].
- "kapsula": diametri 0.6, umumiy balandligi 1.2, o'qi Y. Qo'l-oyoq, barmoq, shoxlar uchun juda qulay.
- "tekislik": 1×1 yupqa tekislik, XZ tekisligida (gorizontal).
- "ikosfera": diametri ~1 qirrali tosh. p.seg 1-4.
- "yumkub": yumaloq qirrali quti 1×1×1, p.tube = qirra yumaloqligi (0.1 = biroz, 0.5 = juda yumaloq, 0.95 = deyarli ellipsoid). Tana, kiyim, mashina kuzovi, bosh, oyoq kiyim, mebel uchun ENG yaxshi asos — oddiy "kub"dan ko'ra tabiiy ko'rinadi.
- "aylanma": aylanma jism (vaza, shisha, kosa, bosh, tana, qo'ziqorin, daraxt tanasi). p.prof = [[r,y],...] 3–16 nuqta, pastdan tepaga, r = radius (0..1, 1 = diametri 1), y = balandlik (0..1); o'qi Y. Masalan shisha: [[0,0],[0.5,0],[0.5,0.6],[0.2,0.75],[0.18,1],[0,1]].
- "yulduz": XY tekisligida 5 burchakli yulduz, radiusi 0.5, qalinligi 0.26. p.seg = burchaklar soni, p.tube = ichki radius nisbati.
Transformatsiya tartibi: avval scale, keyin rot (Euler XYZ, RADIANDA), keyin pos. Uzun narsani yotqizish: silindr X bo'ylab = rot [0,0,1.5708]; Z bo'ylab = rot [1.5708,0,0].`;
function imgPrompt(){
  const hh = +$("imgH").value;
  return `Sen 3D modelchisan. Rasmdagi ASOSIY narsani (fon, pol, osmon, yozuvlarni EMAS) quyidagi primitivlardan yig'ilgan 3D model qilib qayta yarat. Model rasmdagiga iloji boricha O'XSHASH bo'lishi kerak: shakli, nisbatlari, ranglari, mayda detallari.

${IMG_SHAPES_DOC}

Koordinatalar: metr, Y yuqoriga, model old tomoni +Z ga (tomoshabinga) qaragan, oyoqlari/asosi y=0 da, markazi x=0, z=0.
Qoidalar:
1. Avval rasmni tahlil qil: narsa nima, real o'lchami taxminan qancha${hh > 0 ? " (foydalanuvchi balandlikni " + hh + " m deb berdi)" : ""}, qaysi qismlardan iborat.
2. 40–120 ta bo'lak ishlat. Avval katta hajmlar (tana, bosh, kuzov) — "yumkub", "aylanma", cho'zilgan "shar" (ellipsoid) bilan silliq va tabiiy qilib; keyin o'rta qismlar (qo'l, oyoq, quloq, eshik, g'ildirak); keyin MAYDA DETALLAR (ko'z oqi + qorachig'i + yaltirashi, qosh, burun, og'iz, tugmalar, cho'ntak, chok, fara, oyna, naqsh, soch tutamlari, barmoqlar). Detallar o'xshashlikni beradi — ularni tashlab ketma.
2b. Organik shakllarni (hayvon, odam, meva) bitta kubdan emas, bir nechta bir-biriga kirib turgan ellipsoid/kapsula/yumkub'dan haykaltaroshdek yig'.
3. Bo'laklar bir-biriga tegib yoki biroz kirib tursin — havoda osilib qolgan bo'lak bo'lmasin.
4. Simmetrik qismlar (ko'z, qo'l, oyoq, g'ildirak) x bo'yicha aniq ko'zgu nusxa bo'lsin.
5. Ranglarni rasmning O'ZIDAN ol (sRGB hex, masalan "#c8452e"); oq-qora yoki o'rtacha kulrangga aylantirma. Soyadagi qismlar uchun ham asl rangini ber.
6. Material: rough 0-1 (mato/teri 0.8-0.95, plastik 0.4, shisha/laklangan 0.1-0.25), metal 0-1 (faqat haqiqiy metall 0.8-1), opacity (shisha 0.35-0.6), glow true faqat chiroq/ekran/olov uchun. Kubik (pikselli/low-poly) uslubdagi narsa bo'lsa flat: true.
7. Rasm qaysi burchakdan olinganini "view" da ber: yaw = old tomondan necha gradus o'ngga burilib qaralgan (0 = to'g'ri old, 90 = o'ng yon), pitch = yuqoridan qarash gradusi.

FAQAT JSON qaytar, izohsiz, kod blokisiz:
{"name":"qisqa o'zbekcha nom","height_m":raqam,"view":{"yaw":raqam,"pitch":raqam},"parts":[{"shape":"kub","pos":[x,y,z],"rot":[rx,ry,rz],"scale":[sx,sy,sz],"color":"#rrggbb","rough":0.6,"metal":0,"opacity":1,"glow":false,"flat":false,"p":{}}]}`;
}
function imgRefinePrompt(prev){
  return `Sen 3D modelchisan. 1-RASM — asl narsa. 2-RASM — sening oldingi 3D modeling xuddi shu burchakdan render qilingani (kulrang fonda). 3-RASM — o'sha model o'ng yon tomondan (qalinligi, chuqurligi, bo'laklar old-orqa joylashuvini tekshirish uchun).
Ikkalasini diqqat bilan solishtir va modelni TUZAT: nisbatlar (bosh/tana/oyoq kattaligi), joylashuv, burchaklar, ranglar farqi, yetishmayotgan detallar (ko'z, qosh, og'iz, tugma, naqsh, oyna, g'ildirak...), ortiqcha yoki havoda qolgan bo'laklar.
Detallar yetishmasa qo'sh (jami 40–130 bo'lak). Burchakli "kub" o'rniga silliq "yumkub"/"aylanma"/ellipsoid ishlat. Rasmdagi narsaga YANADA o'xshash bo'lsin.

${IMG_SHAPES_DOC}
Koordinatalar: metr, Y yuqoriga, old tomoni +Z, asosi y=0.

Oldingi model JSON:
${JSON.stringify(prev)}

FAQAT tuzatilgan TO'LIQ JSON qaytar (xuddi shu sxema: name, height_m, view, parts), izohsiz, kod blokisiz.`;
}
function parseJsonLoose(t){
  if (t && typeof t === "object") return t;
  let s = String(t || "").replace(/```(?:json)?/gi, "").trim();
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw Object.assign(new Error("javobda JSON topilmadi"), { code: "bad_json" });
  s = s.slice(a, b + 1);
  try { return JSON.parse(s); } catch (e){
    try { return JSON.parse(s.replace(/,\s*([}\]])/g, "$1").replace(/\/\/[^\n]*/g, "")); } catch (e2){ throw Object.assign(new Error("javob JSON emas"), { code: "bad_json" }); }
  }
}
function cleanModel(v){
  const raw = Array.isArray(v) ? v : (v && (v.parts || v.model && v.model.parts)) || [];
  const parts = raw.slice(0, 180).map(cleanPart).filter(Boolean);
  if (parts.length < 2) throw Object.assign(new Error("model bo'laklari chiqmadi"), { code: "empty" });
  const vw = v && v.view || {};
  return { name: String(v && v.name || "rasmdagi model").replace(/[<>]/g, "").slice(0, 40), height: clamp(fin(v && (v.height_m ?? v.height), 0), 0, 60), view: { yaw: clamp(fin(vw.yaw, 20), -180, 180), pitch: clamp(fin(vw.pitch, 12), -60, 89) }, parts };
}
async function askClaude(sample, prompt, images, label){
  const ac = new AbortController(); IMG.ac = ac;
  let n = 0;
  const r = await sample(prompt, { images, modelTier: "complex", signal: ac.signal, cache: false,
    onText: ({ text }) => { const L = (text || "").length; if (L - n > 200 || n === 0){ n = L; setMsg("imgMsg", label + (L > 20 ? " — " + L + " belgi yozildi…" : " — rasmni ko'ryapti…")); } } });
  if (r && r.truncated) throw Object.assign(new Error("javob uzilib qoldi"), { code: "truncated" });
  return parseJsonLoose(r && r.text);
}
// render the parts from the photo's angle, for the refine pass
function imgRenderParts(list, view){
  if (!IMG.rr){ IMG.rr = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); IMG.rr.setSize(512, 512, false); IMG.rr.outputEncoding = THREE.sRGBEncoding; IMG.rr.shadowMap.enabled = true; }
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0xd8d8d8);
  sc.add(new THREE.HemisphereLight(0xffffff, 0x777777, 0.75)); const sun = new THREE.DirectionalLight(0xffffff, 0.85); sun.position.set(3, 6, 5); sc.add(sun);
  const g = new THREE.Group(); list.forEach(d => g.add(partMesh(d))); sc.add(g); g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g), c = b.getCenter(V3()), r = b.getSize(V3()).length() / 2 || 1;
  const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 1000), yw = view.yaw * DEG, pt = view.pitch * DEG, dist = r / Math.sin(17.5 * DEG) * 1.05;
  cam.position.set(c.x + Math.sin(yw) * Math.cos(pt) * dist, c.y + Math.sin(pt) * dist, c.z + Math.cos(yw) * Math.cos(pt) * dist); cam.lookAt(c);
  IMG.rr.render(sc, cam);
  const out = document.createElement("canvas"); out.width = out.height = 512; out.getContext("2d").drawImage(IMG.rr.domElement, 0, 0);
  g.traverse(o => { if (o.isMesh){ o.geometry.dispose(); o.material.dispose(); } });
  return out;
}
async function imgBuildAI(){
  const sample = await getSampler();
  if (!sample) throw Object.assign(new Error(""), { code: "unavailable" });
  let lim = null; try { lim = sample.limits ? await sample.limits() : null; } catch (e){}
  if (!lim || !lim.images) throw Object.assign(new Error(""), { code: "no_images" });
  const maxPx = clamp(fin(lim.images.maxDimension ?? lim.images.maxSide, 1280), 256, 1280);
  let photo = await toBlob(imgCanvas(IMG.bmp, maxPx), "image/jpeg", 0.88);
  const maxB = fin(lim.images.maxBytes, 0); if (maxB && photo.size > maxB) photo = await toBlob(imgCanvas(IMG.bmp, 768), "image/jpeg", 0.75);
  let model = cleanModel(await askClaude(sample, imgPrompt(), [photo], "1/2 · Claude rasmni tahlil qilib model yasamoqda"));
  const first = model.parts.length;
  if ($("imgRefine").checked && !IMG.ac.signal.aborted){
    try {
      const shot = await toBlob(imgRenderParts(model.parts, model.view), "image/png"), side = await toBlob(imgRenderParts(model.parts, { yaw: 90, pitch: 10 }), "image/png");
      const prevJson = { name: model.name, height_m: model.height, view: model.view, parts: model.parts.map(d => ({ shape: d.shape, pos: d.pos.map(v => +v.toFixed(3)), rot: d.rot.map(v => +v.toFixed(3)), scale: d.scale.map(v => +v.toFixed(3)), color: d.color, rough: d.rough, metal: d.metal, opacity: d.opacity, glow: d.glow, flat: d.flat, p: d.p })) };
      model = cleanModel(await askClaude(sample, imgRefinePrompt(prevJson), [photo, shot, side], "2/2 · Claude natijani rasm bilan solishtirib aniqlashtirmoqda"));
    } catch (e){ if (e && (e.name === "AbortError" || e.code === "aborted")) throw e; /* keep the first model */ }
  }
  const hh = +$("imgH").value, dim = imgCommit(model.parts, model.name, hh > 0 ? hh : model.height);
  return `«${model.name}» yasaldi: ${model.parts.length} ta bo'lak, balandligi ${dim.h.toFixed(2)} m${first !== model.parts.length ? " (aniqlashtirishda " + first + " → " + model.parts.length + ")" : ""}. Endi har bir bo'lakni bosib tuzatishingiz, so'ng «💾 Model sifatida saqlash» bilan Narsalarga qo'shishingiz mumkin.`;
}

/* --- mode 3: «Hajmli» — inflate the photo's silhouette into a rounded 3D body, painted with the photo --- */
const HAJM_GEO = new Map(), HAJM_TEX = new Map();
const b64u16 = a => { const u8 = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const u16b64 = s => { const bin = atob(s), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Uint16Array(u8.buffer); };
// Poisson inflation: ∇²h = -4 inside the mask, h = 0 outside; sqrt(h) gives round cross-sections whatever the local width
function inflate(mask, W, H){
  const solve = (M, w, h, init, iters) => {
    const v = init || new Float32Array(w * h), om = 1.88;
    for (let it = 0; it < iters; it++) for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++){
      if (!M[i]) continue; const nv = (v[i - 1] + v[i + 1] + v[i - w] + v[i + w] + 4) / 4; v[i] += om * (nv - v[i]); }
    return v;
  };
  // coarse level speeds up convergence for big shapes
  const w2 = W >> 1, h2 = H >> 1, M2 = new Uint8Array(w2 * h2);
  for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++){ const a = (2 * y) * W + 2 * x; M2[y * w2 + x] = (mask[a] + mask[a + 1] + mask[a + W] + mask[a + W + 1]) >= 3 ? 1 : 0; }
  for (let x = 0; x < w2; x++){ M2[x] = 0; M2[(h2 - 1) * w2 + x] = 0; } for (let y = 0; y < h2; y++){ M2[y * w2] = 0; M2[y * w2 + w2 - 1] = 0; }
  const c = solve(M2, w2, h2, null, 500), init = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){ const i = y * W + x; if (mask[i]) init[i] = 4 * c[Math.min(h2 - 1, y >> 1) * w2 + Math.min(w2 - 1, x >> 1)]; }
  const v = solve(mask, W, H, init, 260);
  const z = new Float32Array(W * H); for (let i = 0; i < W * H; i++) z[i] = mask[i] ? Math.sqrt(Math.max(v[i], 0.25)) : 0;
  return z;
}
function hajmGeo(p){
  const key = p.hm.length + ":" + p.hm.slice(0, 64) + p.hm.slice(-64) + ":" + (p.tube ?? 0.65); let g = HAJM_GEO.get(key); if (g) return g;
  const W = p.gw, H = p.gh, q = u16b64(p.hm), zs = p.zmax / 65535, depth = (p.tube ?? 0.65) * 1.25, s = 1 / H;
  const zin = i => q[i] * zs;
  const CW = W + 1, inC = new Int32Array(CW * (H + 1)).fill(-1), bnd = new Uint8Array(CW * (H + 1)), cz = new Float32Array(CW * (H + 1));
  const pin = (x, y) => x >= 0 && y >= 0 && x < W && y < H && q[y * W + x] > 0;
  let n = 0;
  for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++){
    const a = pin(x - 1, y - 1), b = pin(x, y - 1), c = pin(x - 1, y), d = pin(x, y);
    if (!(a || b || c || d)) continue; const ci = y * CW + x; inC[ci] = n++;
    if (!(a && b && c && d)) bnd[ci] = 1;
    else cz[ci] = (zin((y - 1) * W + x - 1) + zin((y - 1) * W + x) + zin(y * W + x - 1) + zin(y * W + x)) / 4;
  }
  // smooth the stair-stepped outline a little
  const px = new Float32Array(CW * (H + 1)), py = new Float32Array(CW * (H + 1));
  for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++){ px[y * CW + x] = x; py[y * CW + x] = y; }
  for (let it = 0; it < 4; it++){ const nx = px.slice(), ny = py.slice();
    for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++){ const ci = y * CW + x; if (!bnd[ci]) continue; let sx = 0, sy = 0, k = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]){ const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X > W || Y > H) continue; const cj = Y * CW + X; if (bnd[cj]){ sx += px[cj]; sy += py[cj]; k++; } }
      if (k >= 2){ nx[ci] = px[ci] * 0.4 + sx / k * 0.6; ny[ci] = py[ci] * 0.4 + sy / k * 0.6; } }
    px.set(nx); py.set(ny); }
  const pos = new Float32Array(n * 6), uv = new Float32Array(n * 4);
  for (let y = 0; y <= H; y++) for (let x = 0; x <= W; x++){ const ci = y * CW + x, k = inC[ci]; if (k < 0) continue;
    const X = (px[ci] - W / 2) * s, Y = (H - py[ci]) * s - 0.5, Z = cz[ci] * s * depth, u = clamp((px[ci] - 1) / (W - 2), 0, 1), v = clamp(1 - (py[ci] - 1) / (H - 2), 0, 1);
    pos.set([X, Y, Z], k * 3); pos.set([X, Y, -Z], (n + k) * 3); uv.set([u * 0.5, v], k * 2); uv.set([0.5 + u * 0.5, v], (n + k) * 2); }
  const idx = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){ if (!pin(x, y)) continue;
    const a = inC[y * CW + x], b = inC[y * CW + x + 1], c = inC[(y + 1) * CW + x], d = inC[(y + 1) * CW + x + 1];
    idx.push(c, d, b, c, b, a, n + c, n + b, n + d, n + c, n + a, n + b); }
  g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(n * 2 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1)); g.computeVertexNormals();
  HAJM_GEO.set(key, g); return g;
}
// texture atlas: left = the photo, right = a soft version for the back (keeps colours, drops the face/details)
function hajmTex(src){
  let t = HAJM_TEX.get(src); if (t) return t;
  const cv = document.createElement("canvas"); cv.width = 2; cv.height = 2; t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
  const im = new Image(); im.onload = () => {
    const w = im.naturalWidth, h = im.naturalHeight; cv.width = w * 2; cv.height = h; const ctx = cv.getContext("2d"); ctx.drawImage(im, 0, 0);
    const sm = document.createElement("canvas"); sm.width = Math.max(4, Math.round(w / 40)); sm.height = Math.max(4, Math.round(h / 40)); sm.getContext("2d").drawImage(im, 0, 0, sm.width, sm.height);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high"; ctx.drawImage(sm, w, 0, w, h);
    t.image = cv; t.needsUpdate = true; };
  im.src = src; HAJM_TEX.set(src, t); return t;
}
async function imgBuildHajm(){
  const cv = imgCanvas(IMG.bmp, 640), mk = cutMask(cv);
  let note = "", x0 = 0, y0 = 0, x1 = cv.width - 1, y1 = cv.height - 1, fg = null;
  if (mk && mk.cnt > mk.N * 0.03 && mk.cnt < mk.N * 0.96){ [x0, y0, x1, y1] = mk.box; fg = mk.fg; }
  else note = " Orqa fonni ajratib bo'lmadi — butun rasm ishlatildi (bir xil rangli fondagi rasmda ancha chiroyli chiqadi).";
  const pad = 3; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(cv.width - 1, x1 + pad); y1 = Math.min(cv.height - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  // mask on the solve grid (longest side 170), lightly blurred then thresholded for a smooth outline
  const G = 170, gs = G / Math.max(cw, ch), W = Math.max(8, Math.round(cw * gs)) + 2, H = Math.max(8, Math.round(ch * gs)) + 2;
  const mcv = document.createElement("canvas"); mcv.width = cw; mcv.height = ch; const mctx = mcv.getContext("2d"), md = mctx.createImageData(cw, ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++){ const on = fg ? fg[(y + y0) * cv.width + x + x0] : 1; md.data[(y * cw + x) * 4 + 3] = on ? 255 : 0; }
  mctx.putImageData(md, 0, 0);
  const gcv = document.createElement("canvas"); gcv.width = W; gcv.height = H; const gctx = gcv.getContext("2d", { willReadFrequently: true });
  gctx.imageSmoothingEnabled = true; gctx.imageSmoothingQuality = "high"; gctx.drawImage(mcv, 1, 1, W - 2, H - 2);
  const gd = gctx.getImageData(0, 0, W, H).data, mask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) mask[i] = gd[i * 4 + 3] >= 128 ? 1 : 0;
  for (let x = 0; x < W; x++){ mask[x] = 0; mask[(H - 1) * W + x] = 0; } for (let y = 0; y < H; y++){ mask[y * W] = 0; mask[y * W + W - 1] = 0; }
  await new Promise(r => setTimeout(r, 0));
  const z = inflate(mask, W, H); let zmax = 0; for (const v of z) if (v > zmax) zmax = v; zmax = zmax || 1;
  const q = new Uint16Array(W * H); for (let i = 0; i < W * H; i++) q[i] = mask[i] ? Math.max(1, Math.round(z[i] / zmax * 65535)) : 0;
  // texture from the original photo (sharper than the 640 working copy), background colours replaced by the nearest object colour
  const sx = (IMG.bmp.naturalWidth || IMG.w) / cv.width, T = Math.min(1024, Math.round(Math.max(cw, ch) * sx)), ts = T / Math.max(cw, ch);
  const tw = Math.max(8, Math.round(cw * ts)), th = Math.max(8, Math.round(ch * ts));
  const tcv = document.createElement("canvas"); tcv.width = tw; tcv.height = th; const tctx = tcv.getContext("2d");
  const ocv = document.createElement("canvas"); ocv.width = tw; ocv.height = th; const octx = ocv.getContext("2d");
  octx.drawImage(IMG.bmp, x0 * sx, y0 * sx, cw * sx, ch * sx, 0, 0, tw, th);
  if (fg){ octx.globalCompositeOperation = "destination-in"; octx.drawImage(mcv, 0, 0, tw, th); octx.globalCompositeOperation = "source-over";
    tctx.drawImage(ocv, 0, 0); const R = Math.ceil(tw / 60); tctx.globalCompositeOperation = "destination-over";
    for (let r = 1; r <= R * 4; r += Math.max(1, R >> 1)) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) tctx.drawImage(ocv, dx, dy);
    tctx.globalCompositeOperation = "source-over"; tctx.drawImage(ocv, 0, 0); }
  else tctx.drawImage(ocv, 0, 0);
  const img = tcv.toDataURL("image/jpeg", 0.9), asp = (W - 2) / (H - 2);
  const d = { shape: "hajm", p: { img, hm: b64u16(q), gw: W, gh: H, zmax: +zmax.toFixed(4), tube: 0.65 }, color: "#ffffff", rough: 0.78, metal: 0, glow: false, opacity: 1, flat: false, pos: [0, 0.5, 0], rot: [0, 0, 0], scale: [1, 1, 1] };
  await new Promise(res => { const im = new Image(); im.onload = res; im.onerror = res; im.src = img; });
  hajmTex(img);
  const nm = (IMG.file && IMG.file.name || "rasm").replace(/\.[^.]+$/, "").slice(0, 30), hh = +$("imgH").value > 0 ? +$("imgH").value : 1.6;
  const dim = imgCommit([d], nm, hh);
  return `Hajmli model yasaldi (${dim.w.toFixed(2)} × ${dim.h.toFixed(2)} × ${dim.d.toFixed(2)} m): old tomoni aynan rasmdagidek, tanasi yumaloq.${note} Uni bosib «Qalinlik» bilan semizroq/ingichkaroq qilishingiz, S bilan o'lchamini o'zgartirishingiz mumkin.`;
}

/* --- mode 2: cut the subject out of the photo and make a thick 3D cut-out --- */
function cutMask(cv){
  const W = cv.width, H = cv.height, ctx = cv.getContext("2d"), id = ctx.getImageData(0, 0, W, H), px = id.data, N = W * H;
  const fg = new Uint8Array(N);
  // 1) the picture already has transparency
  let transp = 0; for (let i = 0; i < N; i++) if (px[i * 4 + 3] < 40) transp++;
  if (transp > N * 0.05){ for (let i = 0; i < N; i++) fg[i] = px[i * 4 + 3] >= 128 ? 1 : 0; }
  else {
    // 2) flood the background in from the border (chroma counts more than brightness: shadows and gradients stay background)
    const lab = new Float32Array(N * 3);
    for (let i = 0; i < N; i++){ const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], Y = 0.299 * r + 0.587 * g + 0.114 * b; lab[i * 3] = Y * 0.7; lab[i * 3 + 1] = (b - Y) * 1.4; lab[i * 3 + 2] = (r - Y) * 1.4; }
    const d2 = (a, b) => { const x = lab[a * 3] - lab[b * 3], y = lab[a * 3 + 1] - lab[b * 3 + 1], z = lab[a * 3 + 2] - lab[b * 3 + 2]; return x * x + y * y + z * z; };
    const border = []; for (let x = 0; x < W; x++){ border.push(x, (H - 1) * W + x); } for (let y = 0; y < H; y++){ border.push(y * W, y * W + W - 1); }
    const pal = []; for (let i = 0; i < border.length; i += 2){ const p = border[i]; if (!pal.some(q => d2(q, p) < 300)) pal.push(p); if (pal.length >= 10) break; }
    const nearPal = i => { let m = 1e9; for (const q of pal){ const v = d2(q, i); if (v < m) m = v; } return m; };
    const bg = new Uint8Array(N), st = new Int32Array(N); let sp = 0;
    for (const p of border) if (!bg[p]){ bg[p] = 1; st[sp++] = p; }
    while (sp){ const p = st[--sp], x = p % W, y = (p / W) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]){ if (q < 0 || bg[q]) continue; if (d2(p, q) < 180 && nearPal(q) < 1800){ bg[q] = 1; st[sp++] = q; } } }
    let nf = 0; for (let i = 0; i < N; i++){ fg[i] = bg[i] ? 0 : 1; nf += fg[i]; }
    if (nf < N * 0.04 || nf > N * 0.93){ // flood failed: start from a centred ellipse instead
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){ const u = (x - W / 2) / (W * 0.36), v = (y - H / 2) / (H * 0.43); fg[y * W + x] = u * u + v * v < 1 ? 1 : 0; } }
    // 3) colour-model refinement (GrabCut-like): learn object/background colour histograms, relabel, smooth, repeat
    const bin = new Uint16Array(N);
    for (let i = 0; i < N; i++){ const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], Y = 0.299 * r + 0.587 * g + 0.114 * b;
      bin[i] = (Math.min(15, Y >> 4) << 8) | (Math.min(15, Math.max(0, (b - Y) * 0.56 + 128) >> 4) << 4) | Math.min(15, Math.max(0, (r - Y) * 0.71 + 128) >> 4); }
    const band = Math.max(2, Math.round(Math.min(W, H) * 0.025)), inBand = i => { const x = i % W, y = (i / W) | 0; return x < band || y < band || x >= W - band || y >= H - band; };
    const sc = new Float32Array(N), tmp = new Float32Array(N), R = 2;
    for (let it = 0; it < 5; it++){
      const hf = new Float32Array(4096).fill(0.5), hb = new Float32Array(4096).fill(0.5); let Nf = 0, Nb = 0;
      for (let i = 0; i < N; i++){ if (fg[i] && !inBand(i)){ hf[bin[i]]++; Nf++; } else { const w = inBand(i) ? 3 : 1; hb[bin[i]] += w; Nb += w; } }
      if (Nf < 50) break;
      for (let i = 0; i < N; i++) sc[i] = Math.log(hf[bin[i]] / Nf) - Math.log(hb[bin[i]] / Nb) + (fg[i] ? 0.35 : -0.35) - (inBand(i) ? 1.5 : 0);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){ let s = 0, n = 0; for (let k = -R; k <= R; k++){ const xx = x + k; if (xx >= 0 && xx < W){ s += sc[y * W + xx]; n++; } } tmp[y * W + x] = s / n; }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){ let s = 0, n = 0; for (let k = -R; k <= R; k++){ const yy = y + k; if (yy >= 0 && yy < H){ s += tmp[yy * W + x]; n++; } } sc[y * W + x] = s / n; }
      let ch = 0; for (let i = 0; i < N; i++){ const v = sc[i] > 0 ? 1 : 0; if (v !== fg[i]){ ch++; fg[i] = v; } }
      if (ch < N * 0.002) break;
    }
  }
  // keep the largest foreground piece (plus pieces at least 15% of it), fill holes smaller than 1.5% of the area
  const comp = new Int32Array(N).fill(-1), sizes = []; const st2 = new Int32Array(N);
  for (let i = 0; i < N; i++){ if (!fg[i] || comp[i] >= 0) continue; let sp = 0, n = 0, c = sizes.length; comp[i] = c; st2[sp++] = i;
    while (sp){ const p = st2[--sp]; n++; const x = p % W, y = (p / W) | 0; for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && fg[q] && comp[q] < 0){ comp[q] = c; st2[sp++] = q; } }
    sizes.push(n); }
  if (!sizes.length) return null;
  const big = Math.max(...sizes); for (let i = 0; i < N; i++) if (fg[i] && sizes[comp[i]] < big * 0.15) fg[i] = 0;
  { const seen = new Uint8Array(N); for (let i = 0; i < N; i++){ if (fg[i] || seen[i]) continue; let sp = 0; const list = []; let edge = false; seen[i] = 1; st2[sp++] = i;
      while (sp){ const p = st2[--sp]; list.push(p); const x = p % W, y = (p / W) | 0; if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
        for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && !fg[q] && !seen[q]){ seen[q] = 1; st2[sp++] = q; } }
      if (!edge && list.length < N * 0.015) for (const p of list) fg[p] = 1; } }
  let cnt = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < N; i++) if (fg[i]){ cnt++; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { fg, cnt, N, W, H, box: [x0, y0, x1, y1], px };
}
async function imgBuildCut(){
  const cv = imgCanvas(IMG.bmp, 640), mk = cutMask(cv), px = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
  let note = "";
  let x0 = 0, y0 = 0, x1 = cv.width - 1, y1 = cv.height - 1, useMask = false;
  if (mk && mk.cnt > mk.N * 0.03 && mk.cnt < mk.N * 0.96){ [x0, y0, x1, y1] = mk.box; useMask = true; }
  else note = " Orqa fonni ajratib bo'lmadi — rasm to'liq ishlatildi (bir xil rangli fondagi rasmda yaxshiroq chiqadi).";
  const pad = 2; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(cv.width - 1, x1 + pad); y1 = Math.min(cv.height - 1, y1 + pad);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, out = document.createElement("canvas"); out.width = w; out.height = h;
  const oc = out.getContext("2d"), od = oc.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    const si = (y + y0) * cv.width + (x + x0), di = (y * w + x) * 4;
    od.data[di] = px[si * 4]; od.data[di + 1] = px[si * 4 + 1]; od.data[di + 2] = px[si * 4 + 2];
    let a = 255; if (useMask){ let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++){ const xx = x + x0 + dx, yy = y + y0 + dy; if (xx < 0 || yy < 0 || xx >= cv.width || yy >= cv.height) continue; s += mk.fg[yy * cv.width + xx]; n++; } a = Math.round(255 * s / n); }
    od.data[di + 3] = a;
  }
  oc.putImageData(od, 0, 0);
  const img = out.toDataURL("image/png"), asp = w / h, hh = +$("imgH").value > 0 ? +$("imgH").value : 1.6;
  await rasmTexReady(img);
  const d = { shape: "rasm", p: { img, aspect: +asp.toFixed(4) }, color: "#ffffff", rough: 0.75, metal: 0, glow: false, opacity: 1, flat: false, pos: [0, 0.5, 0], rot: [0, 0, 0], scale: [asp, 1, clamp(0.05 / Math.max(asp, 1), 0.015, 0.05)] };
  const nm = (IMG.file && IMG.file.name || "rasm").replace(/\.[^.]+$/, "").slice(0, 30);
  const dim = imgCommit([d], nm, hh);
  return `Rasmdan 3D kesma yasaldi (${dim.w.toFixed(2)} × ${dim.h.toFixed(2)} m).${note} Balandlikni «Balandligi» maydonida o'zgartirib qayta yasashingiz yoki S bilan o'lchamini, R bilan burchagini sozlashingiz mumkin.`;
}

async function imgGo(){
  if (IMG.busy || !IMG.bmp) return;
  imgBusy(true, IMG.mode === "ai" ? "Claude'ga yuborilmoqda…" : IMG.mode === "hajm" ? "Hajm hisoblanmoqda…" : "Rasm qirqilmoqda…");
  try {
    const msg = IMG.mode === "ai" ? await imgBuildAI() : IMG.mode === "hajm" ? await imgBuildHajm() : await imgBuildCut();
    imgBusy(false); setMsg("imgMsg", msg, "ok");
  } catch (e){
    imgBusy(false);
    const c = e && e.code, ab = e && (e.name === "AbortError" || c === "aborted");
    let t;
    if (ab) t = "To'xtatildi.";
    else if (c === "unavailable" || c === "no_images") t = "Bu oynada Claude rasmni ko'ra olmaydi (sahifani claude.ai'da oching). «🎈 Hajmli» rejimi Claude'siz ham ishlaydi.";
    else if (c === "not_granted") t = "Claude'dan foydalanishga ruxsat berilmadi. Ruxsat bersangiz qayta bosing, yoki «🎈 Hajmli» rejimidan foydalaning.";
    else if (c === "rate_limited") t = "Claude hozir band. Bir daqiqadan so'ng qayta bosing.";
    else if (c === "truncated") t = "Javob juda uzun bo'lib uzildi. «2-bosqich»ni o'chirib qayta urinib ko'ring.";
    else if (c === "bad_json" || c === "empty") t = "Claude javobidan model chiqmadi. Qayta bosing — har safar yangidan yasaydi.";
    else t = "Model yasalmadi: " + (e && (e.message || c) || "noma'lum xato") + ".";
    setMsg("imgMsg", t, ab ? "" : "err");
    if (c === "unavailable" || c === "no_images" || c === "not_granted") imgSetMode("hajm"), setMsg("imgMsg", t, "err");
  } finally { IMG.ac = null; }
}
