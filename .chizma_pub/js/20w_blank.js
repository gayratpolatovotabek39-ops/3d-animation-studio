/* ================= 🆕 Bo'sh sahna bilan ochilish (Blender'ni yangi ochgandek) =================
   Oldingi safardan qolgan yo'l, ekin, traektoriya, tuzoq va yer shakli sahnaga chiqmaydi.
   Ular yo'qolmasin deb, avval «🕘 Oldingi ish» nomli sahna qilib «Sahnalarim»ga saqlanadi. */
function blankStart(){
  try {
    const pl = rdPlace(), C = scnCols();
    const has = C.some(c => c.list().some(x => x.place === pl)) || (TER.cur && TER.cur.some(v => Math.abs(v) > 1e-3));
    if (has){
      const S = scnCapture("🕘 Oldingi ish (" + new Date().toLocaleDateString() + ")");
      S.cam = null; S.id = "s" + Date.now().toString(36); S.made = S.t; S.thumb = null;
      SCN.list.unshift(S); scnStore(); scnUi();
      // timeline'dagi yo'l klipi ishlatayotgan traektoriyalar qoladi — aks holda klip bo'sh qolib, personaj yo'ldan yurmasdi
      let keep = new Set(); try { keep = new Set((JSON.parse(localStorage.getItem("chizma_dir_v1") || "[]") || []).filter(e => e && e.k === "tr").map(e => e.tid)); } catch (e){}
      for (const c of C){ for (const x of c.list().filter(x => x.place === pl && !(c.k === "traj" && keep.has(x.id)))) c.del(x); c.done(); }
      if (TER.cur){ TER.prev = null; TER.cur = TER.maps[pl] = null; terMesh(); terPhys(false); terSave(); }
      setMsg("scnMsg", "Sahna bo'sh ochildi. Oldingi ishingiz «" + S.name + "» nomi bilan shu yerda saqlab qo'yildi.", "ok");
    }
  } catch (e){ console.warn("blankStart", e); }
}
blankStart();
