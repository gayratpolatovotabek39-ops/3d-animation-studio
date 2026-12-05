import { Matrix4, Vector3, type Bone, type BufferAttribute, type Object3D, type SkinnedMesh } from "three";
import { BODY_SPOTS } from "@/lib/attach/registry";

/**
 * Held items stay rigid (qo'ldagi narsa egilmaydi).
 *
 * A sword, spear or axe that is part of a character's mesh often gets its
 * skin weights spread over the hand, forearm and even the hips (always with
 * the auto-rig, which weights by distance; sometimes in bought models too).
 * Then the blade bends like rubber when the arm moves.
 *
 * Each separate piece of a mesh (vertices joined by triangles) is checked: if
 * it is mostly moved by one hand and sticks out well beyond the forearm, the
 * whole piece is bound to that hand bone alone, so it moves as one solid
 * object. Arms, sleeves and fingers stay near the forearm and are left alone.
 */

const plain = (name: string) => name.replace(/([._]\d+)+$/, "").replace(/^.*:/, "");

/** The hand bone of a side, by the same names the attach spots use. */
function handBone(bones: Bone[], side: "handL" | "handR"): number {
  const spot = BODY_SPOTS.find((s) => s.id === side)!;
  for (const p of spot.patterns) {
    const i = bones.findIndex((b) => p.test(plain(b.name)));
    if (i >= 0) return i;
  }
  return -1;
}

/** Union-find over vertices joined by triangles (and by equal positions, for split normals / UV seams). */
function pieces(mesh: SkinnedMesh): Int32Array {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const n = pos.count;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const join = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  const weld = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`;
    const w = weld.get(k);
    if (w === undefined) weld.set(k, i);
    else join(i, w);
  }
  const idx = g.index;
  const tris = idx ? idx.count : n;
  for (let t = 0; t + 2 < tris; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    join(a, b);
    join(b, c);
  }
  const out = new Int32Array(n);
  for (let i = 0; i < n; i++) out[i] = find(i);
  return out;
}

/** Distance from p to segment a–b. */
function segDist(p: Vector3, a: Vector3, b: Vector3) {
  const ab = b.clone().sub(a);
  const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / Math.max(ab.lengthSq(), 1e-12)));
  return a.clone().addScaledVector(ab, t).distanceTo(p);
}

/** Returns how many pieces were made rigid. */
export function rigidifyHeldItems(root: Object3D): number {
  let fixed = 0;
  // Size of the whole model, so a sword that is its own mesh is judged against the body too.
  let modelVerts = 0;
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (m.isSkinnedMesh) modelVerts += m.geometry.attributes.position.count;
  });
  root.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.skeleton) return;
    const bones = mesh.skeleton.bones;
    const skinIndex = mesh.geometry.attributes.skinIndex as BufferAttribute | undefined;
    const skinWeight = mesh.geometry.attributes.skinWeight as BufferAttribute | undefined;
    if (!skinIndex || !skinWeight) return;

    // Bind-pose world positions of bones (from the inverse bind matrices) and vertices.
    const bindPos = (i: number) => new Vector3().setFromMatrixPosition(new Matrix4().copy(mesh.skeleton.boneInverses[i]).invert());
    const sides = (["handL", "handR"] as const).flatMap((side) => {
      const h = handBone(bones, side);
      if (h < 0) return [];
      const fore = bones.indexOf(bones[h].parent as Bone);
      if (fore < 0) return [];
      // Everything that moves with this arm from the forearm down (hand, fingers).
      const arm = new Set<number>([fore]);
      bones.forEach((b, i) => {
        for (let p: Object3D | null = b; p; p = p.parent) if (p === bones[h]) arm.add(i);
      });
      const hand = bindPos(h), elbow = bindPos(fore);
      return [{ h, arm, hand, elbow, reach: hand.distanceTo(elbow) }];
    });
    if (!sides.length) return;

    const piece = pieces(mesh);
    const groups = new Map<number, number[]>();
    for (let i = 0; i < piece.length; i++) {
      const list = groups.get(piece[i]);
      if (list) list.push(i);
      else groups.set(piece[i], [i]);
    }
    const v = new Vector3();
    let changed = false;
    for (const verts of groups.values()) {
      if (verts.length > modelVerts * 0.35 || verts.length < 8) continue;
      for (const s of sides) {
        let armW = 0, allW = 0, far = 0;
        for (const i of verts) {
          for (let k = 0; k < 4; k++) {
            const w = skinWeight.getComponent(i, k);
            allW += w;
            if (s.arm.has(skinIndex.getComponent(i, k))) armW += w;
          }
          v.fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.bindMatrix);
          if (segDist(v, s.elbow, s.hand) > s.reach * 0.5) far++;
        }
        // Mostly this hand's, and most of it sticks out beyond the forearm: a held item.
        if (armW < allW * 0.3 || far < verts.length * 0.5) continue;
        // Marked, so finger bones added later leave the held item on the hand.
        const rigid = (mesh.geometry.userData.rigidVerts as Uint8Array | undefined) ?? new Uint8Array(piece.length);
        mesh.geometry.userData.rigidVerts = rigid;
        for (const i of verts) {
          skinIndex.setXYZW(i, s.h, 0, 0, 0);
          skinWeight.setXYZW(i, 1, 0, 0, 0);
          rigid[i] = 1;
        }
        changed = true;
        fixed++;
        break;
      }
    }
    if (changed) {
      skinIndex.needsUpdate = true;
      skinWeight.needsUpdate = true;
    }
  });
  return fixed;
}
