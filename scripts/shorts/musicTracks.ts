// Offline battle music for the clip videos (no WebAudio, pure Node): a small step sequencer that renders chiptune
// tracks to stereo 44.1 kHz WAV with the same voices as the trailer soundtrack (scripts/trailer/music.ts).
// Tracks are data: bpm, a looping chord cycle (root + scale colour), step patterns, a chord-relative lead.
// Any length can be rendered (the bars loop); every render ends with a short fade-out.
// Import-only module (the dev server imports TRACK_LIST from here): the command line is scripts/shorts/battleMusic.ts.
import fs from 'node:fs';
import path from 'node:path';
import { add, hat, hits, makeBuf, mtof, noise, reseed, SR, tone, type Stereo } from '../trailer/music';

/** scale colour of a bar: chord = root + scale[0, 2, 4]; the lead walks the same scale */
const SCALES = {
  m: [0, 2, 3, 5, 7, 8, 10], // natural minor
  M: [0, 2, 4, 5, 7, 9, 11], // major
  p: [0, 1, 3, 5, 7, 8, 10], // phrygian (dark, flat second)
  h: [0, 2, 3, 5, 7, 8, 11], // harmonic minor (leading tone)
  d: [0, 1, 4, 5, 7, 8, 10], // phrygian dominant (major chord, flat second: tension)
} as const;
type Quality = keyof typeof SCALES;
type Wave = 'pulse' | 'tri' | 'saw' | 'sine';
type ArpStyle = 'orig' | 'up' | 'gallop' | 'wide';

interface Def {
  id: string;
  name: string;
  bpm: number;
  /** master level of the track */
  vol: number;
  /** looping chord cycle: MIDI root (bass register) + scale colour, one entry per bar */
  loop: [number, Quality][];
  bass: { pat: string[]; wave: Wave; duty?: number; lp?: number; level: number; jump?: boolean };
  arp?: { pat: string[]; style: ArpStyle; wave: Wave; duty?: number; level: number; oct?: number };
  /** chord stabs on the steps marked x */
  stab?: { pat: string[]; level: number };
  kick?: string[];
  snare?: string[];
  /** x = closed, o = open */
  hat?: string[];
  /** one 16-step string per bar of the cycle: . rest, - hold, 0-9 / a-f = scale degree (7 = one octave up) */
  lead?: string[];
  leadWave?: Wave;
  leadDuty?: number;
  leadLevel?: number;
  /** lead octave offset from the bar root (default 24) */
  leadOct?: number;
  /** the lead plays from this bar of every `leadCycle` bars (song bar n: n % leadCycle >= leadFrom) */
  leadFrom?: number;
  leadCycle?: number;
  /** long saw pad under the chords */
  pad?: number;
  /** a sub-bass layer one octave down */
  sub?: number;
  /** snare roll + noise riser in the last bar of every cycle, crash on the first */
  fill?: boolean;
}

const DEFS: Def[] = [
  // ---- the game's own tracks (src/audio/music.ts), ported to the offline renderer so they can be compared
  {
    id: 'title',
    name: 'Lobby Theme (original)',
    bpm: 92,
    vol: 0.55,
    loop: [[57, 'm'], [53, 'M'], [48, 'M'], [52, 'm']],
    bass: { pat: ['x.......x.......'], wave: 'tri', level: 0.5, jump: true },
    arp: { pat: ['x.x.x.x.x.x.x.x.'], style: 'orig', wave: 'pulse', duty: 0.5, level: 0.09, oct: 12 },
    kick: ['x...............'],
    hat: ['....x.......x...'],
  },
  {
    id: 'match',
    name: 'Match Theme (original)',
    bpm: 140,
    vol: 0.5,
    loop: [[45, 'm'], [41, 'M'], [43, 'M'], [40, 'M']],
    bass: { pat: ['x.xxx.x.x.xxx.x.'], wave: 'tri', level: 0.5, jump: true },
    arp: { pat: ['x...x...x...x...'], style: 'orig', wave: 'pulse', duty: 0.5, level: 0.09, oct: 12 },
    kick: ['x.....x.x.......', 'x.....x.x.....x.'],
    snare: ['....x.......x...', '....x.......x.xx'],
    hat: ['x.x.x.x.x.x.x.x.'],
    lead: ['4.4.3...2.3.4...', '4.5.6...5.4.3...', '2.3.4...4.3.2...', '0...2...4...6...'],
    leadWave: 'pulse',
    leadDuty: 0.5,
    leadLevel: 0.12,
    leadOct: 24,
    leadFrom: 4,
    leadCycle: 8,
  },
  // ---- new battle tracks
  {
    // the lobby theme's idea (bouncing bass, 16th arpeggio, A minor) reharmonized: harmonic minor, a flat-II chord, phrygian-dominant V
    id: 'title-battle',
    name: 'Lobby Theme - Battle Mix',
    bpm: 160,
    vol: 0.8,
    loop: [[45, 'h'], [45, 'h'], [46, 'M'], [46, 'M'], [41, 'M'], [43, 'M'], [40, 'd'], [40, 'd']],
    bass: { pat: ['x.x.x.x.x.x.x.x.'], wave: 'pulse', duty: 0.3, lp: 0.45, level: 0.3, jump: true },
    arp: { pat: ['xxxxxxxxxxxxxxxx'], style: 'up', wave: 'pulse', duty: 0.125, level: 0.065, oct: 12 },
    kick: ['x...x...x...x...', 'x...x...x..xx.x.'],
    snare: ['....x.......x...'],
    hat: ['x.o.x.o.x.o.x.o.'],
    lead: ['7.4.7.9.7.4.2.4.', '7.4.7.9.b.9.7.4.', '9.7.9.b.9.7.4.7.', '9.7.9.b.d.b.9.7.', '7.9.b.9.7.4.7.9.', '9.b.d.b.9.7.9.b.', 'b.9.7.9.b.d.b.-.', 'd.b.9.7.4.7.9.b.'],
    leadWave: 'pulse',
    leadDuty: 0.25,
    leadLevel: 0.14,
    leadOct: 12,
    leadFrom: 2,
    leadCycle: 16,
    sub: 0.16,
    fill: true,
  },
  {
    id: 'clash',
    name: 'Clash',
    bpm: 150,
    vol: 0.8,
    loop: [[38, 'p'], [38, 'p'], [34, 'M'], [45, 'd']],
    bass: { pat: ['x.xxx.xxx.xxx.xx', 'x.xxx.xxx.xxx.x.'], wave: 'pulse', duty: 0.5, lp: 0.3, level: 0.3 },
    arp: { pat: ['xxxxxxxxxxxxxxxx'], style: 'gallop', wave: 'saw', level: 0.04, oct: 24 },
    stab: { pat: ['x..x..x...x.x...'], level: 0.07 },
    kick: ['x..x..x.x..x..x.', 'x..x..x.x..x.xx.'],
    snare: ['....x.......x...'],
    hat: ['x.x.x.x.x.x.x.xo'],
    lead: ['9.7.4...5.4.2...', '9.7.b.9.7.5.4...', 'b.9.7...9.b.d.b.', 'd.b.9.7.5.4.5.7.'],
    leadWave: 'pulse',
    leadDuty: 0.25,
    leadLevel: 0.14,
    leadOct: 24,
    leadFrom: 2,
    leadCycle: 8,
    sub: 0.14,
    fill: true,
  },
  {
    // half-time, heavy and slow: long saw pads, held lead notes, one snare per bar
    id: 'last-stand',
    name: 'Last Stand',
    bpm: 138,
    vol: 0.8,
    loop: [[40, 'h'], [36, 'M'], [43, 'M'], [47, 'd'], [40, 'h'], [36, 'M'], [45, 'h'], [47, 'd']],
    bass: { pat: ['x.......x.x.....'], wave: 'saw', lp: 0.18, level: 0.3 },
    arp: { pat: ['x.x.x.x.x.x.x.x.'], style: 'up', wave: 'pulse', duty: 0.125, level: 0.06, oct: 12 },
    kick: ['x.......x.x.....', 'x.......x.x...x.'],
    snare: ['........x.......'],
    hat: ['x.x.x.x.x.x.x.x.'],
    lead: ['b---9---7-9-b---', 'd---b---9---7---', 'b-b-d---b---9---', 'f---d---b-9-7---', 'b---9---7-9-b---', 'd---b---9---7---', 'b-9-7---9-b-d---', 'f-d-b-9-b-------'],
    leadWave: 'pulse',
    leadDuty: 0.5,
    leadLevel: 0.15,
    leadOct: 12,
    leadFrom: 2,
    leadCycle: 16,
    pad: 0.07,
    sub: 0.18,
    fill: true,
  },
  {
    id: 'rival',
    name: 'Rival',
    bpm: 172,
    vol: 0.8,
    loop: [[47, 'h'], [43, 'M'], [45, 'M'], [42, 'd']],
    bass: { pat: ['x.x.xx.xx.x.xx.x'], wave: 'tri', level: 0.5, jump: true },
    arp: { pat: ['xxxxxxxxxxxxxxxx'], style: 'wide', wave: 'pulse', duty: 0.25, level: 0.06, oct: 12 },
    stab: { pat: ['....x.......x...'], level: 0.05 },
    kick: ['x..x..x...x.x...', 'x..x..x...x.x.xx'],
    snare: ['....x.......x..x'],
    hat: ['xxxxxxxxxxxxxxxx'],
    // call and response: the lead speaks in the first half of the bar and answers in the second
    lead: ['9.b.d...9.7.....', '....7.9.b.9.7...', 'b.d.f...d.b.....', '....9.b.d.f.d.b.'],
    leadWave: 'saw',
    leadLevel: 0.1,
    leadOct: 24,
    leadFrom: 1,
    leadCycle: 8,
    sub: 0.12,
    fill: true,
  },
  {
    id: 'overdrive',
    name: 'Overdrive',
    bpm: 175,
    vol: 0.8,
    loop: [[40, 'p'], [40, 'p'], [41, 'M'], [40, 'd']],
    bass: { pat: ['xxxxxxxxxxxxxxxx'], wave: 'saw', lp: 0.25, level: 0.26, jump: true },
    arp: { pat: ['x.x.x.x.x.x.x.x.'], style: 'gallop', wave: 'pulse', duty: 0.125, level: 0.07, oct: 24 },
    stab: { pat: ['x.x...x.x.x...x.'], level: 0.06 },
    kick: ['x.x.x.x.x.x.x.xx', 'x.x.x.x.x.x.xxxx'],
    snare: ['....x.......x...', '....x.......xxxx'],
    hat: ['xxxxxxxxxxxxxxxo'],
    lead: ['b.9.7.9.b.d.f.d.', 'b.9.7.9.5.7.9.b.', 'd.b.9.b.d.f.h.f.', 'f.d.b.d.f.d.b.9.'],
    leadWave: 'saw',
    leadLevel: 0.11,
    leadOct: 12,
    leadFrom: 0,
    leadCycle: 4,
    pad: 0.05,
    sub: 0.16,
    fill: true,
  },
];

export interface TrackInfo {
  id: string;
  name: string;
  bpm: number;
}
/** every selectable option for the video page; `none` = sound effects only */
export const TRACK_LIST: TrackInfo[] = [{ id: 'none', name: 'No music (sound effects only)', bpm: 0 }, ...DEFS.map(({ id, name, bpm }) => ({ id, name, bpm }))];
export const isTrackId = (id: string): boolean => TRACK_LIST.some((t) => t.id === id);

const degree = (c: string): number => (c >= '0' && c <= '9' ? c.charCodeAt(0) - 48 : c >= 'a' && c <= 'h' ? c.charCodeAt(0) - 87 : -1);
const noteOf = (root: number, q: Quality, d: number): number => {
  const sc = SCALES[q];
  return root + sc[d % 7] + 12 * Math.floor(d / 7);
};

/** Renders a track to `seconds` of stereo audio (the bars loop; the end fades out). */
export function renderTrack(id: string, seconds: number): Stereo {
  const t = DEFS.find((d) => d.id === id);
  if (!t) throw new Error(`unknown track "${id}"`);
  reseed(12345);
  const beat = 60 / t.bpm;
  const S16 = beat / 4;
  const BAR = beat * 4;
  const buf = makeBuf(seconds + 2);
  const K = hits.kick();
  const S = hits.snare();
  const H = hat();
  const HO = hat(true);
  const CR = hits.crash();
  const L = t.loop.length;
  const bars = Math.ceil(seconds / BAR) + 1;
  const at = (n: number, s: number) => n * BAR + s * S16;
  const pick = (pats: string[] | undefined, n: number, s: number) => !!pats && pats[n % pats.length][s] === 'x';
  let rs = 99;
  const rnd = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;

  for (let n = 0; n < bars; n++) {
    const bi = n % L;
    const pass = Math.floor(n / L);
    const [root, q] = t.loop[bi];
    const sc = SCALES[q];
    const chord = [0, sc[2], sc[4]];
    const last = bi === L - 1;
    const intro = n === 0 && !!t.fill; // first bar: drums, bass and arp only
    const leadOn = !!t.lead && (n % (t.leadCycle ?? L)) >= (t.leadFrom ?? 0) && !intro;

    if (t.fill && bi === 0) add(buf, at(n, 0), CR, pass === 0 ? 0.3 : 0.4);

    if (t.pad && !intro) {
      for (const iv of chord) add(buf, at(n, 0), tone(mtof(root + 12 + iv), BAR * 0.97, { wave: 'saw', a: 0.25, d: 0.2, s: 0.6, r: 0.3, lp: 0.1 }), t.pad, iv === 0 ? -0.35 : 0.35);
    }

    for (let s = 0; s < 16; s++) {
      const tm = at(n, s);
      // ---- bass (+ sub)
      if (pick(t.bass.pat, n, s)) {
        const m = root - 12 + (t.bass.jump && s % 4 === 2 ? 12 : 0);
        const accent = s % 4 === 0 ? 1 : 0.8;
        add(buf, tm, tone(mtof(m), S16 * 1.6, { wave: t.bass.wave, duty: t.bass.duty, a: 0.002, d: 0.04, s: 0.65, r: 0.03, lp: t.bass.lp }), t.bass.level * accent, 0);
        if (t.sub) add(buf, tm, tone(mtof(root - 24), S16 * 1.7, { wave: 'sine', a: 0.003, d: 0.05, s: 0.8, r: 0.04 }), t.sub * accent, 0);
      }
      // ---- arpeggio
      if (t.arp && pick(t.arp.pat, n, s)) {
        const a = t.arp;
        const hi = s % 8 >= 4 ? 12 : 0;
        let m: number;
        if (a.style === 'orig') m = root + (a.oct ?? 12) + chord[Math.floor(s / 2) % 3];
        else if (a.style === 'up') m = root + (a.oct ?? 12) + chord[[0, 1, 2, 1][s % 4]] + hi;
        else if (a.style === 'gallop') m = root + (a.oct ?? 12) + chord[[0, 0, 2, 1][s % 4]] + hi;
        else m = root + (a.oct ?? 12) + chord[[0, 2, 1, 2][s % 4]] + (s % 2 ? 12 : 0) + (s % 8 >= 4 ? 7 : 0);
        add(buf, tm, tone(mtof(m), S16 * 0.85, { wave: a.wave, duty: a.duty, a: 0.001, d: 0.03, s: 0.5, r: 0.02 }), a.level * (intro ? 0.7 : 1), s % 2 ? 0.45 : -0.45);
      }
      // ---- stabs
      if (t.stab && !intro && pick(t.stab.pat, n, s)) {
        for (const iv of chord) add(buf, tm, tone(mtof(root + 12 + iv), S16 * 1.3, { wave: 'pulse', duty: 0.25, a: 0.002, d: 0.05, s: 0.3, r: 0.04 }), t.stab.level, 0);
      }
      // ---- drums
      if (pick(t.kick, n, s)) add(buf, tm, K, 0.5);
      const rollBar = !!t.fill && last && s >= 8;
      if (rollBar) add(buf, tm, S, 0.16 + (s - 8) * 0.045);
      else if (pick(t.snare, n, s)) add(buf, tm, S, 0.45);
      const h = t.hat?.[n % t.hat.length][s];
      if (h === 'x') add(buf, tm, H, 0.1);
      else if (h === 'o') add(buf, tm, HO, 0.1);
      // ---- lead
      if (leadOn) {
        const c = t.lead![bi % t.lead!.length][s];
        const d = degree(c);
        if (d >= 0) {
          let len = 1;
          while (s + len < 16 && t.lead![bi % t.lead!.length][s + len] === '-') len++;
          const dur = len === 1 ? S16 * 1.8 : S16 * len * 0.95;
          const note = tone(mtof(noteOf(root + (t.leadOct ?? 24), q, d)), dur, { wave: t.leadWave ?? 'pulse', duty: t.leadDuty, a: 0.004, d: 0.05, s: 0.75, r: 0.05, vib: len > 2 ? 5.5 : 0 });
          const lv = t.leadLevel ?? 0.12;
          add(buf, tm, note, lv, 0.1);
          add(buf, tm + S16 * 3, note, lv * 0.25, -0.35); // dotted-eighth echo
        }
      }
    }

    // ---- riser through the last bar of every cycle
    if (t.fill && last) {
      const len = Math.ceil(BAR * SR);
      const out = new Float32Array(len);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const x = i / len;
        lp += (0.02 + 0.8 * x * x) * (rnd() - lp);
        out[i] = lp * (0.05 + 0.5 * x * x);
      }
      add(buf, at(n, 0), out, 0.32, 0);
    }
  }
  // a light noise swell keeps the first bar from sounding bare
  if (t.fill) add(buf, 0, noise(0.6, { a: 0.3, decay: 0.3, hp: 0.9, level: 0.2 }), 0.06, 0);

  // master: gain, soft clip, trim to length, fade out, normalize to about -2 dBFS
  const n = Math.floor(seconds * SR);
  const fade = Math.min(1.6, seconds / 4);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const g = Math.min(1, (seconds - i / SR) / fade) * Math.min(1, i / (0.01 * SR));
    buf.l[i] = Math.tanh(buf.l[i] * t.vol * 1.2) * g;
    buf.r[i] = Math.tanh(buf.r[i] * t.vol * 1.2) * g;
    peak = Math.max(peak, Math.abs(buf.l[i]), Math.abs(buf.r[i]));
  }
  const norm = peak > 0 ? 0.8 / peak : 1;
  return { l: buf.l.subarray(0, n).map((v) => v * norm), r: buf.r.subarray(0, n).map((v) => v * norm) };
}

export function writeWav(file: string, buf: Stereo): void {
  const n = buf.l.length;
  const pcm = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, buf.l[i])) * 32767), i * 4);
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, buf.r[i])) * 32767), i * 4 + 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(SR, 24);
  head.writeUInt32LE(SR * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(pcm.length, 40);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([head, pcm]));
}
