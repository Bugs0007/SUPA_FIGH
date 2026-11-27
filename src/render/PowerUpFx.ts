import type Phaser from 'phaser';
import { formFx } from '../art/heroArt';
import { hexToNum } from '../art/palette';
import { audio } from '../audio/AudioManager';
import { HEROES, POWER_UP } from '../sim/data/heroes';
import type { SimEvent } from '../sim/events';
import type { Fighter } from '../sim/fighter';
import type { World } from '../sim/world';
import type { FighterView } from './FighterView';
import { jirenPowerUpRelease, jirenPowerUpWindup } from './JirenFx';
import type { Fx } from './Fx';

/**
 * The manual power-up (BLOCK + PUNCH) as a short anime transformation, visual only.
 * Windup (0.8 s, read from the fighter's stateTime): energy converges, a hero-specific charge
 * (Naruto chakra swirl + seal, Sasuke black flames + lightning + eye cut-in, Luffy gears, Goku aura + rising rocks).
 * Burst (event 'burst'): flash, light pillar, shockwaves, the form name pop and a hero-specific release.
 * Sizes are big on purpose: clips are often framed at full-map zoom.
 */

type G = Phaser.GameObjects.Graphics;
type PowerUpEvent = Extract<SimEvent, { t: 'powerUp' }>;
type Style = 'naruto' | 'sasuke' | 'luffy' | 'goku' | 'ui' | 'ichigo' | 'jiren' | 'generic';

export interface PowerUpCam {
  addTrauma(v: number): void;
  flash(ms: number, r: number, g: number, b: number): void;
  pushIn?(x: number, y: number, amount: number, duration: number): void;
}

interface TextSink {
  popText(x: number, y: number, text: string, color: number, scale?: number, life?: number): void;
  floatText(x: number, y: number, text: string, color: number, big?: boolean): void;
}

interface Seq {
  hero: string;
  style: Style;
  level: number;
  c0: number;
  c1: number;
  age: number;
  /** seconds since the burst, -1 while winding up */
  burst: number;
  /** beats already played (Luffy bounces / drums) */
  beat: number;
  drums: number[];
  cam: PowerUpCam | null;
  /** burst position (the fighter can be thrown around afterwards; the pillar stays) */
  bx: number;
  by: number;
}

const STYLE: Record<string, Style> = { naruto: 'naruto', sasuke: 'sasuke', luffy: 'luffy', goku: 'goku', vegeta: 'goku', jiren: 'jiren', ichigo: 'ichigo' };
/** Goku's Ultra Instinct form has its own calm style */
/** a form with the Ultra Instinct auto dodge (keyed by the form flag, not by its index) */
export const autoDodgeForm = (hero: string, level: number): boolean => level > 0 && !!HEROES[hero]?.forms[level - 1]?.autoDodge;
const styleFor = (hero: string, level: number): Style => (autoDodgeForm(hero, level) ? 'ui' : STYLE[hero] ?? 'generic');
const CALL: Record<string, readonly string[]> = {
  naruto: ['THREE-TAIL CLOAK!', 'FOUR-TAIL CLOAK!', 'SIX-TAIL FORM!', 'KURAMA MODE!'],
  sasuke: ['SHARINGAN!', 'CURSE MARK!', 'MANGEKYO SHARINGAN!', 'RINNEGAN!'],
  luffy: ['GEAR SECOND!', 'GEAR THIRD!', 'GEAR FOURTH!', 'GEAR FIFTH!'],
  ichigo: ['BANKAI! TENSA ZANGETSU!', 'HOLLOW MASK!', 'FULL HOLLOW!', 'HORN OF SALVATION!'],
};
const SOUND: Record<Style, [string, string]> = {
  naruto: ['puNarutoCharge', 'puNarutoBurst'],
  sasuke: ['puSasukeCharge', 'puSasukeBurst'],
  luffy: ['puLuffyCharge', 'puLuffyBurst'],
  goku: ['puGokuCharge', 'puGokuBurst'],
  ui: ['puUiCharge', 'puUiBurst'],
  ichigo: ['puIchigoCharge', 'puIchigoBurst'],
  jiren: ['puGokuCharge', 'puGokuBurst'],
  generic: ['powerCharge', 'powerBurst'],
};
/** how long the burst layer lasts (s) */
const AFTER = 1.05;
/** Gear Fifth drum beats (seconds into the windup): ba-dum ... ba-dum */
const DRUMS = [0.02, 0.15, 0.42, 0.55];
/** Gear Fourth bounces (seconds into the windup) */
const BOUNCES = [0.08, 0.3, 0.52, 0.7];

const TAU = Math.PI * 2;
const WHITE = 0xffffff;
const INK = 0x140f1c;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (p: number) => 1 - (1 - clamp01(p)) ** 3;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const emit = (rate: number, dt: number) => Math.floor(rate * dt + Math.random());

export function powerUpCall(hero: string, level: number): string {
  return CALL[hero]?.[level - 1] ?? `${HEROES[hero]?.forms[level - 1]?.name ?? 'POWER UP'}!`;
}

// ------------------------------------------------------------------ pixel helpers (whole pixels at every zoom)
function rect(g: G, x: number, y: number, w: number, h: number, c: number, a: number): void {
  if (a <= 0.01) return;
  g.fillStyle(c, Math.min(1, a)).fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

/** Filled pixel ellipse, row by row (ry = vertical squash). */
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

function line(g: G, x0: number, y0: number, x1: number, y1: number, c: number, a: number, w = 2): void {
  if (a <= 0.01) return;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(1, w * 0.7)));
  g.fillStyle(c, Math.min(1, a));
  for (let i = 0; i <= n; i++) {
    const p = i / n;
    g.fillRect(Math.round(x0 + (x1 - x0) * p - w / 2), Math.round(y0 + (y1 - y0) * p - w / 2), w, w);
  }
}

/** Jagged lightning between two points (the seed picks the zigzag). */
function bolt(g: G, x0: number, y0: number, x1: number, y1: number, c: number, a: number, seed: number, w = 2): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  let px = x0;
  let py = y0;
  for (let i = 1; i <= 6; i++) {
    const p = i / 6;
    const off = i === 6 ? 0 : (hash(seed + i * 13) - 0.5) * len * 0.4;
    const qx = x0 + dx * p + nx * off;
    const qy = y0 + dy * p + ny * off;
    line(g, px, py, qx, qy, c, a, w);
    px = qx;
    py = qy;
  }
}

/** A pointed flame tongue rising from `base`. */
function tongue(g: G, x: number, base: number, h: number, w: number, c: number, a: number, phase: number): void {
  const rows = Math.max(2, Math.round(h));
  for (let i = 0; i < rows; i += 2) {
    const p = i / rows;
    const ww = Math.max(1, w * (1 - p) ** 0.8);
    const sway = Math.sin(phase + p * 5) * p * w * 0.6;
    rect(g, x + sway - ww / 2, base - i - 2, ww, 2, c, a * (1 - p * 0.3));
  }
}

/** A spike that shoots out from (cx, cy) along `ang` (radial flame / lightning burst). */
function spike(g: G, cx: number, cy: number, ang: number, r0: number, r1: number, c: number, a: number, w: number): void {
  const steps = Math.max(2, Math.ceil((r1 - r0) / 2));
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    const r = r0 + (r1 - r0) * p;
    const ww = Math.max(1, Math.round(w * (1 - p * 0.85)));
    rect(g, cx + Math.cos(ang) * r - ww / 2, cy + Math.sin(ang) * r - ww / 2, ww, ww, c, a);
  }
}

/** Dragon Ball style aura: a body glow and flame tongues licking upward. */
function aura(g: G, x: number, feet: number, w: number, h: number, c0: number, c1: number, a: number, time: number): void {
  disc(g, x, feet - h * 0.42, w, c0, a * 0.3, (h * 0.5) / w);
  for (let i = 0; i < 7; i++) {
    const off = (i - 3) / 3;
    const th = h * (0.78 + 0.22 * Math.sin(time * 13 + i * 2.1)) * (1 - Math.abs(off) * 0.35);
    tongue(g, x + off * w * 0.8, feet, th, w * 0.55, c0, a * 0.55, time * 9 + i);
  }
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) / 1.5;
    tongue(g, x + off * w * 0.42, feet, h * 0.62 * (0.8 + 0.2 * Math.sin(time * 17 + i)), w * 0.4, c1, a * 0.6, time * 11 + i * 1.3);
  }
}

/** Manga focus lines closing in on the fighter. */
function focusLines(g: G, cx: number, cy: number, k: number, c: number, a: number, time: number): void {
  const seed = Math.floor(time * 20);
  for (let i = 0; i < 30; i++) {
    const t = (TAU * (i + hash(seed + i * 7) * 0.7)) / 30;
    const r0 = 58 + (1 - k) * 30 + hash(seed * 3 + i) * 16;
    const r1 = r0 + 16 + hash(i + seed * 5) * 34;
    line(g, cx + Math.cos(t) * r0, cy + Math.sin(t) * r0 * 0.75, cx + Math.cos(t) * r1, cy + Math.sin(t) * r1 * 0.75, c, a, 2);
  }
}

// ------------------------------------------------------------------ the effect
export class PowerUpFx {
  private back: G;
  private front: G;
  private cut: G;
  private seqs = new Map<number, Seq>();

  constructor(
    scene: Phaser.Scene,
    private world: World,
    private views: FighterView[],
    private fx: Fx,
    private text: TextSink,
  ) {
    this.back = scene.add.graphics().setDepth(38);
    this.front = scene.add.graphics().setDepth(62);
    this.cut = scene.add.graphics().setDepth(74);
  }

  destroy(): void {
    this.seqs.clear();
    this.back.destroy();
    this.front.destroy();
    this.cut.destroy();
  }

  /** A power-up sequence is playing for this fighter (Juice then skips the plain form-name text). */
  active(fid: number): boolean {
    return this.seqs.has(fid);
  }

  handle(e: PowerUpEvent, cam: PowerUpCam | null): void {
    const level = Math.max(1, e.level);
    const style = styleFor(e.hero, level);
    if (e.phase === 'start') {
      const c = formFx(e.hero, level).aura;
      this.seqs.set(e.f, { hero: e.hero, style, level, c0: hexToNum(c[0]), c1: hexToNum(c[1]), age: 0, burst: -1, beat: 0, drums: [], cam, bx: e.x, by: e.y });
      audio.play(SOUND[style][0], { volume: 0.9 });
      cam?.pushIn?.(e.x, e.y - 14, 0.24, POWER_UP.windup + 0.5);
      cam?.addTrauma(0.08);
      return;
    }
    let s = this.seqs.get(e.f);
    if (!s) {
      const c = formFx(e.hero, level).aura;
      s = { hero: e.hero, style, level, c0: hexToNum(c[0]), c1: hexToNum(c[1]), age: POWER_UP.windup, burst: -1, beat: 9, drums: [], cam, bx: e.x, by: e.y };
      this.seqs.set(e.f, s);
    }
    s.level = level;
    s.style = style;
    const c = formFx(e.hero, level).aura;
    s.c0 = hexToNum(c[0]);
    s.c1 = hexToNum(c[1]);
    s.burst = 0;
    s.bx = e.x;
    s.by = e.y;
    this.burstOnce(e.f, s, e.x, e.y, cam);
  }

  private burstOnce(fid: number, s: Seq, x: number, feet: number, cam: PowerUpCam | null): void {
    const fx = this.fx;
    const cy = feet - 12;
    const tint = s.style === 'luffy' && s.level === 4 ? WHITE : s.c0;
    cam?.flash(90, (tint >> 16) & 255, (tint >> 8) & 255, tint & 255);
    cam?.addTrauma(s.style === 'ui' ? 0.12 : 0.45 + s.level * 0.05);
    audio.play(SOUND[s.style][1], { volume: 1, priority: true });
    const lum = (c: number) => ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11;
    const textColor = s.style === 'luffy' && s.level === 4 ? WHITE : lum(s.c0) < 110 ? s.c1 : s.c0;
    // big, but never wider than a close camera view (about 260 px of world)
    const call = powerUpCall(s.hero, s.level);
    this.text.popText(x, feet - 44, call, textColor, Math.min(s.level >= 4 ? 2.6 : 2.2, 260 / (call.length * 8)), 1.5);


    fx.spawn({ frame: 'glowBig', x, y: cy, life: 0.35, s0: 3, s1: 7, a0: 0.9, a1: 0, tint: s.c1, add: true, depth: 64 });
    fx.spawn({ frame: 'ring', x, y: cy, life: 0.45, s0: 0.5, s1: 9, a0: 1, a1: 0, tint: WHITE, add: true, depth: 64 });
    fx.sparks(x, cy, 0, -1, 26 + s.level * 4, s.c1, 320);
    const view = this.views[fid];
    switch (s.style) {
      case 'naruto':
        for (let i = 0; i < 18; i++) fx.flame(x + rnd(-14, 14), feet - rnd(0, 20), 1.4, rnd(-120, 120));
        break;
      case 'sasuke':
        for (let i = 0; i < 18; i++) {
          const t = rnd(0, TAU);
          fx.spawn({ frame: 'puff4', x, y: cy, vx: Math.cos(t) * rnd(90, 180), vy: Math.sin(t) * rnd(60, 140), drag: 3, life: 0.6, s0: 1.2, s1: 0.2, a0: 0.95, a1: 0, tint: i % 2 ? INK : s.c0, depth: 63 });
        }
        break;
      case 'luffy': {
        const pink = s.level === 4 ? WHITE : s.level === 3 ? 0x6a5a62 : 0xff9ac0;
        const n = s.level === 3 ? 26 : 22;
        for (let i = 0; i < n; i++) {
          const t = s.level === 3 ? (i % 2 ? 0 : Math.PI) + rnd(-0.25, 0.25) : rnd(0, TAU);
          const sp = rnd(110, 210);
          fx.spawn({ frame: 'puff6', x: x + rnd(-6, 6), y: s.level === 3 ? feet - 4 : cy, vx: Math.cos(t) * sp, vy: Math.sin(t) * sp * 0.7 - 20, drag: 2.6, life: 0.8, s0: 1, s1: 2.4, a0: 0.9, a1: 0, tint: i % 3 ? pink : WHITE, depth: 63 });
        }
        if (s.level >= 3) view?.boing();
        if (s.level === 4) this.text.floatText(x + 22, feet - 30, 'HAHAHA!', WHITE, true);
        break;
      }
      case 'goku':
        for (let i = 0; i < 22; i++) {
          const t = -Math.PI / 2 + rnd(-1.3, 1.3);
          const sp = rnd(140, 280);
          fx.spawn({ frame: i % 3 ? 'p3' : 'p2', x: x + rnd(-10, 10), y: feet - 2, vx: Math.cos(t) * sp, vy: Math.sin(t) * sp, g: 500, life: 0.9, s0: rnd(1.2, 2.4), a0: 1, a1: 0.6, tint: [0x8a7a6a, 0x6a625a, 0xb0a090][i % 3], collide: true, bounce: 0.3, depth: 63 });
        }
        fx.dust(x, feet, 14, 60);
        break;
      case 'ui':
        // calm: star glints drifting out, no rocks, no shake
        for (let i = 0; i < 26; i++) {
          const t = rnd(0, TAU);
          const sp = rnd(30, 120);
          fx.spawn({ frame: i % 4 ? 'p1' : 'p2', x, y: cy, vx: Math.cos(t) * sp, vy: Math.sin(t) * sp - 20, drag: 1.5, life: rnd(0.6, 1.1), a0: 1, a1: 0, tint: i % 2 ? WHITE : 0x9fb8ff, add: true, depth: 64 });
        }
        break;
      case 'jiren':
        // rocks jump off the cracked ground; no golden flare
        for (let i = 0; i < 16; i++) {
          const t = -Math.PI / 2 + rnd(-1.1, 1.1);
          const sp = rnd(100, 220);
          fx.spawn({ frame: i % 3 ? 'p3' : 'p2', x: x + rnd(-12, 12), y: feet - 2, vx: Math.cos(t) * sp, vy: Math.sin(t) * sp, g: 500, life: 0.9, s0: rnd(1.2, 2.2), a0: 1, a1: 0.6, tint: [0x8a7a6a, 0x6a625a, 0xb0a090][i % 3], collide: true, bounce: 0.3, depth: 63 });
        }
        fx.dust(x, feet, 12, 60);
        break;
      case 'ichigo':
        for (let i = 0; i < 20; i++) {
          const t = -Math.PI / 2 + rnd(-1.4, 1.4);
          const sp = rnd(120, 260);
          fx.spawn({ frame: 'puff4', x: x + rnd(-6, 6), y: cy, vx: Math.cos(t) * sp, vy: Math.sin(t) * sp, drag: 2.5, life: 0.6, s0: 1.2, s1: 0.3, a0: 0.95, a1: 0, tint: i % 2 ? INK : 0xd0202a, depth: 63 });
        }
        if (s.level === 3) this.text.floatText(x, feet - 30, 'RAAAGH!', 0xd0202a, true);
        break;
      default:
        fx.motes(x, cy, 24, s.c0);
    }
  }

  sync(alpha: number, dt: number, time: number): void {
    this.back.clear();
    this.front.clear();
    this.cut.clear();
    for (const [fid, s] of this.seqs) {
      const f = this.world.fighters[fid];
      s.age += dt;
      if (s.burst >= 0) s.burst += dt;
      const winding = !!f && f.alive && f.state === 'special' && f.specialKind === 'powerUp' && s.burst < 0;
      if (!f || f.gone || s.burst > AFTER || (s.burst < 0 && !winding)) {
        this.seqs.delete(fid);
        continue;
      }
      const px = lerp(f.px, f.x, alpha);
      const py = lerp(f.py, f.y, alpha);
      if (s.burst < 0) {
        const k = clamp01(f.stateTime / POWER_UP.windup);
        this.windup(fid, s, f, px, py, k, dt, time);
      } else {
        this.release(s, f, px, py, s.burst, time);
      }
      if (s.style === 'naruto' || s.style === 'sasuke') this.eyeCut(s, px, py, time);
    }
  }

  // ---------------------------------------------------------------- windup
  private windup(fid: number, s: Seq, f: Fighter, px: number, py: number, k: number, dt: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    const cy = py - 12;
    const t = f.stateTime;
    // common: contracting ground rings, a growing core, energy converging, focus lines, a rising rumble
    ring(b, px, py - 1, 8 + 84 * (1 - k), s.c1, 0.85, 0.24, 3);
    ring(b, px, py - 1, 8 + 84 * ((1 - k + 0.45) % 1), s.c0, 0.5, 0.24, 2);
    disc(b, px, cy, 6 + 12 * k, s.c1, 0.12 + 0.25 * k, 1.2);
    focusLines(fr, px, cy, k, s.style === 'sasuke' ? 0xd8c8ff : WHITE, 0.08 + 0.16 * k, time);
    s.cam?.addTrauma(dt * (0.25 + 0.6 * k) * (s.style === 'ui' ? 0.15 : 1));
    if (dt > 0) {
      for (let n = emit(60 + 170 * k, dt); n > 0; n--) {
        const a = rnd(0, TAU);
        const r = rnd(40, 90);
        const sx = px + Math.cos(a) * r;
        const sy = cy + Math.sin(a) * r * 0.85;
        const life = rnd(0.25, 0.4);
        this.fx.spawn({ frame: Math.random() < 0.35 ? 'p3' : 'p2', x: sx, y: sy, vx: (px - sx) / life, vy: (cy - sy) / life, life, s0: 1, s1: 0.5, a0: 0.25, a1: 1, tint: Math.random() < 0.5 ? s.c0 : Math.random() < 0.5 ? s.c1 : WHITE, add: true, depth: 63 });
      }
    }
    switch (s.style) {
      case 'naruto': return this.narutoWindup(s, px, py, k, dt, time);
      case 'sasuke': return this.sasukeWindup(s, px, py, k, dt, time);
      case 'luffy': return this.luffyWindup(fid, s, f, px, py, k, t, dt, time);
      case 'goku': return this.gokuWindup(s, px, py, k, dt, time);
      case 'ui': return this.uiWindup(px, py, k, dt, time);
      case 'ichigo': return this.ichigoWindup(s, f, px, py, k, dt, time);
      case 'jiren': return jirenPowerUpWindup(b, fr, (o) => this.fx.spawn(o), s.level, px, py, k, dt, time);
      default:
        aura(b, px, py, 9 + 7 * k, 20 + 22 * k, s.c0, s.c1, 0.3 + 0.45 * k, time);
    }
  }

  /** Ultra Instinct: no strain at all. Silver wisps drift up, star glints gather, a still ring of light. */
  private uiWindup(px: number, py: number, k: number, dt: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    const SIL = 0xdfe8ff;
    const SB = 0x9fb8ff;
    for (let i = 0; i < 8; i++) {
      const off = (i - 3.5) * 5;
      const h = (20 + 30 * k) * (0.8 + 0.2 * Math.sin(time * 2.5 + i));
      for (let j = 1; j <= 10; j++) {
        const p0 = (j - 1) / 10;
        const p1 = j / 10;
        const wx = (p: number) => px + off * (1 - p * 0.5) + Math.sin(time * 3 + i * 2 + p * 5) * 3 * p;
        line(b, wx(p0), py - p0 * h, wx(p1), py - p1 * h, i % 2 ? SIL : SB, (0.3 + 0.5 * k) * (1 - p1), p1 < 0.4 ? 2 : 1);
      }
    }
    ring(fr, px, py - 13, 30 - 8 * k, SIL, 0.25 + 0.4 * k, 1, 1);
    const seed = Math.floor(time * 6);
    for (let i = 0; i < 6; i++) {
      const a = hash(seed * 7 + i) * TAU;
      const r = 20 + hash(seed + i * 3) * 30;
      const sx = px + Math.cos(a) * r;
      const sy = py - 13 + Math.sin(a) * r;
      const s = 1 + Math.round(2 * k * hash(i + seed));
      rect(fr, sx - s, sy, s * 2 + 1, 1, WHITE, 0.9);
      rect(fr, sx, sy - s, 1, s * 2 + 1, WHITE, 0.9);
    }
    if (dt > 0 && Math.random() < dt * 20) this.fx.spawn({ frame: 'p1', x: px + rnd(-14, 14), y: py - rnd(0, 20), vy: -rnd(15, 40), life: 0.8, a0: 1, a1: 0, tint: Math.random() < 0.5 ? WHITE : SB, add: true, depth: 63 });
  }

  /** Ichigo: Bankai's black-red reiatsu pillar, the Hollow mask forming, the Full Hollow roar, the Horn of Salvation's dark flames. */
  private ichigoWindup(s: Seq, f: Fighter, px: number, py: number, k: number, dt: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    const RED = 0xd0202a;
    // black and red reiatsu rising around him in every form
    for (let i = 0; i < 8; i++) {
      const off = (i - 3.5) * 5;
      const h = (12 + 30 * k) * (0.65 + 0.35 * Math.sin(time * 13 + i * 1.7)) * (s.level === 4 ? 1.4 : 1);
      tongue(b, px + off, py, h + 4, 8, INK, 0.9, time * 8 + i);
      tongue(b, px + off, py, h, 4, RED, 0.85, time * 8 + i);
    }
    if (s.level === 1) {
      // the reiatsu pillar spiralling up
      const w = 8 + 16 * k;
      rect(b, px - w / 2, py - 220, w, 220, INK, 0.55 * k);
      for (let j = 0; j < 24; j++) {
        const y = py - ((j * 10 + time * 160) % 220);
        const x = px + Math.sin(y * 0.08 + time * 6) * w * 0.5;
        rect(b, x - 2, y, 4, 3, RED, 0.8 * k);
      }
    } else if (s.level === 2 || s.level === 3) {
      // the Hollow mask grows over the face, white bone with red stripes
      const hx = px + f.facing * 1;
      const hy = py - 19;
      const m = ease(k * 1.3);
      const rows = Math.round(8 * m);
      for (let r = 0; r < rows; r++) rect(fr, hx - 4, hy - 4 + r, 8, 1, 0xf4f0e8, 1);
      if (rows > 3) {
        rect(fr, hx - 3, hy - 4, 1, rows, RED, 1);
        rect(fr, hx + 2, hy - 4, 1, rows, RED, 1);
        rect(fr, hx - 2, hy - 1, 2, 1, INK, 1);
        rect(fr, hx + 1, hy - 1, 2, 1, INK, 1);
      }
      if (s.level === 3) {
        // the roar building: shock rings from the head
        for (let i = 0; i < 3; i++) {
          const q = (time * 2 + i / 3) % 1;
          ring(fr, hx, hy, 6 + 40 * q, RED, (1 - q) * k, 1, 2);
        }
      }
    } else {
      // Horn of Salvation: tall dark flames and two horns of energy
      for (let i = 0; i < 5; i++) tongue(b, px + (i - 2) * 9, py, (30 + 40 * k) * (0.7 + 0.3 * Math.sin(time * 11 + i)), 10, INK, 0.9, time * 7 + i);
      for (const side of [-1, 1]) line(fr, px + side * 3, py - 24, px + side * (6 + 6 * k), py - 32 - 10 * k, RED, 0.9 * k, 2);
    }
    if (dt > 0 && Math.random() < dt * 25) this.fx.spawn({ frame: 'p2', x: px + rnd(-16, 16), y: py - rnd(0, 10), vy: -rnd(60, 120), life: 0.6, a0: 1, a1: 0, tint: Math.random() < 0.5 ? INK : RED, depth: 63 });
  }

  private narutoWindup(s: Seq, px: number, py: number, k: number, dt: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    const cy = py - 12;
    const ORANGE = 0xff8a1a;
    const GOLD = 0xffe06a;
    // three streams of orange chakra spiralling in
    const R = 74 * (1 - k * 0.65);
    for (let st = 0; st < 3; st++) {
      for (let j = 0; j < 40; j++) {
        const p = j / 40;
        const ang = -time * 7 + (st * TAU) / 3 + p * 4.2;
        const r = R * (1 - p) + 4;
        const x = px + Math.cos(ang) * r;
        const y = cy + Math.sin(ang) * r * 0.8;
        const g = Math.sin(ang) > 0 ? fr : b;
        const sz = 2 + Math.round((1 - p) * 2);
        rect(g, x - sz / 2, y - sz / 2, sz, sz, ORANGE, (0.45 + 0.5 * k) * (0.4 + 0.6 * p));
        if (j % 4 === 0) rect(g, x - 1, y - 1, 2, 2, GOLD, 0.9 * p);

      }
    }
    // the seal on the ground: a spiral with eight trigram ticks
    const sa = clamp01((k - 0.25) / 0.3);
    if (sa > 0) {
      const gy = py - 1;
      ring(b, px, gy, 34, GOLD, sa, 0.3, 2);
      for (let j = 0; j < 46; j++) {
        const p = j / 46;
        const ang = -time * 5 + p * TAU * 2.5;
        rect(b, px + Math.cos(ang) * p * 28, gy + Math.sin(ang) * p * 28 * 0.3, 2, 1, ORANGE, sa);
      }
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * TAU + time;
        const x = px + Math.cos(ang) * 42;
        const y = gy + Math.sin(ang) * 42 * 0.3;
        rect(b, x - 2, y - 1, 5, 1, GOLD, sa);
        rect(b, x - 2, y + 1, 2, 1, GOLD, sa);
        rect(b, x + 1, y + 1, 2, 1, GOLD, sa);
      }
    }
    // the cloak's flames start licking up
    const fa = clamp01((k - 0.5) / 0.35);
    if (fa > 0) {
      for (let i = 0; i < 6; i++) {
        const off = (i - 2.5) * 5;
        tongue(b, px + off, py, (12 + 22 * fa) * (0.7 + 0.3 * Math.sin(time * 15 + i * 2)), 6, s.c0, 0.75 * fa, time * 10 + i);
        tongue(fr, px + off * 0.6, py, (6 + 10 * fa) * (0.7 + 0.3 * Math.sin(time * 19 + i)), 3, i % 2 ? GOLD : ORANGE, 0.5 * fa, time * 12 + i);
      }
    }
    if (dt > 0 && Math.random() < dt * 30 * k) this.fx.flame(px + rnd(-10, 10), py - rnd(0, 10), 0.8, rnd(-20, 20));
  }

  private sasukeWindup(s: Seq, px: number, py: number, k: number, dt: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    const PURPLE = 0x8a4ad8;
    const LIGHT = 0xcfe6ff;
    // black and purple flames rising around him
    for (let i = 0; i < 8; i++) {
      const off = (i - 3.5) * 5.5;
      const h = (10 + 34 * k) * (0.65 + 0.35 * Math.sin(time * 14 + i * 1.9)) * (1 - Math.abs(off) / 40);
      tongue(b, px + off, py, h + 4, 8, INK, 0.85, time * 9 + i);
      tongue(b, px + off, py, h, 5, i % 2 ? PURPLE : 0x5a2a9a, 0.9, time * 9 + i);
      if (i % 3 === 0) tongue(b, px + off, py, h * 0.5, 2, s.c1, 0.7, time * 9 + i);
    }
    if (dt > 0) {
      for (let n = emit(26 + 50 * k, dt); n > 0; n--) {
        this.fx.spawn({ frame: Math.random() < 0.5 ? 'p3' : 'p2', x: px + rnd(-20, 20), y: py - rnd(0, 12), vx: rnd(-10, 10), vy: -rnd(50, 110), life: rnd(0.4, 0.7), a0: 1, a1: 0, tint: Math.random() < 0.45 ? INK : PURPLE, depth: 63 });
      }
    }
    // lightning crackle
    const seed = Math.floor(time * 24);
    const bolts = 1 + Math.floor(k * 5);
    for (let i = 0; i < bolts; i++) {
      if (hash(seed * 7 + i) < 0.3) continue;
      const a0 = hash(seed + i * 3) * TAU;
      const a1 = a0 + rnd(0.6, 1.6);
      const r0 = 6 + hash(seed + i) * 8;
      const r1 = 22 + k * 24 * hash(seed * 2 + i);
      const cy = py - 12;
      bolt(fr, px + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, px + Math.cos(a1) * r1, cy + Math.sin(a1) * r1 * 0.9, i % 2 ? LIGHT : WHITE, 0.95, seed * 31 + i, 2);
    }
  }

  private luffyWindup(fid: number, s: Seq, f: Fighter, px: number, py: number, k: number, t: number, dt: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    const cy = py - 12;
    const view = this.views[fid];
    const steam = (rate: number, tint: number) => {
      if (dt <= 0) return;
      for (let n = emit(rate, dt); n > 0; n--) {
        const side = Math.random() < 0.5 ? -1 : 1;
        this.fx.spawn({ frame: Math.random() < 0.5 ? 'puff4' : 'puff6', x: px + side * rnd(4, 9), y: cy + rnd(-8, 4), vx: side * rnd(15, 45), vy: -rnd(40, 80), drag: 1, life: rnd(0.5, 0.8), s0: 0.6, s1: 1.8, a0: 0.55, a1: 0, tint: Math.random() < 0.3 ? WHITE : tint, depth: 63 });
      }
    };
    if (s.level === 1) {
      // Gear Second: the pump, pink skin and steam pouring off
      disc(b, px, cy, 12 + 3 * Math.sin(time * 18), 0xff6a8a, 0.15 + 0.2 * k, 1.3);

      steam(30 + 70 * k, 0xff9ac0);
      for (let i = 0; i < 3; i++) {
        const x0 = px + (i - 1) * 7;
        for (let j = 0; j < 8; j++) rect(fr, x0 + Math.sin(time * 9 + j * 0.8 + i) * 2, cy - 12 - j * 3 - ((time * 40) % 3), 2, 2, WHITE, 0.45 * k * (1 - j / 8));
      }
    } else if (s.level === 2) {
      // Gear Third: thumb bitten, the bone balloon inflates beside him
      const r = 2 + 24 * ease(k) + Math.sin(time * 22) * k;
      const bx = px + f.facing * (8 + r * 0.95);
      const by = cy - 6 - r * 0.25;
      disc(fr, bx, by, r + 1.5, INK, 0.95, 0.92);
      disc(fr, bx, by, r, 0xf0c8a0, 1, 0.92);
      disc(fr, bx - r * 0.35, by - r * 0.35, Math.max(1, r * 0.22), WHITE, 0.8);
      if (dt > 0 && Math.random() < dt * 20) this.fx.spawn({ frame: 'puff2', x: px + f.facing * 4, y: cy - 6, vx: f.facing * 90, vy: rnd(-10, 10), life: 0.2, a0: 0.8, a1: 0, tint: WHITE, depth: 63 });
      steam(10 + 20 * k, 0xffb0c0);
    } else if (s.level === 3) {
      // Gear Fourth: haki-dark body bouncing like a ball, smoke on every landing
      if (s.beat < BOUNCES.length && t >= BOUNCES[s.beat]) {
        s.beat++;
        view?.boing();
        this.fx.smoke(px, py - 2, 6, 0x6a5a62);
        this.fx.dust(px, py, 6, 30);
        audio.play('boing', { volume: 0.4, pitch: 0.8 + s.beat * 0.08 });
      }
      aura(b, px, py, 10 + 5 * k, 20 + 16 * k, s.c0, s.c1, 0.35 + 0.4 * k, time);
      steam(16 + 30 * k, 0x8a7a80);
      const lastBounce = BOUNCES[Math.max(0, s.beat - 1)];
      const ra = clamp01(1 - (t - lastBounce) / 0.3);
      ring(b, px, py - 1, 10 + 40 * (1 - ra), 0xf08030, ra, 0.25, 2);
    } else {
      // Gear Fifth: the drums of liberation, white clouds swirling up, a laughing bounce
      if (s.beat < DRUMS.length && t >= DRUMS[s.beat]) {
        s.beat++;
        s.drums.push(t);
        view?.boing();
        audio.play('puDrum', { volume: 0.9, pitch: s.beat % 2 ? 1 : 1.15 });
        if (s.beat >= 3) this.text.floatText(px + rnd(-16, 16), py - 34, 'HA!', WHITE, s.beat === 4);
      }
      for (const d of s.drums) {
        const a = t - d;
        if (a > 0.55) continue;
        const p = a / 0.55;
        ring(fr, px, cy, 10 + 100 * ease(p), WHITE, 1 - p, 0.9, 3);
        ring(b, px, cy, 6 + 80 * ease(p), 0xd8c8ff, (1 - p) * 0.8, 0.9, 2);
      }
      for (let i = 0; i < 10; i++) {
        const ang = time * 3.2 + (i / 10) * TAU;
        const r = 34 - 14 * k + (i % 3) * 4;
        const x = px + Math.cos(ang) * r;
        const y = cy + 2 + Math.sin(ang) * r * 0.45 - k * 10 - (i % 2) * 6;
        const g = Math.sin(ang) > 0 ? fr : b;
        disc(g, x, y + 1, 4 + (i % 3), 0xb4a9ca, 0.85, 0.7);
        disc(g, x, y - 1, 4 + (i % 3), WHITE, 0.95, 0.7);
      }
    }
  }

  private gokuWindup(s: Seq, px: number, py: number, k: number, dt: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    // the ground cracks under him
    for (let i = 0; i < 4; i++) {
      const dir = i < 2 ? -1 : 1;
      const len = (12 + 46 * k) * (0.7 + 0.3 * hash(i));
      let x = px;
      let y = py;
      for (let j = 0; j < 5; j++) {
        const nx = px + dir * len * ((j + 1) / 5);
        const ny = py - 1 + (hash(i * 9 + j) - 0.5) * 2;
        line(b, x, y, nx, ny, INK, 0.7, 1);
        x = nx;
        y = ny;
      }
    }
    // rocks and debris float up
    if (dt > 0) {
      for (let n = emit(20 + 60 * k, dt); n > 0; n--) {
        const x = px + (Math.random() < 0.5 ? -1 : 1) * rnd(8, 70);
        this.fx.spawn({ frame: Math.random() < 0.6 ? 'p3' : 'p2', x, y: py - 1, vx: rnd(-8, 8), vy: -rnd(25, 70) * (0.6 + k), drag: 0.6, life: rnd(0.6, 1), s0: rnd(1, 2.4), a0: 1, a1: 0, tint: [0x8a7a6a, 0x6a625a, 0xb0a090][Math.floor(Math.random() * 3)], vr: rnd(-6, 6), depth: 63 });
      }
      if (Math.random() < dt * 8) this.fx.dust(px + rnd(-30, 30), py, 3, 30);
    }
    // the aura grows
    aura(b, px, py, 10 + 9 * k, 22 + 30 * k, s.c0, s.c1, 0.45 + 0.55 * k, time);

    aura(fr, px, py, 8 + 6 * k, 16 + 20 * k, s.c0, s.c1, 0.12 + 0.18 * k, time + 1.7);
    // electricity from the second form on
    if (s.level >= 2 && k > 0.25) {
      const seed = Math.floor(time * 22);
      for (let i = 0; i < 3; i++) {
        if (hash(seed + i * 5) < 0.4) continue;
        const x0 = px + (hash(seed + i) - 0.5) * 30;
        const y0 = py - 4 - hash(seed * 3 + i) * 36;
        bolt(fr, x0, y0, x0 + (hash(seed + i * 2) - 0.5) * 22, y0 - 10 - hash(i + seed) * 12, i % 2 ? 0x9fd8ff : WHITE, 0.95, seed * 17 + i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- burst
  private release(s: Seq, f: Fighter, px: number, py: number, t: number, time: number): void {
    const b = this.back;
    const fr = this.front;
    const x = s.bx;
    const feet = s.by;
    const cy = feet - 12;
    const white = s.style === 'luffy' && s.level === 4;
    const c0 = white ? WHITE : s.c0;
    const c1 = white ? 0xd8c8ff : s.c1;
    // flash disc
    disc(fr, x, cy, 34 * (1 + t * 2), WHITE, 1 - t / 0.16);
    // light pillar
    const pf = clamp01(1 - t / 0.6);
    if (pf > 0) {
      const w = (28 + s.level * 5) * pf * (t < 0.05 ? t / 0.05 : 1);
      const h = 300;
      rect(b, x - w / 2 - 4, feet - h, w + 8, h, c0, 0.45 * pf);
      rect(b, x - w / 2, feet - h, w, h, c1, 0.8 * pf);
      rect(b, x - w / 5, feet - h, Math.max(1, (w * 2) / 5), h, WHITE, pf);
    }
    // shockwaves: one along the ground, one in the air
    ring(b, x, feet - 1, 10 + 140 * ease(t / 0.55), c1, 1 - t / 0.55, 0.22, 3);
    if (t > 0.08) ring(b, x, feet - 1, 10 + 120 * ease((t - 0.08) / 0.55), WHITE, 0.8 * (1 - (t - 0.08) / 0.55), 0.22, 2);
    ring(fr, x, cy, 8 + 96 * ease(t / 0.4), c0, 1 - t / 0.4, 1, 3);
    ring(fr, x, cy, 6 + 70 * ease(t / 0.3), WHITE, 0.9 * (1 - t / 0.3), 1, 2);
    const fade = clamp01(1 - t / 0.7);
    switch (s.style) {
      case 'naruto': {
        // the cloak bursts out: flame spikes all around, then the flames settle on him
        const len = 14 + 56 * ease(t / 0.25);
        for (let i = 0; i < 14; i++) {
          const ang = (i / 14) * TAU + hash(i) * 0.3;
          const l = len * (0.7 + 0.3 * hash(i * 3));
          spike(fr, x, cy, ang, 8, l, s.c0, fade, 6);
          spike(fr, x, cy, ang, 8, l * 0.75, s.level === 4 ? WHITE : 0xffb03a, fade, 3);
        }
        for (let i = 0; i < 6; i++) tongue(b, px + (i - 2.5) * 5, py, (34 - 16 * t) * (0.7 + 0.3 * Math.sin(time * 15 + i)), 7, s.c0, fade, time * 10 + i);
        break;
      }
      case 'sasuke': {
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * TAU + 0.2;
          const l = 14 + 50 * ease(t / 0.25) * (0.7 + 0.3 * hash(i));
          spike(b, x, cy, ang, 6, l + 4, INK, fade, 8);
          spike(b, x, cy, ang, 6, l, s.c0, fade, 4);
        }
        if (t < 0.45) {
          const seed = Math.floor(time * 24);
          for (let i = 0; i < 7; i++) {
            const ang = hash(seed + i * 11) * TAU;
            const r = 30 + 50 * hash(seed * 3 + i);
            bolt(fr, x, cy, x + Math.cos(ang) * r, cy + Math.sin(ang) * r * 0.8, i % 2 ? 0xcfe6ff : WHITE, 1 - t / 0.45, seed * 13 + i, 2);
          }
        }
        break;
      }
      case 'luffy': {
        if (s.level === 4) {
          for (let i = 0; i < 3; i++) {
            const p = clamp01((t - i * 0.12) / 0.5);
            if (p > 0 && p < 1) ring(fr, x, cy, 12 + 120 * ease(p), WHITE, 1 - p, 0.9, 3);
          }
          for (let i = 0; i < 12; i++) {
            const ang = time * 2.4 + (i / 12) * TAU;
            const r = 20 + 50 * ease(t / 0.4);
            disc(b, px + Math.cos(ang) * r, py - 14 + Math.sin(ang) * r * 0.45 - t * 20, 5 + (i % 3), WHITE, fade, 0.7);
          }
        } else if (s.level === 2) {
          // the bone balloon pops into the giant arm: a white burst on his facing side
          disc(fr, x + f.facing * 26, cy - 10, 26 * (1 + t * 1.5), WHITE, 0.8 * (1 - t / 0.25), 0.9);
        }
        break;
      }
      case 'goku': {
        // the aura flares up tall, with lightning for the second form and up
        const h = 40 + 80 * (1 - ease(t / 0.8)) + 20;
        aura(b, px, py, 14 + 10 * fade, h * (0.5 + 0.5 * fade), s.c0, s.c1, 0.35 + 0.55 * fade, time);
        if (s.level >= 2 && t < 0.7) {
          const seed = Math.floor(time * 22);
          for (let i = 0; i < 5; i++) {
            if (hash(seed + i * 5) < 0.3) continue;
            const x0 = px + (hash(seed + i) - 0.5) * 40;
            const y0 = py - 4 - hash(seed * 3 + i) * 50;
            bolt(fr, x0, y0, x0 + (hash(seed + i * 2) - 0.5) * 30, y0 - 14 - hash(i + seed) * 16, i % 2 ? 0x9fd8ff : WHITE, fade, seed * 17 + i, 2);
          }
        }
        break;
      }
      case 'ui': {
        // a calm silver bloom: thin rings, a still column of light and star glints
        for (let i = 0; i < 3; i++) {
          const q = clamp01((t - i * 0.1) / 0.7);
          if (q > 0 && q < 1) ring(fr, x, cy, 10 + 70 * ease(q), i === 1 ? 0x9fb8ff : WHITE, 1 - q, 1, 1);
        }
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU + t;
          const r = 16 + 40 * ease(t / 0.6);
          const s2 = Math.round(3 * fade);
          const sx = x + Math.cos(a) * r;
          const sy = cy + Math.sin(a) * r;
          rect(fr, sx - s2, sy, s2 * 2 + 1, 1, WHITE, fade);
          rect(fr, sx, sy - s2, 1, s2 * 2 + 1, WHITE, fade);
        }
        break;
      }
      case 'ichigo': {
        const RED = 0xd0202a;
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * TAU + 0.3;
          const l = 14 + 52 * ease(t / 0.25) * (0.7 + 0.3 * hash(i));
          spike(b, x, cy, ang, 6, l + 4, INK, fade, 8);
          spike(b, x, cy, ang, 6, l, RED, fade, 4);
        }
        if (s.level === 1) rect(b, x - 10 * fade, feet - 300, 20 * fade, 300, INK, 0.6 * fade);
        if (s.level === 3) for (let i = 0; i < 3; i++) {
          const q = clamp01((t - i * 0.12) / 0.5);
          if (q > 0 && q < 1) ring(fr, px, py - 19, 8 + 90 * ease(q), RED, 1 - q, 1, 3);
        }
        if (s.level === 4) for (let i = 0; i < 6; i++) tongue(b, px + (i - 2.5) * 8, py, (60 - 30 * t) * (0.7 + 0.3 * Math.sin(time * 12 + i)), 10, INK, fade, time * 8 + i);
        break;
      }
      case 'jiren':
        jirenPowerUpRelease(b, fr, s.level, px, py, t, time);
        break;
      default:
        aura(b, px, py, 12 + 6 * fade, 30 + 30 * fade, s.c0, s.c1, 0.6 * fade, time);
    }
  }


  // ---------------------------------------------------------------- eye close-up (Naruto, Sasuke)
  private eyeCut(s: Seq, px: number, py: number, time: number): void {
    const f = this.fighterAge(s);
    // shown from 75% of the windup to 0.45 s after the burst
    const start = POWER_UP.windup * 0.72;
    const end = POWER_UP.windup + 0.1;
    if (f < start || f > end) return;
    const open = Math.min(clamp01((f - start) / 0.08), clamp01((end - f) / 0.08));
    const g = this.cut;
    const W = 80;
    const H = Math.max(2, Math.round(24 * open));
    const cx = Math.round(px);
    const cy = Math.round(py - 72);

    rect(g, cx - W / 2 - 2, cy - H / 2 - 2, W + 4, H + 4, WHITE, 0.95);
    rect(g, cx - W / 2, cy - H / 2, W, H, INK, 0.96);
    if (open < 0.35) return;
    // speed streaks behind the eye
    const seed = Math.floor(time * 18);
    for (let i = 0; i < 6; i++) rect(g, cx - W / 2 + hash(seed + i) * W * 0.8, cy - H / 2 + 2 + hash(seed * 2 + i) * (H - 4), 10 + hash(i) * 16, 1, 0x3a3048, 1);
    // almond eye: sclera, iris, pupil
    const naruto = s.style === 'naruto';
    const lv = s.level;
    const iris = naruto ? (lv === 4 ? 0xffb21a : 0xff4a1a) : lv === 4 ? 0xc9b6ff : 0xe8202a;
    disc(g, cx, cy, 26, naruto ? 0xfff0d8 : 0xf4f0f4, 1, 0.3);
    disc(g, cx, cy, 8, iris, 1);
    // the upper lid casts a shade over the eye
    rect(g, cx - 26, cy - 8, 53, 2, INK, 1);
    rect(g, cx - 20, cy - 6, 41, 1, INK, 0.5);

    if (naruto) {
      if (lv === 4) rect(g, cx - 5, cy - 1, 11, 3, INK, 1);
      else rect(g, cx - 1, cy - 7, 3, 15, INK, 1);
      rect(g, cx - 4, cy - 5, 2, 2, WHITE, 0.9);
    } else if (lv === 4) {
      // Rinnegan ripples
      ring(g, cx, cy, 3, INK, 1, 1, 1);
      ring(g, cx, cy, 6, INK, 1, 1, 1);
      rect(g, cx - 1, cy - 1, 2, 2, INK, 1);
    } else if (lv === 3) {
      // Mangekyo: a three-bladed pinwheel
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + time * 4;
        for (let j = 0; j < 8; j++) {
          const r = 1 + j;
          const aa = a + j * 0.18;
          rect(g, cx + Math.cos(aa) * r - 1, cy + Math.sin(aa) * r - 1, 2, 2, INK, 1);
        }
      }
      rect(g, cx - 1, cy - 1, 3, 3, iris, 1);
    } else {
      // Sharingan: pupil, ring and three spinning tomoe
      disc(g, cx, cy, 2, INK, 1);
      ring(g, cx, cy, 5.5, INK, 0.8, 1, 1);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + time * 9;
        const tx = cx + Math.cos(a) * 5.5;
        const ty = cy + Math.sin(a) * 5.5;
        disc(g, tx, ty, 1.6, INK, 1);
        rect(g, tx - Math.sin(a) * 2 - 0.5, ty + Math.cos(a) * 2 - 0.5, 1, 1, INK, 1);
      }
    }
    // the flash as the form takes over
    const flash = clamp01(1 - Math.abs(f - POWER_UP.windup) / 0.1);
    if (flash > 0) {
      rect(g, cx - W / 2, cy - 1, W, 2, iris, flash);
      ring(g, cx, cy, 10 + (1 - flash) * 6, WHITE, flash, 1, 2);

    }
  }

  /** time since the power-up started (the windup is read back from the burst when it has happened) */
  private fighterAge(s: Seq): number {
    return s.burst >= 0 ? POWER_UP.windup + s.burst : Math.min(s.age, POWER_UP.windup);
  }
}
