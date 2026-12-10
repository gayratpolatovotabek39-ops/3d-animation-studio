/**
 * Built-in sound synthesis. Every library sound is generated in the browser
 * with an OfflineAudioContext from a short recipe below — no audio files are
 * shipped, so there is nothing to license and nothing to download.
 *
 * Recipes use a tiny kit: tones with pitch sweeps, filtered noise bursts,
 * continuous noise beds with LFOs, a feedback echo and a formant "voice".
 * Each sound is rendered once and cached (see buffers.ts).
 */

type Ctx = BaseAudioContext;
type Dest = AudioNode;
type Rand = () => number;

/** Deterministic random numbers per sound id, so a sound is the same every time. */
export function seeded(seed: string): Rand {
  let a = 0;
  for (const ch of seed) a = (a * 31 + ch.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Kit {
  ctx: Ctx;
  out: Dest;
  R: Rand;
  /** Loop length in seconds (the sound's nominal length). */
  L: number;
  tone(type: OscillatorType, f0: number, f1: number, t: number, peak: number, a: number, dec: number, dest?: Dest): OscillatorNode;
  hiss(ft: BiquadFilterType, f: number, q: number, t: number, peak: number, a: number, dec: number, f1?: number | null, dest?: Dest): void;
  bed(ft: BiquadFilterType, f: number, q: number, gain: number, dest?: Dest): { fl: BiquadFilterNode; g: GainNode };
  lfo(param: AudioParam, rate: number, depth: number, type?: OscillatorType): void;
  filt(type: BiquadFilterType, f: number, q?: number, dest?: Dest): BiquadFilterNode;
  pan(p: number, dest?: Dest): StereoPannerNode;
  echo(time: number, feedback: number, wet: number, dest?: Dest): GainNode;
  voice(pitch: [number, number][], formants: [number, number, number][], t: number, dur: number, peak: number, dest?: Dest): void;
  note(midi: number): number;
}

function noiseBuffer(ctx: Ctx, R: Rand) {
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  return b;
}

export function makeKit(ctx: Ctx, out: Dest, R: Rand, L: number): Kit {
  const nz = noiseBuffer(ctx, R);
  const env = (node: AudioNode, t: number, a: number, peak: number, dec: number, dest?: Dest) => {
    const g = ctx.createGain(), at = Math.max(0.002, a);
    g.gain.setValueAtTime(0.0001, Math.max(0, t));
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + at);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + dec);
    node.connect(g);
    g.connect(dest ?? out);
  };
  const kit: Kit = {
    ctx, out, R, L,
    tone(type, f0, f1, t, peak, a, dec, dest) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + Math.max(0.002, a) + dec);
      env(o, t, a, peak, dec, dest);
      o.start(t);
      o.stop(t + a + dec + 0.06);
      return o;
    },
    hiss(ft, f, q, t, peak, a, dec, f1, dest) {
      const s = ctx.createBufferSource();
      s.buffer = nz;
      s.loop = true;
      const fl = ctx.createBiquadFilter();
      fl.type = ft;
      fl.frequency.setValueAtTime(f, t);
      if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + Math.max(0.002, a) + dec);
      fl.Q.value = q;
      s.connect(fl);
      env(fl, t, a, peak, dec, dest);
      s.start(t, R() * 1.8);
      s.stop(t + a + dec + 0.06);
    },
    bed(ft, f, q, gain, dest) {
      const s = ctx.createBufferSource();
      s.buffer = nz;
      s.loop = true;
      const fl = ctx.createBiquadFilter();
      fl.type = ft;
      fl.frequency.value = f;
      fl.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      s.connect(fl);
      fl.connect(g);
      g.connect(dest ?? out);
      s.start(0, R() * 1.8);
      return { fl, g };
    },
    lfo(param, rate, depth, type = "sine") {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = rate;
      const g = ctx.createGain();
      g.gain.value = depth;
      o.connect(g);
      g.connect(param);
      o.start(0);
    },
    filt(type, f, q = 0.7, dest) {
      const fl = ctx.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      fl.connect(dest ?? out);
      return fl;
    },
    pan(p, dest) {
      const n = ctx.createStereoPanner();
      n.pan.value = p;
      n.connect(dest ?? out);
      return n;
    },
    echo(time, feedback, wet, dest) {
      const inp = ctx.createGain(), d = ctx.createDelay(3), f = ctx.createGain(), w = ctx.createGain(), lp = ctx.createBiquadFilter();
      d.delayTime.value = time;
      f.gain.value = feedback;
      w.gain.value = wet;
      lp.type = "lowpass";
      lp.frequency.value = 3200;
      inp.connect(dest ?? out);
      inp.connect(d);
      d.connect(lp);
      lp.connect(f);
      f.connect(d);
      lp.connect(w);
      w.connect(dest ?? out);
      return inp;
    },
    voice(pitch, formants, t, dur, peak, dest) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(pitch[0][1], t);
      for (const [tt, f] of pitch.slice(1)) o.frequency.linearRampToValueAtTime(f, t + tt);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.035);
      g.gain.setValueAtTime(peak, t + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      for (const [ff, q, a] of formants) {
        const b = ctx.createBiquadFilter();
        b.type = "bandpass";
        b.frequency.value = ff;
        b.Q.value = q;
        const ga = ctx.createGain();
        ga.gain.value = a * 3;
        g.connect(b);
        b.connect(ga);
        ga.connect(dest ?? out);
      }
      o.start(t);
      o.stop(t + dur + 0.06);
    },
    note: (m) => 440 * Math.pow(2, (m - 69) / 12),
  };
  return kit;
}

/** How a sound loops: 0 = one-shot, "x" = crossfaded bed, "w" = music (tail wrapped to the start). */
export type LoopMode = 0 | "x" | "w";

export interface SynthRecipe {
  /** Nominal length in seconds (one-shots are trimmed to their audible end). */
  length: number;
  loop: LoopMode;
  /** Overlap rendered past the loop point, seconds. */
  tail: number;
  build: (k: Kit) => void;
}

/**
 * Finishes a rendered sound: loops are made seamless, one-shots lose their
 * silent tail, and everything is peak-normalised to a group level.
 */
export function finishBuffer(b: AudioBuffer, loop: LoopMode, length: number, tail: number, target: number): AudioBuffer {
  const sr = b.sampleRate, A = [b.getChannelData(0), b.getChannelData(Math.min(1, b.numberOfChannels - 1))];
  let n = loop ? Math.round(length * sr) : b.length;
  if (!loop) {
    let last = 0;
    for (const a of A) for (let i = a.length - 1; i > last; i--) if (Math.abs(a[i]) > 2e-4) { last = i; break; }
    n = Math.min(b.length, last + Math.round(0.03 * sr));
  }
  n = Math.max(64, n);
  const o = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: sr });
  const xn = Math.round(tail * sr);
  let peak = 0;
  for (let c = 0; c < 2; c++) {
    const a = A[c], y = o.getChannelData(c);
    y.set(a.subarray(0, n));
    if (loop === "x")
      for (let i = 0; i < xn && n + i < a.length; i++) {
        const w = i / xn;
        y[i] = a[i] * Math.sqrt(w) + a[n + i] * Math.sqrt(1 - w);
      }
    if (loop === "w") for (let i = 0; i < xn && n + i < a.length; i++) y[i] += a[n + i];
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(y[i]));
  }
  if (peak > 1e-5 && target > 0) {
    const k = target / peak;
    for (let c = 0; c < 2; c++) {
      const y = o.getChannelData(c);
      for (let i = 0; i < n; i++) y[i] *= k;
    }
  }
  return o;
}

export async function renderRecipe(id: string, r: SynthRecipe, target: number): Promise<AudioBuffer> {
  const sr = 48000;
  const ctx = new OfflineAudioContext(2, Math.ceil(sr * (r.length + (r.loop ? r.tail : 0.2))), sr);
  const bus = ctx.createGain();
  bus.connect(ctx.destination);
  r.build(makeKit(ctx, bus, seeded(id), r.length));
  return finishBuffer(await ctx.startRendering(), r.loop, r.length, r.tail, target);
}
