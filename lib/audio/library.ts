import type { AudioGroup } from "@/types/audio";
import type { Kit, LoopMode, SynthRecipe } from "./synth";

/**
 * The built-in sound library: 15 categories, all synthesised (synth.ts).
 * Ids are referenced from projects as "lib:<id>" — don't rename them.
 */

export interface LibrarySound {
  id: string;
  name: string;
  recipe: SynthRecipe;
}

export interface LibraryCategory {
  id: string;
  name: string;
  icon: string;
  group: AudioGroup;
  sounds: LibrarySound[];
}

const r = (length: number, loop: LoopMode, tail: number, build: (k: Kit) => void): SynthRecipe => ({ length, loop, tail, build });

export const SOUND_LIBRARY: LibraryCategory[] = [
  {
    id: "punch", name: "Punch impacts", icon: "👊", group: "sfx",
    sounds: [
      { id: "punch_1", name: "Punch", recipe: r(0.6, 0, 0, (k) => { k.tone("sine", 150, 50, 0, 0.9, 0.003, 0.16); k.tone("sine", 95, 40, 0.005, 0.5, 0.003, 0.22); k.hiss("lowpass", 2200, 0.7, 0, 0.55, 0.002, 0.09); }) },
      { id: "punch_2", name: "Heavy punch", recipe: r(1.3, 0, 0, (k) => { k.tone("sine", 140, 40, 0, 1, 0.003, 0.25); k.tone("sine", 65, 28, 0.02, 1, 0.003, 0.8); k.hiss("lowpass", 3000, 0.7, 0, 0.8, 0.002, 0.3); k.hiss("bandpass", 300, 1, 0.03, 0.5, 0.01, 0.5, 2500); }) },
      { id: "punch_3", name: "Soft hit", recipe: r(0.4, 0, 0, (k) => { k.tone("triangle", 220, 90, 0, 0.5, 0.003, 0.1); k.hiss("lowpass", 1200, 0.7, 0, 0.3, 0.002, 0.06); }) },
    ],
  },
  {
    id: "kick", name: "Kick impacts", icon: "🦵", group: "sfx",
    sounds: [
      { id: "kick_1", name: "Kick", recipe: r(0.6, 0, 0, (k) => { k.tone("sine", 110, 38, 0, 1, 0.003, 0.22); k.hiss("bandpass", 900, 0.8, 0, 0.6, 0.002, 0.13); }) },
      { id: "kick_2", name: "Heavy kick", recipe: r(0.9, 0, 0, (k) => { k.tone("sine", 90, 30, 0, 1, 0.003, 0.4); k.hiss("lowpass", 600, 0.7, 0, 0.8, 0.002, 0.25); k.hiss("bandpass", 1200, 1, 0, 0.4, 0.002, 0.08); }) },
    ],
  },
  {
    id: "sword", name: "Sword attacks", icon: "🗡️", group: "sfx",
    sounds: [
      { id: "sword_1", name: "Fast swing", recipe: r(0.5, 0, 0, (k) => { k.hiss("bandpass", 900, 4, 0, 0.7, 0.05, 0.2, 5200); k.hiss("highpass", 3500, 0.7, 0.03, 0.25, 0.03, 0.12); }) },
      { id: "sword_2", name: "Heavy swing", recipe: r(0.8, 0, 0, (k) => { k.hiss("bandpass", 300, 3, 0, 0.8, 0.1, 0.45, 1800); k.tone("sine", 120, 60, 0.05, 0.2, 0.05, 0.4); }) },
    ],
  },
  {
    id: "clash", name: "Sword clashes", icon: "⚔️", group: "sfx",
    sounds: [
      { id: "clash_1", name: "Clang", recipe: r(1.8, 0, 0, (k) => { [1, 2.76, 5.4, 8.93, 13.3].forEach((m, i) => k.tone(i % 2 ? "sine" : "triangle", 520 * m, 520 * m * 0.995, 0, 0.3 / (1 + i * 0.4), 0.001, 1.4 - i * 0.2)); k.hiss("highpass", 4000, 0.7, 0, 0.8, 0.001, 0.12); k.tone("sine", 180, 90, 0, 0.3, 0.002, 0.1); }) },
      { id: "clash_2", name: "Scrape", recipe: r(1, 0, 0, (k) => { k.hiss("bandpass", 2500, 8, 0, 0.7, 0.02, 0.55, 6500); [900, 2070, 3510].forEach((f, i) => k.tone("triangle", f, f * 1.02, 0.02, 0.18, 0.01, 0.5 - i * 0.1)); }) },
    ],
  },
  {
    id: "boom", name: "Explosions", icon: "💥", group: "sfx",
    sounds: [
      { id: "boom_1", name: "Big explosion", recipe: r(3.4, 0, 0, (k) => { const e = k.echo(0.21, 0.3, 0.25); k.tone("sine", 60, 22, 0, 1, 0.01, 1.6, e); k.hiss("lowpass", 900, 0.8, 0, 1, 0.01, 2.4, 150, e); k.hiss("lowpass", 4000, 0.7, 0, 0.8, 0.003, 0.35, null, e); for (let i = 0; i < 26; i++) k.hiss("bandpass", 900 + k.R() * 3500, 3, 0.1 + k.R() * 1.5, 0.25, 0.002, 0.05, null, k.pan(k.R() * 1.6 - 0.8)); }) },
      { id: "boom_2", name: "Distant explosion", recipe: r(3.8, 0, 0, (k) => { const lp = k.filt("lowpass", 420); k.tone("sine", 50, 25, 0, 0.9, 0.05, 2, lp); k.hiss("lowpass", 500, 0.8, 0, 1, 0.05, 3, 120, lp); }) },
      { id: "boom_3", name: "Small blast", recipe: r(0.9, 0, 0, (k) => { k.tone("sine", 120, 40, 0, 0.9, 0.004, 0.3); k.hiss("lowpass", 2500, 0.7, 0, 0.7, 0.004, 0.35); for (let i = 0; i < 6; i++) k.hiss("bandpass", 1500 + k.R() * 2500, 3, 0.05 + k.R() * 0.3, 0.2, 0.002, 0.04); }) },
    ],
  },
  {
    id: "fire", name: "Fire", icon: "🔥", group: "ambience",
    sounds: [
      { id: "fire_1", name: "Campfire (loop)", recipe: r(6, "x", 1.5, (k) => { const b = k.bed("lowpass", 500, 0.5, 0.25); k.lfo(b.g.gain, 0.6, 0.08); k.bed("bandpass", 1500, 1, 0.05); for (let i = 0; i < 90; i++) { const t = k.R() * (k.L + 1.4), p = k.pan(k.R() * 1.4 - 0.7); if (k.R() < 0.7) k.hiss("highpass", 2000 + k.R() * 3500, 0.7, t, 0.15 + k.R() * 0.4, 0.001, 0.01 + k.R() * 0.03, null, p); else k.hiss("bandpass", 500 + k.R() * 500, 2, t, 0.3, 0.002, 0.05, null, p); } }) },
      { id: "fire_2", name: "Ignite whoosh", recipe: r(1.9, 0, 0, (k) => { k.hiss("lowpass", 200, 0.7, 0, 0.9, 0.3, 1.2, 3000); k.tone("sine", 80, 50, 0, 0.5, 0.2, 1); for (let i = 0; i < 14; i++) k.hiss("highpass", 2500 + k.R() * 3000, 0.7, 0.2 + k.R() * 1.3, 0.3, 0.001, 0.02); }) },
    ],
  },
  {
    id: "bolt", name: "Lightning", icon: "⚡", group: "sfx",
    sounds: [
      { id: "bolt_1", name: "Thunder", recipe: r(5.2, 0, 0, (k) => { k.hiss("highpass", 1500, 0.7, 0, 1, 0.003, 0.25); k.hiss("bandpass", 3000, 1, 0.02, 0.7, 0.002, 0.12); k.hiss("lowpass", 300, 0.8, 0.1, 1, 0.15, 3.5, 80); for (let i = 0; i < 7; i++) k.hiss("lowpass", 220, 0.8, 0.3 + k.R() * 2.2, 0.6, 0.08, 0.5 + k.R() * 0.6, null, k.pan(k.R() - 0.5)); k.tone("sine", 45, 30, 0.1, 0.7, 0.1, 3); }) },
      { id: "bolt_2", name: "Electric zap", recipe: r(1.3, 0, 0, (k) => { const hp = k.filt("highpass", 700), g = k.ctx.createGain(); g.gain.value = 0.5; g.connect(hp); k.lfo(g.gain, 32, 0.5, "square"); k.tone("sawtooth", 110, 90, 0, 0.5, 0.01, 1.1, g); for (let i = 0; i < 12; i++) k.hiss("highpass", 5000, 0.7, k.R() * 1.1, 0.4, 0.001, 0.02); }) },
    ],
  },
  {
    id: "beam", name: "Energy beams", icon: "🔆", group: "sfx",
    sounds: [
      { id: "beam_1", name: "Charge up", recipe: r(2, 0, 0, (k) => { const lp = k.filt("lowpass", 2500, 2); const o = k.tone("sawtooth", 120, 900, 0, 0.25, 1.4, 0.3, lp); k.lfo(o.detune, 7, 40); k.tone("sine", 240, 1800, 0, 0.25, 1.4, 0.3); k.hiss("bandpass", 400, 2, 0, 0.2, 1.4, 0.2, 4000); }) },
      { id: "beam_2", name: "Beam (loop)", recipe: r(4, "x", 1.5, (k) => { const lp = k.filt("lowpass", 1200, 4); k.lfo(lp.frequency, 3, 400); const g = k.ctx.createGain(); g.gain.value = 0.12; g.connect(lp); for (const f of [110, 111.3, 165.2]) { const o = k.ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.connect(g); o.start(0); } k.bed("bandpass", 2500, 2, 0.08); const o = k.ctx.createOscillator(); o.frequency.value = 880; const tg = k.ctx.createGain(); tg.gain.value = 0.03; o.connect(tg); tg.connect(k.out); k.lfo(tg.gain, 9, 0.02); o.start(0); }) },
      { id: "beam_3", name: "Beam blast", recipe: r(1.3, 0, 0, (k) => { const lp = k.filt("lowpass", 3000, 1); k.tone("sawtooth", 900, 80, 0, 0.4, 0.005, 0.6, lp); k.hiss("bandpass", 2000, 1, 0, 0.7, 0.005, 0.7, 200); k.tone("sine", 60, 30, 0, 0.8, 0.005, 0.6); }) },
    ],
  },
  {
    id: "magic", name: "Magic effects", icon: "✨", group: "sfx",
    sounds: [
      { id: "magic_1", name: "Sparkle chimes", recipe: r(2.2, 0, 0, (k) => { const e = k.echo(0.13, 0.35, 0.4), sc = [1318, 1568, 1760, 2093, 2637, 3136]; for (let i = 0; i < 10; i++) { const f = sc[Math.floor(k.R() * sc.length)], t = i * 0.08 + k.R() * 0.03, p = k.pan(k.R() * 1.2 - 0.6, e); k.tone("sine", f, f, t, 0.18, 0.002, 0.6, p); k.tone("sine", f * 2, f * 2, t, 0.05, 0.002, 0.3, p); } k.hiss("highpass", 7000, 0.7, 0, 0.08, 0.2, 1); }) },
      { id: "magic_2", name: "Magic swirl", recipe: r(2, 0, 0, (k) => { k.hiss("bandpass", 400, 6, 0, 0.5, 0.4, 0.8, 3000); const e = k.echo(0.17, 0.3, 0.35); [2637, 2349, 2093, 1760, 1568].forEach((f, i) => k.tone("sine", f, f, 0.35 + i * 0.09, 0.14, 0.002, 0.5, e)); }) },
      { id: "magic_3", name: "Heal", recipe: r(2.6, 0, 0, (k) => { [523, 659, 784, 1046].forEach((f, i) => { k.tone("sine", f, f, i * 0.04, 0.1, 0.5, 1.6); k.tone("triangle", f * 2, f * 2, i * 0.04, 0.03, 0.6, 1.2); }); const e = k.echo(0.11, 0.3, 0.3); for (let i = 0; i < 8; i++) { const f = 2000 + k.R() * 2000; k.tone("sine", f, f, 0.3 + k.R() * 1.2, 0.06, 0.002, 0.3, e); } }) },
    ],
  },
  {
    id: "step", name: "Footsteps", icon: "👣", group: "sfx",
    sounds: [
      { id: "step_1", name: "Dirt", recipe: r(0.25, 0, 0, (k) => { k.hiss("lowpass", 700, 0.7, 0, 0.5, 0.003, 0.09); k.tone("sine", 90, 60, 0, 0.35, 0.003, 0.07); }) },
      { id: "step_2", name: "Grass", recipe: r(0.3, 0, 0, (k) => { k.hiss("bandpass", 2500, 0.8, 0, 0.25, 0.004, 0.12); k.hiss("highpass", 4000, 0.7, 0.02, 0.12, 0.003, 0.08); k.hiss("lowpass", 500, 0.7, 0, 0.2, 0.003, 0.05); }) },
      { id: "step_3", name: "Stone", recipe: r(0.25, 0, 0, (k) => { k.hiss("highpass", 2500, 0.7, 0, 0.4, 0.001, 0.03); k.tone("sine", 160, 100, 0, 0.3, 0.002, 0.05); k.hiss("lowpass", 900, 0.7, 0, 0.3, 0.002, 0.06); }) },
      { id: "step_4", name: "Running", recipe: r(0.45, 0, 0, (k) => { for (const t of [0, 0.17]) { k.hiss("lowpass", 900, 0.7, t, 0.5, 0.002, 0.07); k.tone("sine", 100, 60, t, 0.3, 0.002, 0.06); k.hiss("highpass", 3000, 0.7, t, 0.1, 0.002, 0.03); } }) },
    ],
  },
  {
    id: "voice", name: "Character voices", icon: "🗣️", group: "voice",
    sounds: [
      { id: "voice_1", name: "Effort “Hup!”", recipe: r(0.35, 0, 0, (k) => { k.voice([[0, 130], [0.08, 150], [0.22, 110]], [[700, 6, 1], [1150, 7, 0.6], [2500, 8, 0.25]], 0.02, 0.25, 0.5); k.hiss("bandpass", 1500, 1, 0, 0.12, 0.01, 0.12); }) },
      { id: "voice_2", name: "Pain “Ow!”", recipe: r(0.6, 0, 0, (k) => { k.voice([[0, 260], [0.1, 300], [0.45, 170]], [[650, 5, 1], [1000, 6, 0.55], [2600, 8, 0.2]], 0.01, 0.5, 0.5); }) },
      { id: "voice_3", name: "Call “Hey!”", recipe: r(0.45, 0, 0, (k) => { k.hiss("bandpass", 1800, 1, 0, 0.25, 0.01, 0.05); k.voice([[0, 210], [0.12, 280], [0.35, 240]], [[530, 6, 1], [1840, 8, 0.6], [2480, 9, 0.3]], 0.04, 0.38, 0.5); }) },
      { id: "voice_4", name: "Giggle “He-he”", recipe: r(0.85, 0, 0, (k) => { [0, 0.16, 0.32, 0.48].forEach((t, i) => { k.hiss("bandpass", 1600, 1, t, 0.15, 0.005, 0.04); k.voice([[0, 330 - i * 12], [0.1, 300 - i * 12]], [[600, 6, 1], [1700, 8, 0.5], [2700, 9, 0.2]], t + 0.03, 0.11, 0.45); }); }) },
    ],
  },
  {
    id: "amb", name: "Environmental ambience", icon: "🌲", group: "ambience",
    sounds: [
      { id: "amb_1", name: "Night forest (loop)", recipe: r(8, "x", 1.5, (k) => { const b = k.bed("lowpass", 400, 0.7, 0.05); k.lfo(b.g.gain, 0.11, 0.025); for (const [pn, f] of [[-0.6, 4400], [0.2, 4700], [0.7, 4550]]) { const p = k.pan(pn); let t = k.R() * 0.8; while (t < k.L + 1.4) { for (let j = 0; j < 3; j++) k.tone("sine", f, f * 1.01, t + j * 0.045, 0.05, 0.004, 0.018, p); t += 0.75 + k.R() * 0.5; } } for (const t0 of [2.6, 5.9]) { const lp = k.filt("lowpass", 900); k.tone("sine", 390, 360, t0, 0.07, 0.06, 0.35, lp); k.tone("sine", 385, 350, t0 + 0.5, 0.06, 0.06, 0.45, lp); } }) },
      { id: "amb_2", name: "Day birds (loop)", recipe: r(8, "x", 1.5, (k) => { k.bed("lowpass", 800, 0.7, 0.03); for (let i = 0; i < 9; i++) { const p = k.pan(k.R() * 1.6 - 0.8); let t = k.R() * (k.L + 1); const n = 3 + Math.floor(k.R() * 4), f0 = 2500 + k.R() * 2000; for (let j = 0; j < n; j++) { const f = f0 * (0.85 + k.R() * 0.3); k.tone("sine", f, f * (0.7 + k.R() * 0.7), t, 0.08, 0.004, 0.06 + k.R() * 0.06, p); t += 0.09 + k.R() * 0.06; } } }) },
      { id: "amb_3", name: "Cave drips (loop)", recipe: r(8, "x", 1.5, (k) => { k.bed("lowpass", 200, 0.7, 0.06); const e = k.echo(0.23, 0.45, 0.5); for (let i = 0; i < 8; i++) { const t = k.R() * (k.L + 1), f = 700 + k.R() * 600; k.tone("sine", f, f * 2.1, t, 0.25, 0.002, 0.06, k.pan(k.R() * 1.4 - 0.7, e)); } }) },
    ],
  },
  {
    id: "wind", name: "Wind", icon: "🌬️", group: "ambience",
    sounds: [
      { id: "wind_1", name: "Breeze (loop)", recipe: r(8, "x", 2, (k) => { const a = k.bed("bandpass", 500, 0.8, 0.2, k.pan(-0.3)); k.lfo(a.fl.frequency, 0.13, 250); k.lfo(a.g.gain, 0.08, 0.1); const b = k.bed("bandpass", 1200, 1.5, 0.05, k.pan(0.4)); k.lfo(b.fl.frequency, 0.21, 400); k.lfo(b.g.gain, 0.17, 0.03); }) },
      { id: "wind_2", name: "Storm howl (loop)", recipe: r(8, "x", 2, (k) => { const a = k.bed("lowpass", 700, 0.7, 0.3); k.lfo(a.g.gain, 0.25, 0.2); const b = k.bed("bandpass", 900, 18, 0.25, k.pan(-0.4)); k.lfo(b.fl.frequency, 0.17, 300); k.lfo(b.g.gain, 0.3, 0.15); const c = k.bed("bandpass", 1800, 20, 0.12, k.pan(0.5)); k.lfo(c.fl.frequency, 0.23, 500); }) },
    ],
  },
  {
    id: "rain", name: "Rain", icon: "🌧️", group: "ambience",
    sounds: [
      { id: "rain_1", name: "Light rain (loop)", recipe: r(6, "x", 1.5, (k) => { k.bed("highpass", 3000, 0.5, 0.07); k.bed("bandpass", 1200, 0.5, 0.05); for (let i = 0; i < 260; i++) k.hiss("highpass", 3000 + k.R() * 4000, 1, k.R() * (k.L + 1.4), 0.05 + k.R() * 0.1, 0.001, 0.008 + k.R() * 0.012, null, k.pan(k.R() * 1.8 - 0.9)); }) },
      { id: "rain_2", name: "Heavy rain (loop)", recipe: r(6, "x", 1.5, (k) => { k.bed("bandpass", 2500, 0.3, 0.22); k.bed("lowpass", 400, 0.7, 0.12); for (let i = 0; i < 480; i++) k.hiss("highpass", 2000 + k.R() * 5000, 1, k.R() * (k.L + 1.4), 0.08 + k.R() * 0.15, 0.001, 0.01 + k.R() * 0.02, null, k.pan(k.R() * 1.8 - 0.9)); }) },
    ],
  },
  {
    id: "music", name: "Background music", icon: "🎵", group: "music",
    sounds: [
      { id: "mus_1", name: "Mystery (loop)", recipe: r((4 * 4 * 60) / 72, "w", 3, (k) => { const beat = 60 / 72, bar = beat * 4, pad = k.filt("lowpass", 1400), e = k.echo(beat * 0.75, 0.35, 0.3), N = k.note; const ch = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]]; ch.forEach((c, b) => { const t = b * bar; c.forEach((m) => { k.tone("triangle", N(m), N(m), t, 0.045, 0.8, bar * 1.1, pad); k.tone("sine", N(m - 12), N(m - 12), t, 0.04, 0.6, bar, pad); }); k.tone("sine", N(c[0] - 24), N(c[0] - 24), t, 0.14, 0.02, bar * 0.9); [c[0] + 12, c[1] + 12, c[2] + 12, c[1] + 12, c[0] + 24, c[2] + 12, c[1] + 12, c[2]].forEach((m, i) => k.tone("sine", N(m), N(m), t + (i * beat) / 2, 0.05, 0.005, 0.6, e)); }); for (const t of [bar * 1.5, bar * 3.5]) k.tone("sine", N(88), N(88), t, 0.03, 0.002, 2, e); }) },
      { id: "mus_2", name: "Battle (loop)", recipe: r((8 * 4 * 60) / 130, "w", 2, (k) => { const beat = 60 / 130, bar = beat * 4, N = k.note, bl = k.filt("lowpass", 520, 1.5), st = k.filt("lowpass", 1800); const chords: Record<number, number[]> = { 38: [50, 53, 57], 34: [46, 50, 53], 36: [48, 52, 55] }; [38, 38, 34, 36, 38, 38, 34, 36].forEach((root, b) => { const t0 = b * bar; for (const x of [0, 1.5, 2, 3.25]) k.tone("sine", 140, 45, t0 + x * beat, 0.9, 0.002, 0.25); for (const x of [1, 3]) { k.hiss("bandpass", 1800, 0.7, t0 + x * beat, 0.4, 0.002, 0.15); k.tone("triangle", 200, 150, t0 + x * beat, 0.2, 0.002, 0.08); } for (let j = 0; j < 8; j++) k.hiss("highpass", 8000, 0.7, t0 + (j * beat) / 2, j % 2 ? 0.08 : 0.05, 0.001, 0.03); for (let j = 0; j < 8; j++) k.tone("sawtooth", N(root), N(root), t0 + (j * beat) / 2, 0.12, 0.004, 0.2, bl); chords[root].forEach((m) => k.tone("square", N(m), N(m), t0, 0.03, 0.004, 0.35, st)); }); }) },
      { id: "mus_3", name: "Cheerful (loop)", recipe: r((8 * 4 * 60) / 112, "w", 2, (k) => { const beat = 60 / 112, bar = beat * 4, N = k.note; const ch = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]], pent = [72, 74, 76, 79, 81]; for (let b = 0; b < 8; b++) { const t0 = b * bar, c = ch[b % 4]; for (const x of [0, 2]) k.tone("sine", N(c[0] - 24), N(c[0] - 24), t0 + x * beat, 0.14, 0.004, 0.35); c.forEach((m) => k.tone("triangle", N(m), N(m), t0, 0.025, 0.02, bar * 0.8)); for (let j = 0; j < 8; j++) { if (k.R() < 0.3) continue; const pool = k.R() < 0.5 ? c.map((m) => m + 12) : pent, m = pool[Math.floor(k.R() * pool.length)]; k.tone("triangle", N(m), N(m), t0 + (j * beat) / 2, 0.07, 0.003, 0.28); } for (const x of [1, 3]) { k.hiss("bandpass", 1500, 0.8, t0 + x * beat, 0.18, 0.002, 0.09); k.hiss("bandpass", 1500, 0.8, t0 + x * beat + 0.012, 0.12, 0.002, 0.08); } for (let j = 0; j < 8; j++) k.hiss("highpass", 7000, 0.7, t0 + (j * beat) / 2, 0.035, 0.002, 0.04); } }) },
    ],
  },
];

/** Peak level per group so sounds sit at similar loudness. */
export const GROUP_LEVEL: Record<AudioGroup, number> = { sfx: 0.85, voice: 0.85, ambience: 0.45, music: 0.55 };

export const GROUP_LABEL: Record<AudioGroup, string> = { sfx: "Effects", voice: "Voices", ambience: "Ambience", music: "Music" };
export const GROUP_COLOR: Record<AudioGroup, string> = { sfx: "#b9573a", voice: "#b08a2c", ambience: "#2f8466", music: "#4060b8" };

const INDEX = new Map<string, { sound: LibrarySound; category: LibraryCategory }>();
for (const category of SOUND_LIBRARY) for (const sound of category.sounds) INDEX.set(sound.id, { sound, category });

export function librarySound(id: string) {
  return INDEX.get(id) ?? null;
}
