import Phaser from 'phaser';
import { hash2 } from '../art/canvas';
import { BRAZIERS, CRYSTALS, EMBLEM, flameAt } from '../art/celestialArt';
import type { World } from '../sim/world';

/** Petal drift and flame tuning: visual only. */
const FX = { petals: 70, fall: 16, wind: 22, flameRate: 9 };

/**
 * Celestial Colosseum motion (theme 'celestial'): brazier flames with warm light pools, cherry petals and gold
 * leaves drifting across the palace, crystal drops that glint, and the stage's sun emblem slowly breathing light.
 * Behind the fighters (depth 21-22), so it never hides the fight.
 */
export class CelestialFx {
  private g: Phaser.GameObjects.Graphics;
  private glows: Phaser.GameObjects.Image[] = [];
  private emblem: Phaser.GameObjects.Image;
  private rays: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, private world: World) {
    this.g = scene.add.graphics().setDepth(21);
    // god rays: soft beams of sunset light slanting in from the upper right, behind the fighters
    const w = world.map.pxW;
    const h = world.map.pxH;
    this.rays = scene.add.graphics().setDepth(21.5).setBlendMode(Phaser.BlendModes.ADD);
    for (let i = 0; i < 5; i++) {
      const x = w * (0.3 + i * 0.17) + hash2(i, 0, 12) * 60;
      const bw = 30 + hash2(i, 1, 12) * 50;
      const len = h * (0.55 + hash2(i, 3, 12) * 0.3);
      const dx = -len * 0.5;
      // soft edges: nested beams, each narrower and a little brighter; the beam fades out by stepping its length
      for (let k = 0; k < 4; k++) {
        const inset = (bw * k) / 9;
        for (let j = 0; j < 3; j++) {
          const l = len * (1 - j * 0.28);
          const a = 0.009 + hash2(i, 2, 12) * 0.006;
          this.rays.fillStyle(0xffc878, a);
          this.rays.fillPoints([new Phaser.Geom.Point(x + inset, 0), new Phaser.Geom.Point(x + bw - inset, 0), new Phaser.Geom.Point(x + bw - inset + dx * (l / len), l), new Phaser.Geom.Point(x + inset + dx * (l / len), l)], true);
        }
      }
    }
    for (const b of BRAZIERS) {
      const f = flameAt(b);
      this.glows.push(scene.add.image(f.x, f.y - 2, 'fx', 'glowBig').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffa040).setAlpha(0.5).setScale(b.big ? 2.2 : 1.5).setDepth(22));
    }
    this.emblem = scene.add.image(EMBLEM.x, EMBLEM.y, 'fx', 'glowBig').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd070).setDepth(22).setScale(2.4);
  }

  update(time: number): void {
    const g = this.g.clear();
    // flames: three stacked tongues per brazier, flickering
    BRAZIERS.forEach((b, i) => {
      const f = flameAt(b);
      const s = b.big ? 1 : 0.7;
      const fl = Math.sin(time * FX.flameRate + i * 1.7) * 0.5 + Math.sin(time * 23 + i) * 0.25;
      const h = Math.round((11 + fl * 3) * s);
      for (const [w, hh, col, a] of [[8, h, 0xd8401a, 0.9], [6, h - 2, 0xff8a24, 1], [4, h - 5, 0xffd060, 1], [2, h - 8, 0xfff6d0, 1]] as const) {
        const ww = Math.max(1, Math.round(w * s));
        for (let y = 0; y < hh; y++) {
          const t = y / Math.max(1, hh);
          const half = Math.max(0, Math.round((ww / 2) * (1 - t * t)));
          const sway = Math.round(Math.sin(time * 7 + y * 0.5 + i) * t * 2);
          g.fillStyle(col, a).fillRect(f.x - half + sway, f.y - y, half * 2 || 1, 1);
        }
      }
      // embers rising
      for (let k = 0; k < 3; k++) {
        const p = (time * 0.7 + hash2(i, k, 3)) % 1;
        g.fillStyle(0xffc060, 1 - p).fillRect(Math.round(f.x + Math.sin(time * 3 + k * 2) * 4 * p), Math.round(f.y - h - p * 26), 1, 1);
      }
      this.glows[i].setAlpha(0.42 + fl * 0.08);
    });
    // crystal glints: a cross of light that comes and goes
    CRYSTALS.forEach((c, i) => {
      const p = (time * 0.35 + hash2(i, 1, 8)) % 1;
      if (p > 0.12) return;
      const a = 1 - Math.abs(p - 0.06) / 0.06;
      g.fillStyle(0xffffff, a).fillRect(c.x - 3, c.y, 7, 1).fillRect(c.x, c.y - 3, 1, 7);
    });
    this.emblem.setAlpha(0.35 + Math.sin(time * 1.3) * 0.12);
    this.rays.setAlpha(0.8 + Math.sin(time * 0.4) * 0.2);
    // petals and gold leaves drifting across the palace (wrap around the map)
    const w = this.world.map.pxW;
    const hgt = this.world.map.pxH;
    for (let i = 0; i < FX.petals; i++) {
      const sp = 0.6 + hash2(i, 2, 4) * 0.8;
      const x = (((hash2(i, 0, 4) * w + time * FX.wind * sp + Math.sin(time * 0.9 + i) * 14) % w) + w) % w;
      const y = (hash2(i, 1, 4) * hgt + time * FX.fall * sp) % hgt;
      const gold = i % 3 === 0;
      const flip = Math.sin(time * 4 * sp + i) > 0;
      g.fillStyle(gold ? 0xf2c860 : 0xffb8d0, 0.85).fillRect(Math.round(x), Math.round(y), flip ? 2 : 1, flip ? 1 : 2);
      if (!gold && i % 2) g.fillStyle(0xff8ab0, 0.85).fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1);
    }
  }

  destroy(): void {
    this.g.destroy();
    this.rays.destroy();
    this.emblem.destroy();
    for (const i of this.glows) i.destroy();
  }
}
