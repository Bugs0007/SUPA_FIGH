// Renders recorded clips (clips/*.json, see src/dev/clipRecorder.ts) as videos: vertical YouTube Shorts and landscape.
// Usage: npm run videos -- [clip names... | --all] [--formats short,landscape] [--out clips/videos]
//                          [--url http://localhost:5173] [--from <tick>] [--to <tick>] [--scale 1.5] [--tail 90] [--force]
//        npm run shorts -- ...   (same, --formats short)
// Needs the dev server (npm run dev). Replays each clip frame by frame in trailer mode.
//   landscape: the WHOLE screen as it is: ?cam=full (fixed camera, whole map fitted and centred, no zoom / follow / kill
//              cinematic / shake, src/trailer/rig.ts). One capture pass writes two files: <clip>.master.mp4 (the full
//              canvas, e.g. 2880x1620, crf 12, GOP 30) and <clip>.landscape.mp4 (1920x1080). <clip>.master.json holds the
//              render facts the Shorts editor needs (frame -> sim tick, map placement, health-bar flag).
//   short:     optional "Auto Short": ?portrait=1 (the camera follows the closest pair of fighters), crops the centre 9:16
//              strip, scales it to 1080x1920 (nearest-neighbour).
// --hpbars 0|1: floating health bars (default: on for landscape/master, off for short).
// --vsintro 0|1: the versus banner + name tags at the start of the round (default: on).
// --panels 0|1: the player panels (name, A/K/S cooldown chips, HP, weapon) for every fighter (default: off;
//   recordings show only the floating health bars).
// Both: the clip sound effects (scripts/shorts/audio.ts) muxed in, 60 fps H.264 + AAC, a poster JPEG, and
// <out>/index.json (one entry per clip) for the preview page (dev server: /__videos/).
// Output names: <out>/<clip>.short.mp4, <clip>.landscape.mp4, <clip>.<format>.jpg. Existing mp4s are skipped unless --force.
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const valued = ['out', 'url', 'from', 'to', 'scale', 'tail', 'formats', 'hpbars', 'vsintro', 'panels'];
const opt = (name, def) => {
  const i = args.lastIndexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const names = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) {
    if (valued.includes(args[i].slice(2))) i++;
  } else names.push(args[i]);
}
const outDir = path.resolve(opt('out', 'clips/videos'));
const clipsDir = path.resolve('clips');
const base = opt('url', 'http://localhost:5173').replace(/\/$/, '');
const fromTick = Number(opt('from', 0));
const toTick = Number(opt('to', Infinity));
const scale = Number(opt('scale', 1.5)); // viewport = 1920x1080 * scale; 1.5 -> 2880x1620 (2 needs a GPU that takes a 3840x2160 canvas)
const tail = Number(opt('tail', 90)); // frames kept after the replay ends (round-end aftermath)
const force = args.includes('--force');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const ffprobe = process.env.FFPROBE || 'ffprobe';

const FORMATS = {
  short: { portrait: true, w: 1080, h: 1920 },
  landscape: { portrait: false, w: 1920, h: 1080 },
};
const hpbarsOpt = opt('hpbars', null);
const vsIntro = opt('vsintro', '1') !== '0';
const panelsOpt = opt('panels', null);
const formats = opt('formats', 'landscape')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
for (const f of formats) {
  if (!FORMATS[f]) {
    console.error(`unknown format "${f}" (short, landscape)`);
    process.exit(1);
  }
}

// ---- which clips
let clips = names.map((n) => n.replace(/^.*[\\/]/, '').replace(/\.json$/, ''));
if (args.includes('--all')) {
  clips = fs.existsSync(clipsDir) ? fs.readdirSync(clipsDir).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')) : [];
}
if (!clips.length) {
  console.error('usage: npm run videos -- [clip names... | --all] [--formats landscape,short] [--hpbars 0|1] [--vsintro 0|1] [--panels 0|1] [--out clips/videos] [--url http://localhost:5173] [--from <tick>] [--to <tick>] [--scale 1.5] [--tail 90] [--force]');
  process.exit(1);
}

// ---- dev server reachable?
const reachable = await fetch(base, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok).catch(() => false);
if (!reachable) {
  console.error(`The dev server is not reachable at ${base}. Start it with "npm run dev" (or pass --url).`);
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: process.env.PW_EXECUTABLE ? undefined : 'msedge',
  executablePath: process.env.PW_EXECUTABLE || undefined,
  args: ['--autoplay-policy=no-user-gesture-required', '--disable-gpu-vsync', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

let failed = 0;
for (const clip of clips) {
  const meta = readClip(clip);
  for (const format of formats) {
    const final = path.join(outDir, `${clip}.${format}.mp4`);
    if (fs.existsSync(final) && !force) {
      console.log(`skip ${clip} ${format}: ${path.basename(final)} exists (--force renders again)`);
      continue;
    }
    try {
      await renderClip(clip, format, meta);
    } catch (e) {
      failed++;
      console.error(`FAILED ${clip} ${format}: ${e.message}`);
    }
  }
}
await browser.close();
try {
  writeIndex();
} catch (e) {
  console.error('index.json not written: ' + e.message);
}
process.exit(failed ? 1 : 0);

function readClip(clip) {
  try {
    return JSON.parse(fs.readFileSync(path.join(clipsDir, `${clip}.json`), 'utf8'));
  } catch {
    return null;
  }
}

async function renderClip(clip, format, meta) {
  const fmt = FORMATS[format];
  const OW = fmt.w;
  const OH = fmt.h;
  const page = await browser.newPage({ viewport: { width: 1920 * scale, height: 1080 * scale }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
  try {
    const hp = hpbarsOpt != null ? hpbarsOpt === '1' : !fmt.portrait;
    const pn = panelsOpt === '1';
    await page.goto(`${base}/?scene=match&trailer=1&clip=${encodeURIComponent(clip)}&timer=1&hpbars=${hp ? 1 : 0}&vsintro=${vsIntro ? 1 : 0}&panels=${pn ? 1 : 0}${fmt.portrait ? '&portrait=1' : '&cam=full'}`);
    await page.waitForFunction(() => window.__TRAILER__ && window.__TRAILER__.ready(), null, { timeout: 60000 }).catch(() => {
      throw new Error(`clip "${clip}" did not load (is clips/${clip}.json there?)`);
    });
    const info = await page.evaluate(() => window.__TRAILER__.info());
    const [cw, ch] = await page.evaluate(() => window.__TRAILER__.canvasSize());
    // source rectangle: the centre 9:16 strip (short) or the centre 16:9 area (landscape)
    const aspect = OW / OH;
    const sw = fmt.portrait ? Math.min(cw, Math.round(ch * aspect)) : cw;
    const sh = fmt.portrait ? Math.min(ch, Math.round(cw / aspect)) : ch;
    const sx = Math.floor((cw - sw) / 2);
    const sy = Math.floor((ch - sh) / 2);
    console.log(`${clip} [${format}]: ${info.frames} frames, canvas ${cw}x${ch}, source ${sw}x${sh} -> ${OW}x${OH}${fmt.portrait ? '' : ` + master ${cw}x${ch}`}, health bars ${hp ? 'on' : 'off'}, VS intro ${vsIntro ? 'on' : 'off'}`);
    const mapInfo = await page.evaluate(() => {
      const m = window.__GAME__.match().world.map;
      return { pxW: m.pxW, pxH: m.pxH };
    });
    await page.evaluate(() => window.__TRAILER__.begin());

    // crop + scale in the page: only OWxOH PNGs leave the browser. Pixel-art strip: nearest; landscape downscale: smooth.
    const grab = ([sx_, sy_, sw_, sh_, w, h, smooth]) => {
      const src = window.__GAME__.game.canvas;
      let c = window.__SHORTS_CANVAS__;
      if (!c) c = window.__SHORTS_CANVAS__ = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = smooth;
      if (smooth) g.imageSmoothingQuality = 'high';
      g.drawImage(src, sx_, sy_, sw_, sh_, 0, 0, w, h);
      return c.toDataURL('image/png');
    };
    const gargs = [sx, sy, sw, sh, OW, OH, !fmt.portrait && sw > OW];
    // landscape: the full canvas goes to ffmpeg (master + 1920x1080 from one pass)
    const grabFull = () => window.__GAME__.game.canvas.toDataURL('image/png');
    const state = () => page.evaluate(() => window.__CLIP__.status().replay);

    const tmp = path.join(outDir, `${clip}.${format}.video.mp4`);
    const wav = path.join(outDir, `${clip}.${format}.sfx.wav`);
    const logFile = path.join(outDir, `${clip}.${format}.audio.json`);
    const png = path.join(outDir, `${clip}.${format}.poster.png`);
    const final = path.join(outDir, `${clip}.${format}.mp4`);
    const poster = path.join(outDir, `${clip}.${format}.jpg`);
    // poster: a frame just after the first kill, else the middle of the clip (clamped to the rendered range)
    const firstKill = (meta?.highlights ?? []).find((h) => h.type === 'kill');
    const lastTick = Math.min(toTick, meta?.ticks ?? info.frames);
    const posterTick = Math.max(fromTick, Math.min(lastTick, firstKill ? firstKill.tick + 8 : Math.round(lastTick / 2)));
    let posterBuf = null;

    const masterTmp = path.join(outDir, `${clip}.master.video.mp4`);
    const x264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2', '-pix_fmt', 'yuv420p', '-r', '60'];
    const encArgs = fmt.portrait
      ? ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'png', '-i', '-', ...x264, '-crf', '14', tmp]
      : ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'png', '-i', '-', '-filter_complex', `[0:v]split=2[m][l];[l]scale=${OW}:${OH}:flags=lanczos[l2]`, '-map', '[m]', ...x264, '-crf', '12', '-g', '30', masterTmp, '-map', '[l2]', ...x264, '-crf', '14', tmp];
    const enc = spawn(ffmpeg, encArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
    const encDone = new Promise((res) => enc.on('close', res));

    const t0 = Date.now();
    let vf = 0; // video frames stepped (the rig frame counter)
    let startVf = -1; // first captured frame
    let captured = 0;
    const frameTicks = [];
    let doneAt = -1;
    const maxFrames = info.frames + tail + 600;
    while (vf < maxFrames) {
      await page.evaluate(() => window.__TRAILER__.step());
      vf++;
      const r = await state();
      if (r.tick < fromTick) continue; // fast-forward: stepped, not captured
      if (startVf < 0) startVf = vf - 1;
      const url = await page.evaluate(fmt.portrait ? grab : grabFull, fmt.portrait ? gargs : undefined);
      frameTicks.push(r.tick);
      const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      enc.stdin.write(buf);
      if (!posterBuf && r.tick >= posterTick) posterBuf = buf;
      captured++;
      if (r.tick >= toTick) break;
      if (r.done && doneAt < 0) doneAt = captured;
      if (doneAt >= 0 && captured - doneAt >= tail) break;
      if (captured % 120 === 0) console.log(`  ${format}: tick ${r.tick}/${r.ticks}, ${captured} frames, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    enc.stdin.end();
    await encDone;
    if (!captured) throw new Error(`--from ${fromTick} is past the end of the clip`);

    // ---- sound effects of the captured frames (vf shifted to the first captured frame)
    const log = (await page.evaluate(() => window.__TRAILER__.audioLog()))
      .filter((e) => e.vf >= startVf && e.vf < startVf + captured)
      .map((e) => ({ ...e, vf: e.vf - startVf }));
    fs.writeFileSync(logFile, JSON.stringify(log));
    const sh_ = (cmd, a) => execFileSync(cmd, a, { stdio: 'inherit', shell: process.platform === 'win32' });
    sh_('npx', ['vite-node', 'scripts/shorts/audio.ts', logFile, String(captured), wav]);
    sh_(ffmpeg, ['-y', '-loglevel', 'error', '-i', tmp, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', final]);
    if (!fmt.portrait) {
      const masterFinal = path.join(outDir, `${clip}.master.mp4`);
      sh_(ffmpeg, ['-y', '-loglevel', 'error', '-i', masterTmp, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', masterFinal]);
      // render facts for the Shorts editor: frame -> world tick (clip start tick added), where the map sits in the frame
      const z = Math.min(640 / mapInfo.pxW, 360 / mapInfo.pxH);
      const startTick = meta?.startTick ?? 0;
      fs.writeFileSync(path.join(outDir, `${clip}.master.json`), JSON.stringify({ clip, w: cw, h: ch, fps: 60, frames: captured, hpbars: hp, vsintro: vsIntro, panels: pn, scale, map: { pxW: mapInfo.pxW, pxH: mapInfo.pxH, z, ox: (640 - mapInfo.pxW * z) / 2, oy: (360 - mapInfo.pxH * z) / 2 }, frameTicks: frameTicks.map((t) => t + startTick), createdAt: new Date().toISOString() }));
    }
    if (posterBuf) {
      fs.writeFileSync(png, posterBuf);
      sh_(ffmpeg, ['-y', '-loglevel', 'error', '-i', png, '-q:v', '3', poster]);
    }
    // the sfx wav stays next to the video: the dev server mixes battle music under it (<clip>.<format>.<track>.mp4)
for (const f of [tmp, masterTmp, logFile, png]) fs.rmSync(f, { force: true });
    console.log(`done ${final}: ${captured} frames (${(captured / 60).toFixed(1)} s), ${log.length} sounds, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  } finally {
    await page.close();
  }
}

// ---- <out>/index.json: one entry per clip that has at least one rendered video (newest clip first)
function writeIndex() {
  const byClip = new Map();
  for (const f of fs.readdirSync(outDir)) {
    const m = /^(.+)\.(short|landscape|master)\.mp4$/.exec(f);
    if (!m) continue;
    const [, clip, format] = m;
    // variants with music mixed in: <clip>.<format>.<track>.mp4 (made by the dev server, /__videos/)
    const prefix = `${clip}.${format}.`;
    const variants = fs
      .readdirSync(outDir)
      .filter((v) => v.startsWith(prefix) && v.endsWith('.mp4') && /^[a-z0-9-]+$/.test(v.slice(prefix.length, -4)) && v.slice(prefix.length, -4) !== 'video')
      .map((v) => ({ track: v.slice(prefix.length, -4), file: v, bytes: fs.statSync(path.join(outDir, v)).size }));
    const file = path.join(outDir, f);
    let hpbars = null;
    let vsintro = null;
    let panels = null;
    if (format === 'master') {
      try {
        const facts = JSON.parse(fs.readFileSync(path.join(outDir, `${clip}.master.json`), 'utf8'));
        hpbars = facts.hpbars;
        vsintro = facts.vsintro !== false;
        panels = facts.panels === true;
      } catch {
        /* no facts file */
      }
    }
    let seconds = 0;
    try {
      seconds = Math.round(Number(execFileSync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim()) * 10) / 10;
    } catch {
      /* ffprobe missing: leave 0 */
    }
    const posterFile = `${clip}.${format}.jpg`;
    if (!byClip.has(clip)) byClip.set(clip, []);
    byClip.get(clip).push({ format, file: f, poster: fs.existsSync(path.join(outDir, posterFile)) ? posterFile : null, seconds, hpbars, vsintro, panels, bytes:
 fs.statSync(file).size, sfx: fs.existsSync(path.join(outDir, `${clip}.${format}.sfx.wav`)), variants });
  }
  const entries = [...byClip.entries()].map(([clip, videos]) => {
    const c = readClip(clip);
    const counts = {};
    for (const h of c?.highlights ?? []) counts[h.type] = (counts[h.type] ?? 0) + 1;
    const winners = c?.result?.winners ?? [];
    return {
      clip,
      map: c?.setup?.roundMapId ?? c?.setup?.mapId ?? null,
      heroes: (c?.roster ?? []).map((r) => r.hero),
      round: c?.round ?? null,
      ticks: c?.ticks ?? null,
      winner: winners.length ? winners.map((i) => c.roster?.[i]?.name ?? `#${i}`).join(', ') + (winners.length === 1 && c.roster?.[winners[0]]?.hero ? ` (${c.roster[winners[0]].hero})` : '') : null,
      createdAt: c?.createdAt ?? null,
      highlights: counts,
      videos: videos.sort((a, b) => a.format.localeCompare(b.format)),
    };
  });
  entries.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
  const file = path.join(outDir, 'index.json');
  fs.writeFileSync(file + '.tmp', JSON.stringify(entries, null, 2));
  fs.renameSync(file + '.tmp', file);
  console.log(`index.json: ${entries.length} clip(s)`);
}
