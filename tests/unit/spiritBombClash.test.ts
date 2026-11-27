// Goku's Spirit Bomb (every form) meets the other heroes' ultimates in the big ult-clash blast, whatever the forms,
// heights and distances. (Real wind-ups: the enemy answers while the bomb gathers or is already in flight.)
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../src/sim/events';
import { revealForm, transform as bankForm } from '../../src/sim/hero';
import { World } from '../../src/sim/world';
import { FLAT, intent } from './helpers';

const SUPER = { ability: true, kick: true };

/** Goku starts his ultimate at tick 0, `hero` starts at tick `dt`. Returns every event of the next 12 s. */
function fight(gokuForm: number, hero: string, heroForm: number, dt: number, gap: number, heroY: number): SimEvent[] {
  const w = new World(
    FLAT,
    [{ name: 'G', hero: 'goku', team: 1, isBot: false, upJumps: false }, { name: 'E', hero, team: 2, isBot: false, upJumps: false }],
    { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 },
    77,
  );
  w.step([intent(), intent()]);
  const xs = [240 - gap / 2, 240 + gap / 2];
  w.fighters.forEach((f, i) => {
    f.x = f.px = xs[i];
    f.y = f.py = 144;
    f.vx = f.vy = f.invuln = 0;
    f.facing = i === 0 ? 1 : -1;
    for (let k = 0; k < (i === 0 ? gokuForm : heroForm); k++) {
      bankForm(w, f);
      revealForm(w, f);
      f.specialCd = 0;
    }
  });
  const e = w.fighters[1];
  w.events.length = 0;
  const ev: SimEvent[] = [];
  for (let t = 0; t < 720; t++) {
    if (heroY < 144) e.y = e.py = heroY, (e.vy = 0); // (held in the air at another height)
    w.step([intent(t === 0 ? SUPER : {}), intent(t === dt ? SUPER : {})]);
    ev.push(...w.events);
    w.events.length = 0;
  }
  return ev;
}

const cases: [string, string, number, number[]][] = [
  ['Bijudama (Naruto)', 'naruto', 4, [0, 40]],
  ['Getsuga Jujisho (Ichigo)', 'ichigo', 4, [0, 30]],
  ['Bajrang Gun (Luffy)', 'luffy', 4, [0, 20]],
];

describe('Spirit Bomb vs the other ultimates always ends in an ult clash', () => {
  for (const [name, hero, form, dts] of cases) {
    for (const gokuForm of [1, 2, 3, 4]) {
      it(`Goku form ${gokuForm} vs ${name}, other distances and heights`, () => {
        for (const gap of [220, 300, 420]) for (const y of [144, 100]) for (const dt of dts) {
          const ev = fight(gokuForm, hero, form, dt, gap, y);
          expect(ev.some((e) => e.t === 'ultClash'), `gap ${gap} y ${y} dt ${dt}`).toBe(true);
        }
      });
    }
  }

  it('ults of different forms clash too (the higher form does not just fly through)', () => {
    for (const [gf, hf] of [[1, 4], [4, 1], [2, 3]]) {
      const ev = fight(gf, 'naruto', hf, 40, 300, 144);
      expect(ev.some((e) => e.t === 'ultClash'), `goku ${gf} vs naruto ${hf}`).toBe(true);
    }
  });
});
