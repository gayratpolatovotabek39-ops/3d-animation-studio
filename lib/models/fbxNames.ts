/**
 * FBX files whose models (bones, nulls, meshes) have no name.
 *
 * FBXLoader names an animation track after its model ("<name>.quaternion"). With
 * an empty name the track is ".quaternion", which three.js binds to the root of
 * the scene: every bone's motion is applied to the whole model (it spins and
 * flies away) and no bone moves. Naming the bones after the load cannot help: the
 * tracks no longer say which bone they were for.
 *
 * So the names are given in the file, before FBXLoader reads it: every Model
 * with an empty name becomes `Bone_<FBX id>` (LimbNode) or `Node_<FBX id>`
 * (anything else). The id is the model's own 64-bit id in the file, so the same
 * file always gives the same names (saved bone moves and weight repairs keep
 * matching) and no two names collide. Binary FBX (7.x, 32- and 64-bit record
 * offsets) is rebuilt with every record offset recomputed; ASCII FBX is edited
 * as text. A file with no unnamed model is returned as it is (no copy).
 */

const BINARY_MAGIC = "Kaydara FBX Binary  \0";

export interface FbxNaming {
  buffer: ArrayBuffer;
  /** Models that got a name. */
  renamed: number;
}

const ascii = (b: Uint8Array, start: number, end: number) => {
  let s = "";
  for (let i = start; i < end; i++) s += String.fromCharCode(b[i]);
  return s;
};

function isBinary(bytes: Uint8Array) {
  return bytes.length >= BINARY_MAGIC.length && ascii(bytes, 0, BINARY_MAGIC.length) === BINARY_MAGIC;
}

/** Give every unnamed Model of an FBX file a stable unique name (see above). */
export function nameUnnamedFbxModels(buffer: ArrayBuffer): FbxNaming {
  const bytes = new Uint8Array(buffer);
  return isBinary(bytes) ? binary(buffer) : text(buffer);
}

// ---------- ASCII ----------

function text(buffer: ArrayBuffer): FbxNaming {
  const src = new TextDecoder().decode(buffer);
  // Model: 123456, "Model::", "LimbNode" {
  const re = /(Model:\s*(-?\d+)\s*,\s*")Model::("\s*,\s*"([^"]*)")/g;
  let renamed = 0;
  const out = src.replace(re, (_m, head: string, id: string, tail: string, kind: string) => {
    renamed++;
    return `${head}Model::${kind === "LimbNode" ? "Bone" : "Node"}_${id.replace("-", "m")}${tail}`;
  });
  if (!renamed) return { buffer, renamed: 0 };
  const enc = new TextEncoder().encode(out);
  return { buffer: enc.buffer.slice(enc.byteOffset, enc.byteOffset + enc.byteLength) as ArrayBuffer, renamed };
}

// ---------- binary ----------

interface Node {
  /** Byte ranges in the source. */
  start: number;
  end: number;
  name: Uint8Array;
  /** Properties: raw bytes, or replaced bytes for a renamed Model. */
  props: Uint8Array;
  numProps: number;
  children: Node[];
  /** The record ends with a null record (nested list terminator). */
  nullEnd: boolean;
}

function binary(buffer: ArrayBuffer): FbxNaming {
  const bytes = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  const version = dv.getUint32(23, true);
  const wide = version >= 7500;
  const head = wide ? 25 : 13; // endOffset, numProperties, propertyListLen, nameLen
  const u = (o: number) => (wide ? Number(dv.getBigUint64(o, true)) : dv.getUint32(o, true));

  const parse = (o: number): { node: Node | null; next: number } => {
    const end = u(o);
    if (end === 0) return { node: null, next: o + head };
    if (end > bytes.length || end <= o) throw new Error("FBX: bad record offset");
    const numProps = u(o + (wide ? 8 : 4));
    const propLen = u(o + (wide ? 16 : 8));
    const nameLen = bytes[o + head - 1];
    const nameStart = o + head;
    const propStart = nameStart + nameLen;
    const node: Node = { start: o, end, name: bytes.subarray(nameStart, propStart), props: bytes.subarray(propStart, propStart + propLen), numProps, children: [], nullEnd: false };
    let p = propStart + propLen;
    while (p < end) {
      const r = parse(p);
      p = r.next;
      if (!r.node) {
        node.nullEnd = true;
        break;
      }
      node.children.push(r.node);
    }
    return { node, next: end };
  };

  const top: Node[] = [];
  let p = 27;
  let footer = bytes.length;
  while (p < bytes.length) {
    if (u(p) === 0) {
      footer = p;
      break;
    }
    const r = parse(p);
    top.push(r.node!);
    p = r.next;
  }

  // Rename unnamed Models under Objects: properties are (L id, S "name\0\1Model", S kind).
  let renamed = 0;
  const objects = top.find((n) => ascii(n.name, 0, n.name.length) === "Objects");
  for (const m of objects?.children ?? []) {
    if (ascii(m.name, 0, m.name.length) !== "Model" || m.numProps < 3) continue;
    const pr = m.props;
    const pv = new DataView(pr.buffer, pr.byteOffset, pr.byteLength);
    if (pr[0] !== 0x4c /* L */) continue;
    const id = pv.getBigInt64(1, true);
    let o = 9;
    if (pr[o] !== 0x53 /* S */) continue;
    const nLen = pv.getUint32(o + 1, true);
    const nStart = o + 5;
    const full = pr.subarray(nStart, nStart + nLen);
    const sep = full.findIndex((b, i) => b === 0 && full[i + 1] === 1);
    const shown = sep >= 0 ? full.subarray(0, sep) : full;
    if (shown.length) continue; // named
    o = nStart + nLen;
    let kind = "";
    if (pr[o] === 0x53) kind = ascii(pr, o + 5, o + 5 + pv.getUint32(o + 1, true));
    const label = `${kind === "LimbNode" ? "Bone" : "Node"}_${id < BigInt(0) ? `m${-id}` : id}`;
    const tail = sep >= 0 ? full.subarray(sep) : new TextEncoder().encode("\0\x01Model");
    const nameBytes = new Uint8Array(label.length + tail.length);
    for (let i = 0; i < label.length; i++) nameBytes[i] = label.charCodeAt(i);
    nameBytes.set(tail, label.length);
    const out = new Uint8Array(pr.length - nLen + nameBytes.length);
    out.set(pr.subarray(0, 9), 0);
    out[9] = 0x53;
    new DataView(out.buffer).setUint32(10, nameBytes.length, true);
    out.set(nameBytes, 14);
    out.set(pr.subarray(nStart + nLen), 14 + nameBytes.length);
    m.props = out;
    renamed++;
  }
  if (!renamed) return { buffer, renamed: 0 };

  // Rebuild with recomputed offsets.
  const sizeOf = (n: Node): number => head + n.name.length + n.props.length + n.children.reduce((a, c) => a + sizeOf(c), 0) + (n.nullEnd ? head : 0);
  const total = 27 + top.reduce((a, n) => a + sizeOf(n), 0) + (bytes.length - footer);
  const out = new Uint8Array(total);
  const ov = new DataView(out.buffer);
  const put = (o: number, v: number) => (wide ? ov.setBigUint64(o, BigInt(v), true) : ov.setUint32(o, v, true));
  out.set(bytes.subarray(0, 27), 0);
  const write = (n: Node, o: number): number => {
    const start = o;
    o += head;
    out.set(n.name, o);
    o += n.name.length;
    out.set(n.props, o);
    o += n.props.length;
    for (const c of n.children) o = write(c, o);
    if (n.nullEnd) o += head; // zero bytes: the null record
    put(start, o);
    put(start + (wide ? 8 : 4), n.numProps);
    put(start + (wide ? 16 : 8), n.props.length);
    out[start + head - 1] = n.name.length;
    return o;
  };
  let o = 27;
  for (const n of top) o = write(n, o);
  out.set(bytes.subarray(footer), o);
  return { buffer: out.buffer, renamed };
}
