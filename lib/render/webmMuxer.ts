/**
 * Minimal WebM (Matroska) writer for one video track of WebCodecs chunks.
 * Enough for VP8/VP9 video that plays in browsers, VLC and uploads to YouTube.
 * Everything is kept in memory and written once, so every size is known.
 */

type Bytes = Uint8Array;

const concat = (parts: Bytes[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

function idBytes(id: number): Bytes {
  const b: number[] = [];
  for (let v = id; v > 0; v = Math.floor(v / 256)) b.unshift(v & 0xff);
  return Uint8Array.from(b);
}

/** 8-byte EBML size (simple and valid for any length we produce). */
function sizeBytes(n: number): Bytes {
  const b = new Uint8Array(8);
  b[0] = 0x01;
  for (let i = 7, v = n; i >= 1; i--, v = Math.floor(v / 256)) b[i] = v & 0xff;
  return b;
}

const el = (id: number, ...children: Bytes[]): Bytes => {
  const body = concat(children);
  return concat([idBytes(id), sizeBytes(body.length), body]);
};

function uint(id: number, value: number): Bytes {
  const b: number[] = [];
  for (let v = value; v > 0; v = Math.floor(v / 256)) b.unshift(v & 0xff);
  return el(id, Uint8Array.from(b.length ? b : [0]));
}

const str = (id: number, s: string) => el(id, new TextEncoder().encode(s));

function float(id: number, value: number): Bytes {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, value);
  return el(id, b);
}

interface Frame {
  data: Bytes;
  /** Milliseconds. */
  time: number;
  key: boolean;
}

export class WebmMuxer {
  private frames: Frame[] = [];

  constructor(
    private codecId: "V_VP9" | "V_VP8",
    private width: number,
    private height: number,
  ) {}

  addChunk(chunk: EncodedVideoChunk) {
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.frames.push({ data, time: chunk.timestamp / 1000, key: chunk.type === "key" });
  }

  finalize(durationMs: number): Blob {
    const header = el(
      0x1a45dfa3,
      uint(0x4286, 1),
      uint(0x42f7, 1),
      uint(0x42f2, 4),
      uint(0x42f3, 8),
      str(0x4282, "webm"),
      uint(0x4287, 4),
      uint(0x4285, 2),
    );
    const info = el(
      0x1549a966,
      uint(0x2ad7b1, 1_000_000), // timecodes in milliseconds
      str(0x4d80, "3D Animation Studio"),
      str(0x5741, "3D Animation Studio"),
      float(0x4489, durationMs),
    );
    const tracks = el(
      0x1654ae6b,
      el(
        0xae,
        uint(0xd7, 1),
        uint(0x73c5, 1),
        uint(0x83, 1),
        str(0x86, this.codecId),
        el(0xe0, uint(0xb0, this.width), uint(0xba, this.height)),
      ),
    );

    // A new cluster at every keyframe (or when block offsets would overflow int16).
    const clusters: Bytes[] = [];
    let blocks: Bytes[] = [];
    let clusterTime = 0;
    const flush = () => {
      if (blocks.length) clusters.push(el(0x1f43b675, uint(0xe7, clusterTime), ...blocks));
      blocks = [];
    };
    for (const f of this.frames) {
      const t = Math.round(f.time);
      if (!blocks.length || f.key || t - clusterTime > 30000) {
        flush();
        clusterTime = t;
      }
      const head = new Uint8Array(4);
      head[0] = 0x81; // track 1
      new DataView(head.buffer).setInt16(1, t - clusterTime);
      head[3] = f.key ? 0x80 : 0;
      blocks.push(el(0xa3, head, f.data));
    }
    flush();

    const segment = el(0x18538067, info, tracks, ...clusters);
    return new Blob([header as BlobPart, segment as BlobPart], { type: "video/webm" });
  }
}
