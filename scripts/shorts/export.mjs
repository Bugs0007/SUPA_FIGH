// Exports a Shorts-editor edit (clips/videos/edits/<clip>.<name>.json) to clips/videos/<clip>.edit-<name>.mp4:
// 1080x1920, 60 fps, H.264 + AAC. Frames: a Playwright page (scripts/shorts/export.html) loads the master video and
// draws every output frame with the SAME EditCore module the editor preview uses (scripts/shorts/editCore.cjs), then
// PNGs go to ffmpeg. Audio: the clip's sfx wav cut / tempo-changed per the edit (EditCore.audioPlan) + optional music.
// Usage: node scripts/shorts/export.mjs <clip> <name> [--url http://localhost:5173] [--out clips/videos]
// Prints "PROGRESS <done>/<total>" lines (the dev server shows them in the editor).
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.lastIndexOf('--' + n);
  return i >= 0 ? args[i + 1] : d;
};
const [clip, name] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
if (!clip || !name) {
  console.error('usage: node scripts/shorts/export.mjs <clip> <name> [--url ...] [--out clips/videos]');
  process.exit(1);
}
const base = opt('url', 'http://localhost:5173').replace(/\/$/, '');
const out = path.resolve(opt('out', 'clips/videos'));
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const EditCore = createRequire(import.meta.url)('./editCore.cjs');
const editFile = path.join(out, 'edits', `${clip}.${name}.json`);
const metaFile = path.join(out, `${clip}.master.json`);
const sfxFile = path.join(out, `${clip}.landscape.sfx.wav`);
if (!fs.existsSync(editFile)) throw new Error('no such edit: ' + editFile);
if (!fs.existsSync(metaFile)) throw new Error('no master render of this clip yet (render the landscape video first)');
const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
const edit = EditCore.normalize(JSON.parse(fs.readFileSync(editFile, 'utf8')), meta);
const comp = EditCore.compile(edit, meta);
const FPS = 60;
const total = comp.outFrames;
const secs = total / FPS;
const final = path.join(out, `${clip}.edit-${name}.mp4`);
const tmpV = path.join(out, `${clip}.edit-${name}.video.mp4`);
const tmpA = path.join(out, `${clip}.edit-${name}.audio.m4a`);
const poster = path.join(out, `${clip}.edit-${name}.jpg`);
const run = (cmd, a) => execFileSync(cmd, a, { stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' && cmd !== ffmpeg });

// ---------------------------------------------------------------- audio
const FMT = 'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo';
function buildAudio() {
  const runs = EditCore.audioPlan(comp);
  const sfxGain = edit.sfx?.vol ?? 0;
  const parts = [];
  const labels = [];
  let t = 0;
  const gap = (d, i) => {
    parts.push(`aevalsrc=0:d=${d.toFixed(5)}:s=44100:c=stereo,${FMT}[g${i}]`);
    labels.push(`[g${i}]`);
  };
  runs.forEach((r, i) => {
    if (r.outStart - t > 0.0005) gap(r.outStart - t, i);
    parts.push(`[0:a]atrim=start=${r.a.toFixed(5)}:end=${r.b.toFixed(5)},asetpts=PTS-STARTPTS,${EditCore.atempoChain(r.rate)},apad=whole_dur=${r.outDur.toFixed(5)},atrim=0:${r.outDur.toFixed(5)},${FMT}[s${i}]`);
    labels.push(`[s${i}]`);
    t = r.outStart + r.outDur;
  });
  if (secs - t > 0.0005) gap(secs - t, 'end');
  if (!labels.length) gap(secs, 'all');
  parts.push(`${labels.join('')}concat=n=${labels.length}:v=0:a=1,volume=${sfxGain}dB[sfx]`);
  const inputs = ['-i', sfxFile];
  let mix = '[sfx]alimiter=limit=0.95[a]';
  const track = edit.music?.track ?? 'none';
  if (track !== 'none') {
    const dur = Math.round((secs + 0.5) * 10) / 10;
    const mdir = path.join(out, 'music');
    fs.mkdirSync(mdir, { recursive: true });
    const wav = path.join(mdir, `${track}-${Math.round(dur * 10)}.wav`);
    if (!fs.existsSync(wav)) {
      const tmp = wav.replace(/\.wav$/, '.tmp.wav');
      execFileSync(process.execPath, [path.join('node_modules', 'vite-node', 'vite-node.mjs'), 'scripts/shorts/battleMusic.ts', track, String(dur), tmp], { stdio: 'inherit' });
      fs.renameSync(tmp, wav);
    }
    inputs.push('-i', wav);
    const fade = Math.min(0.6, secs / 4);
    parts.push(`[1:a]atrim=0:${secs.toFixed(5)},afade=t=out:st=${(secs - fade).toFixed(5)}:d=${fade.toFixed(5)},volume=${edit.music?.vol ?? -12}dB[m]`);
    mix = '[sfx][m]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[a]';
  }
  parts.push(mix);
  run(ffmpeg, ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', parts.join(';'), '-map', '[a]', '-t', secs.toFixed(5), '-c:a', 'aac', '-b:a', '192k', tmpA]);
}

// ---------------------------------------------------------------- video
async function buildVideo() {
  const browser = await chromium.launch({
    channel: process.env.PW_EXECUTABLE ? undefined : 'msedge',
    executablePath: process.env.PW_EXECUTABLE || undefined,
    args: ['--autoplay-policy=no-user-gesture-required', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
    await page.goto(`${base}/__videos/export?clip=${encodeURIComponent(clip)}&name=${encodeURIComponent(name)}`);
    await page.waitForFunction(() => window.__EXPORT__, null, { timeout: 30000 });
    const info = await page.evaluate(() => window.__EXPORT__.init());
    if (info.outFrames !== total) throw new Error(`frame count mismatch: node ${total}, page ${info.outFrames}`);
    console.log(`export ${clip} / ${name}: ${total} frames (${secs.toFixed(2)} s), master ${info.w}x${info.h}`);
    const enc = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', '60', tmpV], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((res) => enc.on('close', res));
    const t0 = Date.now();
    let posterBuf = null;
    for (let k = 0; k < total; k++) {
      const url = await page.evaluate((i) => window.__EXPORT__.frame(i), k);
      const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      if (!posterBuf && k >= Math.floor(total * 0.4)) posterBuf = buf;
      if (!enc.stdin.write(buf)) await new Promise((r) => enc.stdin.once('drain', r));
      if (k % 10 === 0 || k === total - 1) console.log(`PROGRESS ${k + 1}/${total}`);
    }
    enc.stdin.end();
    await done;
    const warn = await page.evaluate(() => window.__EXPORT__.warnings());
    console.log(`frames done in ${((Date.now() - t0) / 1000).toFixed(0)} s${warn ? `, ${warn} frame(s) the decoder showed late (should be 0)` : ''}`);
    if (posterBuf) {
      fs.writeFileSync(poster + '.png', posterBuf);
      run(ffmpeg, ['-y', '-loglevel', 'error', '-i', poster + '.png', '-q:v', '3', poster]);
      fs.rmSync(poster + '.png', { force: true });
    }
  } finally {
    await browser.close();
  }
}

try {
  buildAudio();
  await buildVideo();
  run(ffmpeg, ['-y', '-loglevel', 'error', '-i', tmpV, '-i', tmpA, '-c', 'copy', '-shortest', '-movflags', '+faststart', final]);
  console.log(`done ${final}`);
} finally {
  for (const f of [tmpV, tmpA]) fs.rmSync(f, { force: true });
}
