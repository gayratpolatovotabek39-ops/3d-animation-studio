import { BufferGeometry, Float32BufferAttribute } from "three";

/**
 * Ramp (qiyalik): a wedge in the same 1×1×1 box as the cube. The bottom is
 * flat, the back (−Z) is a wall 1 high and the top slopes down to the front
 * (+Z) edge on the floor. Scale it to make it longer, wider or steeper.
 */
export const RAMP_VERTS: [number, number, number][] = [
  [-0.5, -0.5, -0.5], // 0 back bottom left
  [0.5, -0.5, -0.5], // 1 back bottom right
  [0.5, 0.5, -0.5], // 2 back top right
  [-0.5, 0.5, -0.5], // 3 back top left
  [-0.5, -0.5, 0.5], // 4 front bottom left
  [0.5, -0.5, 0.5], // 5 front bottom right
];

/** Faces (counter-clockwise seen from outside), by vertex. */
export const RAMP_FACES: number[][] = [
  [0, 3, 2, 1], // back wall
  [0, 1, 5, 4], // bottom
  [3, 4, 5, 2], // slope
  [0, 4, 3], // left side
  [1, 2, 5], // right side
];

/** Flat-shaded wedge with UVs (each face its own corners so edges stay sharp). */
export function createRampGeometry(): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const quadUv = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  for (const face of RAMP_FACES) {
    const tris = face.length === 4 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]];
    for (const t of tris)
      for (const k of t) {
        pos.push(...RAMP_VERTS[face[k]]);
        uv.push(...(face.length === 4 ? quadUv[k] : quadUv[[0, 1, 3][k]]));
      }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

let shared: BufferGeometry | null = null;
/** One cached copy for the viewport (never disposed). */
export function getRampGeometry(): BufferGeometry {
  return (shared ??= createRampGeometry());
}
