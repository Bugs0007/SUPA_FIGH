import { formLevel } from './formLevel';
import { drawKirin, drawKirinImpact } from '../art/kirinArt';
import { drawDragonFist } from '../art/dragonFistArt';
import Phaser from 'phaser';
import { BOOST_COLORS, formFx, type FormFx } from '../art/heroArt';
import { hexToNum, P } from '../art/palette';
import { SHOULDER_Y_STAND } from '../sim/constants';
import { heroDef, avatarLaunch, KIRIN, FORM_COMBO } from '../sim/data/heroes';
import type { Fighter } from '../sim/fighter';
import { baseAbility, beamOrigin, dashDir, rasenganPoint } from '../sim/hero';
import type { World } from '../sim/world';
import type { FighterView } from './FighterView';
import type { Fx } from './Fx';
import { moveLook } from '../art/heroMoves';
import { HeroChoreography } from './HeroChoreography';
import { LuffyAbilityArt } from './LuffyAbilityArt';
import { SasukeAbilityArt } from './SasukeAbilityArt';
import { AvatarArt, bijudamaGather, SPIRIT_FORM } from './AvatarArt';
import { airBob } from '../art/finalSpiritArt';
import { spiritWarmup } from '../art/avatarSprites';
import { HeroComboArt, drawBlackFlames } from './HeroComboArt';
import { superGuard } from '../sim/hero';
import { drawBlackCloverFighter, drawBlackCloverProjectile } from './BlackCloverAbilityArt';
import { drawBleachFighter, drawBleachProjectile } from './BleachAbilityArt';
import { drawOnePieceFighter, drawOnePieceProjectile } from './OnePieceAbilityArt';
import { drawVegetaFighter, drawVegetaProjectile } from './VegetaAbilityArt';
import { drawJirenFighter } from './JirenFx';
import { drawRasenShuriken, drawRasenWindBurst, RASEN_WIND_BURST_TIME } from './RasenShurikenArt';
import { RosterSpecialArt } from './RosterSpecialArt';
import { drawGearFiveCloud, drawTransformation, transformationTiming, type TransformationCue } from './TransformationArt';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** Particles to emit this frame for a continuous rate (per second). */
const emitCount = (rate: number, dt: number) => Math.floor(rate * dt + Math.random());

const INK = hexToNum(P.ink);

/** [main, highlight] colours of a fighter's current power (form, or the generic boost). */
export function powerColors(f: Fighter): [number, number] {
  const lv = formLevel(f);
  const c = lv > 0 ? formFx(f.hero, lv).aura : BOOST_COLORS;
  return [hexToNum(c[0]), hexToNum(c[1])];
}

/**
 * A fan of wavy chakra tails behind a fighter standing at (x, y = feet), tipped with a brighter colour.
 * `scale` lets menus draw them at preview size.
 */
export function drawTails(g: Phaser.GameObjects.Graphics, fxd: FormFx, x: number, y: number, facing: number, time: number, scale: number, fox = false): void {
  const n = fxd.tails;
  if (n <= 0) return;
  const body = hexToNum(fxd.tailColors[0]);
  const tip = hexToNum(fxd.tailColors[1]);
  const bx = x - facing * (fox ? 6 : 3) * scale;
  const by = y - (fox ? 6 : 8) * scale;
  const ghost = !!fxd.ghostTails;
  const len = (9 + Math.min(n, 6) * 1.2) * scale;
  for (let k = 0; k < n; k++) {
    // fan: theta 0 = straight back, pi/2 = straight up; nine tails also spread over the head
    const t = n === 1 ? 0.4 : k / (n - 1);
    const theta = n >= 9 ? -0.15 + t * 1.95 : 0.12 + t * 1.3;
    const ux = -facing * Math.cos(theta);
    const uy = -Math.sin(theta);
    for (const pass of [0, 1]) {
      for (let s = 1; s <= 9; s++) {
        const d = (s / 9) * len;
        const wave = Math.sin(time * 3.2 + s * 0.55 + k * 1.7) * (1 + s * 0.28) * 0.7 * scale;
        const px = bx + ux * d - uy * wave;
        const py = by + uy * d + ux * wave;
        const thick = (s < 3 ? 3 : s < 7 ? 2 : 1) * scale;
        const o = scale;
        // ghost tails (form 1) are pure crimson aura: no solid body, no outline
        if (ghost) {
          if (pass === 1) g.fillStyle(s >= 6 ? tip : body, 0.5 - s * 0.03).fillRect(Math.round(px) - o, Math.round(py) - o, thick + 2 * o, thick + 2 * o);
        } else if (pass === 0) g.fillStyle(INK, 1).fillRect(Math.round(px) - o, Math.round(py) - o, thick + 2 * o, thick + 2 * o);
        else g.fillStyle(s >= 7 ? tip : body, 1).fillRect(Math.round(px), Math.round(py), thick, thick);
      }
    }
  }
}

/**
 * Hero visuals (M9, reworked M11): per-form auras (orbiting pixels, steam, fire, clouds, lightning),
 * chakra tails, stretched rubber limbs and giant fists, beams, charge orbs.
 * Pixel discs are drawn row by row so they keep hard edges at every zoom.
 */
export class HeroFx {
  private back: Phaser.GameObjects.Graphics;
  private front: Phaser.GameObjects.Graphics;
  private orbs: Phaser.GameObjects.Graphics;
  readonly choreography: HeroChoreography;
  private luffyArt: LuffyAbilityArt;
  private sasukeArt: SasukeAbilityArt;
  private avatars: AvatarArt;
  private comboArt: HeroComboArt;
  readonly rosterSpecialArt: RosterSpecialArt;
  private kirinImpacts: { x: number; y: number; level: number; age: number }[] = [];
  private windImpacts: { x: number; y: number; radius: number; age: number }[] = [];

  startKirinImpact(x: number, y: number, level: number): void {
    this.kirinImpacts.push({ x, y, level, age: 0 });
  }

  startRasenWindImpact(x: number, y: number, radius: number): void {
    this.windImpacts.push({ x, y, radius, age: 0 });
  }

  constructor(
    scene: Phaser.Scene,
    private world: World,
    private views: FighterView[],
    private fx: Fx,
    private previewReach = 1,
    private preview = false,
  ) {
    this.back = scene.add.graphics().setDepth(39);
    this.front = scene.add.graphics().setDepth(41);
    this.orbs = scene.add.graphics().setDepth(57);
    this.choreography = new HeroChoreography(scene, views, this.back, this.front);
    this.luffyArt = new LuffyAbilityArt(this.back, this.front);
    this.sasukeArt = new SasukeAbilityArt(this.back, this.front);
    this.avatars = new AvatarArt(this.back,this.front);
    this.comboArt = new HeroComboArt(this.back,this.front,this.luffyArt);
    this.rosterSpecialArt = new RosterSpecialArt(this.back, this.front);
    // bake the big spirits a little at a time while nothing is happening, so the first ultimate does not stall on them
    const steps = [...new Set(world.fighters.map((f) => f.hero))].flatMap((h) => spiritWarmup(h ?? ''));
    steps.forEach((step, i) => window.setTimeout(() => (this.dead ? undefined : step()), 400 + i * 35));
  }

  private dead = false;

  destroy(): void {
    this.dead = true;
    this.choreography.destroy();
    this.kirinImpacts.length = 0;
    this.windImpacts.length = 0;
    this.xforms.clear();
    this.clashes = [];
    this.back.destroy();
    this.front.destroy();
    this.orbs.destroy();
  }

  /** Filled pixel disc (hard edges). */
  private disc(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number, color: number, alpha = 1): void {
    const x0 = Math.round(cx);
    const y0 = Math.round(cy);
    const rr = Math.max(0.5, r);
    g.fillStyle(color, alpha);
    for (let dy = -Math.floor(rr); dy <= Math.floor(rr); dy++) {
      const half = Math.floor(Math.sqrt(rr * rr - dy * dy) + 0.25);
      g.fillRect(x0 - half, y0 + dy, half * 2 + 1, 1);
    }
  }

  private readonly xforms = new Map<number, TransformationCue & { burst: boolean; spirit: boolean }>();

  startTransform(fid: number, level: number, c0: number, c1: number, spirit = true): void {
    this.xforms.set(fid, { age: 0, primary: c0, highlight: c1, level, burst: false, spirit });
  }

  private ring(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number, color: number, alpha: number, ry = 1): void {
    const n = Math.max(12, Math.round(r * 2.4));
    g.fillStyle(color, alpha);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * ry), 2, 2);
    }
  }

  private drawTransforms(alpha: number, dt: number): void {
    const g = this.orbs;
    for (const [fid, x] of this.xforms) {
      x.age += dt;
      const f = this.world.fighters[fid];
      const timing = x.level > 0 && f ? transformationTiming(f.hero, x.level) : undefined;
      if (!f?.alive || f.gone || x.age >= (timing?.duration ?? 1.1) || (timing && formLevel(f) !== x.level)) {
        this.xforms.delete(fid);
        continue;
      }
      const px = lerp(f.px, f.x, alpha);
      const py = lerp(f.py, f.y, alpha);
      if (timing) {
        if (x.spirit && x.level === 4 && (f.hero === 'naruto' || f.hero === 'sasuke')) {

          const castingAvatar = f.state === 'special' && f.specialKind === 'bomb';
          if (!castingAvatar) this.avatars.powerReveal(f.hero === 'naruto' ? 'kurama' : 'susanoo', px, py, f.facing, x.age / timing.duration, x.age, !f.grounded);
          continue;
        }
        drawTransformation(this.back, this.front, f.hero, timing, x, px, py, f.facing, f.flying);
        continue;
      }
      const cy = py - 11;
      const level = Math.max(1, x.level);
      const big = 0.8 + level * 0.25;
      if (x.age < 0.35) {
        // charge: a contracting ring on the ground, energy streaming into the body
        const k = x.age / 0.35;
        this.ring(g, px, py - 1, (1 - k) * 26 * big + 4, x.highlight, 0.9, 0.22);
        this.disc(g, px, cy, 2 + k * 6, x.primary, 0.35 + k * 0.4);
        if (dt > 0) {
          for (let n = emitCount(70, dt); n > 0; n--) {
            const a = rnd(0, Math.PI * 2);
            const r = rnd(16, 30) * big;
            this.fx.spawn({ frame: 'p1', x: px + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.9, vx: -Math.cos(a) * r * 3.2, vy: -Math.sin(a) * r * 3, life: 0.3, a0: 0.2, a1: 1, tint: Math.random() < 0.5 ? x.primary : x.highlight, add: true, depth: 58 });
          }
        }
      } else {
        if (!x.burst) {
          x.burst = true;
          if (dt > 0) this.fx.sparks(px, cy, 0, -1, 14 + level * 6, x.highlight, 260 + level * 40);
        }
        const k = (x.age - 0.35) / 0.75;
        const fade = Math.max(0, 1 - k);
        // two shockwave rings, the second a little later
        this.ring(g, px, py - 1, 4 + k * 46 * big, x.highlight, fade, 0.22);
        if (k > 0.15) this.ring(g, px, py - 1, 4 + (k - 0.15) * 40 * big, 0xffffff, fade * 0.8, 0.22);
        // pillar of light
        const w = Math.max(0, (10 + level * 3) * (1 - k) * (k < 0.1 ? k * 10 : 1));
        const h = 150;
        g.fillStyle(x.primary, 0.5 * fade).fillRect(Math.round(px - w / 2 - 2), Math.round(py - h), Math.round(w + 4), h);
        g.fillStyle(x.highlight, 0.8 * fade).fillRect(Math.round(px - w / 2), Math.round(py - h), Math.round(w), h);
        g.fillStyle(0xffffff, fade).fillRect(Math.round(px - w / 4), Math.round(py - h), Math.max(1, Math.round(w / 2)), h);
        // ground flash
        g.fillStyle(0xffffff, 0.6 * fade).fillRect(Math.round(px - 20 * big * (1 - k * 0.5)), Math.round(py - 1), Math.round(40 * big * (1 - k * 0.5)), 2);
      }
    }
  }

  private clashes: { x: number; y: number; t: number; c0: number; c1: number; hold: number; k: number }[] = [];

  /** Two Rasengan / Chidori orbs met at (x, y): c0 / c1 = the two orbs' colours. `hold` > 0: a struggle of that many seconds. */
  startClash(x: number, y: number, c0: number, c1: number, hold = 0, k = 1): void {
    this.clashes.push({ x, y, t: 0, c0, c1, hold, k });
  }

  /**
   * Orb clash (0.45 s): a white flash disc, a jagged crack of both colours radiating out, and two expanding pixel
   * shockwave rings (white, then the two colours alternating), all in whole pixels.
   */
  private drawClashes(dt: number): void {
    const g = this.orbs;
    for (let i = this.clashes.length - 1; i >= 0; i--) {
      const c = this.clashes[i];
      c.t += dt;
      if (c.hold > 0) {
        // the struggle: a pulsing white core, rings squeezing in and cracks in both colours, until the blast
        if (c.t > c.hold) {
          this.clashes.splice(i, 1);
          continue;
        }
        const pulse = (c.t * 8) % 1;
        const K = c.k;
        this.disc(g, c.x, c.y, (7 + Math.sin(c.t * 40) * 2 + c.t * 8) * K, 0xffffff, 0.9);
        this.disc(g, c.x, c.y, (14 + pulse * 6) * K, c.t % 0.1 < 0.05 ? c.c0 : c.c1, 0.3);
        this.ring(g, c.x, c.y, (26 - pulse * 20) * K, 0xffffff, pulse);
        const step = Math.floor(c.t * 30);
        for (let b = 0; b < 10; b++) {
          let px = c.x;
          let py = c.y;
          const a = (b / 10) * Math.PI * 2 + step * 0.9;
          for (let s = 0; s < 6; s++) {
            const j = Math.sin(b * 7.1 + s * 3.3 + step * 5.7) * 3 * K;
            px += Math.cos(a) * 4 * K - Math.sin(a) * j;
            py += Math.sin(a) * 4 * K + Math.cos(a) * j;

            g.fillStyle(s < 2 ? 0xffffff : b % 2 ? c.c0 : c.c1, 1).fillRect(Math.round(px), Math.round(py), 1, 1);
          }
        }
        continue;
      }
      if (c.t > 0.45) {

        this.clashes.splice(i, 1);
        continue;
      }
      const k = c.t / 0.45;
      const fade = 1 - k;
      if (c.t < 0.08) {
        this.disc(g, c.x, c.y, 16 - c.t * 60, 0xffffff, 0.95);
        this.disc(g, c.x, c.y, 26, 0xffffff, 0.25);
      }
      this.ring(g, c.x, c.y, 4 + k * 52, 0xffffff, fade);
      const r2 = 2 + Math.max(0, k - 0.12) * 40;
      const n = Math.max(12, Math.round(r2 * 2.4));
      for (let s = 0; s < n; s++) {
        const a = (s / n) * Math.PI * 2;
        g.fillStyle(s % 2 ? c.c0 : c.c1, fade * 0.9).fillRect(Math.round(c.x + Math.cos(a) * r2), Math.round(c.y + Math.sin(a) * r2 * 0.75), 2, 1);
      }
      if (c.t < 0.2) {
        // 8 jagged cracks, a new pattern every frame step
        const step = Math.floor(c.t * 30);
        for (let b = 0; b < 8; b++) {
          let px = c.x;
          let py = c.y;
          const a = (b / 8) * Math.PI * 2 + 0.2;
          for (let s = 0; s < 6; s++) {
            const j = Math.sin(b * 7.1 + s * 3.3 + step * 5.7) * 3;
            px += Math.cos(a) * 4 - Math.sin(a) * j;
            py += Math.sin(a) * 4 + Math.cos(a) * j;
            g.fillStyle(s < 2 ? 0xffffff : b % 2 ? c.c0 : c.c1, 1 - c.t / 0.2).fillRect(Math.round(px), Math.round(py), 1, 1);
          }
        }
      }
    }
  }

  /** Blue-white arcs flickering over a stunned fighter (a new pattern ~18 times a second, whole pixels only). */
  private stunSparks(x: number, y: number, f: Fighter, time: number): void {
    const step = Math.floor(time * 18);
    const h = (n: number) => Math.abs(Math.sin(n * 12.9898 + step * 78.233) * 43758.5453) % 1;
    const g = this.front;
    for (let i = 0; i < 8; i++) {
      let px = Math.round(x + (h(i) - 0.5) * (f.w + 10));
      let py = Math.round(y - 2 - h(i + 9) * (f.h - 2));
      g.fillStyle(i % 2 ? 0xe8f8ff : 0x83ccff, 1);
      for (let k = 0; k < 3; k++) {
        g.fillRect(px, py, 1, 2);
        px += h(i * 5 + k + 20) < 0.5 ? -1 : 1;
        py += 2;
      }
    }
  }

  /** Four corner brackets around the enemy an ultimate has locked onto. */
  private lockReticle(f: Fighter, alpha: number, time: number): void {
    const t = this.world.fighters[f.lockOn];
    if (!t || !t.alive || t.gone) return;
    const x = Math.round(lerp(t.px, t.x, alpha));
    const y = Math.round(lerp(t.py, t.y, alpha));
    const pulse = Math.floor(time * 10) % 2;
    const l = x - 9 - pulse, r = x + 9 + pulse, top = y - t.h - 3 - pulse, b = y + 3 + pulse;
    const g = this.front;
    g.fillStyle(pulse ? 0xffffff : 0xff4d4d, 1);
    for (const [cx, cy, dx, dy] of [[l, top, 1, 1], [r, top, -1, 1], [l, b, 1, -1], [r, b, -1, -1]] as const) {
      g.fillRect(dx > 0 ? cx : cx - 3, cy, 4, 1);
      g.fillRect(cx, dy > 0 ? cy : cy - 3, 1, 4);
    }
  }

  sync(alpha: number, dt: number, time: number): void {
    this.back.clear();
    this.front.clear();
    this.orbs.clear();
    this.choreography.begin(dt);
    for (const p of this.world.fires) if (p.active && p.black) drawBlackFlames(this.orbs, p.x, p.y + 1, 10, 12, time + p.max, Math.min(1, p.life / 0.8));
    for (const v of this.views) {
      const f = v.fighter;
      if (f.gone || f.trainer?.mounted) continue;
      const x = lerp(f.px, f.x, alpha);
      const y = lerp(f.py, f.y, alpha);
      if(f.burn>0&&f.burnStyle==='amaterasu')drawBlackFlames(this.orbs,x,y,f.w,f.h,time);
      if (!f.alive) continue;
      const transition = this.xforms.get(f.id);
      const timing = transition && transition.level > 0 ? transformationTiming(f.hero, transition.level) : undefined;
      const forming = transition && timing && transition.age + dt < timing.reveal;
      if (f.hero === 'luffy' && formLevel(f) === 4 && !forming) {
        const shoulder = v.rearShoulder() ?? { x, y: y - 17 };
        drawGearFiveCloud(this.back, shoulder.x + f.facing * 2, shoulder.y - 3, f.facing, time, f.vx, f.vy);
      }
      if(f.state==='block'){if(f.hero==='luffy')this.luffyArt.guard(v,x,y,time);else this.spiritGuard(f,x,y,time);}
      if(f.state==='special'&&f.specialKind==='formCombo'){
        this.formComboArt(v,x,y,time);
        continue;
      }
      if(f.state==='special'&&f.specialKind==='airLaunch'&&f.hero==='naruto'){
        this.choreography.airLaunch(v,x,y);
        for(let i=0;i<5&&f.charge===1;i++)this.back.fillStyle(0xffd05a,.3).fillRect(Math.round(x)-f.facing*(10+i*7),Math.round(y)-16+i%3*4,5,1);
      }

      if (f.state === 'special' && f.specialKind === 'dragonFist') {
        const fist = v.frontHand() ?? { x: x + f.facing * 10, y: y - f.h / 2 };
        drawDragonFist(this.back, this.front, fist.x, fist.y, f.facing, f.stretchAngle, f.stateTime);
        continue;
      }
      // a long stun (Chidori's shock) crackles around the victim; an ultimate shows who it has locked onto
      if (f.state === 'flinch' && f.flinchTime >= 1) this.stunSparks(x, y, f, time);
      if (f.lockOn >= 0 && f.state === 'special') this.lockReticle(f, alpha, time);
      const comboDrawn=this.comboArt.draw(v,x,y,time);
      if(superGuard(f)){
        // Vertical chakra sparks indicate protection without hiding the fighter or adding orbiting balls.
        const color=powerColors(f)[1];
        for(let i=0;i<4;i++)this.front.fillStyle(color,.3).fillRect(Math.round(x-9+i*6),Math.round(y-3-((time*35+i*7)%28)),1,4);
      }
      if (!forming) {
        if (f.power || formLevel(f) > 0) this.aura(f, x, y, dt, time);
        const avatarReveal = f.hero === 'naruto' && transition?.level === 4 && timing && transition.age < timing.duration * 0.78;
        if (formLevel(f) > 0 && !avatarReveal && !(f.hero === 'naruto' && f.state === 'special' && f.specialKind === 'rasengan')) this.tails(f, x, y, time);
      }
      if (f.flying) this.flight(f, x, y, dt);
      if (drawOnePieceFighter(this.back, this.front, v, x, y, time, this.previewReach) ||
          drawBleachFighter(this.back, this.front, v, x, y, time, this.previewReach) ||
          drawBlackCloverFighter(this.back, this.front, v, x, y, time, this.previewReach) ||
          drawVegetaFighter(this.back, this.front, v, x, y, time) ||
          drawJirenFighter(this.back, this.front, f, x, y, v.frontHand(), time)) continue;
      if (this.rosterSpecialArt.drawFighter(v, x, y)) continue;
      const sk = f.specialKind;
      if (f.hero === 'sasuke') {
        this.sasukeArt.fighter(f, x, y, time);
        continue;
      }
      if (f.state === 'special') {
        if (sk === 'rasengan') this.rasengan(v, x, y, dt, time);
        else if (sk === 'beamCharge' || sk === 'superCharge') this.chargeGlow(v, x, y, time, sk === 'superCharge');
        else if (sk === 'beam' || sk === 'superBeam') this.beam(f, x, y, dt, time, sk === 'superBeam');
        else if (sk === 'blink' && f.hero === 'goku') this.transmissionFocus(v, x, y, 1 - Math.min(1, f.stateTime / 0.1));
        else if (sk === 'gatling') this.luffyArt.gatling(v, x, y, this.previewReach);
        else if (sk === 'bomb') this.bombOrb(f, x, y, time, dt);
        else if (sk === 'cast' && f.hero === 'naruto') this.choreography.cast(v, x, y, time);
      }
      if (!comboDrawn && f.stretchLen > 0 && sk !== 'beam' && sk !== 'superBeam') this.stretchLimb(v, x, y);
    }
    this.rosterSpecialArt.drawMarks(dt);
    this.drawOrbs(alpha, dt, time);
    this.drawTransforms(alpha, dt);
    this.drawClashes(dt);
    for (let i = this.windImpacts.length - 1; i >= 0; i--) {
      const impact = this.windImpacts[i];
      drawRasenWindBurst(this.orbs, impact.x, impact.y, impact.radius, impact.age);
      impact.age += dt;
      if (impact.age >= RASEN_WIND_BURST_TIME) this.windImpacts.splice(i, 1);
    }
    for (let i = this.kirinImpacts.length - 1; i >= 0; i--) {
      const impact = this.kirinImpacts[i];
      drawKirinImpact(this.orbs, impact.x, impact.y, FORM_COMBO.windup + impact.age, impact.level, time);
      impact.age += dt;
      if (impact.age >= KIRIN.impactTime) this.kirinImpacts.splice(i, 1);
    }
  }

  private spiritGuard(f: Fighter,x:number,y:number,time:number):void{
    const level=formLevel(f),d=f.facing;
    if(f.hero==='sasuke'&&level>=3){
      const a=.45+Math.sin(time*14)*.04;
      this.back.fillStyle(0x6430a0,.22).fillRect(Math.round(x)-14,Math.round(y)-31,28,31);
      for(let i=0;i<5;i++){
        const yy=Math.round(y-28+i*5),w=14-i;
        this.front.fillStyle(0xc5a0ff,a);
        for(let rx=-w;rx<=w;rx++)this.front.fillRect(Math.round(x)+rx,yy+Math.round(3*(1-(rx/w)**2)),1,1);
        this.front.fillRect(Math.round(x)-w,yy-3,1,4).fillRect(Math.round(x)+w,yy-3,1,4);
      }
      this.back.fillStyle(0xe4ccff,.7).fillRect(Math.round(x)-d*11,Math.round(y)-30,2,29);
    } else if(f.hero==='naruto'&&level===4){
      for(const side of [-1,1])this.avatars.arm(this.front,{kind:'kurama',s:[x-side*5,y-15],e:[x+d*8,y-10+side*4],h:[x+d*12,y-25+side*5],d,thick:5,step:0,frame:Math.floor(time*8)},.65);
    }
  }

  private formComboArt(v:FighterView,x:number,y:number,time:number):void{
    const f=v.fighter,t=f.stateTime,d=f.facing;
    if(f.hero==='sasuke'){
      const tx=f.anchorX,ty=f.anchorY-11;
      if(t<FORM_COMBO.windup)this.ring(this.back,tx,f.anchorY,KIRIN.radius+KIRIN.radiusPerForm*(formLevel(f)-1),0x8cd8ff,.35,.25);
      drawKirin(this.orbs,tx,ty,t,formLevel(f),time,f.facing,this.preview);
    }else if(f.hero==='naruto'){
      this.choreography.slingshot(v,x,y);
      for(let i=0;i<5;i++)this.back.fillStyle(0xffd05a,.3).fillRect(Math.round(x)-d*(10+i*7),Math.round(y)-16+i%3*4,5,1);
    }else if(f.hero==='luffy'){
      this.luffyArt.jet(v,x,y);
    }else if(f.hero==='goku'){
      const release = t - FORM_COMBO.windup;
      if (release < 0) {
        this.transmissionFocus(v, x, y, Math.min(1, t / FORM_COMBO.windup + 0.2));
        return;
      }
      const fade = Math.max(0, 1 - release / 0.2);
      if (fade <= 0) return;
      const at = v.frontHand() ?? { x: x + d * 9, y: y - 15 };
      const style = moveLook('goku', formLevel(f));
      // The afterimages end at the arriving fist. The impact fans away from it.
      for (let i = -4; i <= 4; i++) {
        const dx = d * (2 + fade * (12 - Math.abs(i) * 2));
        const dy = i * (2 + (1 - fade) * 1.2);
        this.front.fillStyle(i === 0 ? 0xffffff : style.core, fade)
          .fillRect(Math.round(at.x + dx - (d < 0 ? 4 : 0)), Math.round(at.y + dy), 5, 1);
      }
    }
  }

  private transmissionFocus(v: FighterView, x: number, y: number, strength: number): void {
    const f = v.fighter;
    const style = moveLook('goku', formLevel(f));
    const at = v.frontHand() ?? { x: x + f.facing * 2, y: y - 23 };
    const px = Math.round(at.x);
    const py = Math.round(at.y) - 1;
    this.front.fillStyle(style.spark, strength * 0.85).fillRect(px - 3, py, 7, 1).fillRect(px, py - 2, 1, 5);
    this.front.fillStyle(0xffffff, strength).fillRect(px, py, 1, 1);
  }

  // ------------------------------------------------------------------ auras and tails

  private aura(f: Fighter, x: number, y: number, dt: number, time: number): void {
    const [c0, c1] = powerColors(f);
    const expiring = f.power === 'boost' && f.powerTime < 3 && Math.floor(time * 10) % 2 === 0;
    if (expiring) return;
    const fxd = formLevel(f) > 0 ? formFx(f.hero, formLevel(f)) : null;
    const pw = fxd?.power ?? 0;
    // ground glow under the feet
    this.back.fillStyle(c0, 0.25).fillRect(Math.round(x) - 7 - pw, Math.round(y) - 1, 14 + pw * 2, 1);
    if (!fxd) {
      if (dt > 0) for (let i = emitCount(6, dt); i > 0; i--) this.mote(x, y, c0, c1, 0.5);
      return;
    }
    if (dt <= 0) return;
    switch (fxd.extra) {
      case 'steam':
        for (let i = emitCount(10 + pw * 6, dt); i > 0; i--) {
          this.fx.spawn({ frame: 'puff3', x: x + rnd(-5, 5), y: y - rnd(4, 20), vx: rnd(-10, 10), vy: rnd(-40, -20), drag: 1.5, life: rnd(0.4, 0.8), s0: 0.4, s1: 1.4, a0: 0.55, a1: 0, tint: Math.random() < 0.5 ? c0 : c1, depth: 42 });
        }
        break;
      case 'clouds':
        // Gear Fifth keeps rising steam, without balls orbiting the body.
        for (let i = emitCount(8, dt); i > 0; i--) this.fx.spawn({ frame: 'puff3', x: x + rnd(-5, 5), y: y - rnd(3, 17), vx: rnd(-4, 4), vy: -25, life: 0.4, s0: 0.3, s1: 0.7, a0: 0.35, a1: 0, tint: 0xffffff, depth: 38 });
        break;
      case 'fire':
        for (let i = emitCount(26, dt); i > 0; i--) {
          this.fx.spawn({ frame: Math.random() < 0.4 ? 'p2' : 'p1', x: x + rnd(-8, 8), y: y - rnd(0, 20), vx: rnd(-8, 8), vy: rnd(-90, -40), life: rnd(0.3, 0.6), a0: 1, a1: 0, tint: Math.random() < 0.5 ? c1 : c0, add: Math.random() < 0.5, depth: 42 });
        }
        break;
      case 'lightning':
        this.lightning(f, x, y, c1, pw);
        for (let i = emitCount(14 + pw * 5, dt); i > 0; i--) this.mote(x, y, c0, c1, 1);
        break;
      default:
        for (let i = emitCount(8 + pw * 6, dt); i > 0; i--) this.mote(x, y, c0, c1, 1);
    }
  }

  private mote(x: number, y: number, c0: number, c1: number, k: number): void {
    this.fx.spawn({ frame: Math.random() < 0.3 ? 'p2' : 'p1', x: x + rnd(-7, 7), y: y - rnd(0, 22), vx: rnd(-6, 6), vy: rnd(-55, -25) * k, life: rnd(0.25, 0.5), a0: 1, a1: 0, tint: Math.random() < 0.6 ? c0 : c1, add: true, depth: 42 });
  }

  /** Crackling lightning: short bright zigzags around the body (redrawn every frame, so it flickers). */
  private lightning(f: Fighter, x: number, y: number, color: number, pw: number): void {
    if (Math.random() < 0.55) return;
    const g = this.front;
    const bolts = 1 + (pw >= 3 ? 1 : 0);
    for (let b = 0; b < bolts; b++) {
      let px = x + rnd(-9, 9);
      let py = y - rnd(2, 24);
      const dir = Math.random() < 0.5 ? -1 : 1;
      for (let i = 0; i < 5; i++) {
        const nx = px + dir * rnd(1, 3);
        const ny = py + rnd(-3, 3);
        g.fillStyle(0xffffff, 1).fillRect(Math.round(Math.min(px, nx)), Math.round(Math.min(py, ny)), Math.max(1, Math.abs(Math.round(nx - px))), 1);
        g.fillStyle(color, 0.8).fillRect(Math.round(nx), Math.round(ny), 1, 1);
        px = nx;
        py = ny;
      }
    }
    void f;
  }

  /** Chakra tails (Naruto's forms) behind the body. */
  private tails(f: Fighter, x: number, y: number, time: number): void {
    const fox = f.hero === 'naruto' && formLevel(f) >= 1 && formLevel(f) <= 3 && f.state !== 'melee' && f.state !== 'special';
    drawTails(this.back, formFx(f.hero, formLevel(f)), x, y, f.facing, time, 1, fox);
    if (formFx(f.hero, formLevel(f)).ghostTails && Math.random() < 0.5) {
      // the aura tail sheds crimson sparks
      this.fx.spawn({ frame: 'p1', x: x - f.facing * rnd(5, 18), y: y - rnd(8, 22), vy: rnd(-30, -10), life: rnd(0.2, 0.4), a0: 1, a1: 0, tint: 0xff4a3a, add: true, depth: 42 });
    }
  }

  // ------------------------------------------------------------------ flight, rasengan

  /** A straight downdraft while flying; no orbiting shell around the character. */
  private flight(f: Fighter, x: number, y: number, dt: number): void {
    const [c0, c1] = formLevel(f) > 0 ? powerColors(f) : [0xa8e0ff, 0xffffff];
    const sp = Math.hypot(f.vx, f.vy);
    if ((f.sprintDir !== 0 && Math.abs(f.vx) > 50) || (f.flyRush !== 0 && Math.abs(f.vy) > 50)) {
      // the rush: streaks peel off the body and trail straight back, no downdraft
      if (dt > 0) {
        for (let i = emitCount(26, dt); i > 0; i--) {
          this.fx.spawn({ frame: 'p1', x: x - f.facing * rnd(2, 10), y: y - rnd(2, 20), vx: -f.vx * rnd(0.35, 0.7), vy: -f.vy * (f.flyRush !== 0 ? 0.6 : 0.4) + rnd(-6, 6), life: rnd(0.14, 0.28), a0: 0.9, a1: 0, tint: Math.random() < 0.5 ? c0 : c1, add: true, depth: 42 });
        }
      }
      return;
    }
    if (dt > 0) {
      for (let i = emitCount(10 + sp * 0.08, dt); i > 0; i--) {
        this.fx.spawn({ frame: 'p1', x: x + rnd(-3, 3), y: y + rnd(-1, 2), vx: -f.vx * 0.3 + rnd(-10, 10), vy: rnd(20, 50) - f.vy * 0.2, life: rnd(0.15, 0.3), a0: 0.9, a1: 0, tint: Math.random() < 0.5 ? c0 : c1, add: true, depth: 42 });
      }
    }
  }

  /** Rasengan: a spinning blue orb that forms in the palm, then rides the dash with a trail. */
  private rasengan(v: FighterView, x: number, y: number, dt: number, time: number): void {
    const f = v.fighter;
    const d = baseAbility(f)?.dash;
    if (!d) return;
    const t = f.stateTime;
    const forming = t < d.windup;
    const k = forming ? Math.min(1, t / d.windup) : 1;
    if (formLevel(f) === 0 && !forming && f.recoverAt > 0) return;
    const fade = f.recoverAt > 0 ? Math.max(0, 1 - (t - f.recoverAt) / d.recover) : 1;
    if (fade <= 0) return;
    const { x: ox, y: oy } = rasenganPoint({ ...f, x } as Fighter);
    const cy = oy - f.y + y;
    const r = (1 + k * 3.2 + Math.sin(time * 50) * 0.4 + (f.power === 'hero' ? f.powerLevel * 0.5 : 0)) * fade;
    const g = this.orbs;
    const style = moveLook('naruto', formLevel(f));
    this.choreography.rasengan(v, x, y, ox, cy, k * fade, time, fade);
    this.disc(g, ox, cy, r * 2.6, style.rim, 0.07);
    this.disc(g, ox, cy, r + 1.5, style.rim, 0.85);
    this.disc(g, ox, cy, r, style.core, 1);
    this.disc(g, ox, cy, Math.max(0.8, r * 0.45), 0xffffff, 1);
    this.disc(g, ox - r * 0.25, cy - r * 0.3, Math.max(0.6, r * 0.28), 0xffffff, 0.9);
    for (let i = 0; i < 4; i++) {
      const a = time * 30 + (i * Math.PI) / 2;
      g.fillStyle(i % 2 ? 0xffffff : style.spark, 1).fillRect(Math.round(ox + Math.cos(a) * (r + 1)), Math.round(cy + Math.sin(a) * (r + 1) * 0.6), 1, 1);
    }
    // Counter-rotating spiral bands make the chakra visibly kneaded, rather than a static disc.
    for (let i = 0; i < 22; i++) {
      const a = time * 22 + i * 0.46;
      const spiralR = r * i / 22;
      g.fillStyle(i % 3 ? style.spark : 0xffffff, 0.75).fillRect(Math.round(ox + Math.cos(a) * spiralR), Math.round(cy + Math.sin(a) * spiralR * 0.7), 1, 1);
    }
    if (dt > 0) {
      // the dash sheds sparks straight back along its direction (any of the 8)
      const dir = dashDir(f);
      for (let i = emitCount(forming ? 30 : 70, dt); i > 0; i--) {
        const a = Math.random() * Math.PI * 2;
        const rr = forming ? 8 : 3;
        const back = rnd(40, 90);
        const side = rnd(-15, 15);
        this.fx.spawn({
          frame: 'p1',
          x: ox + Math.cos(a) * rr,
          y: cy + Math.sin(a) * rr,
          vx: forming ? -Math.cos(a) * 40 : -dir.x * back - dir.y * side,
          vy: forming ? -Math.sin(a) * 40 : -dir.y * back + dir.x * side,
          life: rnd(0.12, 0.25),
          a0: 1,
          a1: 0,
          tint: Math.random() < 0.5 ? style.spark : 0xffffff,
          add: true,
          depth: 58,
        });
      }
    }
  }

  // ------------------------------------------------------------------ rubber limbs and giant fists

  /** Rubber arm (or leg for a stretch kick) from the body out to the current reach. */
  private stretchLimb(v: FighterView, x: number, y: number): void {
    const f = v.fighter;
    const look = v.lookFor(formLevel(f));
    const combo = heroDef(f.hero)?.combo;
    const kick = f.state === 'kick' || (f.state === 'melee' && !!combo?.[Math.min(f.combo, combo.length - 1)]?.kick);
    const big = f.specialKind === 'superFist';
    if (f.hero === 'luffy' && !kick) {
      this.luffyArt.arm(v, x, y);
      return;
    }
    const ly = Math.round(kick ? y - 5 : y - SHOULDER_Y_STAND + 1);
    const x0 = Math.round(x + f.facing * 2);
    const len = Math.round(f.w / 2 + f.stretchLen);
    const x1 = x0 + f.facing * len;
    const l = Math.min(x0, x1);
    const w = Math.abs(x1 - x0);
    const g = this.front;
    const skin = hexToNum(look.skin);
    const fist = big ? f.beamWidth : 0;
    g.fillStyle(INK, 1).fillRect(l - 1, ly - 2 - fist * 0.3, w + 2, 4 + fist * 0.6);
    g.fillStyle(skin, 1).fillRect(l, ly - 1 - fist * 0.3, w, 2 + fist * 0.6);
    g.fillStyle(hexToNum(P.white), 0.5);
    for (let i = 6; i < w - 6; i += 7) g.fillRect(l + i, ly - 1, 2, 1);
    const fx0 = x1 - (f.facing > 0 ? 1 : 3);
    g.fillStyle(INK, 1).fillRect(fx0 - 1 - fist, ly - 3 - fist, 6 + fist * 2, 6 + fist * 2);
    g.fillStyle(kick ? hexToNum(look.shoesColor) : skin, 1).fillRect(fx0 - fist, ly - 2 - fist, 4 + fist * 2, 4 + fist * 2);
  }

  // ------------------------------------------------------------------ beams and orbs

  /** Kamehameha charge: a glowing ball between the hands that grows while the button is held. */
  private chargeGlow(v: FighterView, x: number, y: number, time: number, isSuper: boolean): void {
    const f = v.fighter;
    const h = heroDef(f.hero);
    const maxC = isSuper ? (h?.super.beam?.minCharge ?? 0.5) : (h?.second.beam?.maxCharge ?? 1);
    const k = Math.min(1, Math.max(0, f.charge) / maxC);
    const style = moveLook('goku', formLevel(f));
    const [c0, c1] = [style.rim, style.core];
    const near = v.frontHand();
    const far = v.backHand();
    const hx = near && far ? (near.x + far.x) / 2 : x - f.facing * 4;
    const hy = near && far ? (near.y + far.y) / 2 : y - 9;
    const r = 1.2 + k * 3.4 + Math.sin(time * 40) * 0.26;
    this.disc(this.back, hx, hy, r * 2.2, c0, 0.16);
    this.disc(this.front, hx, hy, r, c0, 0.95);
    this.disc(this.front, hx, hy, r * 0.6, c1, 1);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4 + time * 4;
      const distance = r + 3 + (1 - (time * 4.8 + i * 0.3) % 1) * (8 + k * 5);
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      this.back.fillStyle(c1, 0.45 + k * 0.4)
        .fillRect(Math.round(hx + dx * distance), Math.round(hy + dy * distance), 2, 1)
        .fillRect(Math.round(hx + dx * (distance + 3)), Math.round(hy + dy * (distance + 3)), 1, 1);
    }
    const level = formLevel(f);
    if (level > 0) {
      if (style.lightning > 0) this.lightning(f, hx, hy + 10, style.spark, style.lightning);
    }
  }

  /** The beam itself: layered coloured bands with a white core, ragged at the edge. */
  private beam(f: Fighter, x: number, y: number, dt: number, time: number, isSuper: boolean): void {
    if (f.beamWidth <= 0.2 || f.stretchLen <= 0) return;
    const o = beamOrigin({ ...f, x, y } as Fighter);
    const dx = Math.cos(f.stretchAngle) * f.facing;
    const dy = Math.sin(f.stretchAngle);
    const len = f.stretchLen;
    const half = f.beamWidth;
    const style = moveLook('goku', formLevel(f));
    const [c0, c1] = [style.rim, style.core];
    const g = this.orbs;
    const px = -dy;
    const py = dx;
    for (let d = 0; d <= len; d += 2) {
      const wob = Math.sin(time * 40 + d * 0.3) * 0.6;
      const taper = d < 6 ? 0.6 + d / 15 : 1;
      const cx = o.x + dx * d;
      const cy = o.y + dy * d;
      const rr = half * taper + wob;
      for (const [k, col, a] of [[2.1, c0, 0.06], [1.5, c0, 0.15], [1.25, c0, 0.45], [1, c0, 1], [0.6, c1, 1], [0.28, 0xffffff, 1]] as const) {
        const r = Math.max(0.5, rr * k);
        g.fillStyle(col, a).fillRect(Math.round(cx - r * Math.abs(px) - 1), Math.round(cy - r * Math.abs(py) - 1), Math.max(2, Math.round(r * Math.abs(px) * 2 + 2)), Math.max(2, Math.round(r * Math.abs(py) * 2 + 2)));
      }
    }
    if (f.hero === 'goku' && f.stateTime < 0.12) {
      const expand = f.stateTime / 0.12;
      const fade = 1 - expand;
      const radius = half * (0.65 + expand);
      for (let i = 0; i < 20; i++) {
        const a = i * Math.PI * 0.1;
        const along = Math.cos(a) * radius * 0.55;
        const across = Math.sin(a) * radius;
        g.fillStyle(i % 3 ? c1 : 0xffffff, fade)
          .fillRect(Math.round(o.x + dx * along + px * across), Math.round(o.y + dy * along + py * across), 2, 2);
      }
    }
    // impact flare at the far end
    this.disc(g, o.x + dx * len, o.y + dy * len, half * 2.8, c0, 0.1);
    this.disc(g, o.x + dx * len, o.y + dy * len, half * 1.3, c1, 0.9);
    const level = formLevel(f);
    if (level > 0) {
      const count = level === 3 ? 4 : 2;
      for (let i = 0; i < count; i++) {
        const distance = ((time * (level === 4 ? 190 : 120) + i * len / count) % Math.max(1, len));
        this.ring(g, o.x + dx * distance, o.y + dy * distance, half * 1.4, style.spark, 0.55, 0.6);
      }
      if (style.lightning > 0) {
        g.lineStyle(1, style.spark, 0.8);
        for (let d = 0; d < len - 8; d += 8) {
          const offset = Math.sin(time * 50 + d * 0.6) * (half + 2);
          g.lineBetween(Math.round(o.x + dx * d + px * offset), Math.round(o.y + dy * d + py * offset), Math.round(o.x + dx * (d + 8) - px * offset), Math.round(o.y + dy * (d + 8) - py * offset));
        }
      }
    }
    if (dt > 0) {
      for (let i = emitCount(40 + half * 8, dt); i > 0; i--) {
        const d = Math.random() * len;
        this.fx.spawn({ frame: 'p1', x: o.x + dx * d + rnd(-half, half) * px, y: o.y + dy * d + rnd(-half, half) * py, vx: rnd(-20, 20), vy: rnd(-30, 10), life: rnd(0.1, 0.3), a0: 1, a1: 0, tint: Math.random() < 0.5 ? c1 : c0, add: true, depth: 58 });
      }
    }
  }

  /** Tailed Beast Bomb charging overhead (the flying orb is drawn by drawOrbs). */
  private bombOrb(f: Fighter, x: number, y: number, time: number, dt: number): void {
    if(f.hero==='naruto'&&formLevel(f)===4){
      const b=heroDef('naruto')!.super.bomb!;
      const fade=f.charge<0?Math.max(0,1-(f.stateTime-b.windup)/.3):1;
      const recovery=f.charge<0?Math.max(0,f.stateTime-b.windup):0;
      const air=!f.grounded;
      const tilt=this.avatars.kurama(x,y,f.facing,fade,time,f.charge<0||f.charge>=SPIRIT_FORM.end,f.stretchAngle,f.charge<0?1:f.charge,recovery,air);
      const gather=bijudamaGather(f.charge);
      if(f.charge>=0&&gather.k>0){
        // the orb sits in the jaws, so it follows the head as it comes down from the roar
        const muzzle=avatarLaunch('naruto',4,f.stretchAngle+tilt);
        this.avatars.bijudama(this.orbs,x+f.facing*muzzle.ahead,y-muzzle.up+(air?airBob(time):0),(b.size+b.sizePerLevel*3)*gather.size,gather.k,time);
      }
      return;
    }
    if (f.charge < 0) {
      return;
    }
    if (f.hero === 'goku') {
      this.spiritBomb(f, x, y, dt);
      return;
    }
    const [c0, c1] = powerColors(f);
    const k = Math.max(0.1, Math.min(1, f.charge));
    const level = formLevel(f);
    const r = 1.5 + k * (3.5 + level * 1.2);
    const beast = level === 2 || level === 3;
    const cx = x + f.facing * (beast ? 10 : 2);
    const cy = beast ? y - 19 : y - 31 - r * 0.5;
    const g = this.orbs;
    if (level === 1) drawRasenShuriken(g, cx, cy, r, time);
    else {
      this.disc(g, cx, cy, r + 2, c1, 0.5);
      this.disc(g, cx, cy, r + 1, c0, 1);
      this.disc(g, cx, cy, Math.max(1, r - 1), hexToNum('#18060c'), 1);
      this.disc(g, cx - r * 0.25, cy - r * 0.3, r * 0.3, level === 4 ? 0xffda75 : 0xb54b81, 0.65);
    }
    if (beast) this.choreography.rasengan(this.views[f.id], x, y, cx, cy, k, time);
    for (let i = 0; i < 6; i++) {
      const a = time * 11 + (i * Math.PI) / 3;
      g.fillStyle(i % 2 ? c1 : c0, 1).fillRect(Math.round(cx + Math.cos(a) * (r + 2)) - 1, Math.round(cy + Math.sin(a) * (r + 2)) - 1, 2, 2);
    }
    if (dt > 0) {
      for (let i = emitCount(40, dt); i > 0; i--) {
        const a = Math.random() * Math.PI * 2;
        this.fx.spawn({ frame: 'p1', x: cx + Math.cos(a) * (r + 10), y: cy + Math.sin(a) * (r + 10), vx: -Math.cos(a) * 50, vy: -Math.sin(a) * 50, life: 0.2, a0: 1, a1: 0, tint: c1, add: true, depth: 58 });
      }
    }
  }

  private spiritBall(x: number, y: number, r: number): void {
    const g = this.orbs;
    this.disc(g, x, y, r * 1.3, 0x439ddd, 0.08);
    this.disc(g, x, y, r + 1, 0x3d9ed8);
    this.disc(g, x - r * 0.07, y - r * 0.07, r * 0.92, 0x84daed);
    this.disc(g, x - r * 0.16, y - r * 0.16, r * 0.73, 0xc9f7ff);
    this.disc(g, x - r * 0.24, y - r * 0.23, r * 0.48, 0xf6ffff);
    // Small bright fissures are on the ball's surface, not orbiting the fighter.
    g.fillStyle(0xe9fcff, 0.8).fillRect(Math.round(x - r * 0.7), Math.round(y - r * 0.3), Math.max(1, Math.round(r * 0.2)), 1);
    g.fillStyle(0x419bcf, 0.7).fillRect(Math.round(x + r * 0.5), Math.round(y + r * 0.4), Math.max(1, Math.round(r * 0.2)), 1);
  }

  private spiritBomb(f: Fighter, x: number, y: number, dt: number): void {
    const b = heroDef('goku')!.super.bomb!;
    const maxRadius = b.size + b.sizePerLevel * Math.max(0, formLevel(f) - 1);
    const k = Math.max(0.06, Math.min(1, f.charge));
    const r = maxRadius * k;
    // Gather overhead, then lower and push the fully formed ball out of both palms.
    const release = Math.max(0, (k - 0.75) / 0.25);
    const cx = x + f.facing * (maxRadius + 12) * release;
    const cy = lerp(y - 32 - r, y - SHOULDER_Y_STAND - 2, release);
    this.spiritBall(cx, cy, r);
    for (let n = emitCount(30, dt); n > 0; n--) {
      const sx = cx + rnd(-r - 35, r + 35);
      const sy = cy - rnd(r + 12, r + 35);
      this.fx.spawn({ frame: 'p1', x: sx, y: sy, vx: (cx - sx) / 0.25, vy: (cy - sy) / 0.25, life: 0.25, a0: 0.2, a1: 0.9, tint: 0xe9fcff, add: true, depth: 56 });
    }
  }

  private drawOrbs(alpha: number, dt: number, time: number): void {
    const g = this.orbs;
    for (const bl of this.world.bullets) {
      if (!bl.active || bl.weapon.startsWith('ash:')) continue;
      if (bl.kind === 'cannonball') {
        const cx = lerp(bl.px, bl.x, alpha);
        const cy = lerp(bl.py, bl.y, alpha);
        this.disc(g, cx, cy, 3.5, INK, 1);
        this.disc(g, cx - 1, cy - 1, 1, hexToNum(P.steel2), 1);
        continue;
      }
      if (bl.kind !== 'chakra' && bl.kind !== 'ki') continue;
      const x = lerp(bl.px, bl.x, alpha);
      const y = lerp(bl.py, bl.y, alpha);
      if (drawOnePieceProjectile(g, bl, x, y, time) || drawBleachProjectile(g, bl, x, y, time) ||
          drawBlackCloverProjectile(g, bl, x, y, time) || drawVegetaProjectile(g, bl, x, y, time)) continue;
      const r = Math.max(2, bl.size + 1);
      const sp = Math.hypot(bl.vx, bl.vy) || 1;
      if (bl.weapon === 'sasuke:second' || bl.weapon === 'sasuke:super') {
        this.sasukeArt.projectile(g, bl, x, y, time);
        continue;
      }
      if (bl.weapon === 'goku:super' && bl.kind === 'ki') {
        this.spiritBall(x, y, bl.size);
        for (let i = emitCount(45, dt); i > 0; i--) this.fx.spawn({ frame: 'p1', x: x - bl.vx / sp * bl.size, y: y + rnd(-bl.size * 0.4, bl.size * 0.4), vx: -bl.vx * 0.1, vy: rnd(-5, 5), life: 0.2, a0: 0.8, a1: 0, tint: 0xc9f7ff, add: true, depth: 56 });
        continue;
      }
      if (bl.kind === 'chakra') {
        // Use the form recorded at launch so a hit or reflection cannot change the projectile's art.
        const level = bl.form || 2;
        const colors = formFx('naruto', level).aura;
        const [c0, c1] = level === 1 ? [0x3c89d8, 0xe8fbff] : [hexToNum(colors[0]), hexToNum(colors[1])];
        if (level === 1) drawRasenShuriken(g, x, y, r, time, { dx: bl.vx / sp, dy: bl.vy / sp, traveled: bl.traveled });
        else {
          this.disc(g, x, y, r + 2, c1, 0.85);
          this.disc(g, x, y, r + 1, c0, 1);
          this.disc(g, x, y, r - 1, hexToNum('#2a0610'), 1);
          this.disc(g, x - r * 0.25, y - r * 0.3, r * 0.3, c1, 0.5);
        }
        for (let i = 0; i < 6; i++) {
          const a = time * 9 + (i * Math.PI) / 3;
          g.fillStyle(i % 2 ? c1 : 0xffffff, 1).fillRect(Math.round(x + Math.cos(a) * (r + 2)) - 1, Math.round(y + Math.sin(a) * (r + 2)) - 1, 2, 2);
        }
        for (let i = emitCount(40 + r * 5, dt); i > 0; i--) {
          this.fx.spawn({ frame: 'p2', x: x - (bl.vx / sp) * r, y: y + rnd(-r, r), vx: -bl.vx * 0.15 + rnd(-15, 15), vy: rnd(-20, 20), life: rnd(0.15, 0.3), a0: 1, a1: 0, tint: Math.random() < 0.5 ? c0 : c1, add: true, depth: 56 });
        }
      } else {
        this.disc(g, x, y, r + 1, hexToNum('#7ad8ff'), 0.8);
        this.disc(g, x, y, r, hexToNum('#fff8c0'), 1);
        this.disc(g, x, y, Math.max(1, r - 2), 0xffffff, 1);
        for (let i = emitCount(30 + r * 6, dt); i > 0; i--) {
          this.fx.spawn({ frame: 'p1', x: x - (bl.vx / sp) * r, y: y + rnd(-r, r), vx: -bl.vx * 0.1, vy: rnd(-10, 10), life: rnd(0.1, 0.25), a0: 1, a1: 0, tint: Math.random() < 0.5 ? hexToNum('#7ad8ff') : 0xffffff, add: true, depth: 56 });
        }
      }
    }
  }
}
