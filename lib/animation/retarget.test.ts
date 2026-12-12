import { describe, expect, it } from "vitest";
import { Bone, type Object3D } from "three";
import { humanoidBones } from "./retarget";

/** A bone at world position `p` under `parent` (parents have no rotation, so local = world - parent). */
function bone(name: string, p: [number, number, number], parent?: Bone, at?: [number, number, number]) {
  const b = new Bone();
  b.name = name;
  const base = at ?? [0, 0, 0];
  b.position.set(p[0] - base[0], p[1] - base[1], p[2] - base[2]);
  parent?.add(b);
  return b;
}

/** A chain of bones through the given world points. */
function chain(prefix: string, pts: [number, number, number][], parent: Bone, parentAt: [number, number, number]) {
  let par = parent, at = parentAt;
  const out: Bone[] = [];
  pts.forEach((p, i) => {
    par = bone(`${prefix}_${i}`, p, par, at);
    at = p;
    out.push(par);
  });
  return out;
}

/**
 * A humanoid with meaningless bone names ("bone_N") and a long coat: four
 * coat-tail chains leave the lower spine and hang down to the shins, like the
 * imported "joker" character that could not take motions.
 */
function coatRig() {
  const root = bone("root", [0, 0, 0]);
  const hips = bone("bone_2", [0, 0.95, 0], root, [0, 0, 0]);
  const legL = chain("bone_legL", [[0.08, 0.95, 0], [0.08, 0.53, 0], [0.08, 0.1, 0], [0.08, 0.03, 0.09]], hips, [0, 0.95, 0]);
  const legR = chain("bone_legR", [[-0.08, 0.95, 0], [-0.08, 0.53, 0], [-0.08, 0.1, 0], [-0.08, 0.03, 0.09]], hips, [0, 0.95, 0]);
  const spine = chain("bone_spine", [[0, 1.04, 0], [0, 1.18, 0], [0, 1.33, 0], [0, 1.48, 0], [0, 1.56, 0], [0, 1.7, 0]], hips, [0, 0.95, 0]);
  const lowSpine = spine[1], chest = spine[2];
  for (const [side, x] of [["L", 1], ["R", -1]] as const) {
    chain(`bone_arm${side}`, [[x * 0.02, 1.44, 0], [x * 0.13, 1.44, 0], [x * 0.3, 1.24, 0], [x * 0.47, 1.05, 0], [x * 0.52, 0.99, 0]], chest, [0, 1.33, 0]);
    // Coat tails: long, sideways, reaching far below the hips.
    for (const z of [-0.1, 0.1]) chain(`bone_coat${side}${z}`, [[x * 0.13, 1.21, z], [x * 0.16, 1.03, z], [x * 0.19, 0.88, z], [x * 0.23, 0.7, z], [x * 0.28, 0.53, z], [x * 0.33, 0.32, z]], lowSpine, [0, 1.18, 0]);
  }
  root.updateMatrixWorld(true);
  const all: Object3D[] = [];
  root.traverse((o) => all.push(o));
  return { all, hips, legL, legR };
}

describe("structural humanoid matching", () => {
  it("finds hips, legs and arms on a rig with coat tails hanging from the spine", () => {
    const { all, hips, legL, legR } = coatRig();
    const k = humanoidBones(all).byKey;
    expect(k.get("hips")).toBe(hips);
    expect(k.get("upleg.L")).toBe(legL[0]);
    expect(k.get("upleg.R")).toBe(legR[0]);
    expect(k.get("upperarm.L")?.name).toMatch(/^bone_armL_/);
    expect(k.get("upperarm.R")?.name).toMatch(/^bone_armR_/);
    expect(k.get("hand.L")?.name).toMatch(/^bone_armL_/);
  });
});
