# Character Animation System — Audit, Gap Analysis & Plan (Stages 1–4)

Status: **Stage 5 — waiting for approval.** No implementation code has been written.
Branch: `feature/character-animation-system` (from `main`). Spec: [SPEC.md](./SPEC.md).

---

## 1. Architecture audit — what exists today

| Area | Where | What it does |
|---|---|---|
| Data model | `types/scene.ts` | Plain-JSON scene. `ModelObject { modelId, strips: ClipStrip[] }`; `Keyframe` = object transform (pos/rot/scale + easing `linear/ease/constant`). |
| Model import | `lib/models/modelLoader.ts` | GLTF/GLB (+Meshopt) and FBX via `parse()`; auto-scales cm models; lists clips; adds animation-only FBX files (Mixamo "without skin"). |
| Retargeting | `modelLoader.ts › retarget()` | Name-based loose bone matching (`mixamorig:Hips` ≈ `mixamorigHips`); drops tracks for missing bones. No rest-pose / bone-length correction. |
| In-place | `inPlaceClip()` | Removes root horizontal motion (cached in a WeakMap). |
| Playback | `components/viewport/SceneModel.tsx › useStripAnimation` | One `AnimationMixer` per model instance, driven by **timeline frame** (not wall clock); strips evaluated → actions with time + weight; `SkeletonUtils.clone` per instance. |
| Clip strips (NLA) | `ClipStrip`, `evaluateStrips`, `TimelineTracks.tsx` | Start, length, loop, speed, inPlace; overlap = short cross-blend. |
| Object keyframes | `lib/animation.ts` | Transform-only key interpolation. |
| Timeline | `components/timeline/*` | Frame, keyframe rows, strips, trajectory bars. |
| Animation UI | `components/properties/AnimationTab.tsx` | Strip management for a selected model. |
| Persistence | `lib/project.ts`, `hooks/useProjectPersistence.ts` | Save/open JSON project + assets. |
| Render | `lib/render/*` | Offline frame-stepped render → WebM. Same frame clock as viewport. |
| People library | `lib/models/peopleLibrary.ts`, `PeopleSection.tsx` | Bundled characters. |

Project rules (AGENTS.md / CLAUDE.md) that the design must respect: stores hold plain JSON only; all animation driven by `currentFrame / fps`; small components; no new npm deps without a reason.

## 2. Gap analysis

| Capability | State | Notes |
|---|---|---|
| Skeleton/SkinnedMesh load & play | ✅ exists | Reuse as-is. |
| Clip blending / transitions | 🟡 partial | Only strip-overlap crossfade; no layers, masks, additive. |
| Retargeting | 🟡 partial | Name-only; needs bone map editor + rest-pose correction. |
| Mocap compatibility | 🟡 partial | Mixamo FBX works; BVH not supported. |
| Animation export | 🔴 missing | Only video export. Need GLB export via `GLTFExporter` (with clips + morph tracks). |
| Bone keyframes / pose editing (FK) | 🔴 missing | Keyframes are object-level only. |
| IK (limbs, look-at, hand-to-prop) | 🔴 missing | Use three's `CCDIKSolver` + custom 2-bone IK. |
| Bone constraints, props attached to hand | 🔴 missing | Parent-to-bone socket + offset. |
| Pose library | 🔴 missing | |
| Weight painting / repair | 🔴 missing | Large; propose read-only weight **visualization** first, painting later (see risks). |
| Facial capability detection | 🔴 missing | |
| Morph-target / facial-bone control | 🔴 missing | |
| Expressions, presets, editor | 🔴 missing | |
| Eyes (look-at, saccades), auto-blink | 🔴 missing | |
| Audio import/waveform/scrub | 🔴 missing | Video export has no audio track either. |
| Speech→viseme pipeline | 🔴 missing | |
| Animation layers / priority / masks | 🔴 missing | |
| Tests | 🔴 missing | No test runner in package.json. |

## 3. Technical architecture

```
Character Animation System (per ModelObject, evaluated at frame f)
│
├─ CapabilityProfile (detected once per ModelAsset, cached)
│     bones, skeleton tree, morph targets per mesh, facial bones, clips, rig type
│
├─ Body layer stack ─────────────┐
│   base clips (strips) → mixer  │   AnimationMixer (existing, extended with
│   layers (override/additive,   │   per-layer weight + bone masks)
│   bone masks: upper/lower…)    │
│   FK bone keys → pose          │
│   IK pass (limbs, hand→prop)   ├─► Skeleton pose
│   head look-at                 │
├─ Face channel stack ───────────┤
│   expression keys/presets      │
│   eyes + auto-blink            │   FacialChannel bus (abstract channels:
│   lip-sync visemes             ├─► jawOpen, mouthFunnel, browInnerUp, eyeBlinkL …)
│                                │        │
│                                │        ▼
└─ Unified Controller ───────────┘   FaceRigAdapter → morph influences and/or facial bone rotations
```

**Abstract facial channel bus.** All facial sources write to ~52 ARKit-style named channels, not to meshes. A per-character `FaceRigAdapter` (auto-built from the CapabilityProfile, user-editable mapping) maps channels → morph targets (any mesh, multi-mesh aware) or → facial bone rotations. This is what makes different topologies work.

**Ownership & blending rules for shared facial controls**

| Channel group | Owner | Rule |
|---|---|---|
| Jaw open, lips, mouth shapes | Lip Sync | `final = lerp(expression, viseme, lipSyncWeight)` where lipSyncWeight = 1 while speaking, eased to 0 in silence (SIL). Expression's mouth corners (smile/frown) are **added** on top, clamped 0–1, so speech keeps the emotion. |
| Brows, cheeks, nose | Expression | Lip sync never writes these. |
| Eyelids | Max(expression, blink) | Blink overrides openness; expression sets base squint. |
| Eye direction | Eye tracking | Expression cannot move eyes. |
| Head/neck bones | Body | Face may add small additive head motion (layered, masked to neck/head). |

**Body layers:** ordered stack; each layer = `mode: override|additive`, `weight 0–1`, `mask: bone set`, `priority`. Example "fight while angry": base = fight clip; face channels = Angry; no conflict because body and face touch disjoint outputs.

**Data (plain JSON, added to `ModelObject`, all optional → old projects load unchanged):**
```ts
character?: {
  layers: AnimLayer[];            // {id,name,mode,weight,mask,priority,strips,boneKeys}
  face?: { expressionKeys: ExprKey[]; blink: BlinkSettings; eyes: EyeSettings; rigMap?: FaceRigMap };
  lipSync?: { audioId: string; startFrame: number; visemeKeys: VisemeKey[]; weight: number };
  props?: { boneName: string; objectId: string; offset: Transform }[];
  ik?: IKChain[];
}
```
Audio files go into `assetStore` like textures/models and are saved with the project.

**Speech → viseme pipeline (not volume-based)**
1. Decode audio (`AudioContext.decodeAudioData`) → mono 16 kHz in a **Web Worker**.
2. Engine options (pluggable `SpeechAnalyzer` interface):
   - **A. Offline phoneme recognizer** (wav2vec2/Allosaurus-style ONNX model via onnxruntime-web, in a worker) → timed phonemes → viseme table. Language-independent-ish. Needs a model file (~30–100 MB) and one dependency.
   - **B. Transcript + forced alignment**: user pastes text (or gets it from a transcription service), we align with phoneme dictionary + energy/spectral segmentation. Lighter, needs text.
   - **C. Fallback**: spectral-formant heuristic (vowel class from formants, MBP/FV/SIL from energy & fricative bands) — labelled "approximate" in UI.
3. Phoneme→viseme mapping table (AA EE IH OH OU FV MBP WQ L TH CH SIL), coarticulation smoothing, min-duration rules.
4. Output = editable `VisemeKey[]` on the timeline; manual edits are preserved on re-analysis of other ranges.
Recommendation: ship C + B first (no big download), add A as optional engine.

## 4. Proposed files

```
lib/character/
  capabilities.ts      detect bones, morphs, facial bones, skeleton tree → CapabilityProfile
  faceChannels.ts      channel list, presets (9 expressions), blending rules
  faceRigAdapter.ts    channel → morph/bone mapping, auto-map by name (ARKit, Mixamo, VRM, CC)
  layers.ts            layer stack evaluation, bone masks
  boneKeys.ts          FK pose keys + interpolation (quaternion slerp)
  ik.ts                two-bone IK, look-at, hand-to-prop
  blink.ts, eyes.ts    deterministic (seeded, frame-based) blink & saccades
  exportGlb.ts         GLTFExporter with baked clips + morph tracks
lib/audio/
  audioAsset.ts, waveform.ts (peaks precomputed in worker), playback.ts (frame-synced)
lib/lipsync/
  visemes.ts, phonemeMap.ts, analyzer.ts (interface), engines/{heuristic,aligned,onnx}.ts
  lipsync.worker.ts
components/character/        (one "Character" tab group in the right panel)
  CharacterTab.tsx  BodyPanel.tsx  FacePanel.tsx  LipSyncPanel.tsx  LayersPanel.tsx  PresetsPanel.tsx
components/timeline/
  AudioTrack.tsx  VisemeTrack.tsx  ExpressionTrack.tsx   (new rows in the existing Timeline)
components/viewport/
  useCharacterAnimation.ts (extends useStripAnimation; no duplicate mixer)
  FaceHandles.tsx, BoneGizmo.tsx
tests/  (vitest)  + tests/fixtures/ real GLB/FBX characters
```
No new editor or viewport: everything plugs into the existing right panel, Timeline and Viewport.

## 5. UI integration
- Right panel: Animation tab becomes "Animation / Character" when a model is selected, with sub-tabs Body · Face · Lip Sync · Layers · Presets.
- Timeline: expandable character rows → layers, expression keys, viseme strip with labels, audio waveform.
- Viewport: bone pick & rotate gizmo, IK target handles, face handles (sliders mapped to drag) — off by default.
- Beginner path: preset buttons (expressions, "auto lip-sync", "auto blink"); advanced path: channel sliders, curves, masks.

## 6. Compatibility analysis
| Character type | Expected support |
|---|---|
| Mixamo (FBX/GLB) | Full body; face = **none** (Mixamo has no face rig) → reported; jaw/eyes only if bones exist. |
| ARKit-blendshape GLB (Ready Player Me style, VRM) | Full face + lip sync via auto-map. |
| Facial-bone rigs (jaw, eye, brow bones) | Mapped via bone adapter; fewer channels. |
| No facial rig | Report clearly. Feasible auto-generation: **eye look-at + jaw bone** if eye/jaw geometry is separable; full blendshape generation is not realistic in-browser → out of scope v1. |
| Multi-mesh | Adapter drives every mesh that has the morph name (head, teeth, tongue, lashes). |
Nothing mutates source geometry; adapters only set `morphTargetInfluences` and bone transforms on cloned instances.

## 7. Performance
- Capability detection & face mapping cached per asset; no per-frame allocation (reused Quaternion/Vector temps, preallocated channel Float32Array).
- Audio decode, waveform peaks, speech analysis in Web Workers with `AbortController` cancellation.
- Evaluate only on frame change (current invalidate model); `mixer.uncacheRoot` + dispose on unmount.
- Render path stays frame-stepped; add audio muxing to WebM export (Opus) as a later stage.

## 8. Testing strategy
Add **vitest** (dev dep only) for pure logic: keyframe/slerp, layer blend, mask, face channel blending & ownership, viseme mapping, blink determinism, capability detection on real files (Node GLTFLoader with fixtures), save/load round-trip, GLB export round-trip.
Browser checks (Playwright, already used locally): playback sync, waveform/frame sync, regression of the existing timeline/strips, memory (renderer.info counts before/after load-unload).
Fixtures: existing repo characters + one Mixamo FBX + one ARKit-blendshape GLB + one facial-bone GLB (CC0 sources, to be chosen and approved).

## 9. Implementation stages (dependency order)

| # | Stage | Depends on | Complexity | Est. |
|---|---|---|---|---|
| 0 | Test harness (vitest) + fixtures | – | S | 0.5 d |
| 1 | Capability detection + report UI | 0 | S | 1 d |
| 2 | Data model `character` + persistence migration | 1 | S | 1 d |
| 3 | Layer stack + bone masks (refactor useStripAnimation, keep behaviour) | 2 | M | 2–3 d |
| 4 | Face channel bus + rig adapter + expression presets/editor | 2 | M | 3 d |
| 5 | Blink + eye tracking + head look-at | 4 | S–M | 1.5 d |
| 6 | Audio assets, waveform track, frame-synced playback & scrub | 2 | M | 2 d |
| 7 | Lip sync: visemes, manual track, heuristic + aligned engines (worker) | 4, 6 | L | 4–5 d |
| 8 | FK bone keys + bone gizmo + pose library | 3 | M | 3 d |
| 9 | IK + prop attachment to bones | 8 | L | 3–4 d |
| 10 | GLB animation export + audio in WebM | 3, 4, 7 | M | 2 d |
| 11 | Retarget bone-map editor + rest-pose fix, BVH import | 3 | M | 2–3 d |
| 12 | Optional ONNX phoneme engine | 7 | L | 3 d |
| 13 | Weight visualization (painting later) | 1 | M / XL | 2 d / 2+ wk |
Total core (0–11): **~4–6 weeks** of focused work; each stage = small reviewable commits.

## 10. Risks & limitations
- Accurate phoneme recognition in-browser needs a sizable ML model; heuristic mode will be approximate. Language support depends on engine.
- Weight painting in WebGL on skinned meshes is a large feature; risk of damaging skins → always non-destructive copies.
- Mixamo characters have no face: face features will only partially work (report shown).
- Retargeting between different proportions without rest-pose correction causes foot sliding.
- FBX via three.js FBXLoader has known gaps (some morph/blendshape FBX exports).
- Next.js 16 in this repo has breaking changes (see AGENTS.md) — read local docs before coding.

## Approval gate
Please approve (or edit) the stage order and the lip-sync engine choice before Stage 0 starts.
