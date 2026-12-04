/* ================= 🌳 Daraxt yasash (ochiq manba: EZ-Tree, MIT — github.com/dgreenheck/ez-tree) =================
   Tayyor shakl (eman, shumtol, terak, qarag'ay, buta) + urug' (seed) + bo'y + barg rangi/zichligi tanlanadi →
   «＋ Sahnaga» bosilsa daraxt oddiy narsa (Thing) bo'lib sahnaga qo'yiladi: yiqiladi, urilganda tebranadi, barg to'kadi,
   shamol/yomg'ir/qor fizikasi (shox-shox tebranish bilan) unga ham ta'sir qiladi; «💾 Sahnalarim»da saqlanadi.
   Yasalgan turlar brauzerda saqlanadi (chizma_ez_v1) — keyingi safar ro'yxatdan qayta qo'yiladi. Kutubxona (≈4 MB, barg/po'stloq
   rasmlari ichida) faqat shu bo'lim birinchi ishlatilganda yuklanadi. */
const EZ = { m: null, loading: null, list: [], cache: new Map() };
const EZ_PRESETS = [["Oak Medium", "Eman (o'rta)"], ["Oak Large", "Eman (katta)"], ["Oak Small", "Eman (kichik)"], ["Ash Medium", "Shumtol (o'rta)"], ["Ash Large", "Shumtol (katta)"],
  ["Aspen Medium", "Terak (o'rta)"], ["Aspen Large", "Terak (katta)"], ["Pine Medium", "Qarag'ay (o'rta)"], ["Pine Large", "Qarag'ay (katta)"], ["Bush 1", "Buta 1"], ["Bush 2", "Buta 2"], ["Bush 3", "Buta 3"]];
function ezLoad(){
  if (EZ.m) return Promise.resolve(EZ.m);
  if (!EZ.loading) EZ.loading = import(new URL("lib/eztree.js?v=1", document.baseURI).href).then(m => (EZ.m = m)).catch(e => { EZ.loading = null; throw e; });
  return EZ.loading;
}
function ezSaveList(){ try { localStorage.setItem("chizma_ez_v1", JSON.stringify(EZ.list)); } catch (e){} }
function ezRegister(d){
  if (KINDS[d.key]) { KINDS[d.key].ez = d; KINDS[d.key].h = d.h; return d.key; }
  const isBush = /^Bush/.test(d.preset), isPine = /^Pine/.test(d.preset);
  KINDS[d.key] = { uz: d.name, en: [d.name], al: [d.name.toLowerCase()], r: isBush ? 0.6 : Math.max(0.25, d.h * 0.06), h: d.h, heavy: true, fragile: true,
    color: d.tint ? parseInt(String(d.tint).replace("#", ""), 16) : (isPine ? 0x3f6b3a : 0x5f8a3a), tree: !isBush, ez: d };
  return d.key;
}
try { EZ.list = JSON.parse(localStorage.getItem("chizma_ez_v1") || "[]") || []; EZ.list.forEach(ezRegister); } catch (e){ EZ.list = []; }
// bitta daraxt geometriyasini yasash (bir xil sozlama — bir marta, keyin nusxa)
function ezMake(d){
  const key = JSON.stringify([d.preset, d.seed, d.tint, d.dens, d.bark]);
  let src = EZ.cache.get(key);
  if (!src){
    const t = new EZ.m.Tree(); t.loadPreset(d.preset); t.options.seed = d.seed | 0;
    if (d.tint) t.options.leaves.tint = parseInt(String(d.tint).replace("#", ""), 16);
    if (d.bark) t.options.bark.tint = parseInt(String(d.bark).replace("#", ""), 16);
    if (d.dens && d.dens !== 1) t.options.leaves.count = Math.max(0, Math.round(t.options.leaves.count * d.dens));
    t.generate(); t.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(t), H = Math.max(0.01, box.max.y - box.min.y);
    // shamol fizikasi: shox va barglar alohida «shox» bo'laklari bo'lib tebranadi
    const lb = new THREE.Box3(V3(box.min.x, box.min.y, box.min.z), V3(box.max.x, box.max.y, box.max.z));
    t.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position){ o.castShadow = true; o.receiveShadow = true;
      try { if (typeof windTag === "function") windTag(o.geometry, lb.clone().applyMatrix4(new THREE.Matrix4().copy(o.matrixWorld).invert()), d.preset.toLowerCase().replace(/ .*/, "") === "pine" ? "pine" : d.preset.toLowerCase()); } catch (e){} } });
    src = { t, H, minY: box.min.y }; EZ.cache.set(key, src);
  }
  const g = new THREE.Group(), c = src.t.clone(true), s = d.h / src.H; c.scale.setScalar(s); c.position.y = -src.minY * s; g.add(c);
  return g;
}
function ezFill(g, d){
  while (g.children.length) g.remove(g.children[0]);
  const inner = ezMake(d); g.add(inner);
  const th = things.find(t => t.mesh === g);
  if (th) inner.traverse(o => { if (o.isMesh){ o.userData.pick = th; pickMeshes.push(o); } });
  if (typeof WIND !== "undefined") WIND.scanT = 0;
}
{ const base = buildThing; buildThing = function(kind){
    const k = KINDS[kind]; if (!k || !k.ez) return base.apply(this, arguments);
    const g = new THREE.Group();
    if (EZ.m){ try { g.add(ezMake(k.ez)); } catch (e){ console.warn("eztree", e); } }
    else { const ph = new THREE.Mesh(new THREE.ConeGeometry(Math.max(0.3, k.r * 2), k.h * 0.7, 7), new THREE.MeshLambertMaterial({ color: k.color, transparent: true, opacity: 0.35 })); ph.position.y = k.h * 0.45; g.add(ph);
      ezLoad().then(() => ezFill(g, k.ez)).catch(e => console.warn("eztree", e)); }
    return g; }; }

/* ---- panel ---- */
(function ezPanel(){
  const sec = document.createElement("section"); sec.className = "block"; sec.setAttribute("aria-labelledby", "h-ez");
  sec.innerHTML = `<h2 id="h-ez">🌳 Daraxt yasash <small>o'z daraxtingiz — shakl, bo'y, barg rangi</small></h2>
    <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
      <label>Shakl <select id="ezPre">${EZ_PRESETS.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select></label>
      <label title="Har xil son — har xil daraxt (bir xil shaklda)">Urug' <input type="number" id="ezSeed" value="1" min="0" max="99999" style="width:70px"></label><button class="small" id="ezRnd" title="Tasodifiy urug'">🎲</button>
      <label>Bo'yi <input type="range" id="ezH" min="1" max="14" step="0.5" value="6" style="width:90px"> <b id="ezHv">6 m</b></label></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px">
      <label>Barg rangi <input type="color" id="ezTint" value="#ffffff" title="Oq — asl rang"></label>
      <button class="small" data-ezc="#ffffff">Asl</button><button class="small" data-ezc="#9be06a">Bahor</button><button class="small" data-ezc="#ffb347">Kuz</button><button class="small" data-ezc="#ff6a3a">Qizil kuz</button><button class="small" data-ezc="#e8f0ff">Qorli</button>
      <label>Barg zichligi <input type="range" id="ezDen" min="0" max="2" step="0.1" value="1" style="width:80px"></label>
      <label>Po'stloq <input type="color" id="ezBark" value="#ffffff"></label></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px"><input type="text" id="ezName" placeholder="Nomi (masalan: katta eman)" style="flex:1;min-width:140px">
      <button class="primary" id="ezAdd">＋ Sahnaga qo'yish</button><button id="ezUpd" title="Sahnada tanlangan yasalgan daraxtni shu sozlamalar bilan qayta yasash">🔄 Tanlanganni yangilash</button></div>
    <div class="msg" id="ezMsg">Shaklni tanlang, urug'ni o'zgartirib har xil daraxt oling. Yasalgan daraxtlar pastdagi ro'yxatda saqlanadi.</div>
    <div id="ezList"></div>`;
  const after = document.querySelector('section[aria-labelledby="h-trp"]') || document.querySelector('section[aria-labelledby="h-things"]');
  if (after) after.after(sec); else document.querySelector("section.block:last-of-type").after(sec);
  $("ezH").oninput = e => { $("ezHv").textContent = e.target.value + " m"; };
  $("ezRnd").onclick = () => { $("ezSeed").value = Math.floor(Math.random() * 99999); };
  sec.querySelectorAll("[data-ezc]").forEach(b => b.onclick = () => { $("ezTint").value = b.dataset.ezc; });
  $("ezPre").onchange = () => { const p = $("ezPre").value; if (/^Bush/.test(p)) { $("ezH").value = 1.5; $("ezHv").textContent = "1.5 m"; } else if (/Large/.test(p)) { $("ezH").value = 9; $("ezHv").textContent = "9 m"; } };
  const cur = () => { const pre = $("ezPre").value, nm = $("ezName").value.trim() || (EZ_PRESETS.find(p => p[0] === pre) || [0, "Daraxt"])[1] + " #" + $("ezSeed").value;
    const tint = $("ezTint").value.toLowerCase(), bark = $("ezBark").value.toLowerCase();
    return { preset: pre, seed: +$("ezSeed").value | 0, h: +$("ezH").value, tint: tint === "#ffffff" ? null : tint, bark: bark === "#ffffff" ? null : bark, dens: +$("ezDen").value, name: nm }; };
  $("ezAdd").onclick = async () => {
    setMsg("ezMsg", "Daraxt yasalmoqda… (birinchi marta kutubxona yuklanadi)", ""); $("ezAdd").disabled = true;
    try { await ezLoad();
      const d = cur(); d.key = "ez_" + Date.now().toString(36); EZ.list.push(d); ezSaveList(); ezRegister(d);
      const p = freeSpot(selected && selected.isChar ? selected : null); const th = new Thing(d.key, p.x, p.z, Math.random() * 6.28); select(th);
      setMsg("ezMsg", `🌳 «${d.name}» sahnaga qo'yildi. Sudrab joyini o'zgartiring; ro'yxatdan yana qo'yish mumkin.`, "ok"); ezListUi();
    } catch (e){ setMsg("ezMsg", "Daraxt kutubxonasini yuklab bo'lmadi: " + (e.message || e), "err"); }
    $("ezAdd").disabled = false; };
  $("ezUpd").onclick = async () => {
    const th = selected && selected.isThing && selected.k && selected.k.ez ? selected : null;
    if (!th){ setMsg("ezMsg", "Avval sahnada yasalgan daraxtni bosib tanlang.", "err"); return; }
    await ezLoad(); const d = Object.assign(th.k.ez, cur(), { key: th.kind, name: th.k.ez.name }); ezRegister(d); ezSaveList();
    for (const t of things) if (t.kind === th.kind){ ezFill(t.mesh, d); }
    setMsg("ezMsg", "Yangilandi: shu turdagi hamma daraxtlar.", "ok"); ezListUi(); };
  ezListUi();
})();
function ezListUi(){
  const box = $("ezList"); if (!box) return; box.innerHTML = "";
  for (const d of EZ.list){ const r = document.createElement("div"); r.className = "row rdrow"; r.style.gap = "6px";
    const n = document.createElement("span"); n.style.flex = "1"; n.textContent = "🌳 " + d.name + " · " + d.h + " m"; r.appendChild(n);
    r.append(mkBtn("＋", "small", async () => { await ezLoad(); const p = freeSpot(null); select(new Thing(d.key, p.x, p.z, Math.random() * 6.28)); }),
      mkBtn("🗑", "small", () => { if (things.some(t => t.kind === d.key)){ setMsg("ezMsg", "Avval sahnadagi shu daraxtlarni o'chiring.", "err"); return; }
        EZ.list.splice(EZ.list.indexOf(d), 1); delete KINDS[d.key]; ezSaveList(); ezListUi(); }));
    box.appendChild(r); }
}
// sahnada yasalgan daraxt bo'lsa (saqlangan sahna ochilganda) — kutubxonani oldindan yuklab qo'yamiz
setTimeout(() => { if (EZ.list.length) ezLoad().catch(() => {}); }, 4000);
