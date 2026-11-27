import { describe, expect, it } from 'vitest';
import { runBotSim } from '../../src/ai/botsim';
import { HERO_ORDER, HEROES, heroAttackLabel, maxLevel } from '../../src/sim/data/heroes';
import { TILE, ULT_WINDUP } from '../../src/sim/constants';
import { HERO_ART } from '../../src/art/heroArt';
import { rosterSpecial } from '../../src/sim/data/rosterSpecials';
import type { Fighter, FighterSpawn } from '../../src/sim/fighter';
import type { SimEvent } from '../../src/sim/events';
import type { Intent } from '../../src/sim/intent';
import { EYE_FORCE, EYE_FORCE_TIME } from '../../src/sim/jirenMoves';
import { World } from '../../src/sim/world';
import { FLAT, intent, run } from './helpers';

const FLOOR_Y = 9 * TILE;

function place(f: Fighter, x: number): void {
  f.x = f.px = x;
  f.y = f.py = FLOOR_Y;
  f.vx = f.vy = 0;
  f.invuln = 0;
  f.facing = 1;
}

/** Jiren (A, team 1) and a rival (B, team 2) `gap` px apart on flat ground. */
function duel(gap: number, rival = 'goku'): World {
  const specs: FighterSpawn[] = [
    { name: 'A', team: 1, isBot: false, upJumps: false, hero: 'jiren' },
    { name: 'B', team: 2, isBot: false, upJumps: false, hero: rival },
  ];
  const w = new World(FLAT, specs, { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1, heroPowers: false }, 3);
  run(w, 2);
  place(w.fighters[0], 100);
  place(w.fighters[1], 100 + gap);
  run(w, 2);
  return w;
}

function press(w: World, btns: Partial<Intent>, hold = 1, after = 30): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let t = 0; t < hold + after; t++) {
    w.step([t < hold ? intent(btns) : intent(), intent()]);
    seen.push(...w.events);
    w.events.length = 0;
  }
  return seen;
}

describe('Jiren', () => {
  it('is registered as a Dragon Ball roster hero with art and named moves', () => {
    expect(HERO_ORDER).toContain('jiren');
    expect(HEROES.jiren.anime).toBe('dragon-ball');
    expect(maxLevel('jiren')).toBe(4);
    expect(HERO_ART.jiren.look.design).toBe('jiren');
    expect(rosterSpecial('jiren')?.name).toBe('PRIDE STRIKE');
    expect(HEROES.jiren.base.name).toBe("JIREN'S EYE FORCE");
    expect(heroAttackLabel('jiren:eyeforce')).toBe("JIREN'S EYE FORCE");
    expect(heroAttackLabel('jiren:second')).toBe('POWER IMPACT');
    expect(HEROES.jiren.super.names[0]).toBe('FULL POWER ENERGY WAVE');
  });

  it('fires his ultimate wave after the shared wind-up', () => {
    const beam = HEROES.jiren.super.beam!;
    expect(beam.minCharge).toBe(ULT_WINDUP);
    expect(beam.maxCharge).toBe(ULT_WINDUP);
  });

  it('keeps the old PRIDE RUSH numbers for Eye Force (balance unchanged)', () => {
    const b = HEROES.jiren.base;
    expect(b.cooldown).toBe(2.6);
    expect(b.dash).toMatchObject({ damage: 18, knockX: 270, knockY: -70, stun: 0.34 });
  });

  describe("Jiren's Eye Force", () => {
    it('winds up without a hit, then pushes a close rival away; Jiren does not move', () => {
      const w = duel(20);
      const [j, o] = w.fighters;
      const hp = o.hp;
      const x0 = j.x;
      // windup: nothing yet
      const early = press(w, { ability: true }, 1, Math.floor(EYE_FORCE.windup * 60) - 2);
      expect(j.state).toBe('special');
      expect(j.specialKind).toBe('rasengan');
      expect(early.some((e) => e.t === 'hit' && e.attacker === 0)).toBe(false);
      expect(o.hp).toBe(hp);
      const late = press(w, {}, 0, 12);
      const hits = late.filter((e) => e.t === 'hit' && e.attacker === 0);
      expect(hits.length).toBe(1);
      expect(o.hp).toBeLessThan(hp - 10);
      expect(o.vx).toBeGreaterThan(100); // pushed away (Jiren faces right, the rival is on his right)
      expect(Math.abs(j.x - x0)).toBeLessThan(1); // planted
      // the move ends after its full length and the cooldown runs
      press(w, {}, 0, Math.ceil(EYE_FORCE_TIME * 60));
      expect(j.state).not.toBe('special');
      expect(j.baseCd).toBeGreaterThan(0);
    });

    it('hits a rival behind him too (radial), away from him', () => {
      const w = duel(-18);
      const o = w.fighters[1];
      const x0 = o.x;
      press(w, { ability: true }, 1, 30);
      expect(o.hp).toBeLessThan(o.maxHp);
      expect(o.x).toBeLessThan(x0 - 10); // thrown to the left, away from him
    });

    it('does not reach a rival outside the radius', () => {
      const w = duel(EYE_FORCE.radius + 20);
      const o = w.fighters[1];
      const seen = press(w, { ability: true }, 1, 40);
      expect(seen.some((e) => e.t === 'hit' && e.attacker === 0)).toBe(false);
      expect(o.hp).toBe(o.maxHp);
    });

    it('respects the cooldown: a second press right away does nothing', () => {
      const w = duel(60);
      const j = w.fighters[0];
      press(w, { ability: true }, 1, Math.ceil(EYE_FORCE_TIME * 60) + 4);
      expect(j.state).not.toBe('special');
      const cd = j.baseCd;
      expect(cd).toBeGreaterThan(0);
      press(w, { ability: true }, 1, 2);
      expect(j.state).not.toBe('special');
    });

    it('is deterministic: two identical runs end in the same state', () => {
      const runOnce = () => {
        const w = duel(16);
        press(w, { ability: true }, 1, 50);
        const [j, o] = w.fighters;
        return JSON.stringify([j.x, j.y, j.state, o.x, o.y, o.hp, o.vx, o.vy, w.rng.state]);
      };
      expect(runOnce()).toBe(runOnce());
    });
  });

  it('Power Impact (kick key) still fires a charged blast that lands', () => {
    const w = duel(60);
    const o = w.fighters[1];
    const seen = press(w, { kick: true }, 20, 40);
    expect(seen.some((e) => e.t === 'hit' && e.attacker === 0)).toBe(true);
    expect(o.hp).toBeLessThan(o.maxHp);
  });

  it('plays a bot match against Goku without getting stuck', () => {
    const r = runBotSim({ matches: 1, bots: 2, map: 'test', difficulty: 'normal', seed: 11, heroes: ['jiren', 'goku'], heroPowers: true, roundCap: 240 });
    expect(r.timeouts).toBe(0);
  });
});
