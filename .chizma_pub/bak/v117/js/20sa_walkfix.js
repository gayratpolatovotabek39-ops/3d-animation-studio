/* ================= 🏠 Uy/bino modellari ustida to'g'ri turish va yurish =================
   Tuzatishlar:
   1) Bosh ustida joy yo'q yuza (shift, keyingi qavat poli ostidagi buyum, devor ichi) "pol" hisoblanmaydi —
      personaj xona ichida qavatma-qavat tomga "tirmashib" chiqib ketmaydi.
   2) Zinaga chiqish bir qadamdan (STEP_UP) oshmaydi: ko'tarilish boshlangan balandlikdan hisoblanadi.
   3) Personaj yoki narsani modelga sudrab qo'yganda — sichqoncha ko'rsatgan yuzaga (tom, pol, yo'lak, zina) qo'yiladi,
      modelning "qutisi" tepasiga osilib qolmaydi.
   4) Model ustida turgan personajni model o'zi "urib" yiqitmaydi: model qo'zg'almas, personaj unga tegsa jarohat yo'q. */
const WFX = { clear: 1.05 };
// 1) bosh ustida bo'sh joy bormi (shu katakda)
function walkClear(C, t, need, eps){ for (const [s0, s1] of C.sol){ if (s0 > t + eps && s0 < t + need && s1 > s0) return false; } return true; }
walkTop = function(th, x, z, r, maxTop){
  const L = walkLocal(th, x, z); if (!L) return -Infinity; const W = th.__walk, rl = r / L.S, need = WFX.clear / L.S, eps = 0.04 / L.S;
  let best = -Infinity;
  for (const [ox, oz] of [[0, 0], [rl, 0], [-rl, 0], [0, rl], [0, -rl]]){ const C = walkCell(W, L.lx + ox, L.lz + oz); if (!C) continue;
    for (const t of C.tops){ const y = L.ty + t * L.S; if (y > maxTop + 1e-3 || y <= best) continue;
      if (!walkClear(C, t, need, eps)) continue; best = y; } }
  return best;
};
// 2) zinadan bir qadamlab ko'tarilish
Char.prototype.ground = function(dt){
  const from = this._clFrom != null ? this._clFrom : (this.gy || 0);
  const s = supportAt(this.pos.x, this.pos.z, Math.max(0.12, this.r * 0.45), from + STEP_UP, this);
  let g = this.gy || 0;
  if (s > g + 0.002){ if (this._clFrom == null) this._clFrom = g; g = Math.min(s, g + dt * 5.5); this.vy = 0; if (g >= s - 1e-3) this._clFrom = null; }
  else { this._clFrom = null;
    if (s < g - 0.002){ this.vy = (this.vy || 0) - G * dt; g = Math.max(s, g + this.vy * dt); if (g <= s + 1e-4) this.vy = 0; } else this.vy = 0; }
  this.gy = g;
};
// 3) sudrab qo'yish: sichqoncha tekkan yuzaga
function wfxHitModel(skip){
  const W = things.filter(th => th !== skip && walkReady(th)); if (!W.length) return null;
  const h = ray.intersectObjects(W.map(th => th._monInst), true)[0]; if (!h) return null;
  let th = null; for (let o = h.object; o && !th; o = o.parent) th = W.find(t => t._monInst === o) || null;
  return th ? { th, p: h.point } : null;
}
canvas.addEventListener("pointermove", e => {
  if (!drag || !dragInfo) return; setNdc(e);
  const H = wfxHitModel(drag.isThing ? drag : null); if (!H) return;
  const x = H.p.x, z = H.p.z;
  const r = drag.isChar ? Math.max(0.12, drag.r * 0.45) : Math.min(0.6, (drag.r || 0.3) * 0.6);
  const y = walkTop(H.th, x, z, r, H.p.y + 0.35); if (!isFinite(y)) return;
  if (drag.isChar){ drag.root.position.set(x, y, z); drag.gy = y; drag.home.x = x; drag.home.z = z; drag._clFrom = null; dragInfo.base = y; }
  else if (!walkReady(drag)){ drag.mesh.position.set(x, y, z); drag.home.x = x; drag.home.z = z; dragInfo.base = y; }
});
// narsalar (yo'l belgisi, quti, stul...) uy ustida turganda pastga tushib ketmasin: tayanch — model yuzasi
{ const base = thFloorAt; thFloorAt = function(t, x, z, maxTop){ let y = base(t, x, z, maxTop);
  for (const th of things){ if (th === t || th.dragging || !walkReady(th) || !walkNear(th, x, z)) continue; const w = walkTop(th, x, z, Math.min(0.6, (t.r || 0.3) * 0.6), maxTop); if (w > y) y = w; }
  return y; }; }
// 4) qo'zg'almas uy/bino modeli personajni urmaydi
{ const base = hzHit; hzHit = function(p, r, src, boom){ if (src && src.isThing && src.k && src.k.house && !(typeof NEW3D_HURT !== "undefined" && NEW3D_HURT[src.kind])) return; return base(p, r, src, boom); }; }
