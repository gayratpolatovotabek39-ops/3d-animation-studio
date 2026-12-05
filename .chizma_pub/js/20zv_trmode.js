/* ================= 🧭 Traektoriya: «👤 Personaj uchun» / «🎥 Kamera uchun» rejimi =================
   Avval bitta «Kim» ro'yxatida personajlar, kameralar, mashinalar va maxluqlar aralash turardi — kamera yo'li
   adashib personajga berilib qolardi. Endi tepada ikki rejim bor: tanlangan rejimda ro'yxatda faqat o'shalar
   chiqadi, chizilgan yo'l ham faqat o'sha egaga yoziladi. Tahrirlanayotgan yo'l rejimni o'zi belgilaydi. */
const TRM = { mode: "ch" };
try { if (localStorage.getItem("chizma_trmode_v1") === "cam") TRM.mode = "cam"; } catch (e){}
const trmIsCam = w => typeof isCamWho === "function" ? isCamWho(w) : /^CAM:/.test(w || "");
function trmApply(){
  const s = $("trWho"); if (!s) return;
  const prev = s.value, cam = TRM.mode === "cam";
  for (const o of [...s.querySelectorAll("option")]) if (trmIsCam(o.value) !== cam) o.remove();
  for (const g of [...s.querySelectorAll("optgroup")]) if (!g.children.length) g.remove();
  s.value = prev; if (!s.value && s.options.length) s.selectedIndex = 0;
  if (!s.options.length){ const o = document.createElement("option"); o.value = ""; o.textContent = cam ? "— kamera yo'q —" : "— avval personaj qo'ying —"; s.append(o); }
  trmBtns();
  const h = document.querySelector("#h-traj small"); if (h) h.textContent = cam ? "kamera uchadigan yo'lni chizing" : "personaj yoki mashina yuradigan yo'lni chizing";
  const n = $("trNew"); if (n && !TR.edit) n.textContent = cam ? "➕ Yangi kamera yo'li" : "➕ Yangi traektoriya";
  if (s.value !== prev && !TR.edit) s.dispatchEvent(new Event("change"));
}
function trmSet(m, quiet){
  if (m === TRM.mode) return; TRM.mode = m; try { localStorage.setItem("chizma_trmode_v1", m); } catch (e){}
  if (typeof trWhoRefresh === "function") trWhoRefresh(); else trmApply();
  const s = $("trWho"); if (s) s.dispatchEvent(new Event("change"));
  if (!quiet) setMsg("trMsg", m === "cam"
    ? "🎥 Kamera rejimi: kamerani tanlang, «➕ Yangi kamera yo'li»ni bosing va kamera uchadigan yo'lni yerga chizing. Personajlar bu yo'lga tegmaydi."
    : "👤 Personaj rejimi: personajni tanlang, «➕ Yangi traektoriya»ni bosing va u yuradigan yo'lni yerga chizing.", "");
}
{ const base = trWhoRefresh; trWhoRefresh = function(){ base(); trmApply(); }; }
// tahrirlanayotgan yo'l kimniki bo'lsa, rejim o'shanga o'tadi
{ const base = trSyncUi; trSyncUi = function(){
    if (TR.cur && TR.cur.who) { const m = trmIsCam(TR.cur.who) ? "cam" : "ch"; if (m !== TRM.mode){ TRM.mode = m; trWhoRefresh(); } }
    base(); if (!TR.edit) trmApply(); }; }
// yangi yo'l — faqat shu rejimdagi egaga
{ const n = $("trNew"), base = n && n.onclick;
  if (base) n.onclick = function(ev){
    const w = $("trWho").value;
    if (!TR.edit && !w){ setMsg("trMsg", TRM.mode === "cam" ? "Avval kamerani tanlang (yoki 🎥 Kameralar bo'limida kamera qo'shing)." : "Avval sahnaga personaj qo'ying va uni tanlang.", "err"); return; }
    // timeline'dagi ✏ Yo'l kabi tugmalar egani o'zi tanlaydi — rejim unga moslashadi
    if (!TR.edit){ const m = trmIsCam(w) ? "cam" : "ch"; if (m !== TRM.mode){ TRM.mode = m; try { localStorage.setItem("chizma_trmode_v1", m); } catch (e){} trmBtns(); } }
    return base.call(this, ev); }; }
function trmBtns(){ const b = $("trmBox"); if (b) b.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.m === TRM.mode))); }
(function trmBuild(){
  const s = $("trWho"), lab = s && s.parentElement; if (!lab) return;
  const st = document.createElement("style");
  st.textContent = `#trmBox{display:flex;width:100%;margin:0 0 6px;border:1px solid var(--line);border-radius:7px;overflow:hidden}
#trmBox button{flex:1;border:0!important;border-radius:0!important;padding:6px 8px;font-weight:600}
#trmBox button+button{border-left:1px solid var(--line)!important}`;
  document.head.appendChild(st);
  const box = document.createElement("div"); box.id = "trmBox"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Yo'l kim uchun");
  box.innerHTML = `<button type="button" data-m="ch" title="Personaj, maxluq yoki mashina yuradigan yo'l">👤 Personaj uchun</button><button type="button" data-m="cam" title="Kamera uchadigan yo'l">🎥 Kamera uchun</button>`;
  box.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; e.preventDefault(); e.stopPropagation(); if (TR.edit) trStop(); trmSet(b.dataset.m); });
  // 20zp faqat trWho joylashgan qismni ko'rsatadi — shuning uchun o'sha label ichiga, ro'yxat ustiga qo'yamiz
  lab.style.flexWrap = "wrap"; lab.insertBefore(box, lab.firstChild);
  trWhoRefresh();
})();

/* 🎥 Kamera yo'li sozlamalari (balandlik, tezlik, qayerga qaraydi, takrorlash) — #cpBox.
   20zp soddalashtirishi bo'limdagi ortiqcha qismlarni har 1,5 s da yashiradi va bu oyna ham yashirinib qolardi.
   Endi kamera rejimida (yoki kamera yo'li tahrirlanayotganda) u doim ko'rinadi, personaj rejimida yashirin. */
(function trmCamBox(){
  const cp = $("cpBox"); if (!cp) return;
  const want = () => { const w = TR.cur ? TR.cur.who : ($("trWho") || {}).value; return TRM.mode === "cam" && trmIsCam(w); };
  const fix = () => { const on = want();
    if (on){ if (cp.hidden) cp.hidden = false; if (cp.style.getPropertyValue("display") !== "flex" || cp.style.getPropertyPriority("display") !== "important") cp.style.setProperty("display", "flex", "important"); }
    else { if (cp.style.getPropertyValue("display") === "flex") cp.style.removeProperty("display"); if (!cp.hidden) cp.hidden = true; } };
  new MutationObserver(fix).observe(cp, { attributes: true, attributeFilter: ["hidden", "style"] });
  cp.style.marginTop = "0";
  { const base = trmApply; trmApply = function(){ base(); fix(); }; }
  $("trWho").addEventListener("change", () => setTimeout(fix, 0));
  fix();
})();
