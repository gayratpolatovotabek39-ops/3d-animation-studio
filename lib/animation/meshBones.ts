import { Bone, BufferAttribute, BufferGeometry, Matrix3, Matrix4, Vector3 } from "three";
import { builtChains, chainBoneCount, chainBoneName, chainLength, chainTipName } from "./boneChains";
import type { BoneChain } from "@/types/scene";

/**
 * 🦴 Bones on basic shapes (cube, cylinder, trees…). A shape is a plain mesh,
 * so it is bent here on the CPU: the hand-placed chains become real bones
 * under the mesh (posed like a model's, and usable as attach spots), every
 * point of the shape is weighted to its nearest bones, and the posed shape
 * is rebuilt whenever the pose changes.
 */

export interface MeshRig {
  /** Holds the bones; added under the mesh, at its origin. */
  root: Bone;
  bones: Bone[];
  names: string[];
  /** Bone rest (bind) inverses, in the shape's space. */
  bindInv: Matrix4[];
  /** The shape split finely enough to bend, with normals (non-indexed). */
  rest: BufferGeometry;
  /** Up to 4 bones and weights per point; a point with weights summing below 1 keeps the rest of itself still. */
  skinIndex: Uint16Array;
  skinWeight: Float32Array;
}

/** Most triangles a bent shape may have. */
const MAX_TRIS = 40000;

/** Split every triangle into 4 (positions, normals, uvs). */
function split(geo: BufferGeometry): BufferGeometry {
  const out = new BufferGeometry();
  for (const name of ["position", "normal", "uv"] as const) {
    const a = geo.attributes[name] as BufferAttribute | undefined;
    if (!a) continue;
    const s = a.itemSize, src = a.array as ArrayLike<number>;
    const tri = a.count / 3;
    const dst = new Float32Array(tri * 12 * s);
    const order = [0, 3, 5, 3, 1, 4, 5, 4, 2, 3, 4, 5];
    for (let t = 0; t < tri; t++) {
      const v = (k: number, c: number) => {
        const p = (j: number) => src[(t * 3 + j) * s + c];
        return k < 3 ? p(k) : k === 3 ? (p(0) + p(1)) / 2 : k === 4 ? (p(1) + p(2)) / 2 : (p(2) + p(0)) / 2;
      };
      order.forEach((k, j) => {
        for (let c = 0; c < s; c++) dst[(t * 12 + j) * s + c] = v(k, c);
      });
    }
    out.setAttribute(name, new BufferAttribute(dst, s));
  }
  return out;
}

/** The shape as triangles with normals, split until it can bend smoothly along the bones. */
function prepare(geometry: BufferGeometry, chains: BoneChain[]): BufferGeometry {
  let g = geometry.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (g.index) g = g.toNonIndexed();
  for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
  g.clearGroups();
  // Aim for edges shorter than a fifth of the shortest bone.
  let seg = Infinity;
  for (const c of chains)
    for (let i = 1; i < c.points.length; i++) seg = Math.min(seg, new Vector3(...c.points[i]).distanceTo(new Vector3(...c.points[i - 1])));
  const target = Math.max(seg / 5, 1e-4);
  for (let level = 0; level < 4; level++) {
    const pos = g.attributes.position;
    if ((pos.count / 3) * 4 > MAX_TRIS) break;
    let longest = 0;
    const a = new Vector3(), b = new Vector3();
    for (let i = 0; i < pos.count; i += 3)
      for (let k = 0; k < 3; k++) {
        a.fromBufferAttribute(pos, i + k);
        b.fromBufferAttribute(pos, i + ((k + 1) % 3));
        longest = Math.max(longest, a.distanceTo(b));
      }
    if (longest <= target) break;
    const next = split(g);
    g.dispose();
    g = next;
  }
  return g;
}

/** Build the bones and the weights of a shape. Null when it has no finished chains. */
export function buildMeshRig(geometry: BufferGeometry, chains: BoneChain[] | undefined): MeshRig | null {
  const list = builtChains(chains);
  if (!list.length || !geometry.attributes.position) return null;
  const root = new Bone();
  root.name = "bones_root";
  root.userData.editorOnly = true;
  const bones: Bone[] = [];
  const bindInv: Matrix4[] = [];
  /** Where each bone sits at rest, in the shape's space. */
  const at = new Map<Bone, Vector3>([[root, new Vector3()]]);
  const segs: { bone: number; a: Vector3; b: Vector3; r: number }[] = [];

  for (const chain of list) {
    const pts = chain.points.map((p) => new Vector3(...p));
    let up = (chain.parent && bones.find((b) => b.name === chain.parent)) || root;
    const count = chainBoneCount(chain);
    const mine: number[] = [];
    for (let i = 0; i < count; i++) {
      const b = new Bone();
      b.name = chainBoneName(chain.id, i);
      b.position.copy(pts[i]).sub(at.get(up)!);
      up.add(b);
      at.set(b, pts[i].clone());
      bindInv.push(new Matrix4().makeTranslation(-pts[i].x, -pts[i].y, -pts[i].z));
      mine.push(bones.length);
      bones.push(b);
      up = b;
    }
    const tip = new Bone();
    tip.name = chainTipName(chain.id);
    tip.position.copy(pts[pts.length - 1]).sub(at.get(up)!);
    up.add(tip);
    // Without a set reach, every point of the shape may follow its nearest bone.
    const r = chain.radius > 0 ? chain.radius : Infinity;
    for (let i = 0; i < pts.length - 1; i++) segs.push({ bone: mine[Math.min(i, mine.length - 1)], a: pts[i], b: pts[i + 1], r });
  }

  const rest = prepare(geometry, list);
  const pos = rest.attributes.position;
  const n = pos.count;
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  const v = new Vector3(), ab = new Vector3(), ap = new Vector3(), q = new Vector3();
  const length = Math.max(...list.map((c) => chainLength(c.points)), 1e-4);
  const eps = (length * 0.02) ** 2;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i);
    // Nearest two bones (by their segments).
    let d1 = Infinity, b1 = -1, d2 = Infinity, b2 = -1, r1 = Infinity;
    for (const s of segs) {
      ab.subVectors(s.b, s.a);
      const t = Math.min(1, Math.max(0, ap.subVectors(v, s.a).dot(ab) / Math.max(ab.lengthSq(), 1e-12)));
      const d = q.copy(s.a).addScaledVector(ab, t).distanceTo(v);
      if (d < d1) {
        if (b1 !== s.bone) {
          d2 = d1;
          b2 = b1;
        }
        d1 = d;
        b1 = s.bone;
        r1 = s.r;
      } else if (d < d2 && s.bone !== b1) {
        d2 = d;
        b2 = s.bone;
      }
    }
    if (b1 < 0) continue;
    // Outside a set reach the point stays still (fading out over the last fifth).
    const reach = Number.isFinite(r1) ? Math.min(1, Math.max(0, (r1 - d1) / (r1 * 0.2))) : 1;
    if (reach <= 0) continue;
    const w1 = 1 / (d1 * d1 + eps);
    // Blend with the second bone only near the joint between them.
    const w2 = b2 >= 0 && d2 < d1 * 2.5 + Math.sqrt(eps) ? 1 / (d2 * d2 + eps) : 0;
    const sum = w1 + w2;
    skinIndex[i * 4] = b1;
    skinWeight[i * 4] = (w1 / sum) * reach;
    if (w2 > 0) {
      skinIndex[i * 4 + 1] = b2;
      skinWeight[i * 4 + 1] = (w2 / sum) * reach;
    }
  }
  return { root, bones, names: bones.map((b) => b.name), bindInv, rest, skinIndex, skinWeight };
}

const rootInv = new Matrix4();
const skin: Matrix4[] = [];
const normalM: Matrix3[] = [];
const p = new Vector3(), nrm = new Vector3(), acc = new Vector3(), accN = new Vector3(), tmp = new Vector3();

/** Write the posed shape into `out` (same layout as `rig.rest`). Bones must be posed already. */
export function poseMeshRig(rig: MeshRig, out: BufferGeometry) {
  rig.root.updateMatrixWorld(true);
  rootInv.copy(rig.root.matrixWorld).invert();
  rig.bones.forEach((b, i) => {
    skin[i] ??= new Matrix4();
    normalM[i] ??= new Matrix3();
    skin[i].multiplyMatrices(rootInv, b.matrixWorld).multiply(rig.bindInv[i]);
    normalM[i].getNormalMatrix(skin[i]);
  });
  const src = rig.rest.attributes.position, srcN = rig.rest.attributes.normal;
  const dst = out.attributes.position as BufferAttribute, dstN = out.attributes.normal as BufferAttribute;
  for (let i = 0; i < src.count; i++) {
    p.fromBufferAttribute(src, i);
    nrm.fromBufferAttribute(srcN, i);
    let still = 1;
    acc.set(0, 0, 0);
    accN.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = rig.skinWeight[i * 4 + k];
      if (w <= 0) continue;
      const b = rig.skinIndex[i * 4 + k];
      acc.addScaledVector(tmp.copy(p).applyMatrix4(skin[b]), w);
      accN.addScaledVector(tmp.copy(nrm).applyMatrix3(normalM[b]), w);
      still -= w;
    }
    if (still > 0) {
      acc.addScaledVector(p, still);
      accN.addScaledVector(nrm, still);
    }
    dst.setXYZ(i, acc.x, acc.y, acc.z);
    accN.normalize();
    dstN.setXYZ(i, accN.x, accN.y, accN.z);
  }
  dst.needsUpdate = true;
  dstN.needsUpdate = true;
  out.computeBoundingBox();
  out.computeBoundingSphere();
}
