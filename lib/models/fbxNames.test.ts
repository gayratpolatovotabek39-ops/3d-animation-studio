import { describe, expect, it } from "vitest";
import { nameUnnamedFbxModels } from "./fbxNames";

// ---------- a tiny binary FBX writer / reader for the tests (independent of fbxNames.ts) ----------

type P = ["L", bigint] | ["S", string] | ["I", number];
interface N { name: string; props: P[]; children?: N[]; nullEnd?: boolean }

function enc(s: string) {
  return Uint8Array.from([...s].map((c) => c.charCodeAt(0)));
}

function writeFbx(nodes: N[], version: number): ArrayBuffer {
  const wide = version >= 7500, head = wide ? 25 : 13;
  const chunks: number[] = [];
  const push = (b: ArrayLike<number>) => { for (let i = 0; i < b.length; i++) chunks.push(b[i]); };
  const num = (v: number, bytes: number) => { const d = new DataView(new ArrayBuffer(bytes)); if (bytes === 8) d.setBigUint64(0, BigInt(v), true); else d.setUint32(0, v, true); return new Uint8Array(d.buffer); };
  push(enc("Kaydara FBX Binary  \0"));
  push([0x1a, 0x00]);
  push(num(version, 4));
  const propBytes = (p: P) => {
    if (p[0] === "L") { const d = new DataView(new ArrayBuffer(9)); d.setUint8(0, 0x4c); d.setBigInt64(1, p[1], true); return new Uint8Array(d.buffer); }
    if (p[0] === "I") { const d = new DataView(new ArrayBuffer(5)); d.setUint8(0, 0x49); d.setInt32(1, p[1], true); return new Uint8Array(d.buffer); }
    const s = enc(p[1]); return Uint8Array.from([0x53, ...num(s.length, 4), ...s]);
  };
  const write = (n: N) => {
    const at = chunks.length;
    push(new Uint8Array(head));
    const name = enc(n.name);
    push(name);
    const props = n.props.map(propBytes);
    const plen = props.reduce((a, b) => a + b.length, 0);
    props.forEach(push);
    for (const c of n.children ?? []) write(c);
    if (n.nullEnd || n.children?.length) push(new Uint8Array(head));
    const w = wide ? 8 : 4;
    const fields = [chunks.length, n.props.length, plen];
    fields.forEach((v, i) => num(v, w).forEach((b, k) => (chunks[at + i * w + k] = b)));
    chunks[at + head - 1] = name.length;
  };
  nodes.forEach(write);
  push(new Uint8Array(head)); // top-level null record
  push(new Uint8Array(160)); // footer stand-in
  return Uint8Array.from(chunks).buffer;
}

function readFbx(buf: ArrayBuffer): N[] {
  const b = new Uint8Array(buf), d = new DataView(buf);
  const version = d.getUint32(23, true), wide = version >= 7500, head = wide ? 25 : 13;
  const u = (o: number) => (wide ? Number(d.getBigUint64(o, true)) : d.getUint32(o, true));
  const str = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  const node = (o: number): [N | null, number] => {
    const end = u(o);
    if (!end) return [null, o + head];
    const np = u(o + (wide ? 8 : 4)), nl = b[o + head - 1];
    const n: N = { name: str(o + head, nl), props: [], children: [] };
    let p = o + head + nl;
    for (let i = 0; i < np; i++) {
      const t = String.fromCharCode(b[p++]);
      if (t === "L") { n.props.push(["L", d.getBigInt64(p, true)]); p += 8; }
      else if (t === "I") { n.props.push(["I", d.getInt32(p, true)]); p += 4; }
      else { const len = d.getUint32(p, true); n.props.push(["S", str(p + 4, len)]); p += 4 + len; }
    }
    while (p < end) { const [c, q] = node(p); p = q; if (!c) break; n.children!.push(c); }
    expect(p, `record ${n.name} ends where its offset says`).toBe(end);
    return [n, end];
  };
  const out: N[] = [];
  let p = 27;
  for (;;) { const [n, q] = node(p); if (!n) break; out.push(n); p = q; }
  return out;
}

const model = (id: bigint, name: string, kind: string): N => ({ name: "Model", props: [["L", id], ["S", `${name}\0\x01Model`], ["S", kind]], children: [{ name: "Version", props: [["I", 232]] }] });

const sample = (names: [string, string]) => [
  { name: "FBXHeaderExtension", props: [], children: [{ name: "FBXVersion", props: [["I", 7400]] as P[] }] },
  { name: "Objects", props: [], children: [model(BigInt(101), names[0], "LimbNode"), model(-BigInt(7), names[1], "Null"), { name: "Geometry", props: [["L", BigInt(5)], ["S", "\0\x01Geometry"], ["S", "Mesh"]] as P[] }] },
  { name: "Connections", props: [], children: [{ name: "C", props: [["S", "OO"], ["L", BigInt(101)], ["L", BigInt(0)]] as P[] }] },
] as N[];

describe("naming unnamed FBX models before FBXLoader reads them", () => {
  for (const version of [7400, 7500]) {
    it(`binary ${version}: unnamed models get Bone_<id> / Node_<id>; every record offset stays valid; nothing else changes`, () => {
      const src = writeFbx(sample(["", ""]), version);
      const r = nameUnnamedFbxModels(src);
      expect(r.renamed).toBe(2);
      const before = readFbx(src), after = readFbx(r.buffer);
      const models = after.find((n) => n.name === "Objects")!.children!;
      expect(models[0].props[1]).toEqual(["S", "Bone_101\0\x01Model"]);
      expect(models[1].props[1]).toEqual(["S", "Node_m7\0\x01Model"]);
      // Everything else is identical: same tree, same other properties.
      const strip = (ns: N[]): unknown => ns.map((n) => ({ ...n, props: n.name === "Model" ? n.props.filter((_, i) => i !== 1) : n.props, children: strip(n.children ?? []) }));
      expect(strip(after)).toEqual(strip(before));
    });

    it(`binary ${version}: a file with only named models is returned as it is (no copy)`, () => {
      const src = writeFbx(sample(["Hips", "Root"]), version);
      const r = nameUnnamedFbxModels(src);
      expect(r.renamed).toBe(0);
      expect(r.buffer).toBe(src);
    });
  }

  it("ASCII FBX: unnamed models are named, named ones kept", () => {
    const txt = `; FBX 7.4.0 project file\nObjects:  {\n\tModel: 2001, "Model::", "LimbNode" {\n\t}\n\tModel: 2002, "Model::Hips", "LimbNode" {\n\t}\n\tModel: -5, "Model::", "Null" {\n\t}\n}\n`;
    const r = nameUnnamedFbxModels(new TextEncoder().encode(txt).buffer);
    expect(r.renamed).toBe(2);
    const out = new TextDecoder().decode(r.buffer);
    expect(out).toContain(`Model: 2001, "Model::Bone_2001", "LimbNode"`);
    expect(out).toContain(`Model: 2002, "Model::Hips", "LimbNode"`);
    expect(out).toContain(`Model: -5, "Model::Node_m5", "Null"`);
  });
});
