# PROJECT: Unified Character Animation System
## Professional Technical Architecture & Implementation Plan

We are developing our own professional 3D Animation Studio using Three.js.

I want to introduce a complete Character Animation System consisting of three major integrated modules:

1. Body Animation — body movement and skeletal animation.
2. Facial Animation — facial expressions and facial movement.
3. Lip Sync — automatic and manual mouth animation synchronized with audio.

These three systems must work together through one unified animation architecture and integrate with our existing Animation Editor and Timeline.

IMPORTANT: Do not immediately start coding. First inspect the existing project architecture, identify what already exists, what is incomplete, and what needs to be implemented.

---

# MODULE 1: BODY ANIMATION SYSTEM

Build upon the existing Three.js character rigging and animation architecture.

Required capabilities:

- Skeleton and bone hierarchy management.
- SkinnedMesh support.
- IK and FK controls.
- Bone constraints and transform controls.
- Body weight painting and weight repair integration.
- Walking, running, jumping and fighting animations.
- Hand and object interaction.
- Character pose management.
- Animation blending and transitions.
- AnimationMixer and AnimationClip integration.
- Motion capture compatibility.
- Retargeting animations between compatible skeletons.
- Animation import and export.

Characters must be able to interact naturally with objects such as swords, tools, weapons and other props.

Do not duplicate existing Body Animation functionality. Reuse existing systems wherever possible.

# MODULE 2: FACIAL ANIMATION SYSTEM

Create a dedicated Facial Animation Studio.

Required capabilities:

**Facial Rigging**
- Facial bone rigging.
- Morph Targets / BlendShapes.
- Facial control handles.
- Facial deformation management.
- Support for characters with different facial topologies.

**Facial Expressions**

Provide editable expression presets:
- Happy
- Sad
- Angry
- Fear
- Surprise
- Disgust
- Neutral
- Laughing
- Crying

**Facial Movement**
- Eye movement and eye tracking.
- Automatic blinking.
- Eyebrow movement.
- Jaw movement.
- Cheek movement.
- Mouth shape control.
- Head and facial coordination.

**Expression Editor**
- Create custom expressions.
- Save and load expression presets.
- Blend multiple expressions.
- Control expression intensity from 0–100%.
- Animate expressions using keyframes.
- Edit expressions directly in the viewport.

# MODULE 3: LIP SYNC SYSTEM

Create a dedicated Lip Sync Studio.

Required capabilities:

**Audio Integration**
- Import WAV, MP3 and supported audio formats.
- Display audio waveform.
- Audio playback synchronization.
- Timeline-based audio editing.
- Audio scrubbing.

**Viseme System**

Support standard mouth shapes:
- AA
- EE
- IH
- OH
- OU
- FV
- MBP
- WQ
- L
- TH
- CH
- SIL (silence)

**Automatic Lip Sync**
- Analyze imported audio.
- Generate approximate phoneme/viseme timing.
- Convert detected speech into mouth animation keyframes.
- Allow manual correction.
- Adjust timing and intensity.
- Support different languages where the selected speech-analysis engine permits.

**Manual Lip Sync**
- Manually select mouth shapes.
- Create and edit keyframes.
- Adjust transitions between visemes.
- Preview synchronization in real time.

Do not assume that simple audio volume analysis is equivalent to phoneme recognition. Design a proper speech-to-viseme pipeline.

# MODULE 4: UNIFIED ANIMATION ARCHITECTURE

This is one of the most important requirements.

All three systems must work together.

Create a shared animation architecture:

Character Animation System
├── Body Animation
├── Facial Animation
├── Lip Sync
└── Unified Animation Controller

Requirements:

- One shared animation timeline.
- Synchronized playback.
- Independent control of body, face and mouth.
- Compatible keyframe systems.
- Animation blending.
- Multiple animation layers.
- Animation priority management.
- Save and load all animation data.
- Preserve animation when importing and exporting supported formats.

For example:

A character must be able to:
- Walk while speaking.
- Run while looking frightened.
- Fight while showing anger.
- Turn its head while tracking an object with its eyes.
- Talk while blinking naturally.
- Laugh while its body moves naturally.

Lip Sync must not overwrite other facial expressions. Facial expressions must not break body animations.

Define clear ownership and blending rules for shared facial controls such as the jaw and mouth.

# MODULE 5: USER INTERFACE

Integrate the new system into the existing application UI.

Proposed interface:

Character Animation Studio

Tabs:
1. Body
2. Face
3. Lip Sync
4. Animation Layers
5. Presets

Requirements:
- Follow the existing UI design language.
- Reuse existing viewport and Timeline.
- Avoid creating duplicate editors.
- Support real-time preview.
- Provide clear controls and professional workflows.
- Make the system suitable for beginners and advanced animators.

This is a proposed structure, not permission to restructure existing application architecture unnecessarily.

# MODULE 6: MODEL COMPATIBILITY

Test with:

- GLB / GLTF.
- FBX.
- Existing repository characters.
- Mixamo-compatible characters.
- Characters with facial blendshapes.
- Characters with facial bones.
- Characters without facial rigs.
- Multi-mesh characters.

Important:

Do not assume all characters have Morph Targets.

Provide a compatibility detection system that identifies:
- Available facial morph targets.
- Available facial bones.
- Existing animation tracks.
- Skeleton hierarchy.
- Supported facial capabilities.

If a character has no facial rig, report this clearly and investigate whether automatic rig generation is technically feasible.

Never silently damage existing model geometry, materials, textures, skeletons or animations.

# MODULE 7: PERFORMANCE

Requirements:

- Efficient real-time playback.
- Avoid unnecessary allocations.
- Proper GPU resource cleanup.
- Efficient animation evaluation.
- Support complex characters.
- Avoid blocking the main UI thread with expensive audio analysis.
- Use Web Workers where appropriate.
- Handle animation cancellation and cleanup correctly.

# MODULE 8: TESTING

Create independent tests for:

1. Body animation playback.
2. Facial expression playback.
3. Morph Target interpolation.
4. Facial bone animation.
5. Automatic blinking.
6. Lip Sync synchronization.
7. Audio waveform synchronization.
8. Multiple animation layers.
9. Body and facial animation blending.
10. Save and reload persistence.
11. GLB and FBX compatibility.
12. Existing Animation Editor regression.
13. Memory and GPU resource cleanup.

Test with genuine character files, not only artificial test objects.

# GIT AND PROJECT SAFETY

- Inspect the current Git branch before starting.
- Do not modify main.
- Do not modify unrelated feature branches.
- Do not touch my local project folder.
- Preserve the existing Three.js architecture.
- Do not delete or replace existing functionality.
- Work in an isolated feature branch.
- Keep changes organized into small, reviewable commits.
- Never merge without my explicit approval.

# IMPLEMENTATION WORKFLOW

Follow these stages:

Stage 1 — Architecture Audit
Inspect the entire existing animation architecture.

Stage 2 — Gap Analysis
Identify existing, incomplete and missing functionality.

Stage 3 — Technical Architecture
Design the three modules and their integration.

Stage 4 — Implementation Roadmap
Create a detailed dependency-aware implementation plan with estimated complexity.

Stage 5 — Approval Gate
STOP and present the findings and implementation plan.

Do not begin implementation until I explicitly approve the plan.

# FINAL DELIVERABLE

Provide:

- Existing functionality inventory.
- Missing functionality inventory.
- Architecture diagrams.
- Proposed file and module structure.
- Data flow and animation blending design.
- UI integration plan.
- Compatibility analysis.
- Performance strategy.
- Testing strategy.
- Implementation stages.
- Estimated difficulty and development time.
- Technical risks and limitations.

The final objective is to build a professional, integrated Character Animation System inside our existing Three.js 3D Animation Studio.