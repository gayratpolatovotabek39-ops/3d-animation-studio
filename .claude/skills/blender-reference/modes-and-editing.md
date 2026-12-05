# Object mode & Edit mode (mesh)

## Object mode
| Key | Action |
|---|---|
| Click / Shift+click | select / toggle (active = last) |
| A, Alt+A, Ctrl+I, B, C | all, none, invert, box, circle select |
| G / R / S (+X/Y/Z, numbers) | move / rotate / scale, axis lock |
| Alt+G / Alt+R / Alt+S | clear location / rotation / scale |
| Shift+D / Alt+D | duplicate / linked duplicate |
| X / Delete | delete |
| Ctrl+J | join meshes |
| Ctrl+A | apply transforms (scale → 1) |
| Ctrl+P / Alt+P | parent / clear parent |
| M | move to collection |
| H / Alt+H | hide / unhide |
| Shift+A | add menu |
| Shift+S | snap menu (cursor to selected, selection to cursor) |
| Tab | enter Edit mode |
| Ctrl+Tab | Pose mode (armature) |

## Edit mode (mesh)
Select mode: **1 vertex, 2 edge, 3 face** (Shift+number adds a mode).
Data: vertices, edges, faces (n-gons allowed; quads preferred so edge loops work).

| Key | Tool | What it does |
|---|---|---|
| G/R/S | transform | move selected elements around the median point |
| E | Extrude | faces: new faces pushed along the normal, side walls created; edges → faces; verts → edges |
| Alt+E | extrude menu | individual faces, along normals |
| I | Inset | shrinks faces inward leaving a rim (I twice = individual) |
| Ctrl+R | Loop Cut | hover → yellow preview of an edge ring; wheel = number of cuts; click; slide; click |
| K | Knife | draw cuts across faces |
| Ctrl+B | Bevel | chamfer edges (wheel = segments); Ctrl+Shift+B vertices |
| F | Fill | make a face / edge from selected verts |
| J | Connect vertex path | split faces between two verts |
| M | Merge | at center / cursor / collapse / by distance |
| X | Delete | vertices / edges / faces / only faces / dissolve |
| Ctrl+X | Dissolve | remove but keep the surface |
| P | Separate | selection → new object |
| V | Rip | tear apart at the selection |
| Y | Split | detach faces in place |
| W / RMB | context menu | Subdivide, Smooth vertices, … |
| Subdivide | | each face → 4 (quads) with new edge midpoints; neighbours get the midpoints |
| Shift+N / Ctrl+Shift+N | normals | recalc outside / inside |
| L / Ctrl+L | select linked | under cursor / of selection |
| Alt+click | select loop | edge loop through the clicked edge |
| Ctrl+Alt+click | select ring | |
| Ctrl+ +/- | grow / shrink selection | |
| O | proportional editing | soft move of neighbours (wheel = radius) |
| Shift+D | duplicate elements | |
| Alt+M | split / merge menus | |
| Ctrl+E / Ctrl+F / Ctrl+V | edge / face / vertex menus | |
| H / Alt+H | hide / reveal elements | |

**Edge ring / loop logic** (for Ctrl+R and Alt+click):
- *Edge ring*: from an edge in a quad, step to the opposite edge of that quad,
  then into the neighbouring quad across it; repeat both directions; stop at a
  non-quad or the border, or when back at the start (closed ring).
- *Loop cut*: split every ring edge at factor t (or n evenly spaced cuts) and
  connect the new verts across each quad → a new edge loop.
- *Edge loop*: from an edge, at each end vertex with valence 4 continue to the
  edge that shares no face with the current one.

**Adjust Last Operation**: after E / I / Ctrl+R / Subdivide, a panel shows the
operator's values (distance, thickness, cuts, factor…) and re-runs it from the
mesh as it was before when they change.

## Modifiers (non-destructive)
Mirror (X/Y/Z, clipping), Subdivision Surface (Ctrl+1..3), Bevel, Solidify
(thickness), Array (count + offset), Boolean (difference/union/intersect with a
cutter), Simple Deform (twist, bend, taper, stretch), Cast (to sphere),
Displace (noise), Smooth, Decimate, Armature (bones bend the mesh), Curve
(bend along a curve). Apply = Ctrl+A over the modifier.

In this app: slices + booleans = `obj.cuts` (lib/modeling/cuts.ts); simple
deform / cast / displace / sculpt = `obj.deform` (lib/modeling/deform.ts);
edit mode base mesh = `obj.editMesh` (lib/modeling/editMesh.ts).

## Sculpt mode
Brushes Draw, Clay, Inflate, Smooth (Shift), Flatten, Grab, Snake hook; F radius,
Shift+F strength, Ctrl inverts. This app: SculptBrush (up/down/flat stamps).

## Curves
Bezier / NURBS curves: E extrude a point, handles (V handle type), Alt+C
convert, a "Follow Path" constraint or "Curve" modifier makes objects travel /
bend along it; *Path Animation* evaluation time = frames. Points have X/Y/Z
(tilt with Ctrl+T); in Edit mode G then Z moves a point only vertically.
This app's trajectories = a simplified Follow Path (lib/trajectory.ts).
