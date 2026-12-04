/* ================= 📥 3D model yuklash (bulutda saqlanadi) =================
   Foydalanuvchi .glb faylni tanlaydi → nom, tur, bo'y, papka → sayt bulutiga yuklanadi (assets) va
   ro'yxat db'da («models» kolleksiyasi) saqlanadi. Har ochilganda hamma qurilmada papkasida chiqadi.
   Fayl assets'ga base64 matn bo'lib boradi (glb turi qabul qilinmaydi); 14 MB dan katta bo'lsa
   brauzerning o'zida teksturalar kichraytirilib qayta eksport qilinadi. */
const UPL = { db: null, assets: null, rows: {}, B64MAX: 14.5e6 };
const UPL_FOLDERS = () => {
  const a = [["police", "👮 Police (Personajlar)"], ["doctor", "🩺 Doctor (Personajlar)"]];
  for (const [g, t] of FOLD3D) if (!a.some(x => x[0] === g)) a.push([g, t]);
  for (const r of Object.values(UPL.rows)) if (r.folder && !a.some(x => x[0] === r.folder)) a.push([r.folder, r.folderTitle || r.folder]);
  return a;
};
function uplKey(id){ return "up_" + String(id).replace(/[^a-zA-Z0-9]/g, "").slice(0, 24); }
function uplRegister(id, r){
  const key = uplKey(id), file = "up:" + id;
  if (KINDS[key]) { const b = document.querySelector(`[data-uplkey="${key}"]`); return key; }
  if (r.folder && r.folder.startsWith("u_") && !FOLD3D.some(f => f[0] === r.folder)) FOLD3D.push([r.folder, "📁 " + (r.folderTitle || r.folder)]);
  MYMON_BLOB[file] = "/_blob/" + r.asset; UPL_B64[file] = true;
  const t = r.t || "p", h = +r.h || 1.8, nm = String(r.name || "model").slice(0, 60);
  const al = [...new Set([nm, nm.toLowerCase(), nm.replace(/[_\-]+/g, " ").toLowerCase()])];
  KINDS[key] = { uz: nm, en: [nm], al, r: t === "m" ? 0.45 : 1.5, h, heavy: true, fragile: false, color: t === "m" ? 0x445566 : 0x6a6458, real: true,
    mymon: file, monH: h, monL: 0, house: t !== "m", walkin: t === "x", uploaded: id,
    fold3d: r.folder === "police" || r.folder === "doctor" ? null : (r.folder || "mine"), police: r.folder === "police", doctor: r.folder === "doctor" };
  paletteBtn(key);
  return key;
}
// base64 matn sifatida saqlangan fayllarni o'qish
const UPL_B64 = {};
{ const base = mymonLoad; mymonLoad = function(file){
    if (!UPL_B64[file] || MYMON.cache[file]) return base(file);
    const p = fetch(new URL(MYMON_BLOB[file], document.baseURI).href).then(r => { if (!r.ok) throw new Error(file + " " + r.status); return r.text(); })
      .then(txt => { const bin = atob(txt.trim()), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        UPL_B64[file] = false; MYMON_BLOB[file] = URL.createObjectURL(new Blob([u8], { type: "model/gltf-binary" })); delete MYMON.cache[file]; return base(file); });
    MYMON.cache[file] = p; p.catch(e => { console.warn("upl model", e); delete MYMON.cache[file]; }); return p; }; }

function uplB64(buf){ const u8 = new Uint8Array(buf); let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
// teksturalarni kichraytirib qayta GLB qilish
function uplShrink(buf, maxPx){
  return new Promise((res, rej) => new THREE.GLTFLoader().parse(buf, "", g => {
    const done = new Set();
    g.scene.traverse(o => { if (!o.isMesh) return; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
      for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "alphaMap"]){ const tx = m[k]; if (!tx || !tx.image || done.has(tx)) continue; done.add(tx);
        const im = tx.image, w = im.width || 0, h = im.height || 0; if (!w || !h || Math.max(w, h) <= maxPx) continue;
        const s = maxPx / Math.max(w, h), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); tx.image = c; tx.needsUpdate = true; } }); });
    if (!THREE.GLTFExporter) return rej(new Error("eksport yo'q"));
    new THREE.GLTFExporter().parse(g.scene, out => res(out), { binary: true, animations: g.animations || [], embedImages: true, maxTextureSize: maxPx });
  }, rej));
}

// ---------- panel ----------
{ const sec = document.createElement("section"); sec.className = "block"; sec.setAttribute("aria-labelledby", "h-upl");
  sec.innerHTML = `<h2 id="h-upl">📥 3D model yuklash <small>bulutda saqlanadi, hamma qurilmada chiqadi</small></h2>
    <div class="row" style="flex-wrap:wrap;gap:6px">
      <input type="file" id="uplFile" accept=".glb,model/gltf-binary" style="max-width:100%">
      <input type="text" id="uplName" placeholder="Nomi (ssenariyda shu nom bilan)" maxlength="60">
      <label>Turi <select id="uplType"><option value="m">🚶 Personaj (yuradi)</option><option value="p">📦 Buyum / bino</option><option value="x">🏠 Xona (ichiga kirsa bo'ladi)</option></select></label>
      <label>Bo'yi, m <input type="number" id="uplH" value="1.8" min="0.05" max="500" step="0.1" style="width:70px"></label>
      <label>Papka <select id="uplFold"></select></label>
      <input type="text" id="uplNewF" placeholder="Yangi papka nomi" maxlength="40" style="display:none">
      <button type="button" class="primary" id="uplGo">☁ Yuklash va saqlash</button>
    </div>
    <div class="msg" id="uplMsg">.glb faylni tanlang.</div>
    <details class="cfold" id="uplListF"><summary>📁 Yuklaganlarim <small></small></summary><div id="uplList"></div></details>`;
  const chars = $("h-chars").closest("section"); chars.after(sec); }
function uplFillFolders(){ const s = $("uplFold"), v = s.value;
  s.innerHTML = UPL_FOLDERS().map(([g, t]) => `<option value="${g}">${String(t).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";")}</option>`).join("") + `<option value="__new">➕ Yangi papka…</option>`;
  if (v && [...s.options].some(o => o.value === v)) s.value = v; }
uplFillFolders();
$("uplFold").addEventListener("change", () => { $("uplNewF").style.display = $("uplFold").value === "__new" ? "" : "none"; });
$("uplType").addEventListener("change", () => { const t = $("uplType").value; $("uplH").value = t === "m" ? 1.8 : t === "x" ? 3 : 1; if (t === "x") $("uplFold").value = "bino"; });
$("uplFile").addEventListener("change", () => { const f = $("uplFile").files[0]; if (f && !$("uplName").value) $("uplName").value = f.name.replace(/\.glb$/i, ""); });

function uplRenderList(){
  const box = $("uplList"); box.textContent = ""; const ids = Object.keys(UPL.rows);
  $("uplListF").querySelector("small").textContent = "(" + ids.length + ")";
  if (!ids.length){ box.textContent = "Hali model yuklanmagan."; return; }
  for (const id of ids){ const r = UPL.rows[id], d = document.createElement("div"); d.className = "row"; d.style.gap = "6px";
    const s = document.createElement("span"); s.textContent = `${r.name} — ${(UPL_FOLDERS().find(f => f[0] === r.folder) || [0, r.folderTitle || r.folder])[1]}`; s.style.flex = "1";
    const del = document.createElement("button"); del.className = "small"; del.textContent = "🗑"; del.title = "Bulutdan butunlay o'chirish";
    del.onclick = async () => { if (!confirm(`«${r.name}» bulutdan butunlay o'chirilsinmi? Qaytarib bo'lmaydi.`)) return;
      try { await UPL.db.doc("models/" + id).delete(); if (UPL.assets && r.asset) await UPL.assets.delete(r.asset).catch(() => {});
        delete UPL.rows[id]; const key = uplKey(id); document.querySelectorAll("button").forEach(b => { if (b.textContent === "＋ " + r.name) b.remove(); });
        delete KINDS[key]; uplRenderList(); setMsg("uplMsg", "🗑 O'chirildi: " + r.name, "ok"); } catch (e){ setMsg("uplMsg", "O'chirib bo'lmadi: " + (e.message || e), "err"); } };
    d.append(s); if (UPL.assets) d.append(del); box.append(d); }
}

$("uplGo").addEventListener("click", async () => {
  const f = $("uplFile").files[0]; if (!f) return setMsg("uplMsg", "Avval .glb faylni tanlang.", "err");
  if (!/\.glb$/i.test(f.name)) return setMsg("uplMsg", "Hozircha faqat .glb fayl qabul qilinadi (Blender: File → Export → glTF Binary).", "err");
  if (!UPL.assets || !UPL.db) return setMsg("uplMsg", "Bulut ulanmagan: saytni Claude ichida, o'z hisobingiz bilan oching.", "err");
  const name = $("uplName").value.trim() || f.name.replace(/\.glb$/i, ""), t = $("uplType").value, h = Math.max(0.05, +$("uplH").value || 1.8);
  let folder = $("uplFold").value, folderTitle = ($("uplFold").selectedOptions[0] || {}).textContent || folder;
  if (folder === "__new"){ const nf = $("uplNewF").value.trim(); if (!nf) return setMsg("uplMsg", "Yangi papka nomini yozing.", "err");
    folderTitle = nf; folder = "u_" + (nf.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || Date.now().toString(36)); }
  const btn = $("uplGo"); btn.disabled = true;
  try {
    let buf = await f.arrayBuffer();
    for (const px of [1024, 512, 256]){ if (buf.byteLength <= UPL.B64MAX) break;
      setMsg("uplMsg", `Fayl katta (${(buf.byteLength / 1e6).toFixed(1)} MB) — teksturalar ${px} px gacha kichraytirilyapti…`);
      buf = await uplShrink(buf, px); }
    if (buf.byteLength > UPL.B64MAX) throw new Error(`kichraytirilgandan keyin ham ${(buf.byteLength / 1e6).toFixed(1)} MB — 14 MB dan oshmasin (Blender'da Decimate qiling)`);
    setMsg("uplMsg", "☁ Bulutga yuklanyapti…");
    const up = await UPL.assets.upload(new Blob([uplB64(buf)], { type: "text/plain" }));
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const row = { name, t, h, folder, folderTitle, asset: up.id, size: buf.byteLength, at: Date.now() };
    await UPL.db.doc("models/" + id).set(row);
    UPL.rows[id] = row; uplRegister(id, row); uplFillFolders(); uplRenderList();
    $("uplFile").value = ""; $("uplName").value = "";
    setMsg("uplMsg", `✔ «${name}» saqlandi → ${folderTitle}. Ssenariyda: «${name} 1 A ga yursin».`, "ok");
  } catch (e){ console.warn("upl", e); setMsg("uplMsg", "Yuklab bo'lmadi: " + (e.message || e), "err"); }
  btn.disabled = false;
});

// ---------- ochilganda bulutdagi modellarni yuklash ----------
(async () => {
  try {
    const cl = window.claude && window.claude.use ? window.claude : null; if (!cl) { setMsg("uplMsg", "Bulut faqat Claude ichida ochilganda ishlaydi."); return; }
    const [db, assets] = await Promise.all([cl.use("db"), cl.use("assets")]);
    UPL.db = db; UPL.assets = assets;
    if (!db){ setMsg("uplMsg", "Bulut ulanmadi (hisobga kirilmagan bo'lishi mumkin)."); return; }
    if (!assets) $("uplGo").disabled = true, setMsg("uplMsg", "Yuklash faqat sayt egasi/muharriri uchun. Saqlangan modellar baribir ko'rinadi.");
    const snap = await db.collection("models").get();
    const docs = snap.docs || snap || [];
    for (const d of docs){ const id = d.id, r = typeof d.data === "function" ? d.data() : d.data || d; if (!r || !r.asset) continue; UPL.rows[id] = r; uplRegister(id, r); }
    uplFillFolders(); uplRenderList();
    if (docs.length && typeof checkScript === "function") checkScript();
  } catch (e){ console.warn("upl load", e); setMsg("uplMsg", "Bulutdagi modellarni o'qib bo'lmadi: " + (e.message || e), "err"); }
})();
