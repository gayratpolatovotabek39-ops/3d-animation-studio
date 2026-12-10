import { Matrix4, Vector3, type Bone, type Object3D, type SkinnedMesh } from "three";
import type { Vec3 } from "@/types/scene";

/**
 * Moved joints of a model's own skeleton (🦴 Suyak muharriri → Tahrir), like
 * moving a bone's head in Blender's Edit Mode: the joint goes to a new spot
 * inside the body, the mesh stays as it is, and from then on the bone turns
 * around the new spot. Child joints keep their places.
 *
 * `moves` maps a bone name to its new joint position in the model file's own
 * space (the root's space, like auto-rig joints and bone chains).
 */
export type BoneMoves = Record<string, Vec3>;

export const boneMovesKey = (moves: BoneMoves | undefined) =>
  moves ? Object.entries(moves).sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, p]) => `${n}:${p.map((x) => x.toFixed(4)).join(",")}`).join(";") : "";

/** Mirror name of a left/right bone ("LeftArm" ↔ "RightArm", "UpperArmL" ↔ "UpperArmR", "arm.l" ↔ "arm.r"), or null. */
export function mirrorBoneName(name: string): string | null {
  if (/Left|Right/.test(name)) return name.replace(/Left|Right/g, (m) => (m === "Left" ? "Right" : "Left"));
  if (/left|right/.test(name)) return name.replace(/left|right/g, (m) => (m === "left" ? "right" : "left"));
  const sep = name.match(/^(.*[._\- ])([LRlr])$/);
  if (sep) return sep[1] + ({ L: "R", R: "L", l: "r", r: "l" } as Record<string, string>)[sep[2]];
  // "UpperArm.L" arrives as "UpperArmL" (the glTF loader drops dots from names).
  const glued = name.match(/^(.*[a-z0-9])([LR])$/);
  return glued ? glued[1] + (glued[2] === "L" ? "R" : "L") : null;
}

/**
 * Move the joints. Skinned meshes are re-bound so the mesh doesn't change
 * shape at rest; only the pivot of each moved bone changes. Returns how many
 * bones were moved.
 */
export function applyBoneMoves(root: Object3D, moves: BoneMoves | undefined): number {
  if (!moves || !Object.keys(moves).length) return 0;
  root.updateMatrixWorld(true);
  const rootM = root.matrixWorld.clone();
  const skinned: SkinnedMesh[] = [];
  const bones: Bone[] = [];
  root.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) skinned.push(o as SkinnedMesh);
    if ((o as Bone).isBone) bones.push(o as Bone); // parents come before children
  });

  let moved = 0;
  const target = new Vector3(), was = new Vector3(), d = new Vector3();
  for (const b of bones) {
    const p = moves[b.name];
    if (!p || !b.parent || !p.every(Number.isFinite)) continue;
    target.set(...p).applyMatrix4(rootM);
    b.getWorldPosition(was);
    d.subVectors(target, was);
    if (d.lengthSq() < 1e-14) continue;
    // Children (bones and attached props) stay where they are in the world.
    const kids = b.children.map((c) => ({ c, w: c.getWorldPosition(new Vector3()) }));
    b.position.copy(b.parent.worldToLocal(target.clone()));
    b.updateMatrixWorld(true);
    for (const { c, w } of kids) {
      if (!(c as Bone).isBone) continue; // props on the bone move with it
      c.position.copy(b.worldToLocal(w));
      c.updateMatrixWorld(true);
    }
    // Bind matrices: the bone's rest frame shifted by the same amount.
    // Meshes of one skin share a skeleton: shift each skeleton once.
    const shift = new Matrix4().makeTranslation(d.x, d.y, d.z);
    for (const sk of new Set(skinned.map((m) => m.skeleton))) {
      const i = sk.bones.indexOf(b);
      if (i < 0) continue;
      const bind = sk.boneInverses[i].clone().invert();
      sk.boneInverses[i].copy(shift.clone().multiply(bind).invert());
    }
    moved++;
  }
  root.updateMatrixWorld(true);
  return moved;
}
