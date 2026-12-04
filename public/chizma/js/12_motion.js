/* ================= video → motion: pose tracking (MediaPipe, runs in the viewer's browser) ================= */
const clips = []; let clipSeq = 0, overlayClip = null, analyzing = false;
const TRACK_COL = ["#2f63c9", "#d9412b", "#2c8a57", "#c2399a"];
const BONES = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,31],[28,32]];
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
let mpLand = null, mpLoading = null;
async function getLandmarker(){
  if (mpLand) return mpLand;
  if (!mpLoading) mpLoading = (async () => {
    const base = new URL("mp/", document.baseURI).href;
    const vision = await import(base + "vision_bundle_esm.js");
    const fileset = await vision.FilesetResolver.forVisionTasks(base + "wasm");
    const b64 = (await (await fetch(base + "pose_model_b64.txt")).text()).trim();
    const bin = atob(b64), model = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) model[i] = bin.charCodeAt(i);
    const opts = (dl, mode, n, c) => ({ baseOptions: { modelAssetBuffer: model.slice(), delegate: dl }, runningMode: mode, numPoses: n,
      minPoseDetectionConfidence: c, minPosePresenceConfidence: c, minTrackingConfidence: c });
    const make = async (mode, n, c) => { try { return await vision.PoseLandmarker.createFromOptions(fileset, opts("GPU", mode, n, c)); } catch (e){ return await vision.PoseLandmarker.createFromOptions(fileset, opts("CPU", mode, n, c)); } };
    mpLand = { full: await make("IMAGE", 4, 0.3), pool: [], make };
    return mpLand; })();
  try { return await mpLoading; } catch (e){ mpLoading = null; throw e; }
}
const vid = $("vidSrc"), vOver = $("vidOver"), vctx = vOver.getContext("2d");
let vidName = "";
$("vidFile").onchange = e => { const f = e.target.files[0]; if (!f) return;
  if (vid.src) URL.revokeObjectURL(vid.src); vid.src = URL.createObjectURL(f); vidName = f.name; overlayClip = null;
  $("vidBox").hidden = false; $("vidAnalyze").disabled = false; setMsg("vidMsg", "Video tayyor. «Harakatlarni o'qish» ni bosing.", "ok"); };
function seekTo(v, t){ return new Promise(res => { let to, fin = false; const done = () => { if (fin) return; fin = true; v.removeEventListener("seeked", onSeek); clearTimeout(to); res(); };
  const onSeek = () => { if (v.requestVideoFrameCallback) setTimeout(done, 120); else done(); };
  if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(() => done());
  to = setTimeout(done, 4000); v.addEventListener("seeked", onSeek); v.currentTime = t; }); }
function poseBox(img){ let x0 = 1, y0 = 1, x1 = 0, y1 = 0, n = 0; for (const p of img){ if (p[2] < 0.3) continue; n++; x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return n < 6 ? null : [x0, y0, x1, y1]; }
function poseVis(img){ let s = 0; for (const i of [11, 12, 23, 24, 25, 26, 27, 28]) s += img[i][2]; return s / 8; }
const cropCv = document.createElement("canvas"), cropG = cropCv.getContext("2d");
function trackCrop(T, v, L){
  // one VIDEO-mode landmarker per person, fed a close-up that follows them: it keeps tracking from the last pose,
  // so turns, spinning kicks and a hidden face do not lose the person the way a fresh detection does
  const W = v.videoWidth, H = v.videoHeight, side = L.side, sx = L.cx - side / 2, sy = L.cy - side / 2, S = 384;
  cropCv.width = cropCv.height = S; cropG.fillStyle = "#000"; cropG.fillRect(0, 0, S, S); cropG.drawImage(v, sx, sy, side, side, 0, 0, S, S);
  let r; try { r = T.lm.detectForVideo(cropCv, (T.ts += 40)); } catch (e){ return null; }
  if (!r.landmarks || !r.landmarks.length) return null;
  const l = r.landmarks[0], w = r.worldLandmarks[0]; if (!w || w.length !== 33) return null;
  return { img: l.map(p => [(sx + p.x * side) / W, (sy + p.y * side) / H, p.visibility == null ? 1 : p.visibility]), w: w.map(p => [p.x, p.y, p.z]), crop: true };
}
async function takeTracker(lm){
  const free = lm.pool.find(p => !p.busy); if (free){ free.busy = true; return free; }
  if (lm.pool.length >= 4) return null;
  const T = { lm: await lm.make("VIDEO", 1, 0.15), busy: true, ts: 0 }; lm.pool.push(T); return T;
}
function detectCrop(lm, v, box, grow){
  const W = v.videoWidth, H = v.videoHeight;
  const cx = (box[0] + box[2]) / 2 * W, cy = (box[1] + box[3]) / 2 * H, side = Math.max((box[2] - box[0]) * W, (box[3] - box[1]) * H) * (grow || 1.45) + 24;
  const sx = cx - side / 2, sy = cy - side / 2, S = 384; cropCv.width = cropCv.height = S;
  cropG.fillStyle = "#000"; cropG.fillRect(0, 0, S, S); cropG.drawImage(v, sx, sy, side, side, 0, 0, S, S);
  let r; try { r = lm.detect(cropCv); } catch (e){ return null; }
  if (!r.landmarks || !r.landmarks.length) return null;
  const l = r.landmarks[0], w = r.worldLandmarks[0]; if (!w || w.length !== 33) return null;
  return { img: l.map(p => [(sx + p.x * side) / W, (sy + p.y * side) / H, p.visibility == null ? 1 : p.visibility]), w: w.map(p => [p.x, p.y, p.z]), crop: true };
}
const appCv = document.createElement("canvas"), appG = appCv.getContext("2d", { willReadFrequently: true });
const APP_SEG = [[[11, 12], [23, 24]], [[23], [25]], [[24], [26]], [[25], [27]], [[26], [28]], [[11], [13]], [[12], [14]]];
function appearance(v, poses){
  // mean colour along torso, thighs, shins and upper arms: tells two people apart when they cross or one is missed for a while
  const W = 160, H = Math.max(1, Math.round(160 * v.videoHeight / v.videoWidth)); appCv.width = W; appCv.height = H; appG.drawImage(v, 0, 0, W, H);
  let data; try { data = appG.getImageData(0, 0, W, H).data; } catch (e){ return; }
  const at = (x, y) => { x = Math.round(clampN(x * W, 0, W - 1)); y = Math.round(clampN(y * H, 0, H - 1)); const i = (y * W + x) * 4; return [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]; };
  const mid = (img, ids) => ids.reduce((a, i) => [a[0] + img[i][0] / ids.length, a[1] + img[i][1] / ids.length], [0, 0]);
  for (const p of poses){ const f = [];
    for (const [A, B] of APP_SEG){ const a = mid(p.img, A), b = mid(p.img, B); let r = 0, g = 0, bl = 0;
      for (let k = 1; k <= 7; k++){ const u = k / 8, c = at(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u); r += c[0] / 7; g += c[1] / 7; bl += c[2] / 7; }
      f.push(r, g, bl); }
    // left/right pairs averaged so a turn does not change the signature
    p.app = [f[0], f[1], f[2], (f[3] + f[6]) / 2, (f[4] + f[7]) / 2, (f[5] + f[8]) / 2, (f[9] + f[12]) / 2, (f[10] + f[13]) / 2, (f[11] + f[14]) / 2, (f[15] + f[18]) / 2, (f[16] + f[19]) / 2, (f[17] + f[20]) / 2];
  }
}
function appDist(a, b){ if (!a || !b) return 0; let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s / a.length); }
function samePose(a, b){ const ha = hipImg(a.img), hb = hipImg(b.img); const ta = Math.max(0.02, torsoImg(a.img, 1)); return Math.hypot(ha[0] - hb[0], ha[1] - hb[1]) < ta * 0.6; }
$("vidAnalyze").onclick = async () => {
  if (analyzing || !vid.src) return; analyzing = true; $("vidAnalyze").disabled = true;
  try {
    setMsg("vidMsg", "Harakatni o'qiydigan model yuklanmoqda… (birinchi marta 20 MB atrofida)");
    const lm = await getLandmarker();
    if (!vid.duration || !isFinite(vid.duration)) await new Promise(r => vid.addEventListener("loadedmetadata", r, { once: true }));
    const fps = +($("vidFps").value || 15), dur = Math.min(vid.duration, 90), n = Math.max(2, Math.floor(dur * fps));
    const raw = []; vid.pause(); $("vidProg").hidden = false;
    let live = [];                       // people being followed: each has its own tracker and a moving close-up
    const W = vid.videoWidth, H = vid.videoHeight;
    const fitLive = (L, img) => { const b = poseBox(img); if (!b) return; const cx = (b[0] + b[2]) / 2 * W, cy = (b[1] + b[3]) / 2 * H, side = Math.max(96, Math.max((b[2] - b[0]) * W, (b[3] - b[1]) * H) * 1.75);
      if (L.cx != null){ L.vx = (L.vx || 0) * 0.5 + (cx - L.cx) * 0.5; L.vy = (L.vy || 0) * 0.5 + (cy - L.cy) * 0.5; }
      L.cx = L.cx == null ? cx : L.cx * 0.2 + cx * 0.8; L.cy = L.cy == null ? cy : L.cy * 0.2 + cy * 0.8; L.base = L.base == null ? side : L.base * 0.6 + side * 0.4; L.side = L.base; };
    for (let i = 0; i < n; i++){
      const t = i / fps; await seekTo(vid, t);
      const poses = [];
      for (const L of live){
        if (L.vx){ L.cx += L.vx; L.cy += L.vy; }                       // look where the person is heading
        let c = trackCrop(L.T, vid, L);
        if (!(c && poseVis(c.img) > 0.25)){ L.side = L.base * (1.5 + Math.min(1, L.miss * 0.25)); c = trackCrop(L.T, vid, L); }   // wider look before giving up
        if (c && poseVis(c.img) > 0.25){ c.L = L; poses.push(c); fitLive(L, c.img); L.miss = 0; } else { L.miss++; L.vx = (L.vx || 0) * 0.6; L.vy = (L.vy || 0) * 0.6; } }
      // two trackers that slid onto the same person: keep the clearer one
      poses.sort((a, b) => poseVis(b.img) - poseVis(a.img));
      for (let a = 0; a < poses.length; a++) for (let b = poses.length - 1; b > a; b--) if (samePose(poses[a], poses[b])){ poses[b].L.miss = 99; poses.splice(b, 1); }
      let full = [];
      try { const r = lm.full.detect(vid); full = (r.landmarks || []).map((l, k) => ({ img: l.map(p => [p.x, p.y, p.visibility == null ? 1 : p.visibility]), w: (r.worldLandmarks[k] || []).map(p => [p.x, p.y, p.z]) })).filter(p => p.w.length === 33); } catch (e){}
      for (const d of full){
        if (poses.some(p => samePose(p, d))) continue;
        const b = poseBox(d.img); if (!b) continue;
        const near = live.find(L => L.miss > 0 && Math.abs(L.cx / W - (b[0] + b[2]) / 2) < L.side / W * 0.4 && Math.abs(L.cy / H - (b[1] + b[3]) / 2) < L.side / H * 0.4);
        if (near){ fitLive(near, d.img); near.miss = 0; d.L = near; poses.push(d); continue; }
        const T = await takeTracker(lm); if (!T){ poses.push(d); continue; }
        const L = { T, miss: 0 }; fitLive(L, d.img); trackCrop(T, vid, L); live.push(L); d.L = L; poses.push(d);
      }
      for (const L of live) if (L.miss > fps * 2.5){ L.T.busy = false; L.dead = true; }
      live = live.filter(L => !L.dead);
      const keep = poses.map(p => ({ img: p.img, w: p.w, crop: p.crop }));
      appearance(vid, keep);
      raw.push({ t, poses: keep });
      if (i % 3 === 0){ $("vidProg").value = i / n; setMsg("vidMsg", "Video o'qilmoqda… " + Math.round(i / n * 100) + "% (" + keep.length + " odam ko'rinmoqda)"); await new Promise(r => setTimeout(r, 0)); }
    }
    for (const T of lm.pool){ T.busy = false; }
    const asp = (vid.videoWidth / vid.videoHeight) || 16 / 9;
    const clip = buildClip(raw, fps, asp);
    if (!clip.tracks.length){ setMsg("vidMsg", "Videoda odam topilmadi. Odam butun bo'yi bilan aniq ko'rinadigan video tanlang.", "err"); return; }
    clip.id = ++clipSeq; clip.name = "video " + clip.id; clip.file = vidName; clip.trimA = 0; clip.trimB = clip.dur; clip.speed = 1; clip.mirror = false;
    clips.push(clip); overlayClip = clip; renderClips(); saveClips();
    vid.currentTime = 0;
    setMsg("vidMsg", clip.name + ": " + clip.tracks.length + " ta odam topildi. Har biriga personaj tanlang va «▶ Sahnada ijro» ni bosing. Video ham yonma-yon o'ynaydi.", "ok");
  } catch (e){ setMsg("vidMsg", "Harakatni o'qib bo'lmadi: " + ((e && e.message) || e), "err"); }
  finally { analyzing = false; $("vidAnalyze").disabled = false; $("vidProg").hidden = true; }
};
function hipImg(im){ return [(im[23][0] + im[24][0]) / 2, (im[23][1] + im[24][1]) / 2]; }
function torsoImg(im, asp){ const h = hipImg(im); return Math.hypot(((im[11][0] + im[12][0]) / 2 - h[0]) * asp, (im[11][1] + im[12][1]) / 2 - h[1]); }
function lerpArr(a, b, u){ return a.map((p, i) => p.map((v, k) => v + (b[i][k] - v) * u)); }
function smoothSeq(seq, r){ return seq.map((_, i) => { const out = seq[i].map(p => p.map(() => 0)); let ws = 0;
  for (let k = -r; k <= r; k++){ const j = clampN(i + k, 0, seq.length - 1), w = r + 1 - Math.abs(k); ws += w; seq[j].forEach((p, a) => p.forEach((v, b) => out[a][b] += v * w)); }
  return out.map(p => p.map(v => v / ws)); }); }
function movAvg(arr, r){ return arr.map((_, i) => { let s = 0, n = 0; for (let k = -r; k <= r; k++){ const j = i + k; if (j < 0 || j >= arr.length) continue; s += arr[j]; n++; } return s / n; }); }
const UPV = V3(0, 1, 0), EU = new THREE.Euler();
function frameQ(yAxis, zHint){
  const y = yAxis.clone().normalize(); let z = zHint.clone().addScaledVector(y, -zHint.dot(y));
  if (z.lengthSq() < 1e-5) z = Math.abs(y.z) < 0.9 ? V3(0, 0, 1).addScaledVector(y, -y.z) : V3(1, 0, 0).addScaledVector(y, -y.x);
  z.normalize(); const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
function qDeg(q){ EU.setFromQuaternion(q, "XYZ"); return [EU.x / DEG, EU.y / DEG, EU.z / DEG]; }
function bendAxis(a, b, sg){
  // which way the elbow/knee points: from the bend itself when the limb is clearly bent, otherwise a calm default
  // (forward, a little up), blended so a nearly straight arm or leg does not spin around its own axis
  const perp = v => v.clone().addScaledVector(a, -v.dot(a));
  const z = perp(b).multiplyScalar(sg), k = clampN((z.length() - 0.08) / 0.3, 0, 1);
  const def = perp(V3(0, 0, 1)).add(perp(V3(0, 1, 0)).multiplyScalar(0.3 * sg));
  if (def.lengthSq() < 1e-6) def.set(1, 0, 0);
  def.normalize(); if (z.lengthSq() > 1e-8) z.normalize();
  const out = def.multiplyScalar(1 - k).addScaledVector(z, k);
  return out.lengthSq() > 1e-6 ? out : V3(0, 0, 1);
}
function retarget(w){
  const wv = i => V3(w[i][0], -w[i][1], -w[i][2]), mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
  const vx = wv(23).sub(wv(24)); vx.y = 0; if (vx.lengthSq() < 1e-6) vx.set(1, 0, 0); vx.normalize();
  const fwd = new THREE.Vector3().crossVectors(vx, UPV).normalize(), yaw = Math.atan2(fwd.x, fwd.z);
  const qr = new THREE.Quaternion().setFromAxisAngle(UPV, -yaw), P_ = [];
  for (let i = 0; i < 33; i++) P_[i] = wv(i).applyQuaternion(qr);
  const hc = mid(P_[23], P_[24]), sc = mid(P_[11], P_[12]);
  const qSp = frameQ(sc.clone().sub(hc), V3(0, 0, 1)), iSp = qSp.clone().invert();
  const sv = P_[11].clone().sub(P_[12]).applyQuaternion(iSp); const qCh = new THREE.Quaternion().setFromAxisAngle(UPV, Math.atan2(-sv.z, sv.x));
  const iChest = qSp.clone().multiply(qCh).invert();
  const out = { spine: qDeg(qSp), chest: qDeg(qCh) };
  const hf = P_[0].clone().sub(mid(P_[7], P_[8])).applyQuaternion(iChest); hf.y += 0.02;
  const hy = Math.atan2(hf.x, hf.z) / DEG, hp = Math.atan2(-hf.y, Math.hypot(hf.x, hf.z)) / DEG;
  out.neck = [clampN(hp * 0.4, -30, 30), clampN(hy * 0.4, -40, 40), 0]; out.head = [clampN(hp * 0.6, -35, 35), clampN(hy * 0.6, -45, 45), 0];
  for (const [s, a, b, c] of [["L", 11, 13, 15], ["R", 12, 14, 16]]){
    const up = P_[b].clone().sub(P_[a]).applyQuaternion(iChest).normalize(), fo = P_[c].clone().sub(P_[b]).applyQuaternion(iChest).normalize();
    out["sh" + s] = qDeg(frameQ(up.clone().negate(), bendAxis(up, fo, 1)));
    out["el" + s] = [-Math.acos(clampN(up.dot(fo), -1, 1)) / DEG, 0, 0]; out["wr" + s] = [0, 0, 0];
  }
  for (const [s, a, b, c, toe] of [["L", 23, 25, 27, 31], ["R", 24, 26, 28, 32]]){
    const th = P_[b].clone().sub(P_[a]).normalize(), sn = P_[c].clone().sub(P_[b]).normalize();
    const qH = frameQ(th.clone().negate(), bendAxis(th, sn, -1)), ang = Math.acos(clampN(th.dot(sn), -1, 1));
    const ft = P_[toe].clone().sub(P_[c]).applyQuaternion(qH.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V3(1, 0, 0), ang)).invert());
    out["hip" + s] = qDeg(qH); out["kn" + s] = [ang / DEG, 0, 0]; out["an" + s] = [clampN(Math.atan2(-ft.y, ft.z) / DEG, -40, 50), 0, 0];
  }
  const legLen = (P_[23].distanceTo(P_[25]) + P_[25].distanceTo(P_[27]) + P_[24].distanceTo(P_[26]) + P_[26].distanceTo(P_[28])) / 2;
  const footMin = Math.min(P_[27].y, P_[28].y, P_[31].y, P_[32].y);
  return { out, yaw, ratio: clampN((hc.y - footMin) / Math.max(0.3, legLen), 0.12, 1.02) };
}
function oneEuroSeq(seq, fps, minCut, beta){
  // forward-backward one-euro filter on arrays of points: smooth when slow, follow quickly when fast (punches, kicks)
  const run = arr => { const out = []; let prev = null, dPrev = null;
    for (const fr of arr){ if (!prev){ prev = fr.map(p => p.slice()); dPrev = fr.map(p => p.map(() => 0)); out.push(prev); continue; }
      const te = 1 / fps, cur = fr.map((p, a) => p.map((v, b) => { const d = (v - prev[a][b]) / te, ad = 1 / (1 + 1 / (2 * Math.PI * 1.0 * te)); const dh = dPrev[a][b] + ad * (d - dPrev[a][b]); dPrev[a][b] = dh;
        const cut = minCut + beta * Math.abs(dh), al = 1 / (1 + 1 / (2 * Math.PI * cut * te)); return prev[a][b] + al * (v - prev[a][b]); }));
      prev = cur; out.push(cur); }
    return out; };
  const f = run(seq), b = run(seq.slice().reverse()).reverse();
  return f.map((fr, i) => fr.map((p, a) => p.map((v, k) => (v + b[i][a][k]) / 2)));
}
function buildClip(raw, fps, asp){
  const N = raw.length; let tracks = [];
  raw.forEach((fr, fi) => {
    const dets = fr.poses.map(p => { const c = hipImg(p.img); return { p, cx: c[0] * asp, cy: c[1], sz: torsoImg(p.img, asp) }; }).filter(d => d.sz > 0.02);
    const pairs = [];
    tracks.forEach((tr, ti) => { const gap = fi - tr.lastF; if (gap > fps * 1.5) return;
      const px = tr.cx + tr.vx * gap, py = tr.cy + tr.vy * gap, gate = Math.max(tr.sz, 0.04) * (0.9 + 0.25 * gap);
      dets.forEach((d, di) => { const dd = Math.hypot(d.cx - px, d.cy - py), ds = Math.abs(Math.log(d.sz / tr.sz)), da = appDist(d.p.app, tr.app);
        if (dd < gate * (da < 0.06 ? 1.6 : 1) && ds < 0.7 && da < 0.16) pairs.push([dd / gate + ds + da * 8, ti, di]); }); });
    pairs.sort((a, b) => a[0] - b[0]); const ut = new Set(), ud = new Set();
    for (const [, ti, di] of pairs){ if (ut.has(ti) || ud.has(di)) continue; ut.add(ti); ud.add(di); const tr = tracks[ti], d = dets[di], gap = fi - tr.lastF;
      tr.vx = tr.vx * 0.5 + 0.5 * (d.cx - tr.cx) / gap; tr.vy = tr.vy * 0.5 + 0.5 * (d.cy - tr.cy) / gap; tr.f[fi] = d.p; tr.cx = d.cx; tr.cy = d.cy; tr.sz = tr.sz * 0.7 + d.sz * 0.3; tr.lastF = fi; tr.count++;
      if (d.p.app) tr.app = tr.app ? tr.app.map((v, q) => v * 0.85 + d.p.app[q] * 0.15) : d.p.app.slice(); }
    dets.forEach((d, di) => { if (ud.has(di)) return; const tr = { f: [], cx: d.cx, cy: d.cy, vx: 0, vy: 0, sz: d.sz, lastF: fi, firstF: fi, count: 1, app: d.p.app ? d.p.app.slice() : null }; tr.f[fi] = d.p; tracks.push(tr); });
  });
  // stitch tracklets: a track that starts where another ended a moment ago is the same person
  tracks.sort((a, b) => a.firstF - b.firstF);
  for (let i = 0; i < tracks.length; i++) for (let j = 0; j < tracks.length; j++){
    const A = tracks[i], B = tracks[j]; if (A === B || A.dead || B.dead || B.firstF <= A.lastF || B.firstF - A.lastF > fps * 4) continue;
    const bp = B.f[B.firstF], bc = hipImg(bp.img), d = Math.hypot(bc[0] * asp - A.cx, bc[1] - A.cy);
    const da = appDist(A.app, B.app);
    if (da < 0.15 && d < Math.max(A.sz, 0.05) * (da < 0.08 ? 5 : 2.5)){ B.f.forEach((p, k) => { if (p) A.f[k] = p; }); A.lastF = B.lastF; A.cx = B.cx; A.cy = B.cy; A.count += B.count; B.dead = true; j = -1; }
  }
  tracks = tracks.filter(t => !t.dead);
  const good = tracks.filter(t => t.count >= Math.max(5, N * 0.18) && t.f.filter(Boolean).reduce((a, p) => a + poseVis(p.img), 0) / t.count > 0.45).sort((a, b) => b.count - a.count).slice(0, 4);
  good.forEach(t => { let sx = 0, k = 0; t.f.forEach(p => { if (p){ sx += hipImg(p.img)[0]; k++; } }); t.mx = sx / k; }); good.sort((a, b) => a.mx - b.mx);
  const filled = good.map(tr => {
    const idx = []; for (let i = 0; i < N; i++) if (tr.f[i]) idx.push(i);
    const img = [], w = [], vis = [];
    for (let i = 0; i < N; i++){
      if (tr.f[i]){ img[i] = tr.f[i].img; w[i] = tr.f[i].w; vis[i] = true; continue; }
      vis[i] = false; let a = -1, b = -1; for (const j of idx){ if (j < i) a = j; else { b = j; break; } }
      if (a < 0){ img[i] = tr.f[b].img; w[i] = tr.f[b].w; } else if (b < 0){ img[i] = tr.f[a].img; w[i] = tr.f[a].w; }
      else { const u = (i - a) / (b - a); img[i] = lerpArr(tr.f[a].img, tr.f[b].img, u); w[i] = lerpArr(tr.f[a].w, tr.f[b].w, u); }
    }
    // low-confidence joints lean on the previous frame before filtering
    for (let i = 1; i < N; i++) for (let j = 0; j < 33; j++){ const v = img[i][j][2]; if (v < 0.5){ const k = 0.5 - v; w[i][j] = w[i][j].map((x, q) => x * (1 - k) + w[i - 1][j][q] * k); } }
    return { ims: smoothSeq(img, 1), ws: oneEuroSeq(w, fps, 1.2, 0.6), vis };
  });
  const all = []; filled.forEach(t => t.ims.forEach(im => all.push(torsoImg(im, asp)))); all.sort((a, b) => a - b);
  const Tm = all[Math.floor(all.length / 2)] || 0.2;
  const outTracks = filled.map((t, k) => {
    const sz = movAvg(t.ims.map(im => torsoImg(im, asp)), 10), foot = t.ims.map(im => Math.max(im[27][1], im[28][1], im[31][1], im[32][1]));
    const frames = []; let prevYaw = null;
    for (let i = 0; i < N; i++){
      const im = t.ims[i], h = hipImg(im), s = Math.max(0.02, sz[i]), mpu = 0.5 / s;
      const arr = foot.slice(Math.max(0, i - 20), Math.min(N, i + 21)).sort((a, b) => a - b), base = arr[Math.floor(arr.length * 0.85)];
      const r = retarget(t.ws[i]); let yaw = r.yaw;
      if (prevYaw != null){ while (yaw - prevYaw > Math.PI) yaw -= 2 * Math.PI; while (yaw - prevYaw < -Math.PI) yaw += 2 * Math.PI; } prevYaw = yaw;
      frames.push({ x: (h[0] - 0.5) * asp * mpu, z: -(4 * Tm / s - 4) * 0.8, jy: Math.max(0, (base - foot[i]) * mpu - 0.06), yaw, ratio: r.ratio, pose: r.out,
        img: im.map(p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]), vis: t.vis[i] });
    }
    const sx = movAvg(frames.map(f => f.x), 3), sz2 = movAvg(frames.map(f => f.z), 6), sy = movAvg(frames.map(f => f.yaw), 2);
    frames.forEach((f, i) => { f.x = sx[i]; f.z = clampN(sz2[i], -6, 6); f.yaw = sy[i]; });
    return { frames, assign: chars[k] || null };
  });
  return { fps, dur: (N - 1) / fps, tracks: outTracks };
}
const MIRROR_KEYS = { shL:"shR", shR:"shL", elL:"elR", elR:"elL", wrL:"wrR", wrR:"wrL", hipL:"hipR", hipR:"hipL", knL:"knR", knR:"knL", anL:"anR", anR:"anL" };
function mirrorPose(p){ const o = {}; for (const k in p){ const src = p[MIRROR_KEYS[k] || k]; o[k] = [src[0], -src[1], -src[2]]; } return o; }
function sampleTrack(tr, f){
  const n = tr.frames.length, i = clampN(Math.floor(f), 0, n - 1), j = Math.min(n - 1, i + 1), u = clampN(f - i, 0, 1), a = tr.frames[i], b = tr.frames[j];
  const pose = {}; for (const k of J){ const A = a.pose[k], B = b.pose[k]; pose[k] = A.map((v, q) => Math.abs(B[q] - v) > 90 ? (u < 0.5 ? v : B[q]) : v + (B[q] - v) * u); }
  const L = (p, q) => p + (q - p) * u; return { x: L(a.x, b.x), z: L(a.z, b.z), jy: L(a.jy, b.jy), yaw: L(a.yaw, b.yaw), ratio: L(a.ratio, b.ratio), pose };
}
function contactCheck(c, act, dt){
  act.prev = act.prev || {}; act.hitT = act.hitT || {};
  for (const [jn, kind, thr] of [["wrL", "punch", 3.5], ["wrR", "punch", 3.5], ["anL", "kick", 4.5], ["anR", "kick", 4.5]]){
    const p = V3(); c.j[jn].getWorldPosition(p); const q = act.prev[jn]; act.prev[jn] = p;
    if (!q || dt <= 0) continue; const sp = p.distanceTo(q) / dt; if (sp < thr || (kind === "kick" && p.y < 0.3)) continue;
    for (const o of cast){ if (o === c || o.inCar || o.flying || o.carriedBy) continue;
      const d = Math.hypot(p.x - o.pos.x, p.z - o.pos.z), dy = Math.abs(p.y - (o.pos.y + o.height * 0.6));
      if (d > o.r + 0.2 || dy > o.height * 0.45 || now - (act.hitT[o.letter] || -9) < 0.45) continue; act.hitT[o.letter] = now;
      const word = kind === "kick" ? "KRAK!" : ["POW!", "BAM!", "WHAM!"][Math.floor(Math.random() * 3)];
      if (o.action && o.action.isClip){ fx(o.pos, o.height, word); shake = Math.max(shake, 0.18); }
      else { const hit = o.react(c, c.heavy ? "kick" : kind); if (hit !== false){ fx(o.pos, o.height, word); shake = Math.max(shake, 0.22); } } }
    for (const th of things){ if (th.state !== "rest" || p.y > th.h + 0.15) continue;
      if (Math.hypot(p.x - th.pos.x, p.z - th.pos.z) < th.r + 0.12){ const dir = p.clone().sub(q).setY(0); if (dir.lengthSq() < 1e-6) continue;
        if (th.fragile && sp > 5.5) breakThing(th, dir.normalize(), sp); else bump(th, dir, Math.min(8, sp), c); } }
  }
}
function clipRange(clip){ const a = clampN(clip.trimA || 0, 0, clip.dur), b = clampN(clip.trimB == null ? clip.dur : clip.trimB, a + 0.1, clip.dur); return [a, b]; }
function actClip(clip, tr, base){
  const [A, B] = clipRange(clip), sp = clip.speed || 1, mir = !!clip.mirror, len = (B - A) / sp;
  return { done: false, t: 0, exact: true, ownArms: true, isClip: true,
    start(c){ c.sitting = null; c.lying = false; c.yawTarget = null; c.knock.set(0, 0, 0); if (c.holding) dropHeld(c, V3()); },
    update(c, dt){ this.t += dt; const ct = A + Math.min(this.t, len) * sp, fr = sampleTrack(tr, ct * clip.fps), f0 = sampleTrack(tr, A * clip.fps);
      const dx = (fr.x - f0.x) * (mir ? -1 : 1);
      c.pos.x = clampN(base.x + dx, -LIM, LIM); c.pos.z = clampN(base.z + (fr.z - f0.z), -LIM, LIM); c.root.rotation.y = mir ? -fr.yaw : fr.yaw; c.jumpY = fr.jy; c.lastFight = now;
      const y = (fr.ratio * (c.d.th[0] + c.d.sn[0]) + 0.06) / c.hipH - 1;
      contactCheck(c, this, dt);
      if (this.t >= len){ this.done = true; c.jumpY = 0; }
      return P(Object.assign({}, mir ? mirrorPose(fr.pose) : fr.pose, { y: Math.min(0.02, y) })); } };
}
let clipSync = null;
function startClip(id, who){
  const clip = clips.find(k => k.id === id); if (!clip) return 0;
  const list = clip.tracks.map((tr, i) => ({ tr, c: who && who[i] !== undefined ? who[i] : tr.assign })).filter(x => x.c);
  if (!list.length) return 0;
  for (const x of list){ if (!x.c.onStage) putOnStage(x.c); if (x.c.inCar) ejectFromCar(x.c); if (x.c.carriedBy){ x.c.carriedBy.holding = null; x.c.carriedBy = null; } x.c.flying = null; }
  const [A, B] = clipRange(clip), mir = clip.mirror ? -1 : 1;
  const anchor = list.reduce((a, x) => a.add(V3(x.c.pos.x, 0, x.c.pos.z)), V3()).multiplyScalar(1 / list.length);
  // keep the people's spacing from the video: place each one relative to the group centre
  const f0 = list.map(x => sampleTrack(x.tr, A * clip.fps)), m0 = f0.reduce((a, f) => a.add(V3(f.x * mir, 0, f.z)), V3()).multiplyScalar(1 / list.length);
  list.forEach((x, i) => { const base = anchor.clone().add(V3(f0[i].x * mir - m0.x, 0, f0[i].z - m0.z)); x.c.queue = []; x.c.action = actClip(clip, x.tr, base); x.c.action.start(x.c); });
  // the video in the panel plays along, so the motion can be compared
  if (vid.src && overlayClip === clip && !recording){ try { vid.currentTime = A; vid.playbackRate = clip.speed || 1; vid.play().catch(() => {}); clipSync = { clip, until: performance.now() + (B - A) / (clip.speed || 1) * 1000 + 200 }; } catch (e){} }
  if (!runner.active && !recording && $("clipCam") && $("clipCam").checked){
    camFollow = null; scriptPov = null; const tgt = anchor.clone().add(V3(0, 1.0, 0)); const dir = camera.position.clone().sub(controls.target).setY(0).normalize();
    camMove = { fp: camera.position.clone(), ft: controls.target.clone(), tp: tgt.clone().addScaledVector(dir, 6.5).add(V3(0, 0.9, 0)), tt: tgt, t: 0, dur: 0.6 };
  }
  return (B - A) / (clip.speed || 1);
}
function drawOverlay(){
  if (clipSync && performance.now() > clipSync.until){ try { vid.pause(); } catch (e){} clipSync = null; }
  const W = vOver.clientWidth, H = vOver.clientHeight; if (!W || !H) return;
  if (vOver.width !== W || vOver.height !== H){ vOver.width = W; vOver.height = H; }
  vctx.clearRect(0, 0, W, H); if (!overlayClip || !vid.videoWidth) return;
  const sc = Math.min(W / vid.videoWidth, (H - 0) / vid.videoHeight), dw = vid.videoWidth * sc, dh = vid.videoHeight * sc, ox = (W - dw) / 2, oy = (H - dh) / 2;
  const fi = Math.round(vid.currentTime * overlayClip.fps);
  overlayClip.tracks.forEach((tr, k) => { const fr = tr.frames[Math.min(fi, tr.frames.length - 1)]; if (!fr || !fr.vis || !fr.img) return;
    const P2 = i => [ox + fr.img[i][0] * dw, oy + fr.img[i][1] * dh];
    vctx.strokeStyle = TRACK_COL[k]; vctx.lineWidth = 3; vctx.lineCap = "round";
    for (const [a, b] of BONES){ const A = P2(a), B = P2(b); vctx.beginPath(); vctx.moveTo(A[0], A[1]); vctx.lineTo(B[0], B[1]); vctx.stroke(); }
    const h = P2(0); vctx.fillStyle = TRACK_COL[k]; vctx.beginPath(); vctx.arc(h[0], h[1] - 18, 11, 0, Math.PI * 2); vctx.fill();
    vctx.fillStyle = "#fff"; vctx.font = "bold 13px sans-serif"; vctx.textAlign = "center"; vctx.textBaseline = "middle"; vctx.fillText(String(k + 1), h[0], h[1] - 18); });
}
function charOptions(sel){ return `<option value="">— hech kim —</option>` + chars.map(c => `<option value="${c.letter}"${sel === c ? " selected" : ""}>${c.isMonster ? c.d.tag + "-maxluq: " + c.d.name : c.letter}</option>`).join(""); }
function mkBtn(text, cls, fn){ const b = document.createElement("button"); b.textContent = text; if (cls) b.className = cls; b.onclick = fn; return b; }
function renderClips(){
  const box = $("clipList"); box.innerHTML = "";
  clips.forEach(k => {
    const d = document.createElement("div"); d.className = "clip";
    d.innerHTML = `<h3>${k.name} <small>${k.dur.toFixed(1)} s · ${k.tracks.length} odam${k.file ? " · " + esc(k.file) : ""}</small></h3>`;
    k.tracks.forEach((tr, ti) => { const row = document.createElement("div"); row.className = "trk";
      row.innerHTML = `<span class="sw" style="background:${TRACK_COL[ti]}"></span><span>${ti + 1}-odam →</span>`;
      const sel = document.createElement("select"); sel.innerHTML = charOptions(tr.assign); sel.setAttribute("aria-label", k.name + ", " + (ti + 1) + "-odam uchun personaj");
      sel.onchange = () => { tr.assign = chars.find(c => c.letter === sel.value) || null; saveClips(); };
      row.appendChild(sel); d.appendChild(row); });
    const opt = document.createElement("div"); opt.className = "trk clipopt";
    const num = (label, val, set) => { const l = document.createElement("label"); l.textContent = label + " "; const i = document.createElement("input"); i.type = "number"; i.step = "0.1"; i.min = "0"; i.max = k.dur.toFixed(1); i.value = (+val).toFixed(1); i.onchange = () => { set(parseFloat(i.value) || 0); saveClips(); }; l.appendChild(i); return l; };
    opt.append(num("Boshi", k.trimA || 0, v => k.trimA = v), num("Oxiri", k.trimB == null ? k.dur : k.trimB, v => k.trimB = v));
    const spd = document.createElement("select"); spd.innerHTML = [0.5, 0.75, 1, 1.25, 1.5, 2].map(v => `<option value="${v}"${(k.speed || 1) == v ? " selected" : ""}>${v}×</option>`).join(""); spd.setAttribute("aria-label", "Tezlik"); spd.onchange = () => { k.speed = +spd.value; saveClips(); };
    const mr = document.createElement("label"); mr.innerHTML = `<input type="checkbox"${k.mirror ? " checked" : ""}> Ko'zgu`; mr.querySelector("input").onchange = e => { k.mirror = e.target.checked; saveClips(); };
    opt.append(spd, mr); d.appendChild(opt);
    const r = document.createElement("div"); r.className = "row";
    r.append(
      mkBtn("▶ Sahnada ijro", "primary", () => { if (recording || runner.active) return; overlayClip = k; const t = startClip(k.id, null); setMsg("vidMsg", t ? k.name + " ijro etilmoqda (" + t.toFixed(1) + " s)." : "Avval kamida bitta odamga personaj tanlang.", t ? "ok" : "err"); }),
      mkBtn("Ssenariyga qo'shish", "", () => { const line = k.name + ": " + k.tracks.map(t => t.assign ? t.assign.letter : "-").join(" "); scriptEl.value = scriptEl.value.replace(/\s*$/, "") + "\n" + line; checkScript(); setMsg("vidMsg", "Ssenariyga qo'shildi: " + line, "ok"); }),
      mkBtn("✕", "small", () => { const i = clips.indexOf(k); if (i >= 0) clips.splice(i, 1); if (overlayClip === k) overlayClip = null; renderClips(); saveClips(); checkScript(); }));
    d.appendChild(r); box.appendChild(d);
  });
}
function saveClips(){ try { localStorage.setItem("chizma_clips_v1", JSON.stringify({ seq: clipSeq, clips: clips.map(k => ({ id: k.id, name: k.name, file: k.file, fps: k.fps, dur: k.dur, trimA: k.trimA || 0, trimB: k.trimB == null ? k.dur : k.trimB, speed: k.speed || 1, mirror: !!k.mirror,
  tracks: k.tracks.map(t => ({ assign: t.assign ? t.assign.letter : null, frames: t.frames.map(f => ({ x: +f.x.toFixed(3), z: +f.z.toFixed(3), jy: +f.jy.toFixed(3), yaw: +f.yaw.toFixed(3), ratio: +f.ratio.toFixed(3), vis: f.vis ? 1 : 0,
    pose: Object.fromEntries(Object.entries(f.pose).map(([n, v]) => [n, v.map(a => Math.round(a))])) })) })) })) })); } catch (e){} }
function loadClips(){ try { const s = JSON.parse(localStorage.getItem("chizma_clips_v1") || "null"); if (!s) return; clipSeq = s.seq || 0;
  for (const k of s.clips){ k.tracks.forEach(t => { t.assign = chars.find(c => c.letter === t.assign) || null; t.frames.forEach(f => f.img = null); }); clips.push(k); }
  renderClips(); } catch (e){} }




