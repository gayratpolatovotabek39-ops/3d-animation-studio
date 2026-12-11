/**
 * Test fixtures for the weight tools (used by *.test.ts only).
 */
import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, MeshBasicMaterial, Object3D, Skeleton, SkinnedMesh } from "three";

type WArr = Float32Array | Uint16Array | Uint8Array;
type IArr = Float32Array | Uint16Array | Uint8Array | Uint32Array;

/**
 * A flat grid mesh of cols × rows vertices with indexed triangles, skinned to
 * `bones` bones. Weights: all on bone 0 unless given. `twinsAt` duplicates
 * those vertices (same position, own weights) like a UV seam.
 */
export function gridMesh(o: {
  cols: number;
  rows: number;
  bones?: number;
  weights?: WArr;
  weightNormalized?: boolean;
  index?: IArr;
  name?: string;
}) {
  const { cols, rows } = o;
  const n = cols * rows;
  const pos = new Float32Array(n * 3);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pos.set([c, r, 0], (r * cols + c) * 3);
  const tris: number[] = [];
  for (let r = 0; r + 1 < rows; r++)
    for (let c = 0; c + 1 < cols; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      tris.push(a, b, e, a, e, d);
    }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  geo.setIndex(tris);
  const w = o.weights ?? (() => {
    const a = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) a[v * 4] = 1;
    return a;
  })();
  geo.setAttribute("skinWeight", new BufferAttribute(w, 4, o.weightNormalized ?? !(w instanceof Float32Array)));
  geo.setAttribute("skinIndex", new BufferAttribute(o.index ?? new Uint16Array(n * 4), 4));
  return bindMesh(new SkinnedMesh(geo, new MeshBasicMaterial()), o.bones ?? 4, o.name ?? "Body");
}

export function bindMesh(mesh: SkinnedMesh, boneCount: number, name: string) {
  mesh.name = name;
  const bones = Array.from({ length: boneCount }, (_, i) => {
    const b = new Bone();
    b.name = `bone${i}`;
    b.position.y = i ? 1 : 0;
    return b;
  });
  for (let i = 1; i < boneCount; i++) bones[i - 1].add(bones[i]);
  mesh.add(bones[0]);
  mesh.bind(new Skeleton(bones), new Matrix4());
  return mesh;
}

/** root "Model" → "Armature" → meshes. */
export function modelOf(...meshes: SkinnedMesh[]) {
  const root = new Group();
  root.name = "Model";
  const arm = new Object3D();
  arm.name = "Armature";
  root.add(arm);
  meshes.forEach((m) => arm.add(m));
  return root;
}

/** Typed array from rows of 4. */
export function rows4<T extends WArr | IArr>(r: number[][], T: new (n: number) => T): T {
  const a = new T(r.length * 4);
  r.forEach((x, i) => a.set(x, i * 4));
  return a;
}

/** Copies of every skin array, version and flag of a model (for byte-for-byte checks). */
export function skinSnapshot(root: Object3D) {
  const out: { path: string; arr: unknown; bytes: number[]; version: number; normalized: boolean; itemSize: number }[] = [];
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    for (const name of Object.keys(m.geometry.attributes)) {
      const a = m.geometry.attributes[name] as BufferAttribute & { isInterleavedBufferAttribute?: boolean; data?: { array: ArrayLike<number>; version: number } };
      const arr = (a.isInterleavedBufferAttribute ? a.data!.array : a.array) as ArrayBufferView & ArrayLike<number>;
      out.push({
        path: `${m.name}.${name}`,
        arr,
        bytes: Array.from(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength)),
        version: a.isInterleavedBufferAttribute ? a.data!.version : a.version,
        normalized: a.normalized,
        itemSize: a.itemSize,
      });
    }
  });
  return out;
}
