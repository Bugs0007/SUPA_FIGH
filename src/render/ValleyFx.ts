import Phaser from 'phaser';
import { hash2 } from '../art/canvas';
import { hexToNum } from '../art/palette';
import { bakeValleyFalls, bakeValleyScenery, DEEP_BELOW, FALLS, RIVER, VALLEY_COLORS as C, VALLEY_WEATHER, valleyTerrainKey, waterAt } from '../art/valleyArt';
import { TILE } from '../sim/constants';
import { VALLEY_LAND } from '../sim/map/maps/valley';
import type { World } from '../sim/world';

/** Falls scroll speeds (px/s), river shimmer drift and splash tuning: visual only. */
const FX = { body: 90, streaks: 190, drift: 9, splashSpeed: 45, landSpeed: 160, rain: 70, trickle: 70 };

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

/**
 * Valley of the End motion (theme 'valley'): the waterfall scrolls behind the stone (the stone and the rock framing the
 * notch are re-drawn on top of it from the baked terrain texture), water splits around the boulders, a big foam cloud
 * churns at its foot, mist drifts up, side trickles run down the cliff, and the river surface sits IN FRONT of fighters
 * so anyone standing in the river is shin-deep, kicking up splashes as they move or land.
 */
export class ValleyFx {
  private body: Phaser.GameObjects.TileSprite;
  private streaks: Phaser.GameObjects.TileSprite;
  private terrain: Phaser.GameObjects.Image;
  private back: Phaser.GameObjects.Graphics;
  private front: Phaser.GameObjects.Graphics;
  private drops: Drop[] = [];
  private lastVy: number[] = [];
  private last = 0;

  constructor(private scene: Phaser.Scene, private world: World) {
    const f = bakeValleyFalls(scene);
    bakeValleyScenery(scene, world.def);
    const top = FALLS.crest + 3;
    const h = RIVER.y - top;
    this.body = scene.add.tileSprite(FALLS.x0, top, f.w, h, f.body).setOrigin(0, 0).setDepth(0.6);
    this.streaks = scene.add.tileSprite(FALLS.x0, top, f.w, h, f.streaks).setOrigin(0, 0).setDepth(0.61);
    this.terrain = scene.add.image(0, 0, valleyTerrainKey(world.def)).setOrigin(0, 0).setDepth(0.7);
    this.deepWater();
    this.back = scene.add.graphics().setDepth(21);
    this.front = scene.add.graphics().setDepth(45);
  }

  /** Deep water under the river and below the map (behind the scenery, so the baked river meets it seamlessly): bands, faint streaks, bubbles. */
  private deepWater(): void {
    const w = this.world.map.pxW;
    const bottom = this.world.map.pxH + DEEP_BELOW;
    const g = this.scene.add.graphics().setDepth(0.45);
    for (let y = RIVER.y; y < bottom; y += 6) g.fillStyle(hexToNum(waterAt(y)), 1).fillRect(-DEEP_BELOW, y, w + DEEP_BELOW * 2, 6);
    for (let i = 0; i < 260; i++) {
      const x = -400 + hash2(i, 1, 21) * (w + 800);
      const y = RIVER.y + 10 + hash2(i, 2, 21) * (bottom - RIVER.y - 20);
      const len = 8 + Math.floor(hash2(i, 3, 21) * 26);
      g.fillStyle(hexToNum(C.w2), 0.07 + hash2(i, 4, 21) * 0.08).fillRect(Math.round(x), Math.round(y), len, 1);
      if (i % 9 === 0) g.fillStyle(hexToNum(C.w3), 0.14).fillRect(Math.round(x + len), Math.round(y - 3), 1, 1); // a bubble
    }
  }

  update(time: number, alpha: number): void {
    const dt = Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    this.body.tilePositionY = -Math.floor(time * FX.body) % 128;
    this.streaks.tilePositionY = -Math.floor(time * FX.streaks) % 128;

    const g = this.back.clear();
    const fw = FALLS.x1 - FALLS.x0;
    // the water splitting around each boulder: a dry shadow right under it, white streams down both sides, spray on top
    for (const [bx0, by0, bx1] of VALLEY_LAND.boulders) {
      const x0 = bx0 * TILE;
      const x1 = (bx1 + 1) * TILE;
      const y = by0 * TILE;
      const bw = x1 - x0;
      for (let k = 0; k < 26; k++) {
        const inset = Math.min(bw / 2 - 2, k * 0.55);
        g.fillStyle(hexToNum(C.w0), 0.32 * (1 - k / 26)).fillRect(x0 + inset + 3, y + 24 + k, bw - inset * 2 - 6, 1);
      }
      for (let i = 0; i < 10; i++) {
        const p = (time * 2.2 + hash2(i, 3, by0)) % 1;
        const side = i % 2 ? x1 + 2 : x0 - 4;
        g.fillStyle(hexToNum(C.foam), 0.8 * (1 - p)).fillRect(side + (i % 2 ? -1 : 1) * Math.round(p * 4), Math.round(y + 2 + p * 40), 2, 5);
      }
      for (let i = 0; i < 9; i++) {
        const p = (time * 1.7 + hash2(i, 7, bx0)) % 1;
        const sx = x0 - 4 + hash2(i, 8, bx0) * (bw + 8);
        const dir = sx < (x0 + x1) / 2 ? -1 : 1;
        g.fillStyle(hexToNum(C.foam), 0.75 * (1 - p)).fillRect(Math.round(sx + dir * p * 12), Math.round(y - 2 - p * 8 + p * p * 22), 2, 2);
      }
    }
    // side trickles running down the cliff beside the falls: a thin wet line with bright pulses sliding down it
    for (let i = 0; i < 4; i++) {
      const side = i % 2;
      const off = 8 + Math.floor(hash2(i, 1, 13) * 22);
      const x = side ? FALLS.x1 + off : FALLS.x0 - off - 2;
      const y0 = FALLS.crest + 8 + Math.floor(hash2(i, 2, 13) * 24);
      for (let y = y0; y < RIVER.y - 6; y += 2) {
        const wx = x + Math.round(Math.sin(y * 0.045 + i) * 2);
        g.fillStyle(hexToNum(C.w3), 0.4).fillRect(wx, y, 1, 2);
        if ((y + Math.floor(time * FX.trickle) + i * 7) % 16 < 4) g.fillStyle(hexToNum(C.w4), 0.75).fillRect(wx, y, 2, 2);
      }
    }
    // the foam cloud churning at the foot of the falls: three layers of rounded puffs, spreading into the pool
    const puff = (x: number, y: number, r: number, color: string, a: number) => {
      g.fillStyle(hexToNum(color), a);
      for (let k = -r; k <= Math.floor(r * 0.4); k++) {
        const half = Math.round(Math.sqrt(Math.max(0, r * r - k * k)));
        g.fillRect(Math.round(x - half), Math.round(y + k), half * 2, 1);
      }
    };
    for (const [n, rr, dy, color, a, spread] of [[18, 24, -16, C.w4, 0.4, 0], [30, 13, -7, C.foam, 0.8, 16], [34, 6, 1, C.foam, 0.8, 70]] as const) {
      for (let i = 0; i < n; i++) {
        const x = FALLS.x0 - spread + hash2(i, 1, rr) * (fw + spread * 2) + Math.sin(time * 0.9 + i * 2.1) * 3;
        const y = RIVER.y + dy - hash2(i, 4, rr) * rr * 0.6 + Math.sin(time * (2.2 + hash2(i, 2, rr) * 2.5) + i) * 2.5;
        const r = rr * (0.6 + hash2(i, 3, rr) * 0.6) + Math.sin(time * 3 + i) * 1.2;
        puff(x, y, Math.max(2, Math.round(r)), color, a);
      }
    }
    // mist: pale puffs drifting up off the foot of the falls
    for (let i = 0; i < 70; i++) {
      const p = (time * (0.12 + hash2(i, 9, 6) * 0.1) + hash2(i, 4, 6)) % 1;
      const x = FALLS.x0 - 20 + hash2(i, 5, 6) * (fw + 40) + Math.sin(time * 0.6 + i) * 12;
      const s = i % 3 ? 2 : 3;
      g.fillStyle(hexToNum(C.foam), 0.35 * (1 - p)).fillRect(Math.round(x), Math.round(RIVER.y - 14 - p * 170), s, s);
    }

    // the river surface in front of the fighters (they stand shin-deep), shimmer drifting downstream
    const fr = this.front.clear();
    const h = this.world.map.pxH - RIVER.y;
    fr.fillStyle(hexToNum(C.w1), 0.55).fillRect(RIVER.x0, RIVER.y + 1, RIVER.x1 - RIVER.x0, 10);
    fr.fillStyle(hexToNum(C.w1), 0.25).fillRect(RIVER.x0, RIVER.y + 11, RIVER.x1 - RIVER.x0, Math.max(0, h - 10));
    fr.fillStyle(hexToNum(C.w3), 0.8).fillRect(RIVER.x0, RIVER.y, RIVER.x1 - RIVER.x0, 1);
    for (let i = 0; i < 40; i++) {
      const span = RIVER.x1 - RIVER.x0;
      const x = RIVER.x0 + ((hash2(i, 1, 9) * span + time * FX.drift * (1 + hash2(i, 2, 9))) % span);
      const y = RIVER.y + 2 + Math.floor(hash2(i, 3, 9) * (h - 4));
      const on = Math.sin(time * 2 + i * 1.7) > -0.2;
      if (on) fr.fillStyle(hexToNum(i % 4 ? C.w2 : C.w3), 0.75).fillRect(Math.round(x), y, 4 + (i % 3) * 3, 1);
    }

    // splashes: moving or landing in the river
    this.world.fighters.forEach((f, i) => {
      const prev = this.lastVy[i] ?? 0;
      this.lastVy[i] = f.vy;
      if (!f.alive || f.gone || dt <= 0) return;
      const x = f.px + (f.x - f.px) * alpha;
      const y = f.py + (f.y - f.py) * alpha;
      if (x < RIVER.x0 || x > RIVER.x1 || y < RIVER.y - 2 || y > RIVER.y + 12) return;
      const landing = f.grounded && prev > FX.landSpeed;
      const n = landing ? 10 : Math.abs(f.vx) > FX.splashSpeed && Math.random() < dt * 14 ? 1 : 0;
      for (let k = 0; k < n; k++) {
        this.drops.push({ x: x + (Math.random() - 0.5) * 10, y: RIVER.y, vx: (Math.random() - 0.5) * 90 - f.vx * 0.2, vy: -60 - Math.random() * (landing ? 120 : 60), life: 0.5 });
      }
    });
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life -= dt;
      d.vy += 500 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.life <= 0 || d.y > RIVER.y + 2) {
        this.drops.splice(i, 1);
        continue;
      }
      fr.fillStyle(hexToNum(C.foam), 0.9).fillRect(Math.round(d.x), Math.round(d.y), 2, 2);
    }
    if (VALLEY_WEATHER === 'rain') {
      const view = this.scene.cameras.main.worldView;
      fr.fillStyle(0xb8c8d4, 0.35);
      for (let i = 0; i < 90; i++) {
        const x = view.x + ((hash2(i, 1, 3) * view.width - time * FX.rain * 0.4) % view.width + view.width) % view.width;
        const y = view.y + ((hash2(i, 2, 3) * view.height + time * FX.rain * 6) % view.height);
        fr.fillRect(Math.round(x), Math.round(y), 1, 5);
      }
    }
  }

  destroy(): void {
    this.body.destroy();
    this.streaks.destroy();
    this.terrain.destroy();
    this.back.destroy();
    this.front.destroy();
  }
}
