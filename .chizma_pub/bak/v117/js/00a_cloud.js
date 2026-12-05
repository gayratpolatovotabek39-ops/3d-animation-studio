/* ================= ☁ Bulutli saqlash =================
   Sayt saqlaydigan hamma narsa (localStorage'dagi "chizma_*" kalitlari: sahnalar, modellar, mashinalar,
   harakatlar, papkalar, sozlamalar) foydalanuvchining shaxsiy bulut bo'limiga ham yoziladi:
   data/users/<id>/  — buni faqat shu foydalanuvchi o'qiy oladi.
   • Yozish: localStorage.setItem/removeItem ushlanadi, 2,5 s jim turgandan keyin o'zgargan kalitlar yuklanadi.
   • Ochilishda: bulutdagi yangiroq nusxalar localStorage'ga tushiriladi va «qayta yuklash» taklif qilinadi.
   • Katta qiymatlar 80 000 belgilik bo'laklarga bo'linadi (bitta hujjat ≤ 256 KiB).
   Bulut ishlamasa (chiqib ketgan, oflayn) sayt avvalgidek faqat localStorage bilan ishlayveradi. */
const CLOUD = { db: null, uid: null, state: "off", dirty: new Set(), timer: 0, busy: false, err: "", pulled: 0 };
{
  const LS = window.localStorage, rawSet = LS.setItem.bind(LS), rawRem = LS.removeItem.bind(LS), rawGet = LS.getItem.bind(LS);
  const META = "chizma__sync", CH = 80000;
  const isOurs = k => typeof k === "string" && k.startsWith("chizma_") && k !== META;
  const meta = () => { try { return JSON.parse(rawGet(META) || "{}"); } catch (e) { return {}; } };
  const setMeta = m => { try { rawSet(META, JSON.stringify(m)); } catch (e) {} };
  const touch = k => { const m = meta(); m[k] = Date.now(); setMeta(m); };
  const safeId = k => k.replace(/[^A-Za-z0-9_\-.~:@+]/g, "_");
  // localStorage'ga yozishni ushlaymiz (Storage.prototype orqali — boshqa kod `localStorage.setItem` deb chaqiradi)
  const pSet = Storage.prototype.setItem, pRem = Storage.prototype.removeItem;
  Storage.prototype.setItem = function(k, v){ const r = pSet.call(this, k, v); if (this === LS && isOurs(k)){ touch(k); cloudMark(k); } return r; };
  Storage.prototype.removeItem = function(k){ const r = pRem.call(this, k); if (this === LS && isOurs(k)){ touch(k); cloudMark(k); } return r; };

  function cloudMark(k){ CLOUD.dirty.add(k); clearTimeout(CLOUD.timer); CLOUD.timer = setTimeout(cloudPush, 2500); badge(); }
  window.addEventListener("beforeunload", () => { if (CLOUD.dirty.size) cloudPush(); });

  const col = () => CLOUD.db.collection("data/users/" + CLOUD.uid);
  async function retry(fn){ try { return await fn(); } catch (e) { if (e && e.code === "unavailable"){ await new Promise(r => setTimeout(r, 400 + Math.random() * 800)); return fn(); } throw e; } }

  async function pushKey(k){
    const id = safeId(k), v = rawGet(k), t = meta()[k] || Date.now();
    const old = await retry(() => col().doc(id + "__m").get()), oldN = old.exists ? (old.data().n || 0) : 0;
    if (v === null){ await retry(() => col().doc(id + "__m").set({ key: k, t, n: 0, gone: true })); }
    else {
      const n = Math.ceil(v.length / CH) || 1;
      for (let i = 0; i < n; i++){ const part = v.slice(i * CH, (i + 1) * CH); await retry(() => col().doc(id + "__c" + i).set({ s: part })); }
      await retry(() => col().doc(id + "__m").set({ key: k, t, n, len: v.length }));
      for (let i = n; i < oldN; i++) await retry(() => col().doc(id + "__c" + i).delete());
      return;
    }
    for (let i = 0; i < oldN; i++) await retry(() => col().doc(id + "__c" + i).delete());
  }
  async function cloudPush(){
    if (!CLOUD.db || CLOUD.busy || !CLOUD.dirty.size) return;
    CLOUD.busy = true; CLOUD.state = "sync"; badge();
    try { while (CLOUD.dirty.size){ const k = CLOUD.dirty.values().next().value; CLOUD.dirty.delete(k); await pushKey(k); }
      CLOUD.state = "ok"; CLOUD.err = ""; }
    catch (e) { CLOUD.state = "err"; CLOUD.err = (e && (e.code + ": " + e.message)) || String(e);
      if (e && (e.code === "quota_exceeded")) CLOUD.err = "Bulut joyi to'ldi — eski sahna/modellarni o'chiring.";
      if (e && (e.code === "revoked" || e.code === "not_granted")) CLOUD.db = null; }
    CLOUD.busy = false; badge();
    if (CLOUD.dirty.size && CLOUD.db) CLOUD.timer = setTimeout(cloudPush, 3000);
  }
  async function cloudPull(){
    const snap = await retry(() => col().where("key", ">=", "").limit(1000).get());
    const m = meta(), cloudKeys = new Set(); let changed = 0;
    for (const d of snap.docs){ const b = d.data(); if (!b || !isOurs(b.key)) continue; cloudKeys.add(b.key);
      const lt = m[b.key] || 0;
      if (b.t > lt){   // bulutdagisi yangiroq
        if (b.gone){ pRem.call(LS, b.key); }
        else { const id = safeId(b.key); let s = "";
          for (let i = 0; i < b.n; i++){ const c = await retry(() => col().doc(id + "__c" + i).get()); if (!c.exists){ s = null; break; } s += c.data().s; }
          if (s === null || (b.len && s.length !== b.len)) continue;   // chala yozilgan — tegmaymiz
          if (rawGet(b.key) !== s){ try { pSet.call(LS, b.key, s); changed++; } catch (e) { continue; } } }
        m[b.key] = b.t;
      } else if (b.t < lt) CLOUD.dirty.add(b.key);   // bu yerdagisi yangiroq — yuklaymiz
    }
    // bulutda umuman yo'q kalitlar — birinchi marta yuklash (ko'chirish)
    for (let i = 0; i < LS.length; i++){ const k = LS.key(i); if (isOurs(k) && !cloudKeys.has(k)){ if (!m[k]) m[k] = Date.now(); CLOUD.dirty.add(k); } }
    setMeta(m); return changed;
  }

  // ---- holat belgisi (o'ng pastki burchak) ----
  let el = null;
  function badge(){
    if (!document.body) return;
    if (!el){ el = document.createElement("button"); el.type = "button"; el.id = "cloudBadge";
      el.style.cssText = "position:fixed;right:10px;bottom:10px;z-index:9000;font:12px system-ui;padding:4px 9px;border-radius:12px;border:1px solid #556;background:#1b1e26cc;color:#dde;cursor:pointer";
      el.onclick = () => { if (CLOUD.state === "new") location.reload(); else if (CLOUD.db){ for (let i = 0; i < LS.length; i++){ const k = LS.key(i); if (isOurs(k)) CLOUD.dirty.add(k); } cloudPush(); } };
      document.body.appendChild(el); }
    const n = CLOUD.dirty.size;
    const txt = { off: "☁ bulut o'chiq (faqat shu brauzer)", wait: "☁ ulanmoqda…", ok: n ? "☁ " + n + " ta o'zgarish kutmoqda" : "☁ saqlandi", sync: "☁ yuklanmoqda…",
      err: "☁ xato — bosib qayta urinish", new: "☁ bulutdan yangi ma'lumot keldi — bosing, qayta yuklanadi" }[CLOUD.state] || "☁";
    el.textContent = txt; el.title = CLOUD.err || (CLOUD.state === "off" ? "Bulut ishlamayapti: tizimga kirmagansiz yoki sahifa artifakt ichida ochilmagan." : "Sahnalar, modellar va sozlamalar shaxsiy bulutingizda saqlanadi. Bosing — hammasini qayta yuklash.");
    el.style.borderColor = CLOUD.state === "err" ? "#c55" : CLOUD.state === "new" ? "#da4" : "#556";
  }
  document.addEventListener("DOMContentLoaded", badge); setTimeout(badge, 0);

  // ---- ulanish ----
  (async () => {
    for (let i = 0; i < 30 && !(window.claude && window.claude.use); i++) await new Promise(r => setTimeout(r, 100));
    if (!window.claude || !window.claude.use){ badge(); return; }
    CLOUD.state = "wait"; badge();
    try {
      const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
      const uid = user && await user.id();
      if (!db || !uid){ CLOUD.state = "off"; badge(); return; }
      CLOUD.db = db; CLOUD.uid = uid;
      const changed = await cloudPull(); CLOUD.pulled = changed;
      CLOUD.state = changed ? "new" : "ok"; badge();
      if (CLOUD.dirty.size) cloudPush().then(() => { if (changed){ CLOUD.state = "new"; badge(); } });
    } catch (e) { CLOUD.state = "err"; CLOUD.err = (e && (e.code + ": " + e.message)) || String(e); badge(); }
  })();
  window.cloudPush = cloudPush;
}
