import Phaser from 'phaser';
import { audio } from '../audio/AudioManager';
import type { SimEvent } from '../sim/events';
import { comboCount, comboHasHero, TEAM_ULT } from '../sim/teamUlt';
import type { World } from '../sim/world';
import type { MomentCam } from './HeroMomentFx';

/**
 * Visuals of the team combo ultimate (sim/teamUlt.ts), visual only (basic but clear; the art can be polished later):
 * the call flare and the "TEAM ULT!" shout, the allies' trails converging on Naruto, the stacked formation with a shared
 * charge that swells, the merged volley with the three heroes' orbs inside, and the giant clash blast.
 */

type G = Phaser.GameObjects.Graphics;

interface TextSink {
  popText(x: number, y: number, text: string, color: number, scale?: number, life?: number): void;
}

interface Shape {
  age: number;
  life: number;
  draw: (g: G, p: number) => void;
}

const TAU = Math.PI * 2;
/** one colour per hero in the volley: Naruto orange, Ichigo orange-red, Luffy red, anyone else white */
const COLORS: Record<string, number> = { naruto: 0xffa31a, ichigo: 0xff5a1f, luffy: 0xe03040 };
const WHITE = 0xffffff;

export class ComboFx {
  private g: G;
  private shapes: Shape[] = [];
  private trails = new Map<number, [number, number][]>();

  constructor(scene: Phaser.Scene, private world: World, private text: TextSink) {
    this.g = scene.add.graphics().setDepth(62).setBlendMode(Phaser.BlendModes.ADD);
  }

  destroy(): void {
    this.shapes.length = 0;
    this.trails.clear();
    this.g.destroy();
  }

  private shape(life: number, draw: (g: G, p: number) => void): void {
    this.shapes.push({ age: 0, life, draw });
  }

  handle(e: SimEvent, w: World, cam: MomentCam | null): void {
    if (e.t === 'comboCall') {
      const { x, y } = e;
      // the flare: a bright column of light and two rings going out
      this.shape(0.9, (g, p) => {
        g.fillStyle(0xffd060, 0.5 * (1 - p));
        g.fillRect(x - 5 * (1 - p), y - 160, 10 * (1 - p), 200);
        g.lineStyle(3, 0xffe9a0, 1 - p);
        g.strokeCircle(x, y, 14 + 90 * p);
        g.lineStyle(2, 0xff8030, 0.8 * (1 - p));
        g.strokeCircle(x, y, 8 + 60 * p);
      });
      this.text.popText(x, y - 54, 'TEAM ULT!', 0xffd060, 2, 1.2);
      cam?.addTrauma(0.25);
      audio.play('shotgun', { volume: 0.4, pitch: 1.6 });
    } else if (e.t === 'comboRelease') {
      const { x, y } = e;
      this.shape(0.5, (g, p) => {
        g.lineStyle(4, WHITE, 1 - p);
        g.strokeCircle(x, y, 10 + 70 * p);
      });
      cam?.addTrauma(0.5);
      cam?.flash(120, 255, 220, 160);
      audio.play('explosion', { volume: 0.5, pitch: 0.8 });
    } else if (e.t === 'ultClash' && e.combo) {
      const { x, y } = e;
      // the giant clash: white core, three expanding rings, a slow shake
      this.shape(1.6, (g, p) => {
        g.fillStyle(WHITE, 0.9 * (1 - p) * (1 - p));
        g.fillCircle(x, y, TEAM_ULT.clash.radius * 0.5 * Math.min(1, p * 4));
        for (let i = 0; i < 3; i++) {
          const q = Math.max(0, p - i * 0.12);
          g.lineStyle(6 - i * 1.5, i === 0 ? 0xfff0b0 : 0xff9a40, Math.max(0, 1 - q));
          g.strokeCircle(x, y, TEAM_ULT.clash.radius * Math.min(1, q * 1.2));
        }
      });
      cam?.addTrauma(1);
      cam?.flash(260, 255, 255, 255);
      this.text.popText(x, y - 40, 'ULT CLASH!', 0xffffff, 3, 1.4);
    }
  }

  sync(alpha: number, dt: number, time: number): void {
    const g = this.g;
    g.clear();
    for (let i = this.shapes.length - 1; i >= 0; i--) {
      const s = this.shapes[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.shapes.splice(i, 1);
        continue;
      }
      s.draw(g, s.age / s.life);
    }
    const w = this.world;
    const c = w.combo;
    if (c) {
      const L = w.fighters[c.members[0]];
      const frac = c.phase === 'charge' ? Math.min(1, c.t / TEAM_ULT.chargeMax) : 0;
      c.members.forEach((id, i) => {
        const f = w.fighters[id];
        const x = f.px + (f.x - f.px) * alpha;
        const y = f.py + (f.y - f.py) * alpha;
        const col = COLORS[f.hero] ?? WHITE;
        // the trail of an ally on its way
        let tr = this.trails.get(id);
        if (!tr) this.trails.set(id, (tr = []));
        tr.push([x, y - f.h / 2]);
        if (tr.length > 10) tr.shift();
        if (!c.arrived[i]) {
          for (let k = 1; k < tr.length; k++) {
            g.lineStyle(2 + k * 0.6, col, k / tr.length);
            g.lineBetween(tr[k - 1][0], tr[k - 1][1], tr[k][0], tr[k][1]);
          }
        }
        // the charge aura of each hero
        const pulse = 1 + 0.12 * Math.sin(time * 18 + i);
        g.fillStyle(col, 0.18 + 0.2 * frac);
        g.fillCircle(x, y - f.h / 2, (f.h * 0.75 + 10 * frac) * pulse);
        g.lineStyle(2, col, 0.6);
        g.strokeCircle(x, y - f.h / 2, (f.h * 0.75 + 10 * frac) * pulse);
      });
      // the shared charge: a light column through the stack and an orb above it that swells
      const top = w.fighters[c.members[c.members.length - 1]];
      const tx = L.x;
      const ty = top.y - top.h - 14;
      g.fillStyle(0xffe08a, 0.18 + 0.2 * frac);
      g.fillRect(tx - 5, ty, 10, L.y - ty);
      g.fillStyle(WHITE, 0.55);
      g.fillCircle(tx, ty, 5 + 16 * frac);
      g.lineStyle(2, 0xffc060, 0.8);
      g.strokeCircle(tx, ty, 8 + 20 * frac + 2 * Math.sin(time * 20));
    } else this.trails.clear();
    // the merged volley: a big glow with each hero's orb turning inside it
    for (const b of w.bullets) {
      if (!b.active || b.combo <= 0) continue;
      const x = b.px + (b.x - b.px) * alpha;
      const y = b.py + (b.y - b.py) * alpha;
      g.fillStyle(0xffd890, 0.35);
      g.fillCircle(x, y, b.size * 1.5);
      g.fillStyle(WHITE, 0.6);
      g.fillCircle(x, y, b.size * 0.8);
      // who is inside: the leader, Ichigo and Luffy when they joined (anyone else shows as white)
      const n = comboCount(b.combo);
      const heroes = ['naruto', ...['ichigo', 'luffy'].filter((h) => comboHasHero(b.combo, h))];
      while (heroes.length < n) heroes.push('');
      for (let k = 0; k < n; k++) {
        const a = time * 9 + (k * TAU) / n;
        g.fillStyle(COLORS[heroes[k]] ?? WHITE, 0.95);
        g.fillCircle(x + Math.cos(a) * b.size * 0.7, y + Math.sin(a) * b.size * 0.7, Math.max(3, b.size * 0.4));
      }
      // Luffy's giant fist travels with the volley: a rubber arm from his side to a fist at the front of the blast
      if (comboHasHero(b.combo, 'luffy')) {
        const sp = Math.hypot(b.vx, b.vy) || 1;
        const dx = b.vx / sp, dy = b.vy / sp;
        const r = Math.max(8, b.size * 0.95);
        const fx = x + dx * b.size * 0.9, fy = y + dy * b.size * 0.9;
        const owner = w.fighters[b.owner];
        const sx = owner ? owner.x : x - dx * 60, sy = owner ? owner.y - owner.h * 0.6 : y - dy * 60;
        g.lineStyle(Math.max(4, r * 0.35), 0xe8a878, 0.85);
        g.lineBetween(sx, sy, fx - dx * r * 0.6, fy - dy * r * 0.6);
        g.fillStyle(0xf0b888, 0.95);
        g.fillCircle(fx, fy, r);
        g.lineStyle(2, 0xb05030, 0.9);
        g.strokeCircle(fx, fy, r);
        for (let k = -1; k <= 1; k++) g.strokeCircle(fx + dx * r * 0.45 - dy * k * r * 0.45, fy + dy * r * 0.45 + dx * k * r * 0.45, r * 0.22);
      }
      // a short wake
      g.lineStyle(4, 0xffb050, 0.5);
      g.lineBetween(x, y, x - b.vx * 0.05, y - b.vy * 0.05);
    }
  }
}
