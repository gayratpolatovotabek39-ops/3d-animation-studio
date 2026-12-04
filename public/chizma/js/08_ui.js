/* ================= UI ================= */
const scriptEl = $("script");
scriptEl.value = [
  "# Har qator navbat bilan bajariladi. 'va' bilan yozilganlar bir vaqtda.",
  "kamera 1",
  "D sahnaga chiqib qo'l silkitsin va H raqs tushsin 2 soniya",
  "A qutini olsin",
  "A qutini B ga otsin",
  "B o'rnidan tursin",
  "B A ga zarba bersin",
  "kamera C 3-shaxs",
  "C mashinani ko'tarsin",
  "C mashinani A ga otsin",
  "kamera 3 sekin",
  "B o'rnidan tursin va A o'rnidan tursin",
  "B A ni to'siqqa uloqtirsin",
  "kamera 2 sekin",
  "C g'alaba qilsin va D g'alaba qilsin"
].join("\n");
function setMsg(id, text, cls){ const el = $(id); el.textContent = text; el.className = "msg" + (cls ? " " + cls : ""); }
let aiBusy = false;
$("cmdForm").addEventListener("submit", async e => {
  e.preventDefault();
  const v = $("cmd").value.trim(); if (!v || aiBusy) return;
  let r = parseScript(v, { selected });
  if (r.pending.length){
    aiBusy = true; setMsg("cmdMsg", "Claude gapingizni tushunmoqda…");
    const a = await aiUnderstand(r.pending.map(p => p.text)); aiBusy = false;
    r = parseScript(v, { selected });
    if (r.pending.length){ setMsg("cmdMsg", aiFailMsg(a), "err"); return; }
  }
  if (r.errors.length){ setMsg("cmdMsg", r.errors[0].replace(/^1-qator: /, ""), "err"); return; }
  if (!r.steps.length) return;
  if (r.steps.length > 1 && !runner.active) runSteps(r.steps); else r.steps.forEach(launchStep);
  scriptEl.value = scriptEl.value.replace(/\s*$/, "") + "\n" + v; checkScript();
  setMsg("cmdMsg", r.aiUsed.length ? "Tushunildi: " + r.aiUsed[0].out.join(" → ") : "Bajarildi va ssenariyga qo'shildi.", "ok"); $("cmd").value = "";
});
const esc = t => t.replace(/[<>&]/g, s => ({ "<":"&lt;", ">":"&gt;", "&":"&amp;" }[s]));
function checkScript(){
  const r = parseScript(scriptEl.value, { selected });
  $("errors").innerHTML = r.errors.map(e => `<div>${esc(e)}</div>`).join("");
  $("aiInfo").innerHTML = r.aiUsed.map(u => `<div>${u.line}-qator → <b>${esc(u.out.join(" → "))}</b></div>`).join("")
    + (r.pending.length ? `<div>${r.pending.map(p => p.line).join(", ")}-qator: ▶ bosilganda Claude tushunib, buyruqqa aylantiradi. <button class="small" id="aiNow">Hozir tushuntirish</button></div>` : "");
  const b = document.getElementById("aiNow"); if (b) b.onclick = () => prepareScript("cmdMsg");
  return r;
}
async function prepareScript(msgId){
  let r = checkScript();
  if (r.pending.length){
    if (aiBusy) return null; aiBusy = true; setMsg(msgId, "Claude ssenariyni tushunmoqda…");
    const a = await aiUnderstand(r.pending.map(p => p.text)); aiBusy = false;
    r = checkScript();
    if (r.pending.length){ setMsg(msgId, aiFailMsg(a), "err"); return null; }
    setMsg(msgId, "Hammasi tushunildi.", "ok");
  }
  if (r.errors.length){ setMsg(msgId, "Ssenariyda bajarib bo'lmaydigan qator bor (pastda qizil bilan).", "err"); return null; }
  return r.steps;
}
scriptEl.addEventListener("input", checkScript);
{ const b = $("aiAll"); try { const v = localStorage.getItem("chizma_aiall"); if (v != null) b.checked = v === "1"; } catch (e){}
  b.onchange = () => { try { localStorage.setItem("chizma_aiall", b.checked ? "1" : "0"); } catch (e){} checkScript(); }; }
$("playBtn").onclick = async () => { const steps = await prepareScript("cmdMsg"); if (!steps) return; resetScene(); runSteps(steps); };
$("stopBtn").onclick = () => { stopRunner(); if (recording) stopRecording(); };
$("clearBtn").onclick = () => { scriptEl.value = ""; checkScript(); };
$("showLabels").onchange = e => $("labels").classList.toggle("off", !e.target.checked);
document.querySelectorAll("#wxRow button").forEach(b => b.onclick = () => { baseWeather = b.dataset.wx; setWeather(baseWeather); });

/* aspect */
let aspect = 16 / 9, recSize = null;
function layout(){
  const r = stage.getBoundingClientRect(); const W = Math.max(100, r.width - 32), H = Math.max(100, r.height - 32);
  let w = W, h = W / aspect; if (h > H){ h = H; w = H * aspect; }
  frame.style.width = Math.floor(w) + "px"; frame.style.height = Math.floor(h) + "px";
  if (!recSize) renderer.setSize(Math.floor(w), Math.floor(h), false);
  camera.aspect = aspect; camera.updateProjectionMatrix();
}
window.addEventListener("resize", layout);
if (window.ResizeObserver) new ResizeObserver(layout).observe(stage);
function setAspect(a){ if (recording) return; aspect = a; $("asp916").setAttribute("aria-pressed", a < 1 ? "true" : "false"); $("asp169").setAttribute("aria-pressed", a > 1 ? "true" : "false"); layout(); }
$("asp916").onclick = () => setAspect(9 / 16); $("asp169").onclick = () => setAspect(16 / 9);
function fillFightWho(){ const s2 = $("fightWho"); if (!s2) return; const v = s2.value; s2.innerHTML = chars.map(c => `<option value="${c.letter}">${c.isMonster ? c.d.tag + ": " + c.d.name : c.letter}</option>`).join(""); s2.value = v || "C";
  const s3 = $("fightVs"); const v3 = s3.value; s3.innerHTML = s2.innerHTML; s3.value = v3 || "M9"; }
fillFightWho();
$("fightCams").onclick = () => { const L = $("fightWho").value || "C"; while (cams.length < 3) addCam(camera.position, controls.target);
  const VS = $("fightVs").value || null;
  [["top"], ["side"], ["pov"]].forEach(([m], i) => { cams[i].mode = m; cams[i].who = L; cams[i].vs = VS; cams[i]._p = null; });
  for (const X of [L, VS]){ const c = X && chars.find(x => x.letter === X); if (c && !c.onStage) putOnStage(c, freeSpot(null)); } renderCams();
  setMsg("camMsg", "1-kamera " + L + (VS ? " va " + VS : "") + " ni tepadan, 2-kamera jangni yonidan kuzatadi, 3-kamera " + L + " ning ko'zi bilan" + (VS ? " " + VS + " ga" : "") + " qaraydi. Har birini ⏺ Rec bilan alohida yozing.", "ok"); };
$("saveCam").onclick = () => { addCam(camera.position, controls.target); setMsg("recMsg", "Kamera " + cams.length + " saqlandi. Ssenariyda: kamera " + cams.length, "ok"); };

/* recording */
let recInfo = "", recording = false, recorder = null, recChunks = [], videoBlob = null, videoExt = "webm";
function pickMime(){
  const q = +($("recQ").value || 1080);
  const h264 = q >= 1440 ? ["avc1.640033", "avc1.640032", "avc1.4D4033", "avc1.640028"] : q >= 1080 ? ["avc1.640028", "avc1.4D4028", "avc1.640032"] : ["avc1.42E01F", "avc1.42E01E", "avc1.640028"];
  const opts = [...h264.map(c => "video/mp4;codecs=" + c), "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  for (const m of opts) if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m; return "";
}

let liveRec = false, recSave = null;
// what recording changes (sharpness, shadow size, the frame-rate meter) is put back exactly when it ends
function recBegin(){ recSave = { pr: prNow, sh: SHADOW_N }; }
function recEnd(){
  if (recSave){ prNow = recSave.pr; if (SHADOW_N !== recSave.sh){ SHADOW_N = recSave.sh; } recSave = null; }
  if (sun.shadow.mapSize.x !== SHADOW_N){ sun.shadow.mapSize.set(SHADOW_N, SHADOW_N); if (sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; } }
  fpsEma = 60; prT = 0; last = performance.now();
  recSize = null; renderer.setPixelRatio(prNow); layout();
  drag = null; canvas.classList.remove("dragging"); controls.enabled = viewMode === "free" && !opMode;
  if (typeof MS !== "undefined"){ MS.start = null; if (MS.box) MS.box.hidden = true; }
  if (controls.update) controls.update();
}
let recQueue = null, recView = null, camLock = null;

/* live recording of every camera at once: each frame the screen view and every scene camera are rendered and encoded
   with real-time timestamps; when you stop, each camera becomes its own video in the download list */
let liveMC = null;
// MP4 yozuvchi: Mediabunny (yangi, to'g'riroq MP4 + AAC ovoz); u yuklanmagan bo'lsa — eski mp4-muxer
function mkMux(vc, W, H, fps, withAudio){
  const audio = withAudio ? { codec: AUDIO_CODEC, numberOfChannels: 2, sampleRate: 48000 } : null;
  if (window.MBMux){ try { return new MBMux({ video: { codec: vc, width: W, height: H, frameRate: fps }, audio }); } catch (e){ console.warn("mediabunny", e); } }
  return new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: vc, width: W, height: H, frameRate: fps }, ...(audio ? { audio: Object.assign({}, audio, { codec: "opus" }) } : {}), fastStart: "in-memory", firstTimestampBehavior: "offset" });
}
async function startLiveMulti(){
  if (!window.VideoEncoder || !window.Mp4Muxer) return false;
  const views = [{ key: "jonli-ekran", label: opMode ? "Operator (jonli)" : "Ekran ko'rinishi (jonli)", main: true, ord: 950 },
    ...cams.map((k, n) => ({ key: "jonli-" + (n + 1) + "-kamera", label: (n + 1) + "-kamera (jonli)", ord: 950 + n + 1, cam: k }))];
  const fps = 30, q0 = +($("recQ").value || 1080), q = cams.length >= 2 ? Math.min(q0, 720) : Math.min(q0, 1080), long = Math.round(q * 16 / 9 / 2) * 2;
  const [W, H] = aspect < 1 ? [q, long] : [long, q], bps = q >= 1080 ? 12e6 : 7e6;
  const pc = await pickCodec(W, H, fps, bps); if (!pc) return false;
  const withAudio = SND.on && await audioOk();
  let failed = null;
  for (const v of views){
    v.muxer = mkMux(pc.mx, W, H, fps, withAudio);
    v.enc = new VideoEncoder({ output: (ch, meta) => v.muxer.addVideoChunk(ch, meta), error: e => { failed = e; if (liveMC) liveMC.failed = e; } });
    try { v.enc.configure(pc.cfg); } catch (e){ return false; } }
  SND.events = [];
  recSize = [W, H]; recBegin(); renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  recording = true; liveRec = true; $("rec-badge").classList.add("on"); $("recBtn").disabled = true; $("liveRecBtn").textContent = "■ Yozishni tugatish";
  liveMC = { views, fps, iv: 1 / fps, t0snd: now, k: 0, lastIdx: -1, failed, withAudio, W, H, acc: 0 };
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  setMsg("recMsg", `Jonli yozilmoqda: ${views.length} ta video bir vaqtda (ekran + ${cams.length} ta kamera). Tugatish uchun «■ Yozishni tugatish»ni bosing.`);
  return true;
}
function liveMultiFrame(raw){
  // called once per 1/30 s of world time: frame k is stamped k/30 s, so there are no gaps and no rate changes
  const L = liveMC, st = now - L.t0snd;
  renderer.shadowMap.needsUpdate = true;       // shadows once per frame, shared by every camera
  const ts = Math.round(L.k * L.iv * 1e6), dur = Math.round(L.iv * 1e6), key = L.k % Math.round(2 / L.iv) === 0, cdt = L.k ? L.iv : null;
  L.real = (L.real || 0) + raw; // real seconds spent, to tell how much slower than real time the take runs
  const grab = v => { const f = new VideoFrame(canvas, { timestamp: ts, duration: dur }); try { v.enc.encode(f, { keyFrame: key }); } catch (e){ L.failed = e; } f.close(); };
  for (const v of L.views) if (!v.main){ const cp = camPose(v.cam, cdt); recCam.position.copy(cp.pos); recCam.fov = cp.fov; recCam.near = cp.pov ? 0.28 : 0.1; recCam.aspect = L.W / L.H; recCam.updateProjectionMatrix(); recCam.lookAt(cp.tgt); renderView(recCam); grab(v); }
  renderMain(false); grab(L.views[0]);
  L.k++;
  if (L.k % 15 === 0){ const slow = L.real / Math.max(1e-3, st);
    setMsg("recMsg", `Jonli yozilmoqda: ${st.toFixed(1)} s · ${L.views.length} ta video · 30 kadr/s, video silliq${slow > 1.15 ? ` · kompyuter sekin, sahna ${slow.toFixed(1)}× sekinroq yuryapti (videoda normal tezlikda bo'ladi)` : ""}`); }
}
async function stopLiveMulti(){
  const L = liveMC; if (!L || L.stopping) return; L.stopping = true;
  const dur = now - L.t0snd; liveMC = null; renderer.shadowMap.autoUpdate = true;
  setMsg("recMsg", "Videolar tayyorlanmoqda…");
  let failed = L.failed;
  try {
    for (const v of L.views){ await v.enc.flush(); v.enc.close(); }
    const evs = SND.events || []; SND.events = null;
    if (L.withAudio && !failed){ setMsg("recMsg", "Ovoz qo'shilmoqda…"); const ab = await renderAudio(evs, L.t0snd, dur); await encodeAudio(ab, L.views.map(v => v.muxer)); }
    for (const v of L.views) await v.muxer.finalize();
  } catch (e){ failed = failed || e; }
  SND.events = null; recording = false; liveRec = false; $("rec-badge").classList.remove("on"); $("recBtn").disabled = false; $("liveRecBtn").textContent = "⏺ Jonli yozish";
  recEnd();
  if (failed){ setMsg("recMsg", "Jonli yozishda xato: " + (failed.message || failed) + ". Sifatni 720p qilib qayta urinib ko'ring.", "err"); return; }
  if (!L.k){ setMsg("recMsg", "Yozuv juda qisqa bo'ldi.", "err"); return; }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const fresh = L.views.map(v => { const blob = new Blob([v.muxer.target.buffer], { type: "video/mp4" }); return { key: v.key, ord: v.ord, label: v.label, file: "chizma-" + stamp + "-" + v.key + ".mp4", blob, url: URL.createObjectURL(blob) }; });
  addTakes(fresh);
  setMsg("recMsg", `Tayyor: ${fresh.length} ta jonli video (${fresh.map(t => t.label).join(", ")}), ${L.W}×${L.H}, ${Math.round(1 / L.iv)} kadr/s, ${dur.toFixed(1)} s. Har birini pastdagi ro'yxatdan alohida yuklab oling.`, "ok");
}
async function startRecording(live, only, cont){
  if (recording || aiBusy) return;
  if (live){ if (startRecording.busy) return; startRecording.busy = true; let ok = false; try { ok = await startLiveMulti(); } finally { startRecording.busy = false; } if (ok) return; if (recording) return; }
  if (live || !cont) recQueue = null;
  let steps = null;
  if (!live){ steps = await prepareScript("recMsg"); if (!steps) return;
    if (!opMode && window.VideoEncoder && window.Mp4Muxer){ if (await startOffline(steps, only)) return; }
    // fallback (no frame-by-frame encoder): still one separate video per camera, the scenario is played once for each
    if (!recQueue){ const vs = opMode ? [{ key: "operator", label: "Operator", ord: 940, main: true }] : recViews(only);
      if (!vs.length){ setMsg("recMsg", "Kamida bitta kamerani belgilang.", "err"); return; }
      recQueue = { views: vs, i: 0, steps }; }
    recView = recQueue.views[recQueue.i]; camLock = recView.cam || null;
    resetScene(); }
  if (!window.MediaRecorder || !canvas.captureStream){ setMsg("recMsg", "Bu brauzer videoni yozib olishni qo'llamaydi. Chrome yoki Edge'da oching.", "err"); return; }
  const mime = pickMime(); videoExt = mime.includes("mp4") ? "mp4" : "webm";
  const q = +($("recQ").value || 1080), long = Math.round(q * 16 / 9 / 2) * 2;
  recSize = aspect < 1 ? [q, long] : [long, q];
  const bps = q >= 1440 ? 28e6 : q >= 1080 ? 16e6 : 8e6;
  recBegin(); renderer.setPixelRatio(1); renderer.setSize(recSize[0], recSize[1], false);
  const stream = canvas.captureStream(30); recChunks = [];
  { const ac = SND.on && sndOut(); if (ac && ac.createMediaStreamDestination){ if (!SND.dest){ SND.dest = ac.createMediaStreamDestination(); SND.bus.connect(SND.dest); } if (ac.state === "suspended") ac.resume().catch(() => {}); SND.dest.stream.getAudioTracks().forEach(t => stream.addTrack(t)); } }
  try { recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: bps } : { videoBitsPerSecond: bps }); }
  catch (e){ recEnd(); setMsg("recMsg", "Yozib olishni boshlab bo'lmadi: " + e.message, "err"); return; }
  recInfo = recSize[0] + "×" + recSize[1];
  recorder.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data); };
  recorder.onstop = () => {
    const liveWas = liveRec; recording = false; liveRec = false; $("rec-badge").classList.remove("on"); $("recBtn").disabled = false; $("liveRecBtn").textContent = "⏺ Jonli yozish";
    recEnd();
    videoBlob = new Blob(recChunks, { type: recorder.mimeType || "video/webm" });
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const v = liveWas ? { key: "jonli", ord: 950, label: "Jonli" } : (recView || { key: "asosiy", ord: 900, label: "Asosiy" });
    camLock = null; recView = null;
    addTakes([{ key: v.key, ord: v.ord, label: v.label, file: "chizma-" + stamp + "-" + v.key + "." + videoExt, blob: videoBlob, url: URL.createObjectURL(videoBlob) }]);
    setMsg("recMsg", "Tayyor: " + v.label + ", " + recInfo + ", " + (videoBlob.size / 1048576).toFixed(1) + " MB.", "ok");
    if (!liveWas && recQueue && !recQueue.cancel && ++recQueue.i < recQueue.views.length){ setTimeout(() => startRecording(false, only, true), 300); return; }
    recQueue = null;
  };
  recording = true; liveRec = !!live; $("rec-badge").classList.add("on"); $("recBtn").disabled = true;
  recorder.start(200);
  if (live){ $("liveRecBtn").textContent = "■ Yozishni tugatish"; setMsg("recMsg", viewMode === "free" ? "Jonli yozilmoqda. Tepadan 1-, 2- yoki 3-shaxsni tanlab, personajni boshqaring." : "Jonli yozilmoqda. Personajni boshqaring, tugatish uchun tugmani bosing."); }
  else { setMsg("recMsg", "Yozilmoqda: " + recView.label + (recQueue.views.length > 1 ? " (" + (recQueue.i + 1) + "/" + recQueue.views.length + ")" : "") + "… Ssenariy tugagach o'zi to'xtaydi."); setTimeout(() => runSteps(steps, () => setTimeout(() => stopRecording(true), 1400)), 400); }
}
function stopRecording(auto){ if (liveMC){ stopLiveMulti(); return; } if (offRec){ offRec.stop = true; return; } if (recQueue && auto !== true) recQueue.cancel = true; if (recorder && recorder.state !== "inactive") recorder.stop(); stopRunner(); }

/* frame-by-frame recording: every frame is rendered and encoded at an exact time, so the video never stutters
   even when the computer is slow; each chosen camera gets its own video from the same performance */
let offRec = null, takes = [];
const yieldUI = () => new Promise(r => { let d = false; const f = () => { if (!d){ d = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 60); });
async function pickCodec(w, h, fps, bps){
  if (!window.VideoEncoder) return null;
  const tries = [["avc", h >= 1440 ? "avc1.640033" : h >= 1080 ? "avc1.640028" : "avc1.64001f"], ["avc", "avc1.4d0033"], ["avc", "avc1.42003e"], ["vp9", "vp09.00.41.08"], ["av1", "av01.0.08M.08"]];
  for (const [mx, codec] of tries){
    const cfg = { codec, width: w, height: h, bitrate: bps, framerate: fps, latencyMode: "quality" };
    if (mx === "avc") cfg.avc = { format: "avc" };
    try { const r = await VideoEncoder.isConfigSupported(cfg); if (r && r.supported) return { mx, cfg }; } catch (e){}
  }
  return null;
}
function updateRecCams(){
  const box = $("recCams"); if (!box) return; const was = {};
  box.querySelectorAll("input").forEach(i => was[i.dataset.v] = i.checked);
  const opt = [["main", "Asosiy (rejissyor)"], ...cams.map((k, i) => ["c" + i, (i + 1) + "-kamera"])];
  box.innerHTML = opt.map(([v, t]) => `<label><input type="checkbox" data-v="${v}"${was[v] === false || (was[v] == null && v === "main" && cams.length) ? "" : " checked"}> ${t}</label>`).join("");
}
function recViews(only){
  const out = [];
  const pick = only != null ? [{ dataset: { v: "c" + only } }] : [...$("recCams").querySelectorAll("input:checked")];
  pick.forEach(i => { const v = i.dataset.v;
    if (v === "main") out.push({ key: "asosiy", label: "Asosiy", main: true, ord: 900 });
    else { const n = +v.slice(1); if (cams[n]) out.push({ key: (n + 1) + "-kamera", label: (n + 1) + "-kamera", ord: n + 1, cam: cams[n] }); } });
  return out;
}
const recCam = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 200);
async function startOffline(steps, only){
  const views = recViews(only);
  if (!views.length){ setMsg("recMsg", "Kamida bitta kamerani belgilang.", "err"); return; }
  const fps = +($("recFps").value || 30), q = +($("recQ").value || 1080), long = Math.round(q * 16 / 9 / 2) * 2;
  const [W, H] = aspect < 1 ? [q, long] : [long, q], bps = (q >= 1440 ? 24e6 : q >= 1080 ? 14e6 : 7e6) * (fps > 30 ? 1.5 : 1);
  const pc = await pickCodec(W, H, fps, bps);
  if (!pc || !window.Mp4Muxer) return false;
  const withAudio = SND.on && await audioOk();
  resetScene(); SND.events = []; const t0snd = now;
  if (POST.mode !== "off"){ sun.shadow.mapSize.set(4096, 4096); if (sun.shadow.map){ sun.shadow.map.dispose(); sun.shadow.map = null; } }
  recSize = [W, H]; recBegin(); renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  recording = true; $("rec-badge").classList.add("on"); $("recBtn").disabled = true;
  let failed = null;
  for (const v of views){
    v.muxer = mkMux(pc.mx, W, H, fps, withAudio);
    v.enc = new VideoEncoder({ output: (ch, meta) => v.muxer.addVideoChunk(ch, meta), error: e => { failed = e; } });
    v.enc.configure(pc.cfg);
  }
  const R = offRec = { stop: false, endAt: null, t: 0 };
  runSteps(steps, () => { R.endAt = R.t + 1.4; });
  const dt = 1 / fps, us = 1e6 / fps, t0 = performance.now();
  let i = 0;
  const grab = (v, k) => { const f = new VideoFrame(canvas, { timestamp: Math.round(k * us), duration: Math.round(us) }); v.enc.encode(f, { keyFrame: k % (fps * 2) === 0 }); f.close(); };
  try {
    while (!R.stop && !failed){
      simStep(dt); R.t = (i + 1) * dt;
      if (tcon) tcon.visible = false;
      for (const v of views) if (!v.main){
        const cp = camPose(v.cam, i ? dt : null); recCam.position.copy(cp.pos); recCam.fov = cp.fov; recCam.near = cp.pov ? 0.28 : 0.1; recCam.aspect = W / H; recCam.updateProjectionMatrix(); recCam.lookAt(cp.tgt);
        renderView(recCam); grab(v, i); }
      const mv = views.find(v => v.main); if (mv && fwOn()){ dirRender(W / H); grab(mv, i); renderMain(false); } else { renderMain(false); if (mv) grab(mv, i); }
      i++;
      if (R.endAt != null && R.t >= R.endAt) break;
      if (R.t > 900) break;
      if (i % 3 === 0){ drawLabels(); }
      if (i % 15 === 0){ const sp = R.t / ((performance.now() - t0) / 1000);
        setMsg("recMsg", `Kadrma-kadr yozilmoqda… ${R.t.toFixed(1)} s · ${views.length} ta video · ${sp >= 0.95 ? "real vaqtda" : "real vaqtdan " + (1 / Math.max(0.05, sp)).toFixed(1) + "× sekin"} (videoda silliq bo'ladi)`); }
      while (views.some(v => v.enc.encodeQueueSize > 3)) await new Promise(r => setTimeout(r, 4));
      await yieldUI();
    }
    setMsg("recMsg", "Videolar tayyorlanmoqda…");
    for (const v of views){ await v.enc.flush(); v.enc.close(); }
    const evs = SND.events || []; SND.events = null;
    if (withAudio){ setMsg("recMsg", "Ovoz effektlari qo'shilmoqda…"); const ab = await renderAudio(evs, t0snd, i / fps); await encodeAudio(ab, views.map(v => v.muxer)); }
    for (const v of views) await v.muxer.finalize();
  } catch (e){ failed = failed || e; }
  offRec = null; SND.events = null; stopRunner(); recording = false;
  $("rec-badge").classList.remove("on"); $("recBtn").disabled = false;
  recEnd();
  if (failed){ setMsg("recMsg", "Yozishda xato: " + (failed.message || failed) + ". 720p yoki 30 fps bilan qayta urinib ko'ring.", "err"); return true; }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const fresh = views.map(v => { const blob = new Blob([v.muxer.target.buffer], { type: "video/mp4" }); return { key: v.key, ord: v.ord, label: v.label, file: "chizma-" + stamp + "-" + v.key + ".mp4", blob, url: URL.createObjectURL(blob) }; });
  addTakes(fresh);
  setMsg("recMsg", `Tayyor: ${fresh.map(t => t.label).join(", ")} — ${fresh.length} ta video, ${W}×${H}, ${fps} fps, ${(i / fps).toFixed(1)} s. Har birini alohida yoki hammasini ketma-ket yuklab oling.`, "ok");
  return true;
}
function addTakes(fresh){
  // a new take of the same camera replaces the old one; the list stays in camera order 1, 2, 3…
  const keys = new Set(fresh.map(t => t.key));
  takes.filter(t => keys.has(t.key)).forEach(t => URL.revokeObjectURL(t.url));
  takes = takes.filter(t => !keys.has(t.key)).concat(fresh).sort((a, b) => a.ord - b.ord);
  renderTakes(takes.indexOf(fresh[0]));
}
function renderTakes(show){
  const box = $("takes"); box.innerHTML = ""; $("dlBtn").hidden = true;
  if (!takes.length) return;
  const v = $("preview");
  const play = k => { v.src = takes[k].url; v.hidden = false; box.querySelectorAll(".take").forEach((r, j) => r.classList.toggle("on", j === k)); };
  takes.forEach((t, k) => { const row = document.createElement("div"); row.className = "take";
    row.innerHTML = `<b>${t.label}</b><span>${t.file} · ${(t.blob.size / 1048576).toFixed(1)} MB${t.saved ? " · ✓ yuklandi" : ""}</span>`;
    row.append(mkBtn("▶ Ko'rish", "small", () => play(k)), mkBtn("⬇ Yuklab olish", "small", () => saveTakes([t])));
    box.appendChild(row); });
  const row = document.createElement("div"); row.className = "row";
  if (takes.length > 1){
    row.appendChild(mkBtn("⬇ Hammasini alohida-alohida yuklab olish (" + takes.map(t => t.label.replace("-kamera", "")).join(", ") + ")", "primary", () => saveTakes(takes)));
    row.appendChild(mkBtn("⬇ Bitta ZIP ichida (har biri alohida fayl)", "", () => saveZip(takes))); }
  row.appendChild(mkBtn("Ro'yxatni tozalash", "small", () => { takes.forEach(t => URL.revokeObjectURL(t.url)); takes = []; $("preview").hidden = true; renderTakes(); }));
  box.appendChild(row);
  if (show != null) play(show);
}
async function getDl(){
  let dl = null;
  try { dl = window.claude && window.claude.use ? await window.claude.use("downloads") : null; } catch (e){ dl = null; }
  if (!dl) setMsg("recMsg", "Bu oynada yuklab olish ishlamayapti. Sahifani claude.ai saytida oching va qayta urinib ko'ring.", "err");
  return dl;
}
async function saveOne(dl, file, blob){
  // a second save right after the first can be refused while the first prompt is still open: wait and try again
  for (let k = 0; k < 8; k++){
    try { await dl.save({ filename: file, data: blob }); return null; }
    catch (e){ const code = e && e.code; if (code !== "rate_limited") return code || "xato"; await new Promise(r => setTimeout(r, 1500)); }
  }
  return "rate_limited";
}
async function saveTakes(list){
  const dl = await getDl(); if (!dl) return;
  let n = 0; const bad = [];
  for (const t of list){
    setMsg("recMsg", `Yuklab olinmoqda: ${t.label} (${n + 1}/${list.length})…`);
    const err = await saveOne(dl, t.file, t.blob);
    if (err){ bad.push(t.label + (err === "declined" ? " (bekor qilindi)" : "")); } else { n++; t.saved = true; }
    renderTakes();
  }
  setMsg("recMsg", bad.length ? `${n} ta video alohida fayl bo'lib yuklab olindi. Yuklanmadi: ${bad.join(", ")} — o'sha qatordagi tugmani bosing.` : `${n} ta video alohida fayllar bo'lib yuklab olindi: ${list.map(t => t.file).join(", ")}.`, bad.length ? "err" : "ok");
}
// one .zip holding every camera as its own .mp4 (stored, not recompressed): one click, still separate videos inside
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++){ let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8){ let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
async function makeZip(list){
  const d0 = new Date(), DOSD = ((d0.getFullYear() - 1980) << 9) | ((d0.getMonth() + 1) << 5) | d0.getDate();
  const parts = [], cen = []; let off = 0;
  for (const t of list){
    const data = new Uint8Array(await t.blob.arrayBuffer()), name = new TextEncoder().encode(t.file), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true);
    h.setUint16(12, DOSD, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(h.buffer, name, data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint16(14, DOSD, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    cen.push(c.buffer, name); off += 30 + name.length + data.length;
  }
  const cs = cen.reduce((a, b) => a + b.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, list.length, true); end.setUint16(10, list.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...cen, end.buffer], { type: "application/zip" });
}
async function saveZip(list){
  const dl = await getDl(); if (!dl) return;
  setMsg("recMsg", "ZIP tayyorlanmoqda…");
  const zip = await makeZip(list), stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const err = await saveOne(dl, "chizma-" + stamp + "-kameralar.zip", zip);
  setMsg("recMsg", err ? "ZIP yuklanmadi (" + err + ")." : `ZIP yuklab olindi: ichida ${list.length} ta alohida video (${list.map(t => t.file).join(", ")}).`, err ? "err" : "ok");
}

