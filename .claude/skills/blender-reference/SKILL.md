---
name: blender-reference
description: Blender knowledge base for the 3D Animation Studio (Next.js/R3F) in this repo. Use whenever the user asks to add, change or fix any editor feature (modelling, edit mode, bones/rig, pose, animation, trajectories, materials, lights, camera, render, shortcuts, UI) — look up how Blender does it, then build a simplified version that matches Blender's workflow and keys.
---

# Blender reference for the 3D Studio

The user wants this app to feel like a **simplified Blender**. Before building any
feature: find the Blender equivalent below, copy its *workflow and shortcuts*,
simplify the UI (Uzbek labels, one panel section, sensible defaults), and keep the
app's own architecture (plain serializable data in Zustand, Three objects never
stored, everything undoable through `lib/history.ts`).

Detailed tables: [modes-and-editing.md](modes-and-editing.md) (Object/Edit mode,
mesh tools), [rigging-and-animation.md](rigging-and-animation.md) (armatures,
pose, IK, constraints, keyframes, paths), [app-map.md](app-map.md) (what this app
already has, where it lives, and known gaps vs Blender).

## Core Blender ideas to keep

1. **Modes** — one object is edited in a *mode*: Object (move whole objects),
   Edit (vertices/edges/faces or bone joints), Pose (turn bones, keyed),
   Sculpt, Weight Paint. `Tab` toggles Object↔Edit, `Ctrl+Tab` Pose for
   armatures. The viewport header shows a mode dropdown. Only the active object
   is in the mode; selection clicks then pick *elements*, not objects.
2. **Select → operate.** Select elements (click, Shift+click toggle, `A` all,
   `Alt+A` none, `Ctrl+I` invert, `B` box, `C` circle, `L` linked), then run an
   operator (keys or F3 search). Every operator has an **Adjust Last Operation**
   panel (bottom-left, F9) to tweak its numbers after running it.
3. **Modal transforms**: `G` grab, `R` rotate, `S` scale; then `X/Y/Z` locks the
   axis (press twice = local axis), `Shift+X` excludes an axis, type a number,
   `Enter`/LMB confirm, `Esc`/RMB cancel. Pivot = median point by default.
4. **Non-destructive first**: modifiers (Mirror, Subdivision Surface, Bevel,
   Solidify, Array, Boolean, Simple Deform, Armature) stack on a base mesh;
   Edit Mode edits the base mesh; the result is shown with modifiers applied.
5. **Data vs object**: object = transform + reference to data (mesh, armature,
   light, camera). Copies (`Alt+D`) can share data.
6. **Everything animatable is keyed with `I`**, removed with `Alt+I`; auto-key
   (record button). Timeline / Dope Sheet show diamonds; Graph Editor curves.
7. **Parenting** `Ctrl+P` (Object, Bone, With Automatic Weights), clear `Alt+P`.
   Picking things up uses a **Child Of constraint** whose *Influence* is keyed
   (0→1 grab, 1→0 release) — our `attach.from / to` is the simplified version.
8. **Navigation**: MMB orbit, Shift+MMB pan, wheel zoom, Numpad 1/3/7 front/
   side/top, Ctrl = opposite, Numpad 5 ortho, Numpad 0 camera, `.` (numpad)
   frame selected, Home frame all, `~` pie view.
9. **3D cursor** (Shift+RMB) = where new things are added and an optional pivot.
10. **Snapping** (Shift+Tab, magnet icon): increment, vertex, edge, face; hold
    Ctrl while moving to snap temporarily.
11. **Proportional editing** (`O`): moving elements drags neighbours with a
    falloff; wheel changes the radius.
12. **Collections** (our Outliner folders), visibility eye / render camera.

## How to apply it in this app

- Shortcuts go in `hooks/useEditorShortcuts.ts` (uses `e.code`, works on
  Cyrillic layouts). A mode that owns keys (edit mode, path drawing) adds its
  own capture-phase `keydown` listener and calls `stopImmediatePropagation`.
- New mode state lives in a small Zustand store (`store/meshEditStore.ts`,
  `store/chainStore.ts`), never in scene data unless it must be saved.
- Saved data goes in `types/scene.ts` (optional fields, so old projects load).
- UI text in **Uzbek** (Latin), short; Blender name in the tooltip when it helps
  ("Loop cut (Ctrl+R)").
- Test in the Browser pane at http://localhost:3000 after every major change
  (see the studio-app-testing memory), run `npx tsc --noEmit`.
- Simplify, don't clone Blender's UI: one button + its key, an "Oxirgi amal"
  (last operation) box with its numbers, hints under the buttons.
