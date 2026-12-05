# App map: Blender feature → where it lives here → gaps

Check this before adding a feature: reuse what exists, extend the closest module.
Update it when you add or close a gap.

## Modes (Tab)
| Blender | Here | Notes |
|---|---|---|
| Object / Edit / Pose mode menu | `components/viewport/ModeSwitcher.tsx`, `lib/modes.ts` | Tab toggles; selecting another object ends Pose / bone drawing (ModeSwitcher effect) |
| Edit Mode (verts/edges/faces) | `lib/modeling/editMesh.ts` (format, topology, loops), `meshOps.ts` (pure operators), `meshEditActions.ts` (store glue), `components/viewport/MeshEditOverlay.tsx` (draw, pick, gizmo, keys), `MeshEditToolbar.tsx` | Only primitives + `fromGeometry` meshes; imported models are not editable |
| Adjust Last Operation (F9) | `meshEditStore.last` + "Oxirgi amal" panel | reruns from `before` |
| Pose Mode | `components/rig/BoneOverlay.tsx`, `BoneSection.tsx`, `lib/animation/bodyPose.ts` | body joints of any humanoid rig + hand-drawn chains |
| Sculpt / deform | `lib/modeling/deform.ts`, `SculptBrush.tsx`, `DeformSection` | |

## Object level
| Blender | Here |
|---|---|
| G / R / S, X/Del, Shift+D, Ctrl+C/V, Ctrl+Z | `hooks/useEditorShortcuts.ts` |
| B box select | `components/viewport/BoxSelect.tsx` (also in Edit Mode) |
| Numpad 1/3/7 (Ctrl = opposite), Numpad ., Home, H / Alt+H / Shift+H | `components/viewport/ViewNavigation.tsx` (+ View menu) |
| Numpad 0 camera view | `useEditorShortcuts` → `lookThrough` |
| Boolean modifier | `lib/modeling/cuts.ts` (cut objects) |
| Outliner, collections | `components/outliner` (folders = `world.folders`) |
| Child Of / parenting | `lib/attach/*` (`attach.parentId`, bone spots, `from/to` frames) |

## Rigging & animation
| Blender | Here |
|---|---|
| Armature drawing | hand-drawn bone chains: `lib/animation/boneChains.ts`, `meshBones.ts`, `BoneSection` |
| Auto rig (Rigify-like) | `lib/animation/autoRig.ts` |
| Bone name matching (L/R, .L, Left…) | `retarget.boneKey()` — also "Base_Human003LThigh_02" style (glued side letter, prefixes, node numbers) |
| IK (chain 2) | `solveTwoBoneIk` in `bodyPose.ts`, hand/foot handle in `BoneOverlay` |
| Damped Track / look-at | `lib/animation/lookAt.ts`, `LookSection` |
| Fingers | `lib/animation/fingers.ts` |
| Child Of influence keyed (pick up / drop) | `HoldSection.tsx` → `grabAt` / `dropAt` |
| NLA strips / actions | timeline strips (`addStrip`), `boneAnims` saved poses |
| Follow Path | `lib/trajectory.ts`, `Trajectories.tsx` (X/Y/Z axis lock, per-point height) |
| Keyframes I / Alt+I, dope sheet copy/paste | `lib/editorActions.ts`, `lib/timelineEdit.ts` |

## Known gaps (not done yet; candidates when the user asks)
- Edit Mode: knife (K), bevel (Ctrl+B), bridge edge loops, edge slide (G G), vertex/edge crease, UV editing, edit mode on imported models.
- Modifiers stack (Mirror, Subdivision Surface, Array, Solidify) as non-destructive, toggleable entries.
- Pose: pole target for IK (knee/elbow direction), pose library thumbnails, copy pose / paste flipped (Ctrl+Shift+V).
- Graph editor (F-curves, easing per key), drivers, shape keys on imported models.
- 3D cursor and pivot point options (median / individual origins / cursor).
- Snapping menu (increment / vertex / face) for object mode beyond Ctrl-hold.
- Shift+A add menu in the viewport (add is only in the Library panel).
