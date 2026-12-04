/* ================= ⚡ Ochiq manba kutubxonalar: three-mesh-bvh, Draco, GSAP + 🎞 qo'shimcha kino effektlari =================
   • three-mesh-bvh 0.9.1 (MIT) — raycast (sichqoncha bilan tanlash, model ustida yurish, yerga qo'yish, 🎯 nishonga olish) uchun
     geometriyaga «bo'laklar daraxti» quriladi: katta modellarda o'nlab marta tez. Daraxt birinchi kerak bo'lganda quriladi,
     geometriya o'zgarsa (yer cho'tkasi, kubik olam) qayta quriladi; skeletli (animatsiyali) personajlarda oddiy yo'l qoladi.
   • Draco (Google, Apache-2.0) — Blender'dan «Draco compression» bilan eksport qilingan GLB'lar ham ochiladi (dekoder lib/draco/ da).
   • GSAP 3.15 (bepul) — 🗓 Kamera rejasidagi harakat uslublari (tezlashib, sekinlashib, prujina, sakrab…).
   • 🎞 Xromatik siljish (horror uchun ranglar chetga qochadi) va 🎞 Plyonka shovqini — «Kino» renderda (jonli va kadrma-kadr). */
const BVH = { on: true, m: null, built: 0, failed: false, MIN: 1500 };
try { const v = localStorage.getItem("chizma_bvh"); if (v != null) BVH.on = v === "1"; } catch (e){}
BVH.load = import(new URL("lib/bvh.module.js?v=1", document.baseURI).href).then(m => { BVH.m = m; }).catch(e => { BVH.failed = true; console.warn("bvh", e); });
{ const orig = THREE.Mesh.prototype.raycast;
  const triCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const keyOf = g => { const p = g.attributes.position; return (g.index ? g.index.version + ":" + g.index.count : "-") + "|" + p.version + ":" + p.count; };
  THREE.Mesh.prototype.raycast = function(rc, hits){
    const g = this.geometry, M = BVH.m;
    if (!BVH.on || !M || this.isSkinnedMesh || this.isInstancedMesh || (this.morphTargetInfluences && this.morphTargetInfluences.length) || !g || !g.isBufferGeometry || !g.attributes.position
      || g.drawRange.count !== Infinity || g.drawRange.start !== 0 || g.__noBvh) return orig.call(this, rc, hits);
    if (triCount(g) < BVH.MIN) return orig.call(this, rc, hits);
    const k = keyOf(g);
    if (!g.boundsTree || g.__bvhK !== k){
      // tez-tez o'zgarayotgan geometriya (masalan cho'tka bilan yer chizish): daraxtni har safar qurmaymiz
      if (g.__bvhK && g.__bvhK !== k && performance.now() - (g.__bvhT || 0) < 800){ g.__bvhT = performance.now(); g.__bvhK = k; g.boundsTree = null; return orig.call(this, rc, hits); }
      try { g.boundsTree = new M.MeshBVH(g, { indirect: true, maxLeafTris: 10 }); g.__bvhK = k; g.__bvhT = performance.now(); BVH.built++; }
      catch (e){ g.__noBvh = true; g.boundsTree = null; return orig.call(this, rc, hits); }
    }
    return M.acceleratedRaycast.call(this, rc, hits);
  }; }

// --- 🎞 qo'shimcha effektlar: kadrma-kadr (eski) zanjirga ham ---
if (typeof QL !== "undefined"){ if (QL.ca == null) QL.ca = 0; if (QL.grain == null) QL.grain = 0; }
const FxExtraShader = {
  uniforms: { tDiffuse: { value: null }, ca: { value: 0 }, grain: { value: 0 }, seed: { value: 0 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float ca, grain, seed; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
    void main(){ vec2 d = (vUv - 0.5); float r2 = dot(d, d); vec2 o = d * ca * 0.012 * (0.4 + r2 * 3.0);
      vec4 c = texture2D(tDiffuse, vUv); c.r = texture2D(tDiffuse, vUv + o).r; c.b = texture2D(tDiffuse, vUv - o).b;
      float n = h(gl_FragCoord.xy) - 0.5; c.rgb += n * grain * 0.16 * (1.0 - 0.6 * dot(c.rgb, vec3(0.333)));
      gl_FragColor = c; }`
};
{ const base = postBuild; postBuild = function(){ base.apply(this, arguments);
  try { const c = POST.comp; POST.fxx = new THREE.ShaderPass(FxExtraShader); const at = c.passes.indexOf(POST.out); c.insertPass(POST.fxx, at < 0 ? c.passes.length : at); } catch (e){ console.warn("fxx", e); } }; }
{ const base = renderView; renderView = function(cam){
  if (POST.fxx){ const U = POST.fxx.uniforms; U.ca.value = QL.ca || 0; U.grain.value = QL.grain || 0; U.seed.value = (now * 60) % 1000; POST.fxx.enabled = (QL.ca || 0) > 0 || (QL.grain || 0) > 0; }
  return base(cam); }; }

// --- panel: kino sifati qatoriga ---
{ const row = $("qlRow");
  if (row){
    const box = document.createElement("div"); box.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;flex-basis:100%";
    box.innerHTML = `<label title="Rangli chetlar — horror va «eski kamera» kadrlari uchun">🌈 Xromatik siljish <input type="range" id="qlCa" min="0" max="1" step="0.05" style="width:80px" aria-label="Xromatik siljish"></label>
      <label title="Plyonka donadorligi — kino kabi">🎞 Shovqin <input type="range" id="qlGrain" min="0" max="1" step="0.05" style="width:80px" aria-label="Plyonka shovqini"></label>
      <label title="Katta modellarda sichqoncha bilan tanlash va ustida yurish tezlashadi (three-mesh-bvh)"><input type="checkbox" id="bvhOn"> ⚡ Tez raycast (BVH)</label>`;
    const sm = row.querySelector("small"); if (sm) row.insertBefore(box, sm); else row.append(box);
    $("qlCa").value = QL.ca; $("qlGrain").value = QL.grain; $("bvhOn").checked = BVH.on;
    $("qlCa").oninput = e => { QL.ca = +e.target.value; qlSave(); };
    $("qlGrain").oninput = e => { QL.grain = +e.target.value; qlSave(); };
    $("bvhOn").onchange = e => { BVH.on = e.target.checked; try { localStorage.setItem("chizma_bvh", BVH.on ? "1" : "0"); } catch (er){} };
  }
}
// ssenariy: «xromatik 0.6», «shovqin 0.4», «xromatik o'chsin»
{ const base = parseLine; parseLine = function(l, no, ctx){
  const s = String(l || "").trim().toLowerCase(), m = s.match(/^(xromatik|shovqin|plyonka)(?:\s+siljish)?\s+(\d+(?:[.,]\d+)?|o['‘’`]?chsin|yoqilsin)\s*$/);
  if (!m) return base.apply(this, arguments);
  const v = /chsin/.test(m[2]) ? 0 : /yoqil/.test(m[2]) ? 0.5 : Math.max(0, Math.min(1, parseFloat(m[2].replace(",", ".")) > 1 ? parseFloat(m[2]) / 100 : parseFloat(m[2].replace(",", "."))));
  if (m[1] === "xromatik"){ QL.ca = v; if ($("qlCa")) $("qlCa").value = v; } else { QL.grain = v; if ($("qlGrain")) $("qlGrain").value = v; }
  return { steps: [], errors: [] }; }; }
{ const base = aiPrompt; aiPrompt = function(lines){ const s = base(lines);
  const add = `🎞 Butun video uchun effektlar (alohida qatorda): "xromatik 0.6" (rangli chetlar, horror), "shovqin 0.4" (plyonka donadorligi), "xromatik o'chsin", "shovqin o'chsin".\n\n`;
  return s.includes("QAT'IY shakllar") ? s.replace("QAT'IY shakllar", add + "QAT'IY shakllar") : s + "\n" + add; }; }
