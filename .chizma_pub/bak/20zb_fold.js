/* ================= 📁 Papkalar yopiq turadi =================
   O'ng paneldagi har bir bo'lim sarlavhasini bosib ochiladigan papkaga aylanadi; sahifa ochilganda
   hammasi (ichidagi 📁 papkalar ham) yopiq — faqat «Buyruq» qatori doim ko'rinib turadi. */
const FOLD_KEEP = new Set(["h-cmd"]);
function foldSection(sec){
  if (!sec || sec.dataset.fold) return; const h = sec.querySelector(":scope > h2"); if (!h) return;
  sec.dataset.fold = "1"; if (FOLD_KEEP.has(h.id)) return;
  sec.classList.add("fold", "shut"); h.tabIndex = 0; h.setAttribute("role", "button"); h.setAttribute("aria-expanded", "false");
  const set = v => { sec.classList.toggle("shut", !v); h.setAttribute("aria-expanded", String(!!v)); };
  // eski kod `bo'lim.open = true` deb ochishi mumkin — shu ishlasin
  Object.defineProperty(sec, "open", { configurable: true, get: () => !sec.classList.contains("shut"), set });
  h.addEventListener("click", e => { if (e.target.closest("button,input,select,label,a")) return; set(sec.classList.contains("shut")); });
  h.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " "){ e.preventDefault(); set(sec.classList.contains("shut")); } });
}
function foldAll(){
  document.querySelectorAll("aside section.block").forEach(foldSection);
  document.querySelectorAll("aside details").forEach(d => { if (!d.dataset.fold){ d.dataset.fold = "1"; d.open = false; } });
}
foldAll();
// keyinroq qo'shiladigan bo'lim va papkalar ham yopiq tug'ilsin
{ const aside = document.querySelector("aside"); if (aside) new MutationObserver(() => {
    aside.querySelectorAll("section.block:not([data-fold])").forEach(foldSection);
    aside.querySelectorAll("details:not([data-fold])").forEach(d => { d.dataset.fold = "1"; d.open = false; });
  }).observe(aside, { childList: true, subtree: true }); }
// ichidagi biror narsa fokus olsa yoki kod uni ko'rsatmoqchi bo'lsa — bo'lim o'zi ochilsin
document.querySelector("aside") && document.querySelector("aside").addEventListener("focusin", e => {
  const s = e.target.closest("section.fold.shut"); if (s && !e.target.matches("section > h2")) s.open = true; });
{ const base = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function(...a){ const s = this.closest && this.closest("section.fold.shut"); if (s && s !== this) s.open = true; else if (this.matches && this.matches("section.fold.shut")) this.open = true; return base.apply(this, a); }; }
