import Phaser from 'phaser';
import { formFx } from '../art/heroArt';
import { hexToNum } from '../art/palette';
import { audio } from '../audio/AudioManager';
import { SHOULDER_Y_STAND, TILE } from '../sim/constants';
import { UI_DODGE } from '../sim/data/heroes';
import type { SimEvent } from '../sim/events';
import { slingFlying, type Fighter } from '../sim/fighter';
import type { Bullet } from '../sim/projectile';
import type { World } from '../sim/world';
import type { FighterView } from './FighterView';
import { formLevel } from './formLevel';
import { damageLevel } from './damageLook';
import { autoDodgeForm } from './PowerUpFx';
import type { Fx } from './Fx';

/**
 * Big, readable hero moments (visual only, the sim only emits events):
 * Ultra Instinct aura + dodge afterimages + counter flash, Ichigo's Shunpo and Getsuga Tensho, Luffy's ultimate
 * telegraph and release, slingshot trails / chain poofs / clash shockwaves, Goku's teleport chain, the big BOING bounce.
 * Afterimages are real silhouettes: the fighter's sprite is drawn into a pooled RenderTexture and tint-filled.
 */

type G = Phaser.GameObjects.Graphics;

export interface MomentCam {
  addTrauma(v: number): void;
  flash(ms: number, r: number, g: number, b: number): void;
}

interface TextSink {
  popText(x: number, y: number, text: string, color: number, scale?: number, life?: number): void;
  floatText(x: number, y: number, text: string, color: number, big?: boolean): void;
}

interface Ghost {
  rt: Phaser.GameObjects.RenderTexture;
  life: number;
  max: number;
  a0: number;
}

/** a timed drawing: `draw(p)` with p = age / life (0..1) */
interface Shape {
  age: number;
  life: number;
  front: boolean;
  draw: (g: G, p: number) => void;
}

interface HotShot {
  b: Bullet;
  serial: number;
  pts: [number, number][];
  age: number;
}

const TAU = Math.PI * 2;
const WHITE = 0xffffff;
const INK = 0x140f1c;
const SILVER = 0xdfe8ff;
const SILVER_BLUE = 0x9fb8ff;
const ICHIGO_RED = 0xd0202a;
const ICHIGO_DARK = 0x1c0a12;
const SKIN = 0xf0c8a0;
const GHOST_W = 80;
const GHOST_H = 80;
const GHOST_FOOT = 64;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (p: number) => 1 - (1 - clamp01(p)) ** 3;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ------------------------------------------------------------------ pixel helpers
function rect(g: G, x: number, y: number, w: number, h: number, c: number, a: number): void {
  if (a <= 0.01) return;
  g.fillStyle(c, Math.min(1, a)).fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

function disc(g: G, cx: number, cy: number, r: number, c: number, a: number, ry = 1): void {
  if (a <= 0.01 || r < 0.5) return;
  g.fillStyle(c, Math.min(1, a));
  const rows = Math.max(0, Math.round(r * ry));
  for (let dy = -rows; dy <= rows; dy++) {
    const t = rows ? dy / (r * ry) : 0;
    const half = Math.floor(r * Math.sqrt(Math.max(0, 1 - t * t)) + 0.25);
    g.fillRect(Math.round(cx) - half, Math.round(cy) + dy, half * 2 + 1, 1);
  }
}

function ring(g: G, cx: number, cy: number, r: number, c: number, a: number, ry = 1, w = 2): void {
  if (a <= 0.01 || r < 1) return;
  const n = Math.max(16, Math.round((TAU * r) / Math.max(1, w * 0.9)));
  g.fillStyle(c, Math.min(1, a));
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    g.fillRect(Math.round(cx + Math.cos(t) * r - w / 2), Math.round(cy + Math.sin(t) * r * ry - w / 2), w, w);
  }
}

/** an arc of a ring from `a0` sweeping `sweep` radians */
function arc(g: G, cx: number, cy: number, r: number, a0: number, sweep: number, c: number, a: number, w = 2): void {
  if (a <= 0.01 || r < 1 || sweep <= 0) return;
  const n = Math.max(4, Math.round((Math.abs(sweep) * r) / Math.max(1, w * 0.9)));
  g.fillStyle(c, Math.min(1, a));
  for (let i = 0; i <= n; i++) {
    const t = a0 + (i / n) * sweep;
    g.fillRect(Math.round(cx + Math.cos(t) * r - w / 2), Math.round(cy + Math.sin(t) * r - w / 2), w, w);
  }
}

function line(g: G, x0: number, y0: number, x1: number, y1: number, c: number, a: number, w = 2): void {
  if (a <= 0.01) return;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(1, w * 0.7)));
  g.fillStyle(c, Math.min(1, a));
  for (let i = 0; i <= n; i++) {
    const p = i / n;
    g.fillRect(Math.round(x0 + (x1 - x0) * p - w / 2), Math.round(y0 + (y1 - y0) * p - w / 2), w, w);
  }
}

/** a line that tapers from width w0 to w1 */
function taper(g: G, x0: number, y0: number, x1: number, y1: number, c: number, a: number, w0: number, w1: number): void {
  if (a <= 0.01) return;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5));
  g.fillStyle(c, Math.min(1, a));
  for (let i = 0; i <= n; i++) {
    const p = i / n;
    const w = Math.max(1, Math.round(lerp(w0, w1, p)));
    g.fillRect(Math.round(x0 + (x1 - x0) * p - w / 2), Math.round(y0 + (y1 - y0) * p - w / 2), w, w);
  }
}

function tongue(g: G, x: number, base: number, h: number, w: number, c: number, a: number, phase: number): void {
  const rows = Math.max(2, Math.round(h));
  for (let i = 0; i < rows; i += 2) {
    const p = i / rows;
    const ww = Math.max(1, w * (1 - p) ** 0.8);
    const sway = Math.sin(phase + p * 5) * p * w * 0.6;
    rect(g, x + sway - ww / 2, base - i - 2, ww, 2, c, a * (1 - p * 0.3));
  }
}

/** a crescent blade facing `ang` (radians), radius r, colours [outline, body, core] */
function crescent(g: G, x: number, y: number, ang: number, r: number, cols: readonly [number, number, number], a: number): void {
  const cx = x - Math.cos(ang) * r * 0.55;
  const cy = y - Math.sin(ang) * r * 0.55;
  const steps = Math.max(10, Math.round(r * 1.6));
  for (const [pass, col, k] of [[0, cols[0], 1], [1, cols[1], 0.72], [2, cols[2], 0.38]] as const) {
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 - 1;
      const u = ang + t * 1.25;
      const thick = Math.max(1, ((1 - Math.abs(t)) ** 0.7) * r * 0.42 * k + (pass === 0 ? 1.5 : 0));
      disc(g, cx + Math.cos(u) * r, cy + Math.sin(u) * r, thick, col, a);
    }
  }
}

export class HeroMomentFx {
  private back: G;
  private front: G;
  private ghosts: Ghost[] = [];
  private gi = 0;
  private shapes: Shape[] = [];
  private trails = new Map<number, [number, number][]>();
  private hot: HotShot[] = [];
  private scars: { x: number; y: number; c: number; age: number }[] = [];
  private lastScar = new Map<Bullet, number>();
  /** world time of each fighter's last Ultra Instinct dodge (opens the counter window) */
  private dodgedAt = new Map<number, number>();

  constructor(
    scene: Phaser.Scene,
    private world: World,
    private views: FighterView[],
    private fx: Fx,
    private text: TextSink,
  ) {
    this.back = scene.add.graphics().setDepth(38.5);
    this.front = scene.add.graphics().setDepth(61.5);
    for (let i = 0; i < 18; i++) {
      const rt = scene.add.renderTexture(0, 0, GHOST_W, GHOST_H).setOrigin(0.5, GHOST_FOOT / GHOST_H).setDepth(39.5).setVisible(false);
      this.ghosts.push({ rt, life: 0, max: 1, a0: 1 });
    }
  }

  destroy(): void {
    for (const g of this.ghosts) g.rt.destroy();
    this.ghosts.length = 0;
    this.shapes.length = 0;
    this.trails.clear();
    this.hot.length = 0;
    this.back.destroy();
    this.front.destroy();
  }

  /** A silhouette copy of the fighter's current sprite at (x, feet y), fading out. */
  private ghost(fid: number, x: number, y: number, color: number, a0: number, life: number, add: boolean): void {
    const v = this.views[fid];
    if (!v) return;
    let g = this.ghosts.find((k) => k.life <= 0);
    if (!g) g = this.ghosts[this.gi++ % this.ghosts.length];
    g.rt.clear();
    g.rt.draw(v.root, GHOST_W / 2, GHOST_FOOT); // (a Game Object is drawn at x / y: its own position is ignored)
    g.rt.setTintFill(color).setPosition(Math.round(x), Math.round(y)).setAlpha(a0).setVisible(true)
      .setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    g.life = g.max = life;
    g.a0 = a0;
  }

  private shape(life: number, front: boolean, draw: (g: G, p: number) => void): void {
    this.shapes.push({ age: 0, life, front, draw });
  }

  private sfx(id: string, vol = 1, pitch = 1): void {
    audio.play(id, { volume: vol, pitch });
  }

  // ---------------------------------------------------------------- events
  handle(e: SimEvent, w: World, cam: MomentCam | null): void {
    switch (e.t) {
      case 'uiDodge': return this.uiDodge(e, w, cam);
      case 'hit': {
        const a = w.fighters[e.attacker];
        // (the counter window is tracked from the dodge events, so mirror matches need no extra fighter field)
        const t = this.dodgedAt.get(e.attacker);
        if (a && t !== undefined && w.time - t <= UI_DODGE.counterTime && e.kind !== 'explosion') {
          this.dodgedAt.delete(e.attacker);
          this.counterFlash(e.x, e.y, cam);
        }
        return;
      }
      case 'blink': return this.blink(e, w);
      case 'airLaunch':
        if (e.hero === 'ichigo') this.slash(e.x, e.y, w.fighters[e.f]?.facing ?? 1, formLevel(w.fighters[e.f]) > 0);
        return;
      case 'slingChain': return this.slingPoof(e, w);
      case 'slingClash': return this.slingClash(e.x, e.y, cam);
      case 'ultCharge': if (e.phase === 'release') this.ultRelease(w.fighters[e.f], cam); return;
      case 'reflect': if (e.big && w.fighters[e.victim]?.hero === 'luffy') this.bigBoing(e, w); return;
      default:
    }
  }

  private uiDodge(e: Extract<SimEvent, { t: 'uiDodge' }>, w: World, cam: MomentCam | null): void {
    const f = w.fighters[e.f];
    this.dodgedAt.set(e.f, w.time);
    const feet = f ? f.y : e.y + 12;
    // two or three calm silver copies left on the way
    for (let i = 0; i < 3; i++) {
      // where he stood, then further along the line of the attack (the copies flow away from him)
      this.ghost(e.f, lerp(e.toX, e.fromX, 1 + 0.6 * i), feet, i === 0 ? SILVER_BLUE : SILVER, 0.75 - i * 0.18, 0.5 - i * 0.08, true);
    }
    const y = feet - 12;
    const dir = Math.sign(e.toX - e.fromX) || 1;
    this.shape(0.4, false, (g, p) => {
      const a = 1 - p;
      for (let i = 0; i < 5; i++) {
        const yy = y - 12 + i * 6;
        const x0 = e.fromX - dir * (6 + hash(i) * 12);
        line(g, x0, yy, lerp(x0, e.toX, 0.4 + 0.6 * ease(p * 3)), yy, i % 2 ? SILVER : SILVER_BLUE, a * 0.8, i === 2 ? 2 : 1);
      }
      ring(g, e.toX, y, 6 + 18 * ease(p), SILVER, a * 0.8, 1, 1);
    });
    for (let i = 0; i < 8; i++) this.fx.spawn({ frame: 'p2', x: e.toX + rnd(-8, 8), y: y + rnd(-14, 10), vx: -dir * rnd(10, 40), vy: -rnd(10, 40), life: rnd(0.4, 0.7), a0: 1, a1: 0, tint: i % 2 ? WHITE : SILVER_BLUE, add: true, depth: 63 });
    this.text.floatText(e.toX, feet - 30, 'DODGE', SILVER, false);
    this.sfx('uiWhoosh', 0.8, rnd(0.95, 1.08));
    cam?.addTrauma(0.05);
  }

  private counterFlash(x: number, y: number, cam: MomentCam | null): void {
    this.shape(0.28, true, (g, p) => {
      const a = 1 - p;
      const r = 14 + 22 * ease(p * 2);
      taper(g, x - r, y - r * 0.8, x + r, y + r * 0.8, WHITE, a, 3, 1);
      taper(g, x + r, y - r * 0.8, x - r, y + r * 0.8, SILVER_BLUE, a, 3, 1);
      ring(g, x, y, 6 + 26 * ease(p), SILVER, a, 1, 2);
      disc(g, x, y, 8 * (1 - p), WHITE, a);
    });
    this.fx.sparks(x, y, 0, -1, 10, SILVER, 240);
    this.text.floatText(x, y - 14, 'COUNTER', WHITE, false);
    this.sfx('parry', 0.6, 1.5);
    cam?.addTrauma(0.15);
  }

  private blink(e: Extract<SimEvent, { t: 'blink' }>, w: World): void {
    const f = w.fighters[e.f];
    if (!f) return;
    const feetFrom = e.fromY + 12;
    const feetTo = e.toY + 12;
    const chain = e.chain ?? 0;
    if (f.hero === 'ichigo') {
      // Shunpo: black-red copies, flat speed lines, a sharp cut of sound
      this.ghost(e.f, e.fromX, feetFrom, ICHIGO_DARK, 0.85, 0.42, false);
      this.ghost(e.f, lerp(e.fromX, e.toX, 0.45), lerp(feetFrom, feetTo, 0.45), ICHIGO_RED, 0.6, 0.32, true);
      const ang = Math.atan2(e.toY - e.fromY, e.toX - e.fromX);
      const nx = -Math.sin(ang);
      const ny = Math.cos(ang);
      this.shape(0.32, true, (g, p) => {
        const a = 1 - p;
        for (let i = 0; i < 7; i++) {
          const off = (i - 3) * 4 + (hash(i * 3) - 0.5) * 3;
          const s = 0.1 + hash(i) * 0.3;
          const ex = lerp(e.fromX, e.toX, Math.min(1, s + 0.6 + p * 0.4));
          const ey = lerp(e.fromY, e.toY, Math.min(1, s + 0.6 + p * 0.4));
          line(g, lerp(e.fromX, e.toX, s + p * 0.5) + nx * off, lerp(e.fromY, e.toY, s + p * 0.5) + ny * off, ex + nx * off, ey + ny * off, i % 2 ? ICHIGO_RED : ICHIGO_DARK, a, i === 3 ? 2 : 1);
        }
        disc(g, e.toX, e.toY, 7 * (1 - p), ICHIGO_RED, a * 0.8);
      });
      this.sfx('shunpo', 0.75, rnd(0.95, 1.1));
      if (chain >= 2) this.text.popText(e.toX, e.toY - 22, `x${chain}`, ICHIGO_RED, 1.6, 0.7);
      return;
    }
    if (f.hero === 'goku') {
      // Instant Transmission: a copy left behind, a light flash at both ends, the chain count
      const c = formLevel(f) > 0 ? hexToNum(formFx('goku', formLevel(f)).aura[0]) : 0xffd84a;
      this.ghost(e.f, e.fromX, feetFrom, c, 0.75, 0.4, true);
      this.shape(0.3, true, (g, p) => {
        const a = 1 - p;
        for (const [x, y] of [[e.fromX, e.fromY], [e.toX, e.toY]] as const) {
          rect(g, x - 1, y - 26 * (1 - p), 2, 52 * (1 - p), WHITE, a);
          rect(g, x - 14 * (1 - p), y - 1, 28 * (1 - p), 2, WHITE, a);
          disc(g, x, y, 9 * (1 - p * 0.6), c, a * 0.5);
          ring(g, x, y, 6 + 20 * ease(p), c, a, 1, 2);
        }
      });
      if (chain >= 2) this.text.popText(e.toX, e.toY - 24, `x${chain}!`, c, chain >= 3 ? 2.2 : 1.8, 0.8);
    }
  }

  /** Ichigo's rising slash (air launch): a red crescent cut */
  private slash(x: number, y: number, facing: number, dark: boolean): void {
    const cols: [number, number, number] = dark ? [ICHIGO_DARK, ICHIGO_RED, 0xff7a6a] : [0x2a5a8a, 0x9fe0ff, WHITE];
    this.shape(0.3, true, (g, p) => crescent(g, x + facing * 6, y - 10 * p, -Math.PI / 2 + facing * 0.6, 16 + 10 * ease(p), cols, 1 - p));
  }

  private slingPoof(e: Extract<SimEvent, { t: 'slingChain' }>, w: World): void {
    const f = w.fighters[e.f];
    const naruto = f?.hero === 'naruto';
    const c0 = naruto ? 0xffa02a : 0xff5a4a;
    // the clone that threw him goes POOF (Naruto) / a steam burst (Luffy)
    for (let i = 0; i < 14; i++) {
      const a = rnd(0, TAU);
      const sp = rnd(30, 110);
      this.fx.spawn({ frame: i % 3 ? 'puff6' : 'puff4', x: e.x + rnd(-4, 4), y: e.y + rnd(-4, 4), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, drag: 3, life: rnd(0.4, 0.7), s0: 0.8, s1: 2.2, a0: 0.95, a1: 0, tint: i % 4 === 0 ? c0 : WHITE, depth: 63 });
    }
    this.shape(0.4, true, (g, p) => {
      ring(g, e.x, e.y, 8 + 52 * ease(p), c0, 1 - p, 1, 3);
      ring(g, e.x, e.y, 4 + 36 * ease(p), WHITE, 1 - p, 1, 2);
    });
    if (naruto) this.text.floatText(e.x, e.y - 8, 'POOF!', WHITE, false);
  }

  private slingClash(x: number, y: number, cam: MomentCam | null): void {
    const cols = [WHITE, 0xffd05a, 0xff6a4a, 0x7fd8ff];
    this.shape(0.6, true, (g, p) => {
      const a = 1 - p;
      disc(g, x, y, 40 * (1 - p * 3), WHITE, 1 - p * 4);
      for (let i = 0; i < 3; i++) {
        const q = clamp01((p - i * 0.08) / 0.8);
        if (q > 0 && q < 1) ring(g, x, y, 12 + 150 * ease(q), cols[i + 1], 1 - q, 1, 4 - i);
      }
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * TAU + hash(i) * 0.2;
        const r0 = 16 + 40 * ease(p);
        const r1 = r0 + (40 + 60 * hash(i * 7)) * (1 - p * 0.5);
        taper(g, x + Math.cos(ang) * r0, y + Math.sin(ang) * r0, x + Math.cos(ang) * r1, y + Math.sin(ang) * r1, cols[i % 4], a, 4, 1);
      }
    });
    cam?.flash(70, 255, 255, 255);
  }

  private ultRelease(f: Fighter | undefined, cam: MomentCam | null): void {
    if (!f) return;
    const sx = f.x + f.facing * 2;
    const sy = f.y - SHOULDER_Y_STAND - 3;
    const ang = f.facing > 0 ? f.stretchAngle : Math.PI - f.stretchAngle;
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    this.shape(0.5, true, (g, p) => {
      const a = 1 - p;
      // speed lines along the punch, a burst ring at the shoulder
      for (let i = 0; i < 22; i++) {
        const off = (i - 10.5) * 6 + (hash(i * 5) - 0.5) * 4;
        const start = 20 + hash(i) * 40 + p * 90;
        const len = 50 + hash(i * 3) * 110;
        const x0 = sx + dx * start - dy * off;
        const y0 = sy + dy * start + dx * off;
        line(g, x0, y0, x0 + dx * len, y0 + dy * len, i % 3 ? WHITE : 0xffd05a, a * (1 - Math.abs(off) / 80), Math.abs(off) < 20 ? 2 : 1);
      }
      ring(g, sx, sy, 8 + 50 * ease(p), 0xff6a4a, a, 1, 3);
      disc(g, sx, sy, 16 * (1 - p * 2), WHITE, 1 - p * 2);
    });
    cam?.flash(80, 255, 230, 180);
  }

  private bigBoing(e: Extract<SimEvent, { t: 'reflect' }>, w: World): void {
    const v = w.fighters[e.victim];
    if (v) {
      const fid = e.victim;
      // the giant rubber inflate: a balloon belly swells around him, wobbles and snaps back
      this.shape(0.55, true, (g, p) => {
        const f = this.world.fighters[fid];
        if (!f) return;
        const sw = Math.sin(Math.min(1, p / 0.55) * Math.PI) * (1 + 0.2 * Math.sin(p * 40) * (1 - p));
        const r = 30 * sw;
        const cx = f.x + f.facing * 4;
        const cy = f.y - 12;
        disc(g, cx, cy, r + 2, INK, 0.95, 0.85);
        disc(g, cx, cy, r, SKIN, 1, 0.85);
        disc(g, cx - r * 0.35, cy - r * 0.35, Math.max(1, r * 0.25), WHITE, 0.8);
        rect(g, cx - r * 0.6, cy + r * 0.25, r * 1.2, 2, 0xd8a880, 0.8);
      });
    }
    // the ult turns around: track it and draw a bright trail on its way back
    for (const b of w.bullets) {
      if (!b.active || b.tier < 1 || Math.hypot(b.x - e.x, b.y - e.y) > 80) continue;
      this.hot.push({ b, serial: b.serial, pts: [], age: 0 });
    }
    this.shape(0.45, true, (g, p) => {
      for (let i = 0; i < 4; i++) {
        const q = clamp01((p - i * 0.07) / 0.8);
        if (q > 0 && q < 1) ring(g, e.x, e.y, 10 + 110 * ease(q), i % 2 ? WHITE : 0xffd05a, 1 - q, 0.9, 3);
      }
    });
  }

  // ---------------------------------------------------------------- per frame
  sync(alpha: number, dt: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    b.clear();
    fr.clear();
    for (const g of this.ghosts) {
      if (g.life <= 0) continue;
      g.life -= dt;
      if (g.life <= 0) g.rt.setVisible(false);
      else g.rt.setAlpha(g.a0 * (g.life / g.max));
    }
    for (let i = this.shapes.length - 1; i >= 0; i--) {
      const s = this.shapes[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.shapes.splice(i, 1);
        continue;
      }
      s.draw(s.front ? fr : b, s.age / s.life);
    }
    const w = this.world;
    for (const f of w.fighters) {
      if (!f.alive || f.gone) {
        this.trails.delete(f.id);
        continue;
      }
      const x = lerp(f.px, f.x, alpha);
      const y = lerp(f.py, f.y, alpha);
      if (f.hero === 'goku' && autoDodgeForm(f.hero, formLevel(f))) this.uiAura(f, x, y, dt, time);
      if (f.hero === 'luffy' && f.state === 'special' && f.specialKind === 'ultCharge') this.ultTelegraph(f, x, y, dt, time);
      this.slingTrail(f, x, y);
      this.hurtDrops(f, x, y, dt);
    }
    this.getsuga(dt, time);
    this.hotTrails(dt);
  }

  /** Ultra Instinct: a calm silver flame with blue-silver wisps flowing up, a few star glints. */
  private uiAura(f: Fighter, x: number, y: number, dt: number, time: number): void {
    const b = this.back;
    for (let i = 0; i < 6; i++) {
      const off = (i - 2.5) * 5;
      const h = 30 + 8 * Math.sin(time * 3 + i * 1.7);
      const pts: [number, number][] = [];
      for (let j = 0; j <= 10; j++) {
        const p = j / 10;
        pts.push([x + off * (1 - p * 0.6) + Math.sin(time * 4 + i * 2 + p * 5) * 3 * p, y - p * h]);
      }
      for (let j = 1; j < pts.length; j++) {
        const p = j / pts.length;
        line(b, pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], i % 2 ? SILVER : SILVER_BLUE, 0.55 * (1 - p), p < 0.4 ? 2 : 1);
      }
    }
    disc(b, x, y - 13, 11, SILVER, 0.12, 1.5);
    if (dt > 0 && Math.random() < dt * 14) {
      this.fx.spawn({ frame: 'p1', x: x + rnd(-12, 12), y: y - rnd(0, 26), vy: -rnd(15, 35), life: rnd(0.5, 0.9), a0: 1, a1: 0, tint: Math.random() < 0.5 ? WHITE : SILVER_BLUE, add: true, depth: 63 });
    }
    if (dt > 0 && Math.random() < dt * 2.5) {
      const sx = x + rnd(-16, 16);
      const sy = y - rnd(6, 34);
      this.shape(0.35, true, (g, p) => {
        const r = 4 * Math.sin(p * Math.PI);
        rect(g, sx - r, sy, r * 2 + 1, 1, WHITE, 1);
        rect(g, sx, sy - r, 1, r * 2 + 1, WHITE, 1);
      });
    }
  }

  /** Luffy's ultimate telegraph: the haki aura, steam, the twist, the swelling fist up behind him and a charge ring. */
  private ultTelegraph(f: Fighter, x: number, y: number, dt: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    const p = Math.max(0, f.charge);
    const cy = y - 12;
    // haki aura: dark red flames licking up
    for (let i = 0; i < 7; i++) {
      const off = (i - 3) * 5;
      tongue(b, x + off, y + 2, (12 + 26 * p) * (0.7 + 0.3 * Math.sin(time * 16 + i * 2)), 7, i % 2 ? 0x2a0a10 : 0xb0202a, 0.75, time * 10 + i);
    }
    // the body twist: curved motion lines around the torso
    for (let i = 0; i < 3; i++) {
      const r = 10 + i * 4;
      arc(fr, x, cy, r, Math.PI * (0.15 + i * 0.1) + (f.facing > 0 ? 0 : Math.PI * 0.5), Math.PI * 0.55, WHITE, 0.5 * p, 1);
    }
    // the left hand gripping the right shoulder
    rect(fr, x + f.facing * 2 - 2, y - SHOULDER_Y_STAND - 2, 4, 4, INK, 1);
    rect(fr, x + f.facing * 2 - 1, y - SHOULDER_Y_STAND - 1, 2, 2, SKIN, 1);
    // the fist, up and back at the end of the stretched arm, swelling with haki
    const ang = f.facing > 0 ? f.stretchAngle : Math.PI - f.stretchAngle;
    const len = f.w / 2 + f.stretchLen;
    const fx = x + f.facing * 2 + Math.cos(ang) * len;
    const fy = y - SHOULDER_Y_STAND + 1 + Math.sin(ang) * len;
    const r = 4 + 10 * p + Math.sin(time * 30) * p;
    disc(b, fx, fy, r + 6, 0xb0202a, 0.35 + 0.3 * p);
    disc(fr, fx, fy, r * 0.5, WHITE, 0.4 + 0.4 * Math.sin(time * 24) ** 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + time * 6;
      const d = r + 4 + ((time * 3 + i * 0.17) % 1) * 10;
      rect(fr, fx + Math.cos(a) * d, fy + Math.sin(a) * d, 2, 2, i % 2 ? 0xff6a4a : 0xffd05a, 0.9);
    }
    // the charge ring: an inward pulse and a filling arc (a clear timer)
    ring(b, x, cy, 12 + 46 * (1 - ((time * 2.5) % 1)), 0xffd05a, 0.6, 1, 2);
    arc(fr, x, cy, 26, -Math.PI / 2, TAU * p, 0xffd05a, 0.95, 3);
    ring(fr, x, cy, 26, INK, 0.35, 1, 1);
    if (dt > 0 && Math.random() < dt * 30) {
      this.fx.spawn({ frame: Math.random() < 0.5 ? 'puff4' : 'puff6', x: x + rnd(-8, 8), y: cy + rnd(-6, 6), vx: rnd(-30, 30), vy: -rnd(30, 70), drag: 1, life: rnd(0.4, 0.7), s0: 0.6, s1: 1.6, a0: 0.6, a1: 0, tint: Math.random() < 0.4 ? 0xff9ac0 : WHITE, depth: 63 });
    }
  }

  /** Battle damage: now and then a sweat drop (and at the worse level a blood drop) falls from the head. */
  private hurtDrops(f: Fighter, x: number, y: number, dt: number): void {
    const lv = damageLevel(f);
    if (!lv || dt <= 0 || Math.random() > dt * 0.9 * lv) return;
    const blood = lv === 2 && Math.random() < 0.4;
    this.fx.spawn({ frame: 'p1', x: x + rnd(-4, 4), y: y - 18 - rnd(0, 3), vx: rnd(-15, 15), vy: rnd(-30, 0), g: 380, life: 0.45, a0: 1, a1: 0.6, tint: blood ? 0xa8161e : 0xbfe4ff, collide: true, depth: 62 });
  }

  /** A thick fading trail behind a flying slingshot. */
  private slingTrail(f: Fighter, x: number, y: number): void {
    let pts = this.trails.get(f.id);
    if (slingFlying(f)) {
      if (!pts) this.trails.set(f.id, (pts = []));
      pts.push([x, y - 12]);
      if (pts.length > 14) pts.shift();
    } else if (pts) {
      pts.shift();
      if (!pts.length) this.trails.delete(f.id);
    }
    if (!pts || pts.length < 2) return;
    const naruto = f.hero === 'naruto';
    const c0 = naruto ? 0xff8a1a : 0xd0202a;
    const c1 = naruto ? 0xffe06a : 0xffd0a0;
    const n = pts.length;
    for (let i = 1; i < n; i++) {
      const p = i / n;
      taper(this.back, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], c0, 0.35 + 0.5 * p, 2 + 9 * p, 2 + 9 * p);
      taper(this.back, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], c1, 0.5 + 0.5 * p, 1 + 4 * p, 1 + 4 * p);
    }
  }

  /** Getsuga Tensho: a big crescent of blue-white (black-red in his forms) energy, trailing sparks, a scar on the ground below. */
  private getsuga(dt: number, time: number): void {
    const w = this.world;
    for (const bl of w.bullets) {
      if (!bl.active || bl.weapon !== 'ichigo:second') continue;
      const dark = bl.form >= 1;
      const cols: [number, number, number] = dark ? [ICHIGO_DARK, ICHIGO_RED, 0xff8a7a] : [0x2a5a8a, 0x9fe0ff, WHITE];
      const ang = Math.atan2(bl.vy, bl.vx);
      const r = 14 + bl.size * 1.6;
      crescent(this.front, bl.x, bl.y, ang, r * (1 + 0.04 * Math.sin(time * 40)), cols, 0.95);
      if (dt > 0) {
        for (let i = 0; i < 2; i++) {
          const u = ang + rnd(-1.1, 1.1);
          this.fx.spawn({ frame: 'p2', x: bl.x - Math.cos(ang) * r * 0.5 + Math.cos(u) * r, y: bl.y - Math.sin(ang) * r * 0.5 + Math.sin(u) * r, vx: -bl.vx * 0.15 + rnd(-20, 20), vy: -bl.vy * 0.15 + rnd(-20, 20), life: rnd(0.25, 0.45), a0: 1, a1: 0, tint: Math.random() < 0.5 ? cols[1] : cols[2], add: !dark, depth: 61 });
        }
      }
      // a scar on the ground right under the wave
      const gy = Math.floor((bl.y + r * 0.9) / TILE) * TILE;
      if (w.map.solidAtPx(bl.x, bl.y + r * 0.9) && !w.map.solidAtPx(bl.x, gy - 2)) {
        const last = this.lastScar.get(bl) ?? -99;
        if (Math.abs(bl.x - last) >= 4) {
          this.lastScar.set(bl, bl.x);
          this.scars.push({ x: bl.x, y: gy, c: dark ? ICHIGO_RED : 0x7fd8ff, age: 0 });
        }
      }
    }
    for (let i = this.scars.length - 1; i >= 0; i--) {
      const s = this.scars[i];
      s.age += dt;
      if (s.age > 2.6) {
        this.scars.splice(i, 1);
        continue;
      }
      const a = 1 - s.age / 2.6;
      rect(this.front, s.x - 2, s.y - 1, 5, 2, INK, 0.8 * a);
      rect(this.front, s.x - 2, s.y - 2, 5, 1, s.c, a * (s.age < 0.4 ? 1 : 0.6));
    }
    if (this.lastScar.size > 20) this.lastScar.clear();
  }

  /** A bounced ultimate flies home with a bright, thick trail. */
  private hotTrails(dt: number): void {
    for (let i = this.hot.length - 1; i >= 0; i--) {
      const h = this.hot[i];
      h.age += dt;
      const live = h.b.active && h.b.serial === h.serial && h.age < 1.8;
      if (live) {
        h.pts.push([h.b.x, h.b.y]);
        if (h.pts.length > 20) h.pts.shift();
      } else {
        h.pts.shift();
        if (!h.pts.length) {
          this.hot.splice(i, 1);
          continue;
        }
      }
      const n = h.pts.length;
      for (let j = 1; j < n; j++) {
        const p = j / n;
        taper(this.back, h.pts[j - 1][0], h.pts[j - 1][1], h.pts[j][0], h.pts[j][1], 0xffd05a, 0.4 + 0.5 * p, 3 + 12 * p, 3 + 12 * p);
        taper(this.back, h.pts[j - 1][0], h.pts[j - 1][1], h.pts[j][0], h.pts[j][1], WHITE, 0.6 + 0.4 * p, 1 + 5 * p, 1 + 5 * p);
      }
    }
  }
}
