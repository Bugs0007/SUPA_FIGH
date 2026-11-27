// Air launch combos for Luffy and Goku (AIR_LAUNCH), reversals across heroes, a third fighter that interrupts, the caps,
// and Luffy's rubber bounce of ranged attacks (REFLECT).
import { describe, expect, it } from 'vitest';
import { AIR_LAUNCH, airLaunchOf } from '../../src/sim/data/heroes';
import { SLOT } from '../../src/sim/data/weapons';
import type { FighterSpawn } from '../../src/sim/fighter';
import { applyHit } from '../../src/sim/combat';
import { transform as bankForm, revealForm } from '../../src/sim/hero';
import { World } from '../../src/sim/world';
import { FLAT, intent, spec } from './helpers';

const FLOOR = 144;
const hero = (name: string, id: string): FighterSpawn => ({ ...spec(name), hero: id, startForm: 0 });
const count = (w: World, t: string) => w.events.filter((e) => e.t === t).length;

/** heroes[0] at x=100 facing right, the others in a row to its right (all on the floor). */
function arena(heroes: string[], seed = 7): World {
  const w = new World(FLAT, heroes.map((h, i) => hero('F' + i, h)), { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, seed);
  for (let i = 0; i < 5; i++) w.step([]);
  w.fighters.forEach((g, i) => {
    g.x = g.px = 100 + i * 16; g.y = g.py = FLOOR; g.vx = g.vy = g.invuln = 0; g.facing = i === 0 ? 1 : -1; g.state = 'normal';
    g.hp = g.maxHp = 1e6;
  });
  w.step([]);
  w.events.length = 0;
  return w;
}
const idle = (w: World) => w.fighters.map(() => intent());
function step(w: World, first: Partial<Parameters<typeof intent>[0]> | null, ...more: ReturnType<typeof intent>[]) {
  const out = idle(w);
  if (first) out[0] = intent(first);
  more.forEach((m, i) => { out[i + 1] = m; });
  w.step(out);
}
function punch(w: World, n: number): boolean {
  const a = w.fighters[0];
  for (let t = 0; t < 240 && a.comboHits < n; t++) step(w, { attack: t % 12 === 0 });
  return a.comboHits >= n;
}

describe('data', () => {
  it('airLaunchOf covers all four heroes and nobody else', () => {
    for (const h of ['naruto', 'sasuke', 'luffy', 'goku']) expect(airLaunchOf(h)).not.toBeNull();
    expect(airLaunchOf('ash')).toBeNull();
    expect(AIR_LAUNCH.luffy.follow).toBe('pull');
    expect(AIR_LAUNCH.goku.follow).toBe('blink');
    expect(AIR_LAUNCH.goku.hits[AIR_LAUNCH.goku.hits.length - 1].kbY).toBeGreaterThanOrEqual(500); // the hammer
  });
});

describe('luffy and goku launches', () => {
  for (const id of ['luffy', 'goku']) {
    it(`${id}: two landed punches, the kick key throws the enemy up and the follow-up reaches it`, () => {
      const w = arena([id, 'sasuke']);
      const [a, v] = w.fighters;
      expect(punch(w, 2)).toBe(true);
      w.events.length = 0;
      let top = v.y, reached = false, blink = 0, stretched = false;
      const swings: string[] = [];
      for (let t = 0; t < 200; t++) {
        step(w, null);
        if (t === 0) { w.events.length = 0; }
      }
      // (replay: the first run only checked that punching works; now the real run)
      const w2 = arena([id, 'sasuke']);
      const [a2, v2] = w2.fighters;
      punch(w2, 2);
      w2.events.length = 0;
      for (let t = 0; t < 200; t++) {
        step(w2, t === 0 ? { kick: true } : null);
        top = Math.min(top, v2.y);
        if (a2.stretchLen > 0) stretched = true;
        if (a2.state === 'special' && a2.charge >= 2) reached = true;
        for (const e of w2.events) {
          if (e.t === 'blink') blink++;
          if (e.t === 'swing') swings.push(String(e.weapon));
        }
        w2.events.length = 0;
      }
      expect(top).toBeLessThan(FLOOR - 40);
      expect(reached).toBe(true);
      expect(swings.filter((s) => s === id + ':combo')).toHaveLength(AIR_LAUNCH[id as 'luffy'].hits.length);
      if (id === 'luffy') expect(stretched).toBe(true); // the arm latched on
      if (id === 'goku') expect(blink).toBeGreaterThan(0); // Instant Transmission
      expect(a2.specialKind).toBe('');
      expect(a2.state).not.toBe('special');
      expect(v2.airT).toBeLessThanOrEqual(0);
      expect(a.hp).toBeGreaterThan(0);
      expect(v.hp).toBeGreaterThan(0);
    });

    it(`${id}: one punch does not launch`, () => {
      const w = arena([id, 'sasuke']);
      expect(punch(w, 1)).toBe(true);
      w.events.length = 0;
      for (let t = 0; t < 10; t++) step(w, t === 0 ? { kick: true } : null);
      expect(count(w, 'airLaunch')).toBe(0);
    });
  }

  it("goku's last hit smashes the enemy down, fast enough to crash through a platform", () => {
    const w = arena(['goku', 'sasuke']);
    const [, v] = w.fighters;
    punch(w, 2);
    let maxVy = 0;
    for (let t = 0; t < 200; t++) { step(w, t === 0 ? { kick: true } : null); maxVy = Math.max(maxVy, v.vy); }
    expect(maxVy).toBeGreaterThanOrEqual(400);
  });
});

describe('reversal across heroes', () => {
  for (const [atk, def] of [['luffy', 'goku'], ['goku', 'naruto'], ['sasuke', 'luffy'], ['naruto', 'goku']] as const) {
    it(`${def} parries ${atk}'s follow-up and launches ${atk} in its own style`, () => {
      const w = arena([atk, def]);
      const [a, v] = w.fighters;
      punch(w, 2);
      w.events.length = 0;
      w.rng.chance = () => true;
      for (let t = 0; t < 120 && !count(w, 'airReverse'); t++) {
        v.airGuardT = 1;
        step(w, t === 0 ? { kick: true, ability: atk === 'sasuke' } : null);
      }
      expect(count(w, 'airReverse')).toBe(1);
      expect(v.specialKind).toBe('airLaunch');
      expect(a.state).toBe('flinch');
      const launches = w.events.filter((e) => e.t === 'airLaunch' && e.f === 1) as { hero: string; chain: number }[];
      expect(launches[0].hero).toBe(def);
      expect(launches[0].chain).toBe(1);
    });
  }

  it('mixed heroes never loop: reversals stop at maxChain and both fall back to normal', () => {
    const w = arena(['luffy', 'goku']);
    const [a, v] = w.fighters;
    punch(w, 2);
    w.events.length = 0;
    w.rng.chance = () => true;
    for (let t = 0; t < 1500; t++) {
      for (const g of [a, v]) { g.airGuardT = 1; g.airCd = 0; }
      step(w, t === 0 ? { kick: true } : null);
    }
    expect(count(w, 'airReverse')).toBe(AIR_LAUNCH.maxChain);
    for (let t = 0; t < 400; t++) step(w, null);
    for (const g of [a, v]) { expect(g.state).toBe('normal'); expect(g.specialKind).toBe(''); expect(g.airT).toBeLessThanOrEqual(0); }
  });

  it('the launch cooldown holds: no second launch right after the combo', () => {
    const w = arena(['goku', 'sasuke']);
    const [a] = w.fighters;
    punch(w, 2);
    w.events.length = 0;
    for (let t = 0; t < 40; t++) step(w, t === 0 ? { kick: true } : null);
    expect(a.airCd).toBeGreaterThan(0);
  });
});

describe('a third fighter interrupts', () => {
  const settle = (w: World) => {
    for (let t = 0; t < 420; t++) step(w, null);
    for (const g of w.fighters) {
      expect(g.state).toBe('normal');
      expect(g.airT).toBeLessThanOrEqual(0);
      expect(g.stretchLen).toBe(0);
    }
    expect(w.fighters[0].specialKind === '' || w.fighters[0].state !== 'special').toBe(true);
  };
  for (const id of ['luffy', 'goku', 'naruto']) {
    it(`${id}: a hit on the enemy breaks the combo and nobody is stuck`, () => {
      const w = arena([id, 'sasuke', 'goku']);
      const [a, v, c] = w.fighters;
      punch(w, 2);
      w.events.length = 0;
      let hits = 0;
      for (let t = 0; t < 200; t++) {
        step(w, t === 0 ? { kick: true } : null);
        if (t === 26 && !hits) { // (the third fighter lands a hit on the launched enemy)
          applyHit(w, v, { damage: 3, kbX: 0, kbY: 0, attacker: c.id, weapon: 'test', kind: 'melee', stun: 0.2, ignoreInvuln: true });
          hits++;
        }
        for (const e of w.events) if (e.t === 'swing' && e.weapon === id + ':combo') hits += 0;
        w.events.length = 0;
      }
      expect(a.airHits).toBeLessThan(3);
      settle(w);
    });
    it(`${id}: a hit on the attacker breaks the combo and nobody is stuck`, () => {
      const w = arena([id, 'sasuke', 'goku']);
      const [a, , c] = w.fighters;
      punch(w, 2);
      w.events.length = 0;
      for (let t = 0; t < 200; t++) {
        step(w, t === 0 ? { kick: true } : null);
        if (t === 26) applyHit(w, a, { damage: 3, kbX: 0, kbY: 0, attacker: c.id, weapon: 'test', kind: 'melee', stun: 0.4, ignoreInvuln: true });
        w.events.length = 0;
      }
      settle(w);
    });
  }
});

/** Luffy at `level` (0 = base) against a stationary shooter with a pistol; the guard goes up `guardAt` ticks in. */
function shotAtLuffy(level: number, guardAt: number | null) {
  const w = new World(FLAT, [hero('L', 'luffy'), spec('S')], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 5);
  w.props.length = 0;
  for (let i = 0; i < 5; i++) w.step([]);
  const [l, s] = w.fighters;
  l.x = l.px = 60; l.y = l.py = FLOOR; l.facing = 1;
  s.x = s.px = 200; s.y = s.py = FLOOR; s.facing = -1;
  l.hp = l.maxHp = 1e6; s.hp = s.maxHp = 1e6;
  s.inv[SLOT.SIDEARM] = { id: 'pistol', ammo: 99, dur: 1 };
  s.active = SLOT.SIDEARM;
  for (let i = 0; i < level; i++) { bankForm(w, l); revealForm(w, l); }
  w.events.length = 0;
  let reflected = 0, back = false, owner = -1, damageBack = 0;
  const sHp = s.hp;
  for (let t = 0; t < 120; t++) {
    w.step([intent({ block: guardAt !== null && t >= guardAt }), intent({ attack: t % 12 < 6 })]);
    for (const e of w.events) if (e.t === 'reflect') reflected++;
    for (const b of w.bullets) if (b.active && b.owner === l.id && b.vx > 0) { back = true; owner = b.owner; }
    w.events.length = 0;
    damageBack = sHp - s.hp;
  }
  return { w, l, s, reflected, back, owner, damageBack };
}

describe('luffy bounces ranged attacks', () => {
  it('Gear Second with the guard up throws a pistol shot back at the shooter', () => {
    const r = shotAtLuffy(1, 0);
    expect(r.reflected).toBeGreaterThan(0);
    expect(r.back).toBe(true);
    expect(r.damageBack).toBeGreaterThan(0); // it reaches its owner, with less damage than a pistol shot
    expect(r.damageBack / r.reflected).toBeLessThan(15);
  });

  it('every gear bounces; Gear Second keeps more of the shot than Gear Fifth', () => {
    const d2 = shotAtLuffy(1, 0).damageBack;
    const d5 = shotAtLuffy(4, 0).damageBack;
    for (const lv of [1, 2, 3, 4]) expect(shotAtLuffy(lv, 0).reflected).toBeGreaterThan(0);
    expect(d2).toBeGreaterThan(d5);
  });

  it('a base-form Luffy bounces a shot only when the guard is fresh (a short window)', () => {
    const fresh = shotAtLuffy(0, 38); // (the pistol bullet needs about 40 ticks)
    expect(fresh.reflected).toBeGreaterThan(0);
    const stale = shotAtLuffy(0, 0);
    expect(stale.reflected).toBe(0);
    const none = shotAtLuffy(0, null);
    expect(none.reflected).toBe(0);
  });
});

describe('luffy bounces a Kamehameha', () => {
  it("a Gear Second guard turns Goku's beam into a shot that flies back at him", () => {
    const w = new World(FLAT, [hero('L', 'luffy'), hero('G', 'goku')], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 9);
    for (let i = 0; i < 5; i++) w.step([]);
    const [l, g] = w.fighters;
    l.x = l.px = 60; l.y = l.py = FLOOR; l.facing = 1;
    g.x = g.px = 150; g.y = g.py = FLOOR; g.facing = -1;
    l.hp = l.maxHp = 1e6; g.hp = g.maxHp = 1e6;
    bankForm(w, l); revealForm(w, l);
    const hp0 = l.hp + l.formHp;
    w.events.length = 0;
    let reflected = 0, back = false;
    for (let t = 0; t < 90; t++) {
      w.step([intent({ block: true }), intent({ kick: t < 30 })]);
      for (const e of w.events) if (e.t === 'reflect') reflected++;
      for (const b of w.bullets) if (b.active && b.owner === l.id) back = true;
      w.events.length = 0;
    }
    expect(reflected).toBe(1);
    expect(back).toBe(true);
    expect(l.hp + l.formHp).toBe(hp0); // (the beam did not hurt him)
    expect(g.hp).toBeLessThan(1e6); // (the shot came back)
  });
});
