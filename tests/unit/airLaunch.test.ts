// Air launch combos (AIR_LAUNCH): two landed combo punches + the launch button, the follow-up, the parry luck and reversals.
import { describe, expect, it } from 'vitest';
import { AIR_LAUNCH, HEROES, airParryChance } from '../../src/sim/data/heroes';
import { BLOCK } from '../../src/sim/constants';
import type { Fighter, FighterSpawn } from '../../src/sim/fighter';
import { World } from '../../src/sim/world';
import { FLAT, intent, spec } from './helpers';

const FLOOR = 144;
const hero = (name: string, id: string): FighterSpawn => ({ ...spec(name), hero: id, startForm: 0 });

function duel(a: string, b = 'goku', seed = 7): World {
  const w = new World(FLAT, [hero('A', a), hero('B', b)], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, seed);
  for (let i = 0; i < 5; i++) w.step([]);
  const [f, o] = w.fighters;
  for (const [g, x, face] of [[f, 100, 1], [o, 116, -1]] as const) {
    g.x = g.px = x; g.y = g.py = FLOOR; g.vx = g.vy = g.invuln = 0; g.facing = face; g.state = 'normal';
  }
  o.hp = o.maxHp = 1e6;
  f.hp = f.maxHp = 1e6;
  w.step([]);
  w.events.length = 0;
  return w;
}

/** Press attack in pulses until `n` combo punches landed on the victim (returns false if they never did). */
function punch(w: World, n: number): boolean {
  const [a] = w.fighters;
  for (let t = 0; t < 240 && a.comboHits < n; t++) w.step([intent({ attack: t % 12 === 0 }), intent()]);
  return a.comboHits >= n;
}

const launchBtn = (hero: string) => (hero === 'naruto' ? intent({ kick: true }) : intent({ ability: true }));
const count = (w: World, t: string) => w.events.filter((e) => e.t === t).length;

describe('air launch start', () => {
  for (const id of ['naruto', 'sasuke']) {
    it(`${id}: two landed punches then the launch button throws the enemy up`, () => {
      const w = duel(id);
      const [a, v] = w.fighters;
      expect(punch(w, 2)).toBe(true);
      w.events.length = 0;
      let top = v.y;
      for (let t = 0; t < 40; t++) { w.step([t === 0 ? launchBtn(id) : intent(), intent()]); top = Math.min(top, v.y); }
      expect(count(w, 'airLaunch')).toBe(1);
      expect(top).toBeLessThan(FLOOR - 20);
      expect(a.specialKind === 'airLaunch' || a.specialKind === 'rasengan' || a.state !== 'special').toBe(true);
    });
    it(`${id}: one punch does not launch`, () => {
      const w = duel(id);
      expect(punch(w, 1)).toBe(true);
      w.events.length = 0;
      for (let t = 0; t < 10; t++) w.step([t === 0 ? launchBtn(id) : intent(), intent()]);
      expect(count(w, 'airLaunch')).toBe(0);
    });
  }
});

describe('naruto air combo', () => {
  it('ends with three air hits, the enemy knocked away and Naruto back to normal', () => {
    const w = duel('naruto');
    const [a, v] = w.fighters;
    punch(w, 2);
    w.events.length = 0;
    for (let t = 0; t < 240; t++) w.step([t === 0 ? launchBtn('naruto') : intent(), intent()]);
    const hits = w.events.filter((e) => e.t === 'swing' && e.weapon === 'naruto:combo');
    expect(hits.length).toBe(AIR_LAUNCH.naruto.hits.length);
    expect(a.specialKind).toBe('');
    expect(a.state).not.toBe('special');
    expect(v.airT).toBe(0);
  });
});

describe('sasuke air combo', () => {
  it('push, a Chidori that only carries him up (no damage), a 2-hit air combo, a second launch, then a Chidori that hits and ends it', () => {
    const w = duel('sasuke');
    const [a, v] = w.fighters;
    punch(w, 2);
    w.events.length = 0;
    const hpAt: number[] = [];
    let carryTicks = 0, carryDamage = 0, hitsBy: string[] = [], launches = 0, finalHit = false, ended = false;
    let hp = v.hp + v.formHp;
    for (let t = 0; t < 400 && !ended; t++) {
      const carrying = a.state === 'special' && a.specialKind === 'rasengan' && a.airCarry;
      w.step([t === 0 ? launchBtn('sasuke') : intent(), intent()]);
      const now = v.hp + v.formHp;
      if (carrying) { carryTicks++; carryDamage += hp - now; }
      hp = now;
      for (const e of w.events) {
        if (e.t === 'hit' && e.victim === 1 && e.attacker === 0 && !e.corpse) hitsBy.push(String(e.weapon));
        if (e.t === 'airLaunch') launches++;
      }
      w.events.length = 0;
      if (hitsBy.includes('chidori')) finalHit = true;
      if (finalHit && a.state !== 'special') ended = true;
    }
    expect(carryTicks).toBeGreaterThan(0);
    expect(carryDamage).toBe(0); // the carrier dash deals nothing
    expect(hitsBy.filter((x) => x === 'sasuke:combo')).toHaveLength(2);
    expect(launches).toBe(2); // the launch and the second launch
    expect(hitsBy.filter((x) => x === 'sasuke:launch')).toHaveLength(2);
    expect(hitsBy.filter((x) => x === 'chidori')).toHaveLength(1); // the follow-up hits, once
    // the order: launch, combo, combo, second launch, Chidori
    expect(hitsBy).toEqual(['sasuke:launch', 'sasuke:combo', 'sasuke:combo', 'sasuke:launch', 'chidori']);
    expect(finalHit).toBe(true);
    expect(ended).toBe(true);
    expect(hpAt.length).toBe(0);
  });

  it('Chidori now throws the enemy back like the Rasengan (knockback and lift)', () => {
    const d = HEROES.sasuke.base.dash!;
    expect(d.knockX).toBeGreaterThanOrEqual(HEROES.naruto.base.dash!.knockX * 0.85);
    expect(d.knockY).toBeLessThan(-120);
  });

  it('an air combo exchange never loops: with a reversal every time, it stops at maxChain', () => {
    const w = duel('sasuke', 'sasuke');
    const [a, v] = w.fighters;
    punch(w, 2);
    w.events.length = 0;
    w.rng.chance = () => true;
    for (let t = 0; t < 1500; t++) {
      for (const g of [a, v]) { g.airGuardT = 1; }
      w.step([t === 0 ? launchBtn('sasuke') : intent(), intent()]);
    }
    expect(count(w, 'airReverse')).toBeLessThanOrEqual(AIR_LAUNCH.maxChain);
  });
});

describe('parry luck and reversal', () => {
  it('a parried follow-up reverses the launch onto the attacker', () => {
    const w = duel('naruto', 'naruto');
    const [a, v] = w.fighters;
    punch(w, 2);
    w.events.length = 0;
    w.rng.chance = () => true;
    for (let t = 0; t < 90 && !count(w, 'airReverse'); t++) {
      v.airGuardT = 1;
      w.step([t === 0 ? launchBtn('naruto') : intent(), intent()]);
    }
    expect(count(w, 'parry')).toBeGreaterThan(0);
    expect(count(w, 'airReverse')).toBe(1);
    expect(v.specialKind).toBe('airLaunch');
    expect(a.state).toBe('flinch');
  });

  it('the chain stops at AIR_LAUNCH.maxChain', () => {
    const w = duel('naruto', 'naruto');
    const [a, v] = w.fighters;
    punch(w, 2);
    w.events.length = 0;
    w.rng.chance = () => true;
    const pair: Fighter[] = [a, v];
    for (let t = 0; t < 900; t++) {
      for (const g of pair) { g.airGuardT = 1; g.airCd = 0; }
      w.step([t === 0 ? launchBtn('naruto') : intent(), intent()]);
    }
    expect(count(w, 'airReverse')).toBe(AIR_LAUNCH.maxChain);
  });

  it('the parry chance decays with every reversal and the numbers are fixed', () => {
    expect(AIR_LAUNCH.parryChance).toBe(0.85);
    expect(AIR_LAUNCH.maxChain).toBe(4);
    expect(airParryChance(0)).toBeCloseTo(0.85, 9);
    expect(airParryChance(1)).toBeCloseTo(0.5525, 9);
    expect(airParryChance(2)).toBeCloseTo(0.359125, 9);
    expect(airParryChance(3)).toBeLessThan(airParryChance(2));
  });

  it('the rolls use the decayed chance, the exchange ends at the cap with both fighters on cooldown', () => {
    const w = duel('naruto', 'naruto');
    const [a, v] = w.fighters;
    punch(w, 2);
    w.events.length = 0;
    const asked: number[] = [];
    w.rng.chance = (p: number) => { asked.push(p); return true; };
    let parries = 0;
    for (let t = 0; t < 1500 && parries < AIR_LAUNCH.maxChain + 1; t++) {
      for (const g of [a, v]) g.airGuardT = 1;
      w.step([t === 0 ? launchBtn('naruto') : intent(), intent()]);
      parries += count(w, 'parry');
      w.events = w.events.filter((e) => e.t !== 'parry');
    }
    expect(count(w, 'airReverse')).toBe(AIR_LAUNCH.maxChain);
    expect(asked.slice(0, 4).map((p) => +p.toFixed(3))).toEqual([0.85, 0.552, 0.359, 0.233]);
    expect(a.airCd).toBeGreaterThan(0);
    expect(v.airCd).toBeGreaterThan(0);
  });

  it('a seeded exchange is deterministic', () => {
    const run1 = () => {
      const w = duel('sasuke', 'naruto', 11);
      punch(w, 2);
      const out: string[] = [];
      for (let t = 0; t < 400; t++) {
        for (const g of w.fighters) if (g.state === 'flinch' && !g.grounded) g.airGuardT = 1;
        w.step([t === 0 ? launchBtn('sasuke') : intent(), intent()]);
        for (const e of w.events) if (e.t === 'airReverse' || e.t === 'parry' || e.t === 'airLaunch') out.push(t + e.t);
      }
      return out.join(',') + w.fighters.map((f) => f.hp.toFixed(3)).join('/');
    };
    expect(run1()).toBe(run1());
  });

  it('BLOCK.parryChance 0.5: about half of the parry-window blocks parry', () => {

    expect(BLOCK.parryChance).toBe(0.5);
    let parries = 0;
    const N = 200;
    for (let i = 0; i < N; i++) {
      const w = new World(FLAT, [hero('A', 'goku'), spec('B')], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 1000 + i);
      for (let k = 0; k < 5; k++) w.step([]);
      const [a, v] = w.fighters;
      for (const [g, x, face] of [[a, 100, 1], [v, 114, -1]] as const) { g.x = g.px = x; g.y = g.py = FLOOR; g.facing = face; }
      v.hp = v.maxHp = 1e6;
      w.events.length = 0;
      // the guard goes up just before the punch lands (tick 26), so the hit falls inside the parry window
      for (let t = 0; t < 40; t++) w.step([intent({ attack: t % 15 === 0 }), intent({ block: t >= 26 })]);
      expect(w.events.filter((e) => e.t === 'parry' || e.t === 'block').length).toBe(1);
      if (w.events.some((e) => e.t === 'parry')) parries++;
    }
    expect(parries).toBeGreaterThan(N * 0.25);
    expect(parries).toBeLessThan(N * 0.75);
  });
});
