// Dev server only (apply: 'serve'): the clip recorder (src/dev/clipRecorder.ts) saves clips into the gitignored
// clips/ folder with POST /__clips and replays them with GET /__clips/<name>.json. Each saved clip is then rendered in
// the background (one render at a time, scripts/shorts/render.mjs, both formats) unless CLIP_AUTORENDER=0.
// The preview page for the rendered videos is /__videos/ (scripts/shorts/preview.html). Never part of a build.
// POST /__videos/delete {clip, format?} deletes one format's files, or (no format) all videos + the clip JSON.
// POST /__videos/render {clip, formats?, hpbars?, vsintro?, panels?} re-renders landscape(+master) and/or the auto Short (health bars
// on/off, the versus intro on/off).
// Shorts editor: /__videos/edit?clip=<clip> (page), editCore.cjs (shared compose code), GET /__videos/edits.json?clip=,
// GET /__videos/edits/<clip>.<name>.json, POST /__videos/edits {clip,name,edit}, POST /__videos/edits/delete {clip,name},
// POST /__videos/export {clip,name} (-> clips/videos/<clip>.edit-<name>.mp4, progress in status.json), GET /__videos/musicfull/<id>.wav?s=<sec>.
// Battle music (scripts/shorts/battleMusic.ts): GET /__videos/music.json lists the tracks, GET /__videos/music/<id>.wav is a
// 20 s preview, POST /__videos/music {video, track} mixes a track under the kept sfx wav into <clip>.<format>.<track>.mp4.
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join } from 'node:path';
import type { Plugin } from 'vite';
import { isTrackId, TRACK_LIST } from './musicTracks';

interface RenderJob {
  clip: string;
  startedAt?: string;
  /** 'render' = clip replay (landscape + master, or the optional auto Short); 'export' = Shorts editor export */
  kind: 'render' | 'export';
  formats?: string[];
  hpbars?: boolean;
  vsintro?: boolean;
  panels?: boolean;
  force?: boolean;
  /** export: edit name */
  edit?: string;
  progress?: { done: number; total: number };
}
interface Finished {
  clip: string;
  ok: boolean;
  at: string;
  edit?: string;
}

const MIME: Record<string, string> = { '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.json': 'application/json', '.wav': 'audio/wav', '.png': 'image/png' };
/** music sits under the sound effects at this level (dB) */
const MUSIC_DB = -12;
const PREVIEW_SECONDS = 20;
const ffmpegBin = process.env.FFMPEG || 'ffmpeg';
const ffprobeBin = process.env.FFPROBE || 'ffprobe';

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c: Buffer) => (raw += c));
    req.on('end', () => resolve(raw));
  });
}

/** runs a command to the end; resolves with stdout, rejects with the tail of stderr */
function run(cmd: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (c: Buffer) => (out += c));
    child.stderr.on('data', (c: Buffer) => (err += c));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exit ${code}: ${err.trim().split(/\r?\n/).slice(-4).join(' | ')}`))));
  });
}

export function clipsDevServer(): Plugin {
  const cwd = process.cwd();
  const dir = join(cwd, 'clips');
  const videos = join(dir, 'videos');
  const autoRender = process.env.CLIP_AUTORENDER !== '0';
  const queue: RenderJob[] = [];
  const recent: Finished[] = [];
  let current: RenderJob | null = null;
  let baseUrl = 'http://localhost:5173';
  /** music jobs run one at a time (preview renders and mixes share the chain) */
  let musicChain: Promise<unknown> = Promise.resolve();
  const mixing: { video: string; track: string }[] = [];
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = musicChain.then(() => fn());
    musicChain = p.catch(() => undefined);
    return p;
  };

  const log = (s: string) => console.log(`[clips] ${s}`);

  function pump(): void {
    if (current || !queue.length) return;
    current = queue.shift()!;
    current.startedAt = new Date().toISOString();
    const job = current;
    const args =
      job.kind === 'export'
        ? ['scripts/shorts/export.mjs', job.clip, job.edit!, '--url', baseUrl]
        : ['scripts/shorts/render.mjs', job.clip, '--formats', (job.formats ?? ['landscape']).join(','), '--url', baseUrl, ...(job.hpbars == null ? [] : ['--hpbars', job.hpbars ? '1' : '0']), ...(job.vsintro == null ? [] : ['--vsintro', job.vsintro ? '1' : '0']), ...(job.panels == null ? [] : ['--panels', job.panels ? '1' : '0']), ...(job.force ? ['--force'] : [])];
    log(job.kind === 'export' ? `exporting ${job.clip} / ${job.edit}` : `rendering ${job.clip} (${(job.formats ?? ['landscape']).join(' + ')})`);
    const child = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    const lines = (prefix: string) => {
      let buf = '';
      return (c: Buffer) => {
        buf += c;
        const parts = buf.split(/\r?\n/);
        buf = parts.pop() ?? '';
        for (const l of parts) {
          const pm = /^PROGRESS (\d+)\/(\d+)/.exec(l);
          if (pm) job.progress = { done: Number(pm[1]), total: Number(pm[2]) };
          else if (l.trim()) log(`${prefix}${l}`);
        }
      };
    };
    child.stdout.on('data', lines(''));
    child.stderr.on('data', lines('ERR '));
    const finish = (ok: boolean, why: string) => {
      if (current !== job) return;
      log(ok ? `finished ${job.clip}${job.edit ? ' / ' + job.edit : ''}` : `${job.kind} of ${job.clip} FAILED (${why}); continuing`);
      recent.unshift({ clip: job.clip, ok, at: new Date().toISOString(), edit: job.edit });
      recent.length = Math.min(recent.length, 20);
      current = null;
      pump();
    };
    child.on('error', (e) => finish(false, e.message));
    child.on('close', (code) => finish(code === 0, `exit ${code}`));
  }

  function enqueue(job: RenderJob): boolean {
    const same = (j: RenderJob) => j.clip === job.clip && j.kind === job.kind && j.edit === job.edit;
    if ((current && same(current)) || queue.some(same)) return false;
    queue.push(job);
    log(`queued ${job.kind} ${job.clip}${job.edit ? ' / ' + job.edit : ''} (${queue.length} waiting)`);
    pump();
    return true;
  }

  /** battle music WAV of `seconds` (cached under clips/videos/music/) */
  async function musicWav(track: string, seconds: number, name: string): Promise<string> {
    const file = join(videos, 'music', name);
    if (existsSync(file)) return file;
    mkdirSync(join(videos, 'music'), { recursive: true });
    const tmp = file.replace(/\.wav$/, '.tmp.wav');
    await run(process.execPath, [join('node_modules', 'vite-node', 'vite-node.mjs'), 'scripts/shorts/battleMusic.ts', track, String(seconds), tmp], cwd);
    renameSync(tmp, file);
    return file;
  }

  /** mixes `track` under the kept sfx wav of a rendered video; returns the new file name */
  async function mixVideo(video: string, track: string): Promise<string> {
    const m = /^([\w-]+)\.(short|landscape)\.mp4$/.exec(video);
    if (!m) throw new Error('bad video name');
    if (!isTrackId(track)) throw new Error('unknown track');
    const src = join(videos, video);
    if (!existsSync(src)) throw new Error('no such video');
    if (track === 'none') return video;
    const sfx = join(videos, `${m[1]}.${m[2]}.sfx.wav`);
    if (!existsSync(sfx)) throw new Error('This video has no kept sound-effects file (older render): re-render it with "npm run videos -- <clip> --force", then add music.');
    const dur = Math.round(Number((await run(ffprobeBin, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], cwd)).trim()) * 10) / 10;
    if (!(dur > 0)) throw new Error('cannot read the video length');
    const wav = await musicWav(track, dur, `${track}-${Math.round(dur * 10)}.wav`);
    const out = `${m[1]}.${m[2]}.${track}.mp4`;
    const tmp = join(videos, `${m[1]}.${m[2]}.${track}.tmp.mp4`);
    try {
      await run(
        ffmpegBin,
        ['-y', '-loglevel', 'error', '-i', src, '-i', sfx, '-i', wav, '-filter_complex', `[2:a]volume=${MUSIC_DB}dB[m];[1:a][m]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[a]`, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', '-f', 'mp4', tmp],
        cwd,
      );
      renameSync(tmp, join(videos, out));
    } finally {
      rmSync(tmp, { force: true });
    }
    return out;
  }

  /**
   * Deletes one format of a clip (its mp4, music variants, poster and sfx wav) or, with no format, every video of the
   * clip plus the recorded clips/<clip>.json (so `npm run videos -- --all` does not render it again). Updates index.json.
   */
  function deleteVideos(clip: string, format: 'short' | 'landscape' | null): string[] {
    if (current?.clip === clip || queue.some((j) => j.clip === clip)) throw new Error('this clip is still rendering');
    if (mixing.some((j) => j.video.startsWith(clip + '.'))) throw new Error('a music mix of this clip is running');
    // landscape owns the master (<clip>.master.*); no format = everything of the clip, edits included
    const prefixes = format === 'short' ? [`${clip}.short.`] : format === 'landscape' ? [`${clip}.landscape.`, `${clip}.master.`] : [`${clip}.short.`, `${clip}.landscape.`, `${clip}.master.`, `${clip}.edit-`];
    const gone = (existsSync(videos) ? readdirSync(videos) : []).filter((n) => prefixes.some((p) => n.startsWith(p)));
    for (const n of gone) rmSync(join(videos, n), { force: true });
    if (!format && existsSync(join(videos, 'edits'))) for (const n of readdirSync(join(videos, 'edits')).filter((x) => x.startsWith(clip + '.'))) rmSync(join(videos, 'edits', n), { force: true });
    if (!format && existsSync(join(dir, `${clip}.json`))) {
      rmSync(join(dir, `${clip}.json`), { force: true });
      gone.push(`clips/${clip}.json`);
    }
    const idx = join(videos, 'index.json');
    if (existsSync(idx)) {
      const entries = (JSON.parse(readFileSync(idx, 'utf8')) as { clip: string; videos?: { format: string }[] }[])
        .map((e) => (e.clip === clip ? { ...e, videos: format ? (e.videos ?? []).filter((v) => v.format !== format) : [] } : e))
        .filter((e) => e.clip !== clip || (e.videos ?? []).length);
      writeFileSync(idx + '.tmp', JSON.stringify(entries, null, 2));
      renameSync(idx + '.tmp', idx);
    }
    log(`deleted ${gone.length} file(s) of ${clip}${format ? ' (' + format + ')' : ''}`);
    return gone;
  }

  /** index.json with the music variants found on disk added to every video */
  function indexWithVariants(): string {
    const raw = existsSync(join(videos, 'index.json')) ? readFileSync(join(videos, 'index.json'), 'utf8') : '[]';
    let entries: { clip: string; videos?: { format: string; variants?: unknown; sfx?: boolean }[] }[];
    try {
      entries = JSON.parse(raw);
    } catch {
      return '[]';
    }
    const names = existsSync(videos) ? readdirSync(videos) : [];
    for (const e of entries)
      for (const v of e.videos ?? []) {
        const prefix = `${e.clip}.${v.format}.`;
        v.variants = names
          .filter((n) => n.startsWith(prefix) && n.endsWith('.mp4') && n.slice(prefix.length, -4) !== 'video' && isTrackId(n.slice(prefix.length, -4)))
          .map((n) => ({ track: n.slice(prefix.length, -4), file: n, bytes: statSync(join(videos, n)).size }));
        v.sfx = names.includes(`${e.clip}.${v.format}.sfx.wav`);
      }
    for (const e of entries as unknown as { clip: string; edits?: unknown[]; hasMaster?: boolean; hpbars?: boolean | null }[]) {
      e.hasMaster = names.includes(`${e.clip}.master.mp4`) && names.includes(`${e.clip}.master.json`);
      const saved = existsSync(join(videos, 'edits')) ? readdirSync(join(videos, 'edits')).filter((n) => n.startsWith(e.clip + '.') && n.endsWith('.json')) : [];
      e.edits = saved.map((n) => {
        const nm = n.slice(e.clip.length + 1, -5);
        const file = `${e.clip}.edit-${nm}.mp4`;
        const has = names.includes(file);
        return { name: nm, file: has ? file : null, poster: names.includes(`${e.clip}.edit-${nm}.jpg`) ? `${e.clip}.edit-${nm}.jpg` : null, bytes: has ? statSync(join(videos, file)).size : 0, saved: statSync(join(videos, 'edits', n)).mtime.toISOString() };
      });
    }
    return JSON.stringify(entries);
  }

  function sendFile(req: IncomingMessage, res: ServerResponse, file: string): void {
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.statusCode = 404;
      res.end('not found');
      return;
    }
    const size = statSync(file).size;
    const ext = file.slice(file.lastIndexOf('.')).toLowerCase();
    res.setHeader('content-type', MIME[ext] ?? 'application/octet-stream');
    res.setHeader('accept-ranges', 'bytes');
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? '').trim());
    let start = 0;
    let end = size - 1;
    if (m && (m[1] || m[2])) {
      if (m[1]) {
        start = Number(m[1]);
        if (m[2]) end = Math.min(end, Number(m[2]));
      } else {
        start = Math.max(0, size - Number(m[2])); // suffix range: the last N bytes
      }
      if (start > end || start >= size) {
        res.statusCode = 416;
        res.setHeader('content-range', `bytes */${size}`);
        res.end();
        return;
      }
      res.statusCode = 206;
      res.setHeader('content-range', `bytes ${start}-${end}/${size}`);
    }
    res.setHeader('content-length', end - start + 1);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(file, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  }

  return {
    name: 'brawlkai-clips',
    apply: 'serve',
    configureServer(server) {
      server.httpServer?.once('listening', () => {
        const a = server.httpServer?.address() as AddressInfo | null;
        if (a && typeof a === 'object') baseUrl = `http://localhost:${a.port}`;
      });

      server.middlewares.use('/__clips', (req, res) => {
        if (req.method === 'POST') {
          let raw = '';
          req.on('data', (c: Buffer) => (raw += c));
          req.on('end', () => {
            try {
              const { name, body } = JSON.parse(raw) as { name: string; body: string };
              const file = basename(String(name));
              if (!/^[\w.-]+\.json$/.test(file)) throw new Error('bad clip name');
              mkdirSync(dir, { recursive: true });
              writeFileSync(join(dir, file), body);
              const clip = file.replace(/\.json$/, '');
              if (autoRender) enqueue({ clip, kind: 'render', formats: ['landscape'] });
              res.end(JSON.stringify({ saved: `clips/${file}`, rendering: autoRender }));
            } catch (e) {
              res.statusCode = 400;
              res.end(String(e));
            }
          });
          return;
        }
        const file = basename(decodeURIComponent((req.url ?? '').replace(/^\//, '').split('?')[0]));
        try {
          res.setHeader('content-type', 'application/json');
          res.end(readFileSync(join(dir, file)));
        } catch {
          res.statusCode = 404;
          res.end('clip not found: ' + file);
        }
      });

      // preview page for the rendered videos: /__videos/ (page), status.json, index.json, files/<name> (Range supported)
      server.middlewares.use('/__videos', (req, res) => {
        const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
        res.setHeader('cache-control', 'no-store');
        if (path === '/' || path === '') {
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.end(readFileSync(join(cwd, 'scripts', 'shorts', 'preview.html')));
        } else if (path === '/status.json') {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ autoRender, current, queue, recent, mixing }));
        } else if (path === '/index.json') {
          res.setHeader('content-type', 'application/json');
          res.end(indexWithVariants());
        } else if (path === '/music.json') {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(TRACK_LIST));
        } else if (path === '/music' && req.method === 'POST') {
          let raw = '';
          req.on('data', (c: Buffer) => (raw += c));
          req.on('end', () => {
            res.setHeader('content-type', 'application/json');
            let video = '';
            let track = '';
            try {
              const b = JSON.parse(raw) as { video?: unknown; track?: unknown };
              video = String(b.video ?? '');
              track = String(b.track ?? '');
            } catch {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'bad request body' }));
              return;
            }
            if (!/^[\w-]+\.(short|landscape)\.mp4$/.test(video) || !isTrackId(track)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'unknown video or track' }));
              return;
            }
            const job = { video, track };
            mixing.push(job);
            log(`mixing ${track} into ${video}`);
            serial(() => mixVideo(video, track))
              .then((file) => res.end(JSON.stringify({ file, track })))
              .catch((e: Error) => {
                log(`mix of ${video} FAILED: ${e.message}`);
                res.statusCode = 400;
                res.end(JSON.stringify({ error: e.message }));
              })
              .finally(() => mixing.splice(mixing.indexOf(job), 1));
          });
        } else if (path === '/delete' && req.method === 'POST') {
          let raw = '';
          req.on('data', (c: Buffer) => (raw += c));
          req.on('end', () => {
            res.setHeader('content-type', 'application/json');
            try {
              const b = JSON.parse(raw) as { clip?: unknown; format?: unknown };
              const clip = String(b.clip ?? '');
              const format = b.format == null ? null : String(b.format);
              if (!/^[\w-]+$/.test(clip) || (format !== null && format !== 'short' && format !== 'landscape')) throw new Error('unknown clip or format');
              res.end(JSON.stringify({ deleted: deleteVideos(clip, format as 'short' | 'landscape' | null) }));
            } catch (e) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: (e as Error).message }));
            }
          });
        } else if (path === '/edit' || path === '/export') {
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.end(readFileSync(join(cwd, 'scripts', 'shorts', path === '/edit' ? 'editor.html' : 'export.html')));
        } else if (path === '/editCore.cjs') {
          res.setHeader('content-type', 'text/javascript; charset=utf-8');
          res.end(readFileSync(join(cwd, 'scripts', 'shorts', 'editCore.cjs')));
        } else if (path === '/render' && req.method === 'POST') {
          void readBody(req).then((raw) => {
            res.setHeader('content-type', 'application/json');
            try {
              const b = JSON.parse(raw) as { clip?: unknown; formats?: unknown; hpbars?: unknown; vsintro?: unknown; panels?: unknown };
              const clip = String(b.clip ?? '');
              const formats = (Array.isArray(b.formats) ? b.formats.map(String) : ['landscape']).filter((f) => f === 'landscape' || f === 'short');
              if (!/^[\w-]+$/.test(clip) || !existsSync(join(dir, `${clip}.json`)) || !formats.length) throw new Error('unknown clip or format');
              const queued = enqueue({ clip, kind: 'render', formats, hpbars: b.hpbars == null ? undefined : !!b.hpbars, vsintro: b.vsintro == null ? undefined : !!b.vsintro, panels: b.panels == null ? undefined : !!b.panels, force: true
 });

              res.end(JSON.stringify({ queued }));
            } catch (e) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: (e as Error).message }));
            }
          });
        } else if (path === '/edits' && req.method === 'POST') {
          void readBody(req).then((raw) => {
            res.setHeader('content-type', 'application/json');
            try {
              const b = JSON.parse(raw) as { clip?: unknown; name?: unknown; edit?: unknown };
              const clip = String(b.clip ?? '');
              const name = String(b.name ?? '');
              if (!/^[\w-]+$/.test(clip) || !/^[a-z0-9-]{1,40}$/.test(name) || typeof b.edit !== 'object' || !b.edit) throw new Error('bad clip, edit name (a-z 0-9 -) or body');
              mkdirSync(join(videos, 'edits'), { recursive: true });
              writeFileSync(join(videos, 'edits', `${clip}.${name}.json`), JSON.stringify(b.edit, null, 1));
              res.end(JSON.stringify({ saved: `clips/videos/edits/${clip}.${name}.json` }));
            } catch (e) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: (e as Error).message }));
            }
          });
        } else if (path === '/edits/delete' && req.method === 'POST') {
          void readBody(req).then((raw) => {
            res.setHeader('content-type', 'application/json');
            try {
              const b = JSON.parse(raw) as { clip?: unknown; name?: unknown };
              const clip = String(b.clip ?? '');
              const name = String(b.name ?? '');
              if (!/^[\w-]+$/.test(clip) || !/^[a-z0-9-]{1,40}$/.test(name)) throw new Error('bad clip or edit name');
              if (current?.kind === 'export' && current.clip === clip && current.edit === name) throw new Error('this edit is exporting');
              for (const f of [join(videos, 'edits', `${clip}.${name}.json`), join(videos, `${clip}.edit-${name}.mp4`), join(videos, `${clip}.edit-${name}.jpg`)]) rmSync(f, { force: true });
              res.end(JSON.stringify({ deleted: name }));
            } catch (e) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: (e as Error).message }));
            }
          });
        } else if (/^\/edits\/[\w.-]+\.json$/.test(path)) {
          res.removeHeader('cache-control');
          res.setHeader('cache-control', 'no-store');
          sendFile(req, res, join(videos, 'edits', basename(path)));
        } else if (path === '/exports' && req.method === 'POST') {
          void readBody(req).then((raw) => {
            res.setHeader('content-type', 'application/json');
            try {
              const b = JSON.parse(raw) as { clip?: unknown; name?: unknown };
              const clip = String(b.clip ?? '');
              const name = String(b.name ?? '');
              if (!/^[\w-]+$/.test(clip) || !/^[a-z0-9-]{1,40}$/.test(name)) throw new Error('bad clip or edit name');
              if (!existsSync(join(videos, 'edits', `${clip}.${name}.json`))) throw new Error('save the edit first');
              if (!existsSync(join(videos, `${clip}.master.mp4`))) throw new Error('no master render of this clip yet');
              res.end(JSON.stringify({ queued: enqueue({ clip, kind: 'export', edit: name }) }));
            } catch (e) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: (e as Error).message }));
            }
          });
        } else if (/^\/musicfull\/[a-z0-9-]+\.wav$/.test(path)) {
          const id = path.slice(11, -4);
          const secs = Math.min(600, Math.max(5, Math.ceil(Number(new URL(req.url ?? '/', 'http://x').searchParams.get('s')) || 30)));
          if (!isTrackId(id) || id === 'none') {
            res.statusCode = 404;
            res.end('unknown track');
            return;
          }
          serial(() => musicWav(id, secs, `${id}-${secs * 10}.wav`))
            .then((file) => {
              res.removeHeader('cache-control');
              sendFile(req, res, file);
            })
            .catch((e: Error) => {
              res.statusCode = 500;
              res.end(e.message);
            });
        } else if (/^\/music\/[a-z0-9-]+\.wav$/.test(path)) {
          const id = path.slice(7, -4);
          if (!isTrackId(id) || id === 'none') {
            res.statusCode = 404;
            res.end('unknown track');
            return;
          }
          serial(() => musicWav(id, PREVIEW_SECONDS, `preview-${id}.wav`))
            .then((file) => {
              res.removeHeader('cache-control');
              sendFile(req, res, file);
            })
            .catch((e: Error) => {
              res.statusCode = 500;
              res.end(e.message);
            });
        } else if (path.startsWith('/files/')) {
          res.removeHeader('cache-control');
          sendFile(req, res, join(videos, basename(path)));
        } else {
          res.statusCode = 404;
          res.end('not found');
        }
      });
    },
  };
}
