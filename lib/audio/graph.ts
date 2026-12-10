/**
 * Builds the Web Audio nodes for one piece of a sound. Shared by the live
 * preview (AudioContext) and the offline mix (OfflineAudioContext) so both
 * apply volume, fades, looping and trimming identically.
 *
 * buffer → fade envelope → volume → 3D gain → stereo pan → group bus
 */

export interface SegmentSettings {
  /** Seconds cut from the start of the sound. */
  offset: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  loop: boolean;
}

export interface SegmentNodes {
  source: AudioBufferSourceNode;
  volume: GainNode;
  spatial: GainNode;
  pan: StereoPannerNode;
}

/** Fade envelope value `tc` seconds into a clip that is `len` seconds long. */
export function envelopeAt(s: SegmentSettings, tc: number, len: number) {
  let g = 1;
  const fi = Math.min(s.fadeIn, len), fo = Math.min(s.fadeOut, len);
  if (fi > 0 && tc < fi) g *= Math.max(0, tc / fi);
  if (fo > 0 && tc > len - fo) g *= Math.max(0, (len - tc) / fo);
  return g;
}

function scheduleEnvelope(param: AudioParam, s: SegmentSettings, tc: number, len: number, t0: number) {
  const fi = Math.min(s.fadeIn, len), fo = Math.min(s.fadeOut, len);
  param.setValueAtTime(envelopeAt(s, tc, len), t0);
  if (fi > tc) param.linearRampToValueAtTime(envelopeAt(s, fi, len), t0 + fi - tc);
  if (fo > 0) {
    const a = len - fo;
    if (a > tc && a > fi) param.setValueAtTime(envelopeAt(s, a, len), t0 + a - tc);
    param.linearRampToValueAtTime(0, t0 + Math.max(0.001, len - tc));
  }
}

/**
 * Play `buffer` as a clip `len` seconds long, starting `tc` seconds into the
 * clip, at context time `t0`. Stops after `stopAfter` seconds (default: clip end).
 * Returns null when there is nothing left to play.
 */
export function playSegment(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  s: SegmentSettings,
  tc: number,
  len: number,
  t0: number,
  dest: AudioNode,
  stopAfter?: number,
): SegmentNodes | null {
  const remaining = stopAfter ?? len - tc;
  if (remaining <= 0.005) return null;
  let at = s.offset + tc;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  if (s.loop) {
    source.loop = true;
    at = ((at % buffer.duration) + buffer.duration) % buffer.duration;
  } else if (at >= buffer.duration) return null;

  const env = ctx.createGain(), volume = ctx.createGain(), spatial = ctx.createGain(), pan = ctx.createStereoPanner();
  volume.gain.value = s.volume;
  scheduleEnvelope(env.gain, s, tc, len, t0);
  source.connect(env);
  env.connect(volume);
  volume.connect(spatial);
  spatial.connect(pan);
  pan.connect(dest);
  source.start(t0, at);
  source.stop(t0 + remaining);
  return { source, volume, spatial, pan };
}

/** Gentle limiter on the master bus so stacked sounds don't clip. */
export function limiter(c: BaseAudioContext): AudioNode {
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -3;
  comp.knee.value = 3;
  comp.ratio.value = 12;
  comp.attack.value = 0.003;
  comp.release.value = 0.12;
  comp.connect(c.destination);
  return comp;
}
