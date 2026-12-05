/* ================= 🖥 Studio ko'rinishi: qorong'i, keng ish maydoni =================
   Tepada — bitta ixcham asboblar qatori. Chapda — 📚 Kutubxona (personajlar, narsalar, tuzoqlar, modellar,
   o'simlik/daraxt, yo'l, yer shakli, modellash). Markazda — katta 3D sahna. O'ngda — Buyruq, Effektlar,
   Sahnalarim, Atrof-muhit, Chiroqlar, Kameralar, Video. Pastda — keng 🎞 Timeline (yuqori chetini sudrab
   balandligini o'zgartirasiz). Hech narsa o'chirilmadi — faqat joyi va rangi o'zgardi. */
const LAY = { leftIds: ["h-chars", "h-things", "h-trp", "h-upl", "h-ez", "h-plant", "h-road", "h-ter", "h-mod"] };
(function layBuild(){
  const st = document.createElement("style");
  st.textContent = `:root{--paper:#1b1b1d;--sheet:#252527;--ink:#e3e3e3;--graphite:#9aa1aa;--line:#38383b;--blue:#4b87f2;--blue-soft:#2a3754;color-scheme:dark;--tlH:300px}
html,body{background:#1b1b1d;color:#e3e3e3;overflow:hidden}
#app{display:grid!important;grid-template-columns:auto minmax(0,1fr) auto!important;grid-template-rows:auto minmax(0,1fr) var(--tlH)!important;
  grid-template-areas:"top top top" "left mid right" "bot bot bot";height:100vh!important}
#app.noside{grid-template-columns:auto minmax(0,1fr) 0!important}
#app>#toolbar{grid-area:top;padding:4px 10px!important;gap:6px!important;border-bottom:1px solid #111!important;background:#2b2b2e!important;flex-wrap:nowrap!important;overflow-x:auto;scrollbar-width:thin}
#app>#toolbar>*{flex:none}#app>#toolbar .tl{color:#8d949c;font-size:11px;text-transform:uppercase;letter-spacing:.04em}
#toolbar #wxRow{display:flex;gap:3px;align-items:center;flex-wrap:nowrap}
#layLeft{grid-area:left;width:290px;background:#232325;border-right:1px solid #111;overflow-y:auto;padding:0 10px 20px;display:flex;flex-direction:column;gap:10px;min-height:0}
#stageWrap{grid-area:mid;border:0!important}
#app>aside{grid-area:right;width:var(--sideW,340px);border-left:1px solid #111!important;background:#232325!important;padding:0 12px 24px!important;gap:10px!important}
#layLeft>.lh,#app>aside>.lh{position:sticky;top:0;z-index:3;margin:0 -10px 0;padding:8px 12px;background:#2b2b2e;border-bottom:1px solid #111;font:700 11.5px system-ui;letter-spacing:.08em;color:#c9ced4;text-transform:uppercase}
#app>aside>.lh{margin:0 -12px}
#app>aside>header{display:none}
#layBot{grid-area:bot;position:relative;display:flex;flex-direction:column;min-height:0;background:#1f1f21;border-top:1px solid #111}
#laySplit{position:absolute;left:0;right:0;top:-4px;height:8px;cursor:ns-resize;z-index:9}#laySplit:hover{background:rgba(75,135,242,.35)}
#layBot #jlBox{flex:1;min-height:0;background:#1f1f21!important;border:0!important;padding:4px 8px!important}
#layBot #vtBox{flex:1;min-height:0}#layBot #vtScroll{max-height:none!important;flex:1}
#layBot #jlChars{max-height:28px}
#stage{padding:0!important;background:#151517!important;background-image:linear-gradient(#202024 1px,transparent 1px),linear-gradient(90deg,#202024 1px,transparent 1px)!important;background-size:32px 32px!important}
#frame{border:1px solid #000!important;box-shadow:none!important}
section.block h2{color:#e8e8e8}section.block h2 small,.msg{color:#9aa1aa!important}
button,select,input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea{background:#333336;color:#e3e3e3;border-color:#4a4a4e}
button:hover{background:#3f3f43}button.primary{background:#3b6fd1!important;color:#fff!important;border-color:#2c57a8!important}
button[aria-pressed=true]{background:#3b6fd1!important;color:#fff!important}
.seg{border-color:#4a4a4e!important;background:#2b2b2e!important}
.label{background:rgba(28,28,30,.85)!important;color:#eee!important;border-color:#666!important}.label.sel{background:var(--blue)!important}
.msg.err{color:#ff8a7a!important}.msg.ok{color:#7fd69a!important}
textarea,pre,code{background:#1d1d1f!important;color:#dcdcdc!important}
aside section.block,#layLeft section.block{border-color:#333!important}
.chips button,.palette button{background:#303033!important;color:#e3e3e3!important}
#msBadge{background:rgba(30,30,32,.94)!important;color:#e3e3e3}
#wxRow button,#toolbar button{background:#333336!important;color:#e3e3e3!important;border-color:#4a4a4e!important}#wxRow button[aria-pressed=true],#toolbar button[aria-pressed=true]{background:#3b6fd1!important;color:#fff!important}
.filebtn,label.small,.imgmod,.imgmod.drop{background:#333336!important;color:#e3e3e3!important;border-color:#55555a!important}
#layLeft [style*="background:#fff"],#layLeft [style*="background: #fff"],#layLeft [style*="background:white"],aside [style*="background:#fff"],aside [style*="background: #fff"],aside [style*="background:white"],#layBot [style*="background:#fff"]{background:#2c2c2f!important}
#layLeft [style*="color:#000"],#layLeft [style*="color:#111"],#layLeft [style*="color:#222"],#layLeft [style*="color:#333"],#layLeft [style*="color:#444"],#layLeft [style*="color:#555"],#layLeft [style*="color:#666"],
aside [style*="color:#000"],aside [style*="color:#111"],aside [style*="color:#222"],aside [style*="color:#333"],aside [style*="color:#444"],aside [style*="color:#555"],aside [style*="color:#666"],#layBot [style*="color:#555"],#layBot [style*="color:#666"]{color:#cfd3d8!important}
#layLeft label,#layLeft span,#layLeft small,#layLeft p,#layLeft li,#layLeft summary,#layLeft td,#layLeft th,aside label,aside span,aside small,aside p,aside li,aside summary,aside td,aside th,#layBot label{color:inherit}
#layLeft,#app>aside{color:#e3e3e3!important}
#qRec{color:#ff6b55!important}
input::placeholder,textarea::placeholder{color:#8a9099!important}
#layBot .vtClip.cmd{color:#1b1500!important}`;
  document.head.appendChild(st);
  const app = $("app"), aside = app.querySelector(":scope > aside");
  // tepa qator
  const tb = $("toolbar"); if (tb) app.insertBefore(tb, app.firstChild);
  // chap: kutubxona
  const left = document.createElement("div"); left.id = "layLeft"; left.setAttribute("aria-label", "Kutubxona");
  left.innerHTML = `<div class="lh">📚 Kutubxona</div>`; app.insertBefore(left, $("stageWrap"));
  if (aside && !aside.querySelector(":scope > .lh")){ const h = document.createElement("div"); h.className = "lh"; h.textContent = "⚙ Xususiyatlar va boshqaruv"; aside.insertBefore(h, aside.firstChild); }
  // past: timeline
  const bot = document.createElement("div"); bot.id = "layBot"; bot.innerHTML = `<div id="laySplit" title="Sudrab timeline balandligini o'zgartiring"></div>`; app.appendChild(bot);
  try { const h = +localStorage.getItem("chizma_tlh_v1"); if (h > 120) document.documentElement.style.setProperty("--tlH", h + "px"); } catch (e){}
  $("laySplit").addEventListener("pointerdown", e => { e.preventDefault(); const sp = e.currentTarget; sp.setPointerCapture(e.pointerId);
    const mv = ev => { const h = Math.max(140, Math.min(window.innerHeight - 260, window.innerHeight - ev.clientY)); document.documentElement.style.setProperty("--tlH", h + "px"); window.dispatchEvent(new Event("resize")); };
    const up = () => { sp.removeEventListener("pointermove", mv); try { localStorage.setItem("chizma_tlh_v1", parseInt(getComputedStyle(document.documentElement).getPropertyValue("--tlH"))); } catch (e){} };
    sp.addEventListener("pointermove", mv); sp.addEventListener("pointerup", up, { once: true }); });
  function place(){
    for (const id of LAY.leftIds){ const h = $(id), s = h && h.closest("section"); if (s && s.parentNode !== left) left.appendChild(s); }
    const jl = $("jlBox"); if (jl && jl.parentNode !== bot) bot.appendChild(jl);
    window.dispatchEvent(new Event("resize"));
  }
  place(); [300, 1200, 3000, 6000].forEach(t => setTimeout(place, t));
})();
