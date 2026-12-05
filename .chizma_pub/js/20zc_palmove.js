/* ================= 📂 Modellarni boshqa papkaga ko'chirish =================
   Narsalar palitrasidagi istalgan model tugmasini boshqa papkaga ko'chirish:
   • tugmani sichqonchaning o'ng tugmasi bilan bosing (yoki 📂 rejimini yoqib oddiy bosing) → papkani tanlang;
   • yoki tugmani sudrab, kerakli papka sarlavhasiga tashlang.
   O'zingizning yangi papkalaringizni ochsa bo'ladi. Hammasi localStorage'da saqlanadi (chizma_palmove_v1). */
const PMV = { moves: {}, user: [], mode: false, menu: null, drag: null };
try { const s = JSON.parse(localStorage.getItem("chizma_palmove_v1") || "null"); if (s){ PMV.moves = s.moves || {}; PMV.user = s.user || []; } } catch (e) {}
function pmvSave(){ try { localStorage.setItem("chizma_palmove_v1", JSON.stringify({ moves: PMV.moves, user: PMV.user })); } catch (e) {} }
const pmvBase = palFolder;            // asl papka qoidasi
function pmvUserFolder(id){
  let d = document.getElementById(id); if (d) return d;
  const u = PMV.user.find(f => f[0] === id); if (!u) return null;
  d = document.createElement("details"); d.className = "cfold"; d.id = id; d.open = false; d.dataset.user = "1";
  d.innerHTML = `<summary>${u[1].replace(/</g, "&lt;")} <small></small></summary><div class="palette"></div>`;
  const root = $("palette"); root.insertBefore(d, root.firstChild);
  pmvDropTarget(d); return d;
}
function pmvFolderOf(id){ return id.startsWith("palF_u") ? pmvUserFolder(id) : document.getElementById(id); }
palFolder = function(kind){ const id = PMV.moves[kind]; if (id){ const d = pmvFolderOf(id); if (d) return d; } return pmvBase(kind); };
{ const base = paletteBtn; paletteBtn = function(kind){ base(kind); const b = palFolder(kind).querySelector(".palette").lastElementChild; if (b) pmvTag(b, kind); }; }

function pmvCount(d){ if (!d) return; const n = d.querySelector(".palette").children.length, s = d.querySelector("summary small"); if (s) s.textContent = n ? "(" + n + ")" : "(bo'sh)"; }
function pmvFolders(){ return [...document.querySelectorAll("details.cfold[id^='palF_']")].filter(d => d.querySelector(":scope > .palette"))
  .map(d => [d.id, d.querySelector("summary").childNodes[0].textContent.trim()]); }
function pmvTag(b, kind){
  if (b.dataset.kind) return; b.dataset.kind = kind; b.draggable = true;
  b.title = (b.title ? b.title + " · " : "") + "O'ng tugma — boshqa papkaga ko'chirish";
  b.addEventListener("contextmenu", e => { e.preventDefault(); pmvMenu(b, e.clientX, e.clientY); });
  b.addEventListener("click", e => { if (!PMV.mode) return; e.stopImmediatePropagation(); e.preventDefault(); const r = b.getBoundingClientRect(); pmvMenu(b, r.left, r.bottom); }, true);
  b.addEventListener("dragstart", e => { PMV.drag = b; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", kind); } catch (er) {} });
  b.addEventListener("dragend", () => { PMV.drag = null; document.querySelectorAll(".pmvOver").forEach(x => x.classList.remove("pmvOver")); });
}
function pmvDropTarget(d){
  if (d.dataset.pmvDrop) return; d.dataset.pmvDrop = "1";
  d.addEventListener("dragover", e => { if (!PMV.drag) return; e.preventDefault(); d.classList.add("pmvOver"); });
  d.addEventListener("dragleave", e => { if (!d.contains(e.relatedTarget)) d.classList.remove("pmvOver"); });
  d.addEventListener("drop", e => { if (!PMV.drag) return; e.preventDefault(); e.stopPropagation(); d.classList.remove("pmvOver"); pmvMove(PMV.drag, d.id); PMV.drag = null; });
}
// mavjud tugmalarni asl papkasida topib belgilaymiz (bir xil nomli modellar boshqa papkalarda bo'lishi mumkin)
function pmvTagAll(){
  for (const kind of Object.keys(KINDS)){
    let d; try { d = pmvBase(kind); } catch (e) { continue; } if (!d) continue;
    const want = "＋ " + KINDS[kind].uz;
    const b = [...d.querySelectorAll(":scope > .palette > button")].find(x => !x.dataset.kind && x.textContent === want);
    if (b) pmvTag(b, kind);
  }
}
function pmvMove(b, id, quiet){
  const kind = b.dataset.kind; if (!kind) return;
  const from = b.closest("details.cfold"); let to;
  if (id === "__home"){ delete PMV.moves[kind]; to = pmvBase(kind); }
  else { to = pmvFolderOf(id); if (!to) return; PMV.moves[kind] = id; if (to === pmvBase(kind)) delete PMV.moves[kind]; }
  if (to === from){ pmvSave(); return; }
  to.querySelector(".palette").appendChild(b); pmvCount(from); pmvCount(to); pmvSave();
  if (!quiet){ to.open = true; const sec = to.closest("section"); if (sec && "open" in sec) sec.open = true;
    b.classList.add("pmvFlash"); setTimeout(() => b.classList.remove("pmvFlash"), 900);
    setMsg("cmdMsg", "📂 «" + KINDS[kind].uz + "» → " + to.querySelector("summary").childNodes[0].textContent.trim() + " papkasiga ko'chirildi.", "ok"); }
}
function pmvNewFolder(){
  const name = (prompt("Yangi papka nomi:", "📁 Mening papkam") || "").trim(); if (!name) return null;
  const id = "palF_u" + Date.now().toString(36); PMV.user.push([id, name]); pmvSave(); pmvUserFolder(id); pmvCount(document.getElementById(id)); return id;
}
function pmvCloseMenu(){ if (PMV.menu){ PMV.menu.remove(); PMV.menu = null; } }
function pmvMenu(b, x, y){
  pmvCloseMenu(); const kind = b.dataset.kind, cur = b.closest("details.cfold"), home = pmvBase(kind);
  const m = document.createElement("div"); m.className = "pmvMenu"; m.setAttribute("role", "menu");
  m.innerHTML = `<div class="pmvH">📂 «${KINDS[kind].uz.replace(/</g, "&lt;")}» qaysi papkaga?</div>`;
  const add = (txt, fn, cls) => { const it = document.createElement("button"); it.type = "button"; it.className = "pmvIt " + (cls || ""); it.textContent = txt; it.setAttribute("role", "menuitem");
    it.onclick = e => { e.stopPropagation(); pmvCloseMenu(); fn(); }; m.appendChild(it); return it; };
  for (const [id, title] of pmvFolders()){ const it = add((cur && cur.id === id ? "✔ " : "   ") + title, () => pmvMove(b, id)); if (cur && cur.id === id) it.disabled = true; }
  m.appendChild(document.createElement("hr"));
  add("➕ Yangi papka yaratib, shunga ko'chirish", () => { const id = pmvNewFolder(); if (id) pmvMove(b, id); });
  if (cur !== home) add("↩ Asl papkasiga qaytarish", () => pmvMove(b, "__home"));
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 6)) + "px"; m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 6)) + "px";
  PMV.menu = m; const first = m.querySelector(".pmvIt:not([disabled])"); if (first) first.focus();
  m.addEventListener("keydown", e => { const its = [...m.querySelectorAll(".pmvIt:not([disabled])")], i = its.indexOf(document.activeElement);
    if (e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); pmvCloseMenu(); b.focus(); }
    if (e.key === "ArrowDown"){ e.preventDefault(); its[(i + 1) % its.length].focus(); }
    if (e.key === "ArrowUp"){ e.preventDefault(); its[(i - 1 + its.length) % its.length].focus(); } });
}
document.addEventListener("pointerdown", e => { if (PMV.menu && !PMV.menu.contains(e.target)) pmvCloseMenu(); }, true);

// o'z papkangizni o'ng tugma bilan: nomini o'zgartirish yoki o'chirish (ichidagilar asl joyiga qaytadi)
document.addEventListener("contextmenu", e => {
  const s = e.target.closest("details.cfold[data-user] > summary"); if (!s) return; e.preventDefault();
  const d = s.parentElement, u = PMV.user.find(f => f[0] === d.id); if (!u) return;
  pmvCloseMenu(); const m = document.createElement("div"); m.className = "pmvMenu"; m.innerHTML = `<div class="pmvH">${u[1].replace(/</g, "&lt;")}</div>`;
  const add = (txt, fn) => { const it = document.createElement("button"); it.type = "button"; it.className = "pmvIt"; it.textContent = txt; it.onclick = ev => { ev.stopPropagation(); pmvCloseMenu(); fn(); }; m.appendChild(it); };
  add("✏ Nomini o'zgartirish", () => { const n = (prompt("Papka nomi:", u[1]) || "").trim(); if (!n) return; u[1] = n; s.childNodes[0].textContent = n + " "; pmvSave(); });
  add("🗑 Papkani o'chirish (modellar asl joyiga qaytadi)", () => {
    for (const b of [...d.querySelectorAll(".palette > button[data-kind]")]) pmvMove(b, "__home", true);
    PMV.user = PMV.user.filter(f => f[0] !== d.id); d.remove(); pmvSave(); setMsg("cmdMsg", "🗑 Papka o'chirildi, modellar asl papkalariga qaytdi.", "ok"); });
  document.body.appendChild(m); m.style.left = Math.min(e.clientX, innerWidth - 260) + "px"; m.style.top = Math.min(e.clientY, innerHeight - 90) + "px"; PMV.menu = m;
});

// boshlash: tugmalarni belgilash, o'z papkalarni yaratish, saqlangan ko'chirishlarni qo'llash
pmvTagAll();
for (const [id] of PMV.user) pmvCount(pmvUserFolder(id));
for (const [kind, id] of Object.entries(PMV.moves)){
  if (!KINDS[kind]){ continue; }
  const b = document.querySelector(`button[data-kind="${CSS.escape(kind)}"]`); if (b) pmvMove(b, id, true);
}
document.querySelectorAll("details.cfold[id^='palF_']").forEach(pmvDropTarget);
new MutationObserver(() => document.querySelectorAll("details.cfold[id^='palF_']:not([data-pmv-drop])").forEach(pmvDropTarget))
  .observe(document.querySelector("aside") || document.body, { childList: true, subtree: true });

// palitra tepasida: 📂 ko'chirish rejimi (sensorli ekran uchun ham) + yangi papka
{ const root = $("palette");
  if (root){ const bar = document.createElement("div"); bar.className = "pmvBar";
    bar.innerHTML = `<button type="button" class="small" id="pmvMode" aria-pressed="false" title="Yoqilganda model tugmasini bossangiz — papka tanlash menyusi chiqadi">📂 Papkaga ko'chirish</button>
      <button type="button" class="small" id="pmvNew" title="Bo'sh papka yaratish">➕ Yangi papka</button>
      <small style="opacity:.7">o'ng tugma yoki sudrab tashlang</small>`;
    root.parentElement.insertBefore(bar, root);
    const mb = bar.querySelector("#pmvMode");
    mb.onclick = () => { PMV.mode = !PMV.mode; mb.setAttribute("aria-pressed", String(PMV.mode)); mb.classList.toggle("on", PMV.mode); root.classList.toggle("pmvOn", PMV.mode);
      setMsg("cmdMsg", PMV.mode ? "📂 Ko'chirish rejimi: model tugmasini bosing — papka tanlang. Qayta bossangiz, rejim o'chadi." : "📂 Ko'chirish rejimi o'chdi.", "ok"); };
    bar.querySelector("#pmvNew").onclick = () => { const id = pmvNewFolder(); if (id){ const d = document.getElementById(id); d.open = true; setMsg("cmdMsg", "📁 Papka yaratildi. Modellarni unga sudrab tashlang.", "ok"); } };
  }
  const st = document.createElement("style");
  st.textContent = `.pmvBar{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0 6px}
  #pmvMode.on{outline:2px solid #e0b040;background:#4a3a10}
  .pmvOn button[data-kind]{outline:1px dashed #e0b040;cursor:context-menu}
  .pmvMenu{position:fixed;z-index:99999;background:#1d1f26;color:#eee;border:1px solid #555;border-radius:8px;padding:6px;min-width:230px;max-height:70vh;overflow:auto;box-shadow:0 8px 24px #000a;font-size:13px}
  .pmvMenu .pmvH{font-weight:600;padding:4px 6px 6px;opacity:.9}
  .pmvMenu .pmvIt{display:block;width:100%;text-align:left;background:none;border:0;color:inherit;padding:5px 8px;border-radius:5px;cursor:pointer;white-space:pre}
  .pmvMenu .pmvIt:hover:not([disabled]),.pmvMenu .pmvIt:focus{background:#2f3a55;outline:none}
  .pmvMenu .pmvIt[disabled]{opacity:.5;cursor:default}
  .pmvMenu hr{border:0;border-top:1px solid #444;margin:4px 0}
  details.cfold.pmvOver>summary{background:#2f4a2f;outline:2px dashed #7c7}
  .pmvFlash{animation:pmvF .9s}@keyframes pmvF{0%{background:#7c7}100%{}}`;
  document.head.appendChild(st);
}
