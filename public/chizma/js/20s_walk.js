/* ================= 🚶 Model ustida yurish: shahar, uy, xona modellarining yo'lak, zina, ko'prik, pollari =================
   Har bir qo'zg'almas model (bino, diorama, xona, eshik...) uchun bir marta "yurish xaritasi" yasaladi:
   modelning uchburchaklari yuqoridan qaraganda katakchalarga (≈0.3 m) yoyiladi. Har katakda:
   • yuqoriga qaragan yuzalar — ustida turish mumkin bo'lgan pol/yo'lak/zina,
   • qalin bo'laklar va tik devorlar — to'siq (balandlik oralig'i bilan).
   Personaj va maxluqlar shu xarita bo'yicha zinalardan chiqadi, yo'lakda yuradi, ko'prik tagidan o'tadi, devordan o'tmaydi. */
const WALK = { cache: {} };
function walkBuild(th){
  const inst = th._monInst; if (!inst) return null;
  const key = th.kind + "@" + inst.scale.x.toFixed(4); if (WALK.cache[key] !== undefined) return WALK.cache[key];
  inst.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(inst.matrixWorld).invert(), M = new THREE.Matrix4(), tris = [];
  const box = new THREE.Box3(), a = V3(), b = V3(), c = V3();
  inst.traverse(o => {
    if (!o.isMesh || o.isSkinnedMesh || !o.geometry || !o.geometry.attributes.position) return;
    for (let q = o; q && q !== inst; q = q.parent) if (!q.visible) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material]; if (mats.every(m => !m || m.visible === false || m.opacity < 0.05)) return;
    const pos = o.geometry.attributes.position, arr = pos.isInterleavedBufferAttribute ? pos.data.array : pos.array;
    const k = !pos.normalized ? 1 : arr instanceof Int8Array ? 1 / 127 : arr instanceof Uint8Array ? 1 / 255 : arr instanceof Int16Array ? 1 / 32767 : arr instanceof Uint16Array ? 1 / 65535 : 1;
    M.multiplyMatrices(inv, o.matrixWorld);
    const vx = new Float32Array(pos.count * 3), v = V3();
    for (let i = 0; i < pos.count; i++){ v.set(pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k).applyMatrix4(M); vx[i * 3] = v.x; vx[i * 3 + 1] = v.y; vx[i * 3 + 2] = v.z; box.expandByPoint(v); }
    tris.push({ vx, idx: o.geometry.index, n: o.geometry.index ? o.geometry.index.count : pos.count });
  });
  if (!tris.length || box.isEmpty()){ WALK.cache[key] = null; return null; }
  const s = inst.scale.x || 1, ext = Math.max(box.max.x - box.min.x, box.max.z - box.min.z), cs = Math.max(Math.min(0.3 / s, ext / 40), ext / 220);
  const x0 = box.min.x - cs, z0 = box.min.z - cs, NX = Math.ceil((box.max.x - x0) / cs) + 2, NZ = Math.ceil((box.max.z - z0) / cs) + 2;
  const up = new Map(), dn = new Map(), st = new Map(), push = (m, i, v) => { let l = m.get(i); if (!l) m.set(i, l = []); l.push(v); };
  for (const T of tris){ const vx = T.vx, idx = T.idx;
    for (let t = 0; t + 2 < T.n; t += 3){
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      a.set(vx[i0 * 3], vx[i0 * 3 + 1], vx[i0 * 3 + 2]); b.set(vx[i1 * 3], vx[i1 * 3 + 1], vx[i1 * 3 + 2]); c.set(vx[i2 * 3], vx[i2 * 3 + 1], vx[i2 * 3 + 2]);
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = c.x - a.x, wy = c.y - a.y, wz = c.z - a.z;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nl = Math.hypot(nx, ny, nz); if (nl < 1e-12) continue;
      const nyn = ny / nl, minx = Math.min(a.x, b.x, c.x), maxx = Math.max(a.x, b.x, c.x), minz = Math.min(a.z, b.z, c.z), maxz = Math.max(a.z, b.z, c.z);
      const ci0 = Math.max(0, Math.floor((minx - x0) / cs)), ci1 = Math.min(NX - 1, Math.floor((maxx - x0) / cs)), cj0 = Math.max(0, Math.floor((minz - z0) / cs)), cj1 = Math.min(NZ - 1, Math.floor((maxz - z0) / cs));
      if (Math.abs(nyn) >= 0.3){
        // yotiq/qiya yuza: katak markazidagi balandlik (tekislik tenglamasi)
        const det = ux * wz - uz * wx; let hit = false;
        const at = (px, pz) => { const dx = px - a.x, dz = pz - a.z, l1 = (dx * wz - dz * wx) / det, l2 = (ux * dz - uz * dx) / det; return (l1 >= -1e-4 && l2 >= -1e-4 && l1 + l2 <= 1 + 1e-4) ? a.y + l1 * uy + l2 * wy : null; };
        for (let i = ci0; i <= ci1; i++) for (let j = cj0; j <= cj1; j++){ const y = at(x0 + (i + 0.5) * cs, z0 + (j + 0.5) * cs); if (y == null) continue; hit = true; push(nyn > 0 ? up : dn, i * NZ + j, y); }
        // katak markazini yopmaydigan juda ingichka bo'lak (panjara, sim) — ustida turib bo'lmaydi, faqat to'siq
        if (!hit && nyn > 0){ const i = Math.floor(((a.x + b.x + c.x) / 3 - x0) / cs), j = Math.floor(((a.z + b.z + c.z) / 3 - z0) / cs); if (i >= 0 && j >= 0 && i < NX && j < NZ) push(st, i * NZ + j, [Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y)]); }
      } else {
        // tik devor: yuqoridan chiziq bo'lib ko'rinadi — u o'tgan kataklarga to'siq (balandlik oralig'i bilan)
        const y0 = Math.min(a.y, b.y, c.y), y1 = Math.max(a.y, b.y, c.y);
        const seg = (px, pz, p, q) => { const sx = q.x - p.x, sz = q.z - p.z, L = sx * sx + sz * sz; let tt = L > 0 ? ((px - p.x) * sx + (pz - p.z) * sz) / L : 0; tt = Math.max(0, Math.min(1, tt)); return Math.hypot(p.x + sx * tt - px, p.z + sz * tt - pz); };
        for (let i = ci0; i <= ci1; i++) for (let j = cj0; j <= cj1; j++){ const px = x0 + (i + 0.5) * cs, pz = z0 + (j + 0.5) * cs;
          if (Math.min(seg(px, pz, a, b), seg(px, pz, b, c), seg(px, pz, c, a)) < cs * 0.55) push(st, i * NZ + j, [y0, y1]); }
      }
    }
  }
  // har katak: qattiq oraliqlar (yuqori yuza → pastki yuza) va ustida turish mumkin bo'lgan balandliklar
  const cells = new Map(), thick = 0.12 / s;
  const keys = new Set([...up.keys(), ...dn.keys(), ...st.keys()]);
  for (const id of keys){
    const hits = [].concat((up.get(id) || []).map(y => [y, 1]), (dn.get(id) || []).map(y => [y, -1])).sort((p, q) => q[0] - p[0]);
    const sol = [], tops = [];
    for (let i = 0; i < hits.length; i++){ const [y, t] = hits[i];
      if (t === 1){ tops.push(y); let k = i + 1; while (k < hits.length && hits[k][1] === 1 && y - hits[k][0] < 0.02 / s) k++;
        if (k < hits.length && hits[k][1] === -1){ sol.push([hits[k][0], y]); i = k; } else sol.push([y - thick, y]); }
      else sol.push([y, y + thick]); }
    for (const r of (st.get(id) || [])) sol.push(r);
    cells.set(id, { tops: tops.sort((p, q) => p - q), sol });
  }
  const G = { x0, z0, cs, NX, NZ, cells, s, R: Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2, cx: (box.min.x + box.max.x) / 2, cz: (box.min.z + box.max.z) / 2 };
  WALK.cache[key] = G; return G;
}
// dunyo nuqtasi → model katakchasi (aylanish, siljish va o'lcham hisobga olinadi)
function walkLocal(th, x, z){
  const G = th.__walk, inst = th._monInst; if (!G || !inst) return null;
  inst.updateMatrixWorld(); const e = inst.matrixWorld.elements, S = Math.hypot(e[0], e[1], e[2]) || 1;
  const dx = x - e[12], dz = z - e[14], lx = (dx * e[0] + dz * e[2]) / (S * S), lz = (dx * e[8] + dz * e[10]) / (S * S);
  return { lx, lz, S, ty: e[13] };
}
function walkCell(G, lx, lz){ const i = Math.floor((lx - G.x0) / G.cs), j = Math.floor((lz - G.z0) / G.cs); if (i < 0 || j < 0 || i >= G.NX || j >= G.NZ) return null; return G.cells.get(i * G.NZ + j) || null; }
function walkReady(th){
  if (!th.isStatic || !th._monInst || !th.k || !th.k.mymon || th.state === "broken" || !th.mesh.visible) return false;
  if (th.__walk === undefined){ try { th.__walk = walkBuild(th); } catch (e){ console.warn("walk", e); th.__walk = null; } }
  return !!th.__walk;
}
function walkNear(th, x, z){ const G = th.__walk, s = th._monInst.scale.x * (th.mesh.scale.x || 1); return Math.hypot(x - th.pos.x, z - th.pos.z) < (G.R + Math.hypot(G.cx, G.cz)) * s + 1; }
// ustida turish mumkin bo'lgan eng baland yuza (maxTop dan oshmagan)
function walkTop(th, x, z, r, maxTop){
  const L = walkLocal(th, x, z); if (!L) return -Infinity; const G = th.__walk, rl = r / L.S; let best = -Infinity;
  for (const [ox, oz] of [[0, 0], [rl, 0], [-rl, 0], [0, rl], [0, -rl]]){ const C = walkCell(G, L.lx + ox, L.lz + oz); if (!C) continue;
    for (const t of C.tops){ const y = L.ty + t * L.S; if (y <= maxTop + 1e-3 && y > best) best = y; } }
  return best;
}
// gavda (oyoq + y0 … oyoq + y1) shu joyda modelning qattiq qismiga tegadimi
function walkBlocked(th, x, z, foot, y0, y1){
  const L = walkLocal(th, x, z); if (!L) return false; const C = walkCell(th.__walk, L.lx, L.lz); if (!C) return false;
  const a = foot + y0, b = foot + y1; for (const [s0, s1] of C.sol){ const w0 = L.ty + s0 * L.S, w1 = L.ty + s1 * L.S; if (w1 > a && w0 < b) return true; } return false;
}
// 1) pol: model ichidagi yo'lak, zina, ko'prik, xona poli ham "yer" hisoblanadi
{ const base = supportAt; supportAt = function(x, z, r, maxTop, ignore){ let s = base(x, z, r, maxTop, ignore);
  for (const th of things){ if (th.dragging || th === ignore || !walkReady(th) || !walkNear(th, x, z)) continue;
    const y = walkTop(th, x, z, r, maxTop); if (y > s) s = y; }
  return s; }; }
// 2) to'siq: eski "butun asos — qattiq quti" qoidasi yurish xaritasi bor modellar uchun o'chiriladi
{ const base = solidFoot; solidFoot = function(th){ if (walkReady(th)) return null; return base(th); }; }
// 3) devor: personaj yoki maxluq qattiq qismga kirsa — oxirgi bo'sh joyiga qaytadi
function walkTick(){
  const W = things.filter(th => walkReady(th)); if (!W.length) return;
  const stepH = (typeof STEP_UP !== "undefined" ? STEP_UP : 1) + 0.03;
  const check = (ent, p, foot, top) => {
    let hit = false; for (const th of W){ if (th === ent || !walkNear(th, p.x, p.z)) continue; if (walkBlocked(th, p.x, p.z, foot, stepH, top)){ hit = true; break; } }
    const F = ent.__wfree;
    if (!hit){ if (!F) ent.__wfree = { x: p.x, z: p.z }; else { F.x = p.x; F.z = p.z; } return; }
    if (F && Math.hypot(F.x - p.x, F.z - p.z) < 1.2){ p.x = F.x; p.z = F.z; } };
  for (const c of cast){ if (!c.onStage || c.flying || c.carriedBy || c.inCar || (typeof drag !== "undefined" && drag === c)) continue; check(c, c.pos, c.gy || c.pos.y, Math.min(1.6, (c.height || 1.7) * 0.9)); }
  for (const th of things){ if (!th.mon || th.isStatic || th.state === "held" || th.dragging) continue; check(th, th.mesh.position, th.mesh.position.y, Math.min(1.8, th.h * 0.8)); }
}
{ const base = simStep; simStep = function(dt){ base(dt); if (dt > 0) walkTick(); }; }
// model ko'chirilsa yoki o'lchami o'zgarsa — xarita o'z-o'zidan to'g'ri (u modelning o'z koordinatasida); o'chirilsa — tashlanadi
{ const r0 = Thing.prototype.remove; Thing.prototype.remove = function(){ this.__walk = undefined; return r0.call(this); }; }
