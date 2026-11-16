// Renders the sound effects of one clip to a WAV: the recorder logs sounds instead of playing them in capture mode
// (window.__TRAILER__.audioLog()); this replays that log through the game's own sfxr synth, like
// scripts/trailer/audio.ts does for the trailer (same mixing rules), without music or stingers.
// Usage: npx vite-node scripts/shorts/audio.ts <audio.json> <frames> <out.wav>
import fs from 'node:fs';
import path from 'node:path';
import { renderSfx } from '../../src/audio/sfxr';
import { SOUNDS } from '../../src/audio/sounds';
import { add, makeBuf, SR } from '../trailer/music';

const [file, framesArg, out] = process.argv.slice(2);
if (!file || !framesArg || !out) throw new Error('usage: audio.ts <audio.json> <frames> <out.wav>');
const FPS = 60;
const frames = Number(framesArg);
const secs = frames / FPS;
const log: { vf: number; id: string; o: { volume?: number; pitch?: number; pan?: number; pitchVar?: number }; tp: number }[] = JSON.parse(fs.readFileSync(file, 'utf8'));

const mix = makeBuf(secs + 1);
const cache = new Map<string, Float32Array>();
const sfxBuf = (id: string): Float32Array | null => {
  if (!SOUNDS[id]) return null;
  let b = cache.get(id);
  if (!b) cache.set(id, (b = renderSfx(SOUNDS[id], SR)));
  return b;
};
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
const SKIP = new Set(['roundStart', 'roundEnd', 'uiOk', 'uiBack', 'uiMove']);
const last = new Map<string, number>();
let nSfx = 0;
for (const e of log) {
  if (e.vf < 0 || e.vf >= frames || SKIP.has(e.id)) continue;
  const base = sfxBuf(e.id);
  if (!base) continue;
  const t = e.vf / FPS;
  if (t - (last.get(e.id) ?? -1) < 0.025) continue;
  last.set(e.id, t);
  const rate = Math.max(0.1, (e.o.pitch ?? 1) * (1 + rnd() * (e.o.pitchVar ?? 0.08)) * e.tp);
  const n = Math.floor(base.length / rate);
  const buf = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * rate;
    const k = Math.floor(p);
    buf[i] = base[k] + ((base[k + 1] ?? 0) - base[k]) * (p - k);
  }
  add(mix, t, buf, 0.5 * (e.o.volume ?? 1), e.o.pan ?? 0);
  nSfx++;
}

// soft clip, short fade out, normalize to about -3 dBFS (quiet clips are not boosted past 2x)
const n = Math.floor(secs * SR);
const fade = Math.min(0.4, secs / 4);
let peak = 0;
for (let i = 0; i < n; i++) {
  const g = Math.min(1, (secs - i / SR) / fade);
  mix.l[i] = Math.tanh(mix.l[i] * 1.1) * g;
  mix.r[i] = Math.tanh(mix.r[i] * 1.1) * g;
  peak = Math.max(peak, Math.abs(mix.l[i]), Math.abs(mix.r[i]));
}
const norm = peak > 0 ? Math.min(2, 0.7 / peak) : 1;
const pcm = Buffer.alloc(n * 4);
for (let i = 0; i < n; i++) {
  pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix.l[i] * norm)) * 32767), i * 4);
  pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mix.r[i] * norm)) * 32767), i * 4 + 2);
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
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([head, pcm]));
console.log(`shorts audio: ${secs.toFixed(1)} s, ${nSfx} sfx, peak ${peak.toFixed(2)} -> ${out}`);
