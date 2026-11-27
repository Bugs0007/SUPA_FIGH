import Phaser from 'phaser';
import { armFrame, BF, FRAME_META, type FighterTextures } from '../art/fighterArt';
import { moveLook } from '../art/heroMoves';
import { formFx } from '../art/heroArt';
import { armSprite } from '../art/avatarSprites';
import { hexToNum } from '../art/palette';
import { paintRuns } from '../art/pixelRaster';
import { narutoSwingTime, type FighterView } from './FighterView';
import { formLevel } from './formLevel';
import { CLONE_SLINGSHOT } from '../sim/data/heroes';

type Graphics = Phaser.GameObjects.Graphics;
interface Echo {
  root: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Image;
  head: Phaser.GameObjects.Image;
  front: Phaser.GameObjects.Image;
  back: Phaser.GameObjects.Image;
}

/** Pooled visual assistants and form choreography. No simulation fighters are created here. */
export class HeroChoreography {
  private echoes = new Map<number, Echo[]>();
  private blinks: { id: number; t: number; level: number; fromX: number; fromY: number; toX: number; toY: number; strike: boolean }[] = [];

  constructor(scene: Phaser.Scene, private views: FighterView[], private back: Graphics, private front: Graphics) {
    for (const v of views) {
      if (v.fighter.master >= 0 || !['naruto', 'goku'].includes(v.fighter.hero)) continue;
      const echoes: Echo[] = [];
      for (let i = 0; i < (v.fighter.hero === 'naruto' ? 2 : 3); i++) {
        const body = scene.add.image(0, 0, v.tex.body, BF.WINDUP).setOrigin(0.5, 1);
        const head = scene.add.image(0, 0, v.tex.head, 0).setOrigin(0.5, 13 / 16);
        const front = scene.add.image(0, 0, v.tex.arm, 0);
        const back = scene.add.image(0, 0, v.tex.arm, 0).setTint(0xb3acc9);
        const root = scene.add.container(0, 0, [back, body, head, front]).setDepth(38).setVisible(false);
        echoes.push({ root, body, head, front, back });
      }
      this.echoes.set(v.fighter.id, echoes);
    }
  }

  private pose(e: Echo, tex: FighterTextures, frame: number, angle: number): void {
    const m = FRAME_META[frame];
    e.body.setTexture(tex.body, frame);
    e.head.setTexture(tex.head, 0).setPosition(m.neckX - 16, m.neckY - 32);
    e.front.setTexture(tex.arm, armFrame(angle, 1)).setPosition(m.shX - 16, m.shY - 32);
    e.back.setTexture(tex.arm, armFrame(angle + 0.4, 1)).setPosition(m.bshX - 16, m.bshY - 32);
  }

  begin(dt: number): void {
    for (const echoes of this.echoes.values()) for (const e of echoes) e.root.setVisible(false);
    for (let i = this.blinks.length - 1; i >= 0; i--) {
      const b = this.blinks[i];
      b.t += dt;
      const v = this.views[b.id];
      if (b.t > 0.32 || !v?.fighter.alive || v.fighter.gone) { this.blinks.splice(i, 1); continue; }
      const echoes = this.echoes.get(b.id) ?? [];
      if (!echoes.length) continue;
      const direction = Math.sign(b.toX - b.fromX) || v.fighter.facing;
      const style = moveLook(v.fighter.hero, b.level);
      echoes.forEach((e, k) => {
        const t = k * 0.23;
        const fade = Math.max(0, 1 - b.t / (0.32 - k * 0.035));
        const frame = k === 0 ? BF.WINDUP : k === 2 && b.strike ? BF.CROSS : BF.APEX;
        this.pose(e, v.texFor(b.level), frame, k === 0 ? -1.48 : k === 1 ? 0.8 : -0.18);
        e.root.setVisible(true).setPosition(b.fromX + (b.toX - b.fromX) * t, b.fromY + (b.toY - b.fromY) * t + 12)
          .setScale(direction, 1).setAlpha(fade * (0.58 - k * 0.08));
        for (let row = 0; row < 3; row++) {
          const width = 11 + row * 3 + k * 2;
          const offset = Math.round(e.root.x - direction * row * 2);
          this.back.fillStyle(row === 0 ? style.spark : style.rim, fade * (0.8 - row * 0.17))
            .fillRect(offset - Math.floor(width / 2), Math.round(e.root.y) - 24 + row * 6, width, 1);
        }
      });
    }
  }

  blink(id: number, fromX: number, fromY: number, toX: number, toY: number): void {
    const f = this.views[id]?.fighter;
    if (f?.hero !== 'goku') return;
    this.blinks = this.blinks.filter(b => b.id !== id);
    this.blinks.push({ id, t: 0, level: formLevel(f), fromX, fromY, toX, toY, strike: f.specialKind === 'formCombo' });
  }

  /** Cubic chakra limb, painted in integer pixels at the same density as the fighter. */
  curve(g: Graphics, points: [number, number, number, number, number, number, number, number], color: number, width: number, alpha = 1): void {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = points;
    g.fillStyle(color, alpha);
    const steps = Math.min(56, Math.max(24, Math.ceil(Math.hypot(x3 - x0, y3 - y0) * 1.5)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const u = 1 - t;
      const x = u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3;
      const y = u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3;
      g.fillRect(Math.round(x) - Math.floor(width / 2), Math.round(y) - Math.floor(width / 2), width, width);
    }
  }

  /** Solid, outlined chakra forearms and cupped palms, above the body but below the orb. */
  kuramaArms(x: number, y: number, ox: number, oy: number, radius: number, alpha = 1): void {
    // two gold chakra arms rise from the shoulders and cup the sphere, fingers turned in (pixel art, like the punches)
    for (const side of [-1, 1] as const) {
      const hx = ox + side * (radius + 4);
      const arm = armSprite({ kind: 'kurama', s: [x + side * 5, y - 14], e: [Math.round(x + side * 26), Math.round(y - 33)], h: [Math.round(hx), Math.round(oy)], d: -side as 1 | -1, thick: 7, step: 0 });
      paintRuns(this.front, arm.baked, arm.ox, arm.oy, false, alpha);
    }
  }

  rasengan(v: FighterView, x: number, y: number, ox: number, oy: number, phase: number, time: number, alpha = 1): void {
    const f = v.fighter;
    const level = formLevel(f);
    const style = moveLook(f.hero, level);
    if (level === 4) {
      // Side-on silhouette: one arm trails from the shoulder to the orb, behind Naruto.
      const arm = armSprite({ kind: 'kurama', s: [x - f.facing * 4, y - 15], e: [x - f.facing * 12, oy + 8], h: [ox - f.facing * 4, oy + 2], d: f.facing, thick: 5, step: 0, frame: Math.floor(time * 8) });
      paintRuns(this.back, arm.baked, arm.ox, arm.oy, false, alpha * 0.7);
      return;
    }
    const assistFade = Math.max(0, Math.min(1, (0.48 - f.stateTime) / 0.18));
    if (f.master < 0 && assistFade > 0) {
      const helpers = this.echoes.get(f.id) ?? [];
      for (let i = 0; i < Math.min(style.helpers, helpers.length); i++) {
        const e = helpers[i];
        const ex = x + f.facing * (i === 0 ? -11 : 8);
        const ey = y + (i === 0 ? 0 : 2);
        this.pose(e, v.texFor(level), BF.WINDUP, i === 0 ? -0.25 : 2.8);
        e.root.setVisible(true).setPosition(ex, ey).setScale(f.facing, 1).setAlpha(assistFade * 0.65);
        // Both clones visibly knead the same sphere, rather than making unrelated attacks.
        this.curve(this.front, [ex, ey - 17, ex + f.facing * 7, ey - 18, ox - f.facing * 4, oy - 6, ox, oy - 2], hexToNum(v.lookFor(level).skin), 2, assistFade * 0.8);
        this.front.fillStyle(0xe2f5ff, assistFade * 0.22).fillRect(Math.round(ex) - 9, Math.round(ey) - 4, 18, 3);
      }
    }
    for (let i = 0; i < style.shapingArms; i++) {
      const upper = i % 2 === 0;
      const sweep = Math.sin(time * 14 + i) * 2;
      const spread = 15 + i * 4;
      const side = f.facing;
      const points: [number, number, number, number, number, number, number, number] = [x - side * 5, y - 9, x - side * spread, y - (upper ? 34 : 3), ox + side * (9 + i * 3), oy + (upper ? -12 : 12) + sweep, ox + side * 2, oy + (upper ? -3 : 3) * phase];
      const width = level === 4 ? 4 : level === 1 ? 3 : 4;
      const color = level === 4 ? 0xf9c341 : hexToNum(formFx('naruto', level).tailColors[0]);
      // Most of the shaping limb stays behind the fighter; only its fingertips cup the orb.
      this.curve(this.back, points, style.rim, width + 1, level === 1 ? 0.18 : 0.5);
      this.curve(this.back, points, color, width - 1, level === 1 ? 0.55 : 0.75);
      this.curve(this.back, points, level === 3 ? 0xefdfc1 : style.spark, 1, 0.65);
      this.front.fillStyle(level === 3 ? 0xefdfc1 : style.spark, 0.8).fillRect(Math.round(ox) + side * 2, Math.round(oy) + (upper ? -4 : 3), 2, 2);
      if (level === 4) {
        // Three chakra fingers cup the orb, with the cloak's black markings on the wrist.
        for (let finger = -1; finger <= 1; finger++) this.front.fillStyle(style.spark, 0.85).fillRect(Math.round(ox) + side * (3 + Math.abs(finger)), Math.round(oy) + finger * 3, 2, 2);
      }
    }
  }

  cast(v: FighterView, x: number, y: number, time: number): void {
    const f = v.fighter;
    const level = formLevel(f);
    const style = moveLook('naruto', level);
    const echoes = this.echoes.get(f.id) ?? [];
    if (f.cloneCount === 0) echoes.forEach((e, i) => {
      this.pose(e, v.texFor(level), BF.WINDUP, 0.25);
      e.root.setVisible(true).setPosition(x + (i === 0 ? -1 : 1) * 18, y).setScale(f.facing, 1).setAlpha(0.65);
    });
    // Smoke drifts upward after the already-visible clones appear; no orbit or reveal delay.
    for (let i = 0; i < 7; i++) {
      const side = i % 2 ? -1 : 1;
      const drift = (time * 14 + i * 3) % 18;
      this.back.fillStyle(level > 0 ? style.spark : 0xe8eff7, 0.28).fillRect(Math.round(x + side * (15 + i % 3)), Math.round(y - 4 - drift), 3, 2);
    }
    this.front.fillStyle(level > 0 ? style.spark : 0xe8eff7, 0.8).fillRect(Math.round(x) + f.facing * 3, Math.round(y) - 14, 2, 4);
  }

  slingshot(v: FighterView, x: number, y: number): void {
    const t=narutoSwingTime(v.fighter);
    if(t<0)return;
    const helpers=this.echoes.get(v.fighter.id)??[];
    const e=helpers[0];if(!e)return;
    const a=t/CLONE_SLINGSHOT.windup*Math.PI*2*CLONE_SLINGSHOT.turns,d=v.fighter.facing;
    this.pose(e,v.texFor(formLevel(v.fighter)),BF.WINDUP,Math.cos(a)>0?0:Math.PI);
    e.root.setVisible(true).setPosition(x,y).setScale(d,1).setAlpha(.85);
    // A single thrower keeps hold of Naruto's hand throughout the circular swing.
    const hx=x+d*Math.cos(a)*12,hy=y-12+Math.sin(a)*2;
    this.curve(this.front,[x,y-16,x+d*5,y-18,hx,hy,hx,hy],hexToNum(v.lookFor(formLevel(v.fighter)).skin),2,.95);
  }

  /** Air launch: echo 0 swings Naruto (like the slingshot), echo 1 uppercuts the enemy at the launch spot, then poofs. */
  airLaunch(v: FighterView, x: number, y: number): void {
    const f = v.fighter;
    this.slingshot(v, x, y);
    const e = (this.echoes.get(f.id) ?? [])[1];
    const t = f.stateTime;
    if (!e || f.charge > 1 || t > 0.3) return;
    const level = formLevel(f);
    const fade = Math.min(1, (0.3 - t) / 0.12);
    const frame = t < 0.1 ? BF.CROUCH : BF.UPPER;
    this.pose(e, v.texFor(level), frame, -1.2);
    e.root.setVisible(true).setPosition(f.anchorX - f.facing * 10, f.anchorY).setScale(f.facing, 1).setAlpha(0.8 * fade);
    if (t > 0.18) for (let i = 0; i < 6; i++) {
      const k = (t - 0.18) / 0.12, s = i % 2 ? -1 : 1;
      this.front.fillStyle(0xe8eff7, 0.5 * (1 - k)).fillRect(Math.round(e.root.x + s * (4 + i * 2 * k)), Math.round(e.root.y - 6 - (i % 3) * 5 - k * 6), 3, 2);
    }
  }

  destroy(): void {
    for (const echoes
 of this.echoes.values()) for (const e of echoes) e.root.destroy();
    this.echoes.clear();
    this.blinks = [];
  }
}
