/**
 * Minimal WebM (Matroska) writer for one video track of WebCodecs chunks,
 * plus an optional Opus audio track (the soundtrack, Phase 6).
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
  /** 1 = video, 2 = audio. */
  track: 1 | 2;
}

/** Opus decoder setup ("OpusHead"), required by Matroska as CodecPrivate. */
function opusHead(channels: number, sampleRate: number, preSkip: number): Bytes {
  const b = new Uint8Array(19), v = new DataView(b.buffer);
  b.set(new TextEncoder().encode("OpusHead"), 0);
  b[8] = 1; // version
  b[9] = channels;
  v.setUint16(10, preSkip, true);
  v.setUint32(12, sampleRate, true);
  v.setInt16(16, 0, true); // output gain
  b[18] = 0; // mapping family (mono/stereo)
  return b;
}

export class WebmMuxer {
  private frames: Frame[] = [];
  private audio: { channels: number; sampleRate: number; head: Bytes | null } | null = null;

  constructor(
    private codecId: "V_VP9" | "V_VP8",
    private width: number,
    private height: number,
  ) {}

  addChunk(chunk: EncodedVideoChunk) {
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.frames.push({ data, time: chunk.timestamp / 1000, key: chunk.type === "key", track: 1 });
  }

  /** Opus audio from an AudioEncoder (adds the audio track on first use). */
  addAudioChunk(chunk: EncodedAudioChunk, meta?: EncodedAudioChunkMetadata, channels = 2, sampleRate = 48000) {
    if (!this.audio) this.audio = { channels, sampleRate, head: null };
    const desc = meta?.decoderConfig?.description;
    if (desc && !this.audio.head) {
      const bytes = ArrayBuffer.isView(desc) ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength) : new Uint8Array(desc);
      this.audio.head = bytes.slice();
    }
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    this.frames.push({ data, time: chunk.timestamp / 1000, key: true, track: 2 });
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
    const video = el(
      0xae,
      uint(0xd7, 1),
      uint(0x73c5, 1),
      uint(0x83, 1),
      str(0x86, this.codecId),
      el(0xe0, uint(0xb0, this.width), uint(0xba, this.height)),
    );
    const a = this.audio;
    const preSkip = 312; // libopus look-ahead at 48 kHz
    const audio = a
      ? [
          el(
            0xae,
            uint(0xd7, 2), // TrackNumber
            uint(0x73c5, 2), // TrackUID
            uint(0x83, 2), // TrackType: audio
            str(0x86, "A_OPUS"),
            el(0x63a2, a.head ?? opusHead(a.channels, a.sampleRate, preSkip)), // CodecPrivate
            uint(0x56aa, Math.round((preSkip / 48000) * 1e9)), // CodecDelay (ns)
            uint(0x56bb, 80_000_000), // SeekPreRoll (ns)
            el(0xe1, float(0xb5, a.sampleRate), uint(0x9f, a.channels)),
          ),
        ]
      : [];
    const tracks = el(0x1654ae6b, video, ...audio);

    // A new cluster at every keyframe (or when block offsets would overflow int16).
    const clusters: Bytes[] = [];
    let blocks: Bytes[] = [];
    let clusterTime = 0;
    const flush = () => {
      if (blocks.length) clusters.push(el(0x1f43b675, uint(0xe7, clusterTime), ...blocks));
      blocks = [];
    };
    // Interleave both tracks by time; clusters start at video keyframes.
    const frames = [...this.frames].sort((x, y) => x.time - y.time || x.track - y.track);
    for (const f of frames) {
      const t = Math.round(f.time);
      if (!blocks.length || (f.key && f.track === 1) || t - clusterTime > 30000) {
        flush();
        clusterTime = t;
      }
      const head = new Uint8Array(4);
      head[0] = 0x80 | f.track; // track number
      new DataView(head.buffer).setInt16(1, t - clusterTime);
      head[3] = f.key ? 0x80 : 0;
      blocks.push(el(0xa3, head, f.data));
    }
    flush();

    const segment = el(0x18538067, info, tracks, ...clusters);
    return new Blob([header as BlobPart, segment as BlobPart], { type: "video/webm" });
  }
}
