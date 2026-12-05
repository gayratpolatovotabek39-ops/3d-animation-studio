# Rigging, posing and animation

## Armature (bones)
- Add → Armature → single bone. In **Edit mode** (Tab): select a joint
  (head/tail), `E` extrudes a new connected bone, Shift+E mirrored extrude
  (with X-axis mirror), `Ctrl+click` extrudes to the cursor, `Shift+D`
  duplicate, `Alt+P` disconnect, `Ctrl+P` parent (connected / keep offset),
  `Ctrl+R` roll, Symmetrize, subdivide a bone.
- Naming: `.L` / `.R` suffixes make mirroring and pose copy/paste work.
- **Bind a mesh**: select mesh, Shift-select armature, `Ctrl+P → With
  Automatic Weights` (heat weights). Weight Paint mode fixes weights.
- **Bone properties**: deform on/off, envelope radius, B-Bone segments,
  inherit rotation, custom shape (controller look), bone collections/layers.
- **Rigify / auto-rig**: a meta-rig fitted to the body, then a full control rig
  is generated. This app: autoRig.ts (fit joints, distance-based weights).

## Pose mode (Ctrl+Tab)
- Click a bone, `R` rotate (`R R` trackball), `G` only for unconnected bones
  (roots / IK targets), `S` scale.
- `Alt+R / Alt+G / Alt+S` reset to rest pose. `I` key the selected bones
  (LocRotScale), `Alt+I` delete key.
- Ctrl+C / Ctrl+V / **Ctrl+Shift+V pose paste flipped** (mirror L↔R).
- Pose Library / Asset browser saves named poses.
- **Auto IK** (header option): drag a hand / foot and the chain above bends.

## Constraints (bone & object)
| Constraint | Use |
|---|---|
| IK (chain length 2, pole target) | arm/leg: move the hand/foot target, elbow/knee bends, pole aims the knee |
| Child Of (keyed influence, Set Inverse) | **pick up / put down**: a cup follows the hand only while held |
| Copy Location / Rotation / Transforms | follow another object or bone |
| Damped Track / Track To / Locked Track | look at a target (head, eyes, camera) |
| Follow Path | travel along a curve (offset/eval time keyed) |
| Limit Rotation / Location | joint limits (knee bends one way) |
| Floor | keep feet above the ground |
| Stretch To | squash & stretch |

Picking up an object (Blender way): object has Child Of → hand bone, influence 0;
at the grab frame key influence 0, next frame key 1 + Set Inverse (no jump);
at release key 1 → 0 and key the world transform with "Visual Transform".
This app: `attach` with `from` / `to` / `before` / `dropped` (lib/attach/attachActions.ts
`grabAt`, `dropAt`).

## Animation
- `I` insert keyframe (menu: Location, Rotation, Scale, LocRotScale,
  Available), auto keying (red record dot), keying sets.
- **Timeline / Dope Sheet**: diamonds per frame, G moves keys, S scales time,
  Shift+D duplicate, Ctrl+C/V, `T` interpolation (Constant, Linear, Bezier),
  `V` handle type, Ctrl+Shift+M markers, Home view all.
- **Graph Editor**: F-curves per channel, handles, modifiers (Cycles = loop,
  Noise), Ctrl+E easing.
- **NLA editor**: actions as strips (loop, blend, scale) — our `ClipStrip`s.
- Shape keys = per-vertex morph targets with keyed values (face expressions).
- Drivers: a value computed from another (wheel spin from distance) — our
  vehicle wheels are a hard-coded driver.
- Playback: Space play, Shift+Space? (keymap), ←/→ one frame, ↑/↓ jump to
  key, Shift+←/→ start/end, Ctrl+Space maximise area.
- Motion paths (Pose → Motion Paths) show where a bone travels.

## Simplified versions in this app
| Blender | App |
|---|---|
| Armature edit + extrude | BoneSection “draw” mode: click joints on the object (chainStore) |
| Bone edit (move joints) | BoneSection “edit” mode, joint gizmo |
| Pose mode + I | BoneSection “pose” mode: pick a joint, rings turn it, keyed at the frame (boneKeys) |
| Pose mode on a character's own skeleton | pose mode lists body joints (head, arms, legs…) found by `boneKey()` |
| IK | “IK” in pose mode: drag a hand / foot, the two bones above bend (2-bone CCD) |
| Child Of with keyed influence | Attach + grab/drop frames |
| Follow Path | trajectory (lib/trajectory.ts), heights via point Y |
| Automatic weights | meshBones.ts / boneChains.ts distance weights |
| Track To head/eyes | look-at (lib/animation/lookAt.ts) |
| Pose library | saved bone animations (boneAnims) |
