// Dev-only YouTube Shorts thumbnail maker (BRAWLKAI_THUMB_MAKER). Loaded ONLY from src/dev/clipRecorder.ts
// (itself dev-only, see main.ts), so a production build contains none of this file.
//
// Open (dev server):  /?trailer=1&thumb=luffy,sasuke&map=dojo
// Optional params:    &seed=1  &fire=40 (tick both ultimates fire)  &round=2 (revenge hook)
//
// What it does:
// 1. Builds a scripted 1v1 shot: both heroes at their top form, placed face to face on the map's main floor,
//    and both fire their ultimate at the same tick (the giant spirits charge, then clash).
// 2. Pass 1 steps the shot frame by frame and scores every frame (colour / fx amount, white flash = impact).
// 3. Pass 2 replays the same deterministic shot and grabs the best frames: the charge just BEFORE the impact
//    (the hook, never the result) plus the most colourful moments.
// 4. Each frame is composed into 1080x1920 thumbnails in two layouts (split top/bottom, and one wide clash shot)
//    with big outlined text. Edit the text in the panel, then click a thumbnail to download the PNG.
import type Phaser from 'phaser';
import fontUrl from './thumb/LuckiestGuy-Regular.ttf?url';
import { defaultSetup, type MatchScene, type MatchSceneData } from '../scenes/MatchScene';
import type { Patch, ShotSpec, Place } from '../trailer/shots';
import { HEROES } from '../sim/data/heroes';
import { getMap } from '../sim/map/maps';
import { parseMap } from '../sim/map/mapData';
import type { DevHooks } from './clipRecorder';

export const THUMB_MAKER_MARKER = 'BRAWLKAI_THUMB_MAKER_V1';

const OUT_W = 1080;
const OUT_H = 1920;
const P1_COL = '#ff7a1e';
const P2_COL = '#3caaff';
/** frames recorded after the warm-up */
const FRAMES = 240;

interface TrailerApi {
  ready(): boolean;
  begin(): boolean;
  step(): void;
}
interface FrameInfo {
  vf: number;
  score: number;
  white: number;
}
interface Grab {
  vf: number;
  img: HTMLCanvasElement;
  /** fighter screen positions (canvas px, feet) and height in canvas px */
  pos: { x: number; y: number; h: number; alive: boolean }[];
}

const heroName = (id: string) => (HEROES[id]?.name ?? id).toUpperCase();
const topForm = (id: string) => HEROES[id]?.forms.length ?? 0;

/** Two places face to face on the map's lowest floor that has two spawns (moved closer on a solid floor). */
function pickPlace(mapId: string): Place[] | undefined {
  const pm = parseMap(getMap(mapId));
  const rows = new Map<number, number[]>();
  for (const s of pm.spawns) rows.set(s.y, [...(rows.get(s.y) ?? []), s.x]);
  const ys = [...rows.keys()].filter((y) => rows.get(y)!.length >= 2).sort((a, b) => b - a);
  if (!ys.length) return undefined;
  const y = ys[0];
  const xs = rows.get(y)!.sort((a, b) => a - b);
  const mid = pm.w * 8;
  // the neighbouring pair nearest the map centre
  let best: [number, number] = [xs[0], xs[1]];
  for (let i = 0; i + 1 < xs.length; i++) {
    const c = (xs[i] + xs[i + 1]) / 2;
    if (Math.abs(c - mid) < Math.abs((best[0] + best[1]) / 2 - mid)) best = [xs[i], xs[i + 1]];
  }
  let [a, b] = best;
  // closer together when the floor between them is solid (ultimates clash best at mid range)
  const row = y / 16;
  const solid = (x: number) => pm.tiles[row * pm.w + Math.floor(x / 16)] !== 0;
  let ok = true;
  for (let x = a; x <= b; x += 8) if (!solid(x)) ok = false;
  if (ok && b - a > 170) {
    const c = (a + b) / 2;
    a = c - 80;
    b = c + 80;
  }
  return [
    { x: a, y, facing: 1 },
    { x: b, y, facing: -1 },
  ];
}

function buildShot(params: URLSearchParams): { setup: MatchSceneData; shot: ShotSpec } {
  const heroes = (params.get('thumb') || 'naruto,sasuke').split(',').slice(0, 2);
  while (heroes.length < 2) heroes.push('sasuke');
  const map = params.get('map') ?? 'dojo';
  const seed = Number(params.get('seed') ?? 1) || 1;
  const fire = Number(params.get('fire') ?? 40) || 40;
  const p = new URLSearchParams({
    bots: '2',
    heroes: heroes.join(','),
    map,
    seed: String(seed),
    diff: 'expert',
    humans: '0',
    powers: '0',
    falldeath: '0',
    ghosts: '1',
    impact: '0',
  });
  const setup = defaultSetup(p);
  for (const pl of setup.players) pl.label = '';
  const patches: Patch[] = [];
  for (let i = 0; i < 2; i++) {
    patches.push({ at: 0, dur: 2000, who: i, idle: true });
    patches.push({ at: fire, dur: 3, who: i, idle: true, ability: true, kick: true });
  }
  const shot: ShotSpec = {
    id: 'thumb',
    map,
    seed,
    heroes,
    start: 4,
    clean: true,
    place: pickPlace(map),
    forms: heroes.map((h, i) => ({ at: 0, who: i, level: topForm(h) })).filter((f) => f.level > 0),
    patches,
    cam: [{ at: 0, track: [0, 1], fit: [1.6, 3.2], pad: 60, dy: -28, k: 6 }],
    frames: FRAMES,
  };
  return { setup, shot };
}

// ---------------------------------------------------------------- frame analysis
const probe = document.createElement('canvas');
probe.width = 96;
probe.height = 54;
const pctx = probe.getContext('2d', { willReadFrequently: true })!;

function analyse(src: HTMLCanvasElement): { score: number; white: number } {
  pctx.drawImage(src, 0, 0, 96, 54);
  const d = pctx.getImageData(0, 0, 96, 54).data;
  let sat = 0;
  let white = 0;
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]);
    const mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (mn > 230) white++;
    sat += ((mx - mn) / 255) * (mx / 255);
  }
  const n = d.length / 4;
  return { score: sat / n, white: white / n };
}

function chooseFrames(info: FrameInfo[], fireVf: number): number[] {
  const after = info.filter((f) => f.vf > fireVf);
  const flash = after.find((f) => f.white > 0.45);
  const picks: number[] = [];
  const add = (vf: number) => {
    if (vf >= 0 && !picks.some((p) => Math.abs(p - vf) < 8)) picks.push(vf);
  };
  // the hook: the charge right before the impact (never the blast itself)
  if (flash) for (const back of [5, 14, 26]) add(flash.vf - back);
  // the most colourful frames without a white-out
  const ranked = [...info].filter((f) => f.white < 0.25 && (!flash || f.vf < flash.vf)).sort((a, b) => b.score - a.score);
  for (const f of ranked) {
    if (picks.length >= 4) break;
    add(f.vf);
  }
  return picks.slice(0, 4).sort((a, b) => a - b);
}

// ---------------------------------------------------------------- composing
function drawText(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, fill: string, maxW = 1000): void {
  let fs = size;
  c.font = `${fs}px BrawlThumb`;
  while (c.measureText(s).width > maxW && fs > 40) {
    fs -= 6;
    c.font = `${fs}px BrawlThumb`;
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.75)';
  c.shadowBlur = 18;
  c.shadowOffsetX = 8;
  c.shadowOffsetY = 12;
  c.lineWidth = Math.max(10, fs * 0.16);
  c.strokeStyle = '#0a0a14';
  c.strokeText(s, x, y);
  c.restore();
  c.lineWidth = Math.max(10, fs * 0.16);
  c.strokeStyle = '#0a0a14';
  c.strokeText(s, x, y);
  c.fillStyle = fill;
  c.fillText(s, x, y);
}

function bolt(c: CanvasRenderingContext2D, y: number, col: string): void {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pts: [number, number][] = [];
  for (let x = -20; x < OUT_W + 60; x += 50 + rnd() * 40) pts.push([x, y + (rnd() - 0.5) * 70]);
  const path = () => {
    c.beginPath();
    pts.forEach(([x, yy], i) => (i ? c.lineTo(x, yy) : c.moveTo(x, yy)));
  };
  c.save();
  c.lineJoin = 'miter';
  c.shadowColor = col;
  c.shadowBlur = 50;
  c.strokeStyle = col;
  c.lineWidth = 26;
  path();
  c.stroke();
  c.shadowBlur = 0;
  c.strokeStyle = '#fffbe6';
  c.lineWidth = 8;
  path();
  c.stroke();
  c.restore();
}

/** crop a 9:16-ish region of the frame into a destination rect (nearest neighbour keeps the pixel art crisp) */
function cropInto(c: CanvasRenderingContext2D, src: HTMLCanvasElement, cx: number, cy: number, srcH: number, dx: number, dy: number, dw: number, dh: number): void {
  let sh = Math.min(srcH, src.height);
  let sw = (sh * dw) / dh;
  if (sw > src.width) {
    sw = src.width;
    sh = (sw * dh) / dw;
  }
  const sx = Math.max(0, Math.min(src.width - sw, cx - sw / 2));
  const sy = Math.max(0, Math.min(src.height - sh, cy - sh / 2));
  c.imageSmoothingEnabled = false;
  c.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
}

function vignette(c: CanvasRenderingContext2D, y0: number, y1: number, alpha: number): void {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(0, Math.min(y0, y1), OUT_W, Math.abs(y1 - y0));
}

interface Texts {
  p1: string;
  p2: string;
  hook1: string;
  hook2: string;
  foot: string;
  tight: number;
}

function composeSplit(g: Grab, t: Texts): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = OUT_W;
  out.height = OUT_H;
  const c = out.getContext('2d')!;
  const half = OUT_H / 2;
  g.pos.forEach((p, i) => {
    const h = p.h * t.tight * 1.15;
    cropInto(c, g.img, p.x, p.y - p.h * 1.0, h, 0, i * half, OUT_W, half);
  });
  vignette(c, 0, 420, 0.7);
  vignette(c, OUT_H, OUT_H - 420, 0.7);
  drawText(c, t.p1, OUT_W / 2, 150, 170, P1_COL);
  drawText(c, t.p2, OUT_W / 2, OUT_H - 150, 170, P2_COL);
  bolt(c, half, '#ff8a1e');
  drawText(c, t.hook1, OUT_W / 2, half - 115, 150, '#ffffff');
  drawText(c, t.hook2, OUT_W / 2, half + 125, 175, '#e8262a');
  return out;
}

function composeClash(g: Grab, t: Texts): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = OUT_W;
  out.height = OUT_H;
  const c = out.getContext('2d')!;
  const [a, b] = g.pos;
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2 - a.h * 1.4;
  const span = Math.abs(a.x - b.x) + a.h * 2.2;
  const srcH = Math.max(span * (OUT_H / OUT_W), a.h * t.tight * 2);
  cropInto(c, g.img, cx, cy, srcH, 0, 0, OUT_W, OUT_H);
  vignette(c, 0, 560, 0.75);
  vignette(c, OUT_H, OUT_H - 640, 0.8);
  drawText(c, t.p1, OUT_W / 2, 160, 165, P1_COL);
  drawText(c, 'VS', OUT_W / 2, 300, 110, '#ffffff');
  drawText(c, t.p2, OUT_W / 2, 440, 165, P2_COL);
  bolt(c, OUT_H - 470, '#3caaff');
  drawText(c, t.hook1, OUT_W / 2, OUT_H - 600, 140, '#ffffff');
  drawText(c, t.hook2, OUT_W / 2, OUT_H - 345, 170, '#ffe228');
  drawText(c, t.foot, OUT_W / 2, OUT_H - 150, 100, '#ffffff');
  return out;
}

// ---------------------------------------------------------------- driving the shot
function grabFrame(scene: MatchScene, vf: number, game: Phaser.Game): Grab {
  const src = game.canvas;
  const img = document.createElement('canvas');
  img.width = src.width;
  img.height = src.height;
  img.getContext('2d')!.drawImage(src, 0, 0);
  const cam = scene.cameras.main;
  const v = cam.worldView;
  const pos = [0, 1].map((i) => {
    const f = scene.match.world.fighters[i];
    return { x: (f.x - v.x) * cam.zoom, y: (f.y - v.y) * cam.zoom, h: f.h * cam.zoom, alive: f.alive };
  });
  return { vf, img, pos };
}

async function runShot(game: Phaser.Game, T: TrailerApi, want: Set<number> | null, status: (s: string) => void): Promise<{ info: FrameInfo[]; grabs: Grab[] }> {
  const scene = () => game.scene.getScene('match') as unknown as MatchScene;
  while (!T.ready()) await new Promise((r) => setTimeout(r, 100));
  T.begin();
  const info: FrameInfo[] = [];
  const grabs: Grab[] = [];
  for (let vf = 0; vf < FRAMES; vf++) {
    T.step();
    if (want) {
      if (want.has(vf)) grabs.push(grabFrame(scene(), vf, game));
    } else {
      const a = analyse(game.canvas);
      info.push({ vf, ...a });
    }
    if (vf % 30 === 0) {
      status(`${want ? 'Grabbing' : 'Scanning'} frame ${vf}/${FRAMES}`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return { info, grabs };
}

/** restart the match scene with the same (deterministic) shot, stepping the stopped loop by hand */
async function restartShot(game: Phaser.Game, T: TrailerApi): Promise<void> {
  const ms = game.scene.getScene('match');
  ms.scene.restart();
  let t = performance.now() + 1e6;
  for (let i = 0; i < 600 && !T.ready(); i++) {
    t += 16.67;
    game.step(t, 16.67);
    await new Promise((r) => setTimeout(r, 0));
  }
}

// ---------------------------------------------------------------- panel
function panel(): { root: HTMLDivElement; status: (s: string) => void; gallery: HTMLDivElement; form: HTMLDivElement } {
  const root = document.createElement('div');
  root.style.cssText =
    'position:fixed;top:0;right:0;width:460px;height:100vh;overflow:auto;z-index:99999;background:#111827ee;color:#fff;font:14px system-ui;padding:12px;box-sizing:border-box';
  root.innerHTML = '<div style="font-size:18px;font-weight:700;margin-bottom:6px">BRAWLKAI thumbnail maker</div>';
  const st = document.createElement('div');
  st.style.cssText = 'color:#fde047;margin-bottom:8px';
  const form = document.createElement('div');
  const gallery = document.createElement('div');
  gallery.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px';
  root.append(st, form, gallery);
  document.body.append(root);
  return { root, status: (s) => (st.textContent = s), gallery, form };
}

export async function install(game: Phaser.Game, params: URLSearchParams): Promise<void> {
  const built = buildShot(params);
  const hooks: DevHooks = { clipSetup: () => built };
  game.registry.set('dev', hooks);
  (window as unknown as { __THUMB__: { marker: string } }).__THUMB__ = { marker: THUMB_MAKER_MARKER };
  // the scene starts after this promise resolves; the work runs in the background
  void work(game, params, built.shot);
}

async function work(game: Phaser.Game, params: URLSearchParams, shot: ShotSpec): Promise<void> {
  const ui = panel();
  try {
    const face = new FontFace('BrawlThumb', `url(${fontUrl})`);
    await face.load();
    document.fonts.add(face);
    while (!(window as unknown as { __TRAILER__?: TrailerApi }).__TRAILER__) await new Promise((r) => setTimeout(r, 100));
    const T = (window as unknown as { __TRAILER__: TrailerApi }).__TRAILER__;
    const fire = Number(params.get('fire') ?? 40) || 40;
    const fireVf = fire - (shot.start ?? 0);
    const pass1 = await runShot(game, T, null, ui.status);
    const picks = chooseFrames(pass1.info, fireVf);
    await restartShot(game, T);
    const pass2 = await runShot(game, T, new Set(picks), ui.status);
    const [h1, h2] = shot.heroes;
    const round = params.get('round');
    const texts: Texts = {
      p1: heroName(h1),
      p2: heroName(h2),
      hook1: params.get('h1') ?? (round ? 'ROUND ' + round : 'NOT EVEN'),
      hook2: params.get('h2') ?? (round ? 'REVENGE' : 'CLOSE'),
      foot: params.get('foot') ?? 'WHO TAKES IT?',
      tight: 3.2,
    };
    const fields: [keyof Texts, string][] = [
      ['p1', 'Fighter 1'],
      ['p2', 'Fighter 2'],
      ['hook1', 'Hook line 1 (white)'],
      ['hook2', 'Hook line 2 (big, coloured)'],
      ['foot', 'Bottom line (clash layout)'],
      ['tight', 'Zoom on fighters (2 = wide, 5 = close)'],
    ];
    const presets = [
      ['NOT EVEN', 'CLOSE'],
      ['WHO', 'WINS?'],
      ['ULTIMATE', 'CLASH'],
      ['1 HP', 'CLUTCH'],
      ['ROUND 2', 'REVENGE'],
      [heroName(h1) + ' IS', 'BROKEN'],
    ];
    for (const [k, label] of fields) {
      const row = document.createElement('label');
      row.style.cssText = 'display:block;margin:4px 0';
      row.innerHTML = `<div style="opacity:.75;font-size:12px">${label}</div>`;
      const inp = document.createElement('input');
      inp.value = String(texts[k]);
      inp.style.cssText = 'width:100%;padding:4px;background:#1f2937;color:#fff;border:1px solid #374151;border-radius:4px';
      inp.oninput = () => {
        (texts as unknown as Record<string, string | number>)[k] = k === 'tight' ? Number(inp.value) || 3.2 : inp.value.toUpperCase();
        render();
      };
      inp.dataset.key = k;
      row.append(inp);
      ui.form.append(row);
    }
    const pr = document.createElement('div');
    pr.style.cssText = 'margin:6px 0;display:flex;flex-wrap:wrap;gap:4px';
    for (const [a, b] of presets) {
      const btn = document.createElement('button');
      btn.textContent = `${a} ${b}`;
      btn.style.cssText = 'padding:3px 6px;background:#374151;color:#fff;border:0;border-radius:4px;cursor:pointer;font-size:12px';
      btn.onclick = () => {
        texts.hook1 = a;
        texts.hook2 = b;
        (ui.form.querySelector('[data-key=hook1]') as HTMLInputElement).value = a;
        (ui.form.querySelector('[data-key=hook2]') as HTMLInputElement).value = b;
        render();
      };
      pr.append(btn);
    }
    const reroll = document.createElement('button');
    reroll.textContent = 'New take (next seed)';
    reroll.style.cssText = 'padding:3px 6px;background:#b91c1c;color:#fff;border:0;border-radius:4px;cursor:pointer;font-size:12px';
    reroll.onclick = () => {
      const p = new URLSearchParams(location.search);
      p.set('seed', String((Number(p.get('seed') ?? 1) || 1) + 1));
      location.search = p.toString();
    };
    pr.append(reroll);
    ui.form.append(pr);

    const render = () => {
      ui.gallery.innerHTML = '';
      for (const g of pass2.grabs) {
        for (const [name, fn] of [
          ['split', composeSplit],
          ['clash', composeClash],
        ] as const) {
          const cv = fn(g, texts);
          cv.style.cssText = 'width:100%;cursor:pointer;border-radius:6px';
          cv.title = `frame ${g.vf} (${name}): click to download`;
          cv.onclick = () => {
            const a = document.createElement('a');
            a.download = `brawlkai-thumb-${h1}-vs-${h2}-${name}-f${g.vf}.png`;
            a.href = cv.toDataURL('image/png');
            a.click();
          };
          ui.gallery.append(cv);
        }
      }
    };
    render();
    ui.status(`Done: ${pass2.grabs.length} moments x 2 layouts. Click one to download (1080x1920 PNG).`);
  } catch (e) {
    console.error(e);
    ui.status('Thumbnail maker failed: ' + String(e));
  }
}
