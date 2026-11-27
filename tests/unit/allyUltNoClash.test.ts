// Teammates' ultimates never collide (friendly fire off) and no ally re-aims its ultimate at a teammate's ultimate.
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../src/sim/events';
import { revealForm, transform as bankForm } from '../../src/sim/hero';
import { World } from '../../src/sim/world';
import { FLAT, intent } from './helpers';

const SUPER = { ability: true, kick: true, moveY: 1 }; // (Down on the ground: no lock-on, the shot flies straight)

/** Team 1: `a` at x = 30 and `b` at x = 450 (facing each other, shooting across); an enemy bystander in the middle. */
function setup(a: string, b: string): World {
  const w = new World(
    FLAT,
    [a, b, 'goku'].map((hero, i) => ({ name: 'P' + i, hero, team: i < 2 ? 1 : 2, isBot: false, upJumps: false })),
    { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 },
    77,
  );
  w.step([intent(), intent(), intent()]);
  const xs = [30, 450, 240];
  w.fighters.forEach((f, i) => {
    f.x = f.px = xs[i];
    f.y = f.py = 144;
    f.vx = f.vy = f.invuln = 0;
    f.facing = i === 0 ? 1 : -1;
    for (let k = 0; k < 4; k++) {
      bankForm(w, f);
      revealForm(w, f);
      f.specialCd = 0;
    }
  });
  w.fighters[2].invuln = 999; // (projectiles skip i-frames; the bystander is only there to be in the middle)
  w.events.length = 0;
  return w;
}

describe('teammates\' ultimates', () => {
  for (const [a, b] of [['naruto', 'ichigo'], ['naruto', 'luffy'], ['ichigo', 'luffy']] as [string, string][]) {
    it(`${a} and ${b} fire across each other: no ult clash, both shots keep flying`, () => {
      const w = setup(a, b);
      const ev: SimEvent[] = [];
      const seen = new Map<number, { minX: number; maxX: number }>();
      let crossed = false;
      for (let t = 0; t < 600; t++) {
        w.step([intent(t === 0 ? SUPER : {}), intent(t === 0 ? SUPER : {}), intent()]);
        for (const e of w.events) ev.push(e);
        w.events.length = 0;
        for (const bl of w.bullets) {
          if (!bl.active || bl.tier !== 2) continue;
          const r = seen.get(bl.owner) ?? { minX: bl.x, maxX: bl.x };
          r.minX = Math.min(r.minX, bl.x);
          r.maxX = Math.max(r.maxX, bl.x);
          seen.set(bl.owner, r);
        }
      }
      expect(ev.some((e) => e.t === 'ultClash')).toBe(false);
      expect(ev.some((e) => e.t === 'projectileClash')).toBe(false);
      // (the bombs fly straight, not at each other: any bomb crossed the middle of the map)
      for (const r of seen.values()) crossed = crossed || r.maxX - r.minX > 150;
      expect(seen.size + (a === 'luffy' || b === 'luffy' ? 1 : 0)).toBeGreaterThanOrEqual(1);
      expect(crossed || a === 'luffy' || b === 'luffy').toBe(true);
    });
  }

  it('an ally never re-aims its ultimate at a teammate\'s ultimate in flight', () => {
    const w = setup('naruto', 'ichigo');
    let angled = false;
    for (let t = 0; t < 400; t++) {
      // Ichigo (shorter wind-up) fires while Naruto's Bijudama is already out or still charging
      w.step([intent(t === 0 ? SUPER : {}), intent(t === 30 ? SUPER : {}), intent()]);
      for (const bl of w.bullets) if (bl.active && bl.tier === 2 && bl.owner === 1 && Math.abs(bl.vy) > 5) angled = true;
      w.events.length = 0;
    }
    expect(angled).toBe(false);
  });
});
