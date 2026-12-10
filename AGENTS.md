<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## 3D Animation Studio — guide for AI coding agents

Any AI (Claude, Cursor, Copilot, Codex…) can work on this project. Read `CLAUDE.md` for the goals and rules.

**Run:** `npm install`, then `npm run dev` → http://localhost:3000. Check with `npx tsc --noEmit` and `npm run lint` (the React compiler lint rules are strict: don't mutate hook values/props or read refs during render).

**Map of the code**
- `types/scene.ts` — all serializable data (objects, materials, world, weather, models). Start here.
- `store/` — Zustand stores: `sceneStore` (objects, world), `editorStore` (frame, fps, UI), `selectionStore`, `assetStore` (textures, models).
- `components/viewport/` — R3F scene: `Viewport.tsx`, `SceneObjects.tsx`, `SceneModel.tsx`, `SceneCamera.tsx`, `Trajectories.tsx`, `Weather.tsx`.
- `components/library/LibraryPanel.tsx` — left panel (My Models, Model Animations, Trees, primitives, lights).
- `components/properties/` — right panel tabs (Object, Material, Light, Camera, Animation, World).
- `components/timeline/` — keyframes, strips, trajectory bars.
- `lib/editorActions.ts` — add/duplicate/delete objects, animation strips.
- `lib/render/` — offline frame-by-frame render + WebM muxer (VP9 video + Opus soundtrack). `lib/project.ts` — save/open.
- Audio (Phase 6): `types/audio.ts` (clips, imported sounds, event rules, mixer), `store/audioStore.ts`, `lib/audio/` —
  `library.ts` + `synth.ts` (built-in sounds synthesised in the browser, no files), `buffers.ts` (cache/decoding/peaks),
  `engine.ts` (live playback synced to the playhead), `events.ts` (sound events computed from animation data),
  `spatial.ts` (3D gain/pan from the camera), `mixdown.ts` (offline mix, WAV, Opus), `actions.ts`.
  UI: `components/timeline/AudioTracks.tsx`, `components/properties/AudioTab.tsx`, `hooks/useAudioPlayback.ts`.
- `components/timeline/TimelineBar.tsx` — shared draggable bar: move, trim the left edge (end stays), trim the right edge.
- `lib/materials/` (presets, PBR library), `lib/models/` (model loader, tree library).
- `public/textures/pbr/`, `public/models/trees/` — bundled assets (1K, kept small for weak PCs).

**Rules:** keep components small; scene data stays plain JSON (no Three.js objects in stores); animation must be driven by the timeline frame (`editorStore.currentFrame / fps`), never the wall clock, so renders match the viewport; no new npm dependencies without a reason.
