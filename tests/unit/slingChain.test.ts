// Luffy bounces ultimates back, Goku's blink chain, slingshot chains (cap 3), slingshot clashes, base-form availability.
import { describe, expect, it } from 'vitest';
import { BLINK_CHAIN, REFLECT, SLING, heroDef } from '../../src/sim/data/heroes';
import type { FighterSpawn } from '../../src/sim/fighter';
import { fireBomb, reflectsShot, reflectsSupers } from '../../src/sim/hero';
import { World } from '../../src/sim/world';
import { FLAT, intent, spec } from './helpers';

const FLOOR = 144;
const hero = (name: string, id: string): FighterSpawn => ({ ...spec(name), hero: id, startForm: 0 });
const count = (w: World, t: string) => w.events.filter((e) => e.t === t).length;

function arena(heroes: string[], xs: number[], seed = 7): World {
  const w = new World(FLAT, heroes.map((h, i) => hero('F' + i, h)), { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, seed);
  for (let i = 0; i < 5; i++) w.step([]);
  w.fighters.forEach((g, i) => {
    g.x = g.px = xs[i]; g.y = g.py = FLOOR; g.vx = g.vy = g.invuln = 0; g.facing = xs[i] <= xs[0] ? 1 : -1; if (i === 0 && xs[1] < xs[0]) g.facing = -1; g.state = 'normal';
    g.hp = g.maxHp = 1e6;
  });
  w.step([]);
  w.events.length = 0;
  return w;
}

describe('luffy bounces ultimates', () => {
  for (const [id, level] of [['goku', 1], ['naruto', 2]] as const) {
    it(`${id}: the ultimate flies back at its owner, faster, with a fair share of its damage`, () => {
      const w = arena(['luffy', id], [330, 60]);
      const [l, a] = w.fighters;
      l.facing = -1; a.facing = 1;
      a.lockOn = l.id;
      const b = heroDef(id)!.super.bomb!;
      fireBomb(w, a, b, level);
      const speed0 = Math.hypot(w.bullets.find((x) => x.active)!.vx, w.bullets.find((x) => x.active)!.vy);
      const hp0 = a.hp;
      let big = 0, backOwner = -1, speed1 = 0;
      for (let t = 0; t < 240; t++) {
        w.step([intent({ block: true }), intent()]);
        for (const e of w.events) if (e.t === 'reflect' && e.big) big++;
        for (const x of w.bullets) if (x.active && x.owner === l.id) { backOwner = x.owner; speed1 = Math.hypot(x.vx, x.vy); }
        w.events.length = 0;
      }
      expect(big).toBe(1);
      expect(backOwner).toBe(l.id);
      expect(speed1).toBeGreaterThan(speed0 * 1.3);
      const taken = hp0 - a.hp;
      expect(taken).toBeGreaterThan(5); // (it reached the one who fired it)
      expect(taken).toBeLessThan(0.6 * 1e6); // (sanity)
      expect(taken).toBeLessThan(70); // (not a one-shot: about 40% of the blast)
    });
  }
  it('the rule: any Luffy guard bounces a tier 2 shot, a guard that is not up or another hero does not', () => {
    const w = arena(['luffy', 'goku'], [100, 200]);
    const [l, g] = w.fighters;
    l.state = 'block'; l.stateTime = 5;
    expect(reflectsSupers(l)).toBe(true);
    expect(reflectsShot(l, 2)).toBe(true);
    expect(reflectsShot(l, 0)).toBe(false); // (a plain shot: base form only in the fresh window)
    l.state = 'normal';
    expect(reflectsShot(l, 2)).toBe(false);
    g.state = 'block';
    expect(reflectsShot(g, 2)).toBe(false);
    expect(REFLECT.superKeep).toBeGreaterThan(0);
  });
});

describe('goku blink chain', () => {
  it('three blinks in a row, the fourth waits for a charge', () => {
    const w = arena(['goku', 'sasuke'], [240, 20]);
    const g = w.fighters[0];
    const chains: number[] = [];
    const dirs = [1, -1, 1, -1];
    for (let t = 0; t < 16 * 4 + 5; t++) {
      const k = Math.floor(t / 16);
      const press = t % 16 === 1 && k < 4;
      w.step([intent({ ability: press, moveX: press ? dirs[k] : 0 }), intent()]);
      for (const e of w.events) if (e.t === 'blink' && e.f === g.id) chains.push(e.chain ?? 0);
      w.events.length = 0;
    }
    expect(chains).toEqual([1, 2, 3]);
    expect(BLINK_CHAIN.window).toBeGreaterThan(0.3);
  });
  it('the charges come back', () => {
    const w = arena(['goku', 'sasuke'], [240, 20]);
    const g = w.fighters[0];
    for (let t = 0; t < 16 * 3; t++) w.step([intent({ ability: t % 16 === 1, moveX: t % 32 === 1 ? 1 : -1 }), intent()]);
    expect(g.baseUsed).toBe(3);
    for (let t = 0; t < 60 * 3; t++) w.step([intent(), intent()]);
    expect(g.baseUsed).toBeLessThan(3);
  });
});

describe('slingshot chains', () => {
  for (const id of ['naruto', 'luffy']) {
    it(`${id}: base form, chained at most ${SLING.max} times in one air sequence`, () => {
      const w = arena([id, 'sasuke'], [20, 440]);
      const a = w.fighters[0];
      const chord = (on: boolean) => intent(id === 'naruto' ? { attack: on, kick: on, moveX: 1 } : { attack: on, ability: on, moveX: 1 });
      let starts = 0, maxChain = 0, airStarts = 0;
      for (let t = 0; t < 200; t++) {
        const press = t === 2 || (t > 20 && t % 4 === 0);
        w.step([chord(press), intent()]);
        starts += w.events.filter((e) => e.t === 'superStart' && e.f === 0).length;
        airStarts += count(w, 'slingChain');
        maxChain = Math.max(maxChain, a.slingChain);
        expect(a.slingChain).toBeLessThanOrEqual(SLING.max);
        w.events.length = 0;
        if (a.grounded && t > 30 && a.state !== 'special') break;
      }
      expect(starts).toBeGreaterThanOrEqual(1); // (works in the base form)
      expect(airStarts).toBe(2); // sling 2 and sling 3, no more
      expect(maxChain).toBe(3);
    });
  }
  it('a chained sling winds up quickly', () => {
    const w = arena(['naruto', 'sasuke'], [60, 330]);
    const a = w.fighters[0];
    for (let t = 0; t < 80; t++) {
      w.step([intent({ attack: t === 2 || t === 50, kick: t === 2 || t === 50, moveX: 1 }), intent()]);
      if (a.slingChain === 2) break;
    }
    expect(a.slingChain).toBe(2);
    expect(a.slingQuick).toBe(true);
  });
  it('goku has Vanish Strike in the base form', () => {
    const w = arena(['goku', 'sasuke'], [100, 220]);
    let name = '';
    for (let t = 0; t < 30; t++) {
      w.step([intent({ attack: t === 2, ability: t === 2, moveX: 1 }), intent()]);
      for (const e of w.events) if (e.t === 'superStart') name = e.name;
      w.events.length = 0;
    }
    expect(name).toBe('VANISH STRIKE');
  });
});

describe('slingshot clashes', () => {
  it('Naruto and Luffy slinging at each other clash, bounce, and sling again within the cap', () => {
    const w = arena(['naruto', 'luffy'], [70, 410]);
    const [n, l] = w.fighters;
    n.isBot = l.isBot = true; // (auto-lock: they fly at each other)
    n.facing = 1; l.facing = -1;
    const nc = intent({ attack: true, kick: true, moveX: 1 });
    const lc = intent({ attack: true, ability: true, moveX: -1 });
    let clashes = 0, firstClashAt = -1, chains = 0, hpLoss = 0;
    for (let t = 0; t < 400; t++) {
      const press = t === 2 || (t > 12 && t % 5 === 0);
      w.step([press ? nc : intent(), press ? lc : intent({ moveX: -1 })]);
      for (const e of w.events) {
        if (e.t === 'slingClash') { clashes++; if (firstClashAt < 0) firstClashAt = t; }
        if (e.t === 'slingChain') chains++;
      }
      expect(n.slingChain).toBeLessThanOrEqual(SLING.max);
      expect(l.slingChain).toBeLessThanOrEqual(SLING.max);
      w.events.length = 0;
    }
    hpLoss = 2e6 - n.hp - l.hp;
    expect(clashes).toBeGreaterThanOrEqual(1);
    expect(clashes).toBeLessThanOrEqual(SLING.max);
    expect(firstClashAt).toBeGreaterThan(0);
    expect(chains).toBeGreaterThanOrEqual(1); // (a re-sling after the clash counted in the chain)
    expect(hpLoss).toBeGreaterThanOrEqual(0);
  });
  it('after a clash both are thrown apart and are not stuck in a move', () => {
    const w = arena(['naruto', 'luffy'], [70, 410]);
    const [n, l] = w.fighters;
    n.isBot = l.isBot = true;
    l.facing = -1;
    let clashed = false;
    for (let t = 0; t < 120 && !clashed; t++) {
      const press = t === 2;
      w.step([intent({ attack: press, kick: press, moveX: 1 }), intent({ attack: press, ability: press, moveX: -1 })]);
      clashed = count(w, 'slingClash') > 0;
      w.events.length = 0;
    }
    expect(clashed).toBe(true);
    expect(n.state).toBe('normal');
    expect(l.state).toBe('normal');
    expect(n.vx).toBeLessThan(0); // (Naruto was on the left: thrown back left)
    expect(l.vx).toBeGreaterThan(0);
    for (let t = 0; t < 300; t++) w.step([intent(), intent()]);
    expect(n.state === 'normal' || n.state === 'knockdown' || n.state === 'flinch').toBe(true);
  });
});

describe('directional slingshots (a held direction beats the auto-lock, players only)', () => {
  for (const id of ['naruto', 'luffy']) {
    const chord = (mx: number, my: number) => intent(id === 'naruto' ? { attack: true, kick: true, moveX: mx, moveY: my } : { attack: true, ability: true, moveX: mx, moveY: my });
    const fly = (mx: number, my: number, bot = false) => {
      const w = arena([id, 'sasuke'], [240, 440]);
      const a = w.fighters[0];
      a.isBot = bot;
      a.facing = 1;
      const x0 = a.x, y0 = a.y;
      let minY = y0, minX = x0, maxX = x0;
      for (let t = 0; t < 90; t++) {
        w.step([t === 2 ? chord(mx, my) : intent(), intent()]);
        minY = Math.min(minY, a.y); minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x);
      }
      return { x0, y0, minX, maxX, minY, a };
    };
    it(`${id}: holding left flies left although the enemy is on the right`, () => {
      const r = fly(-1, 0);
      expect(r.minX).toBeLessThan(r.x0 - 40);
      expect(r.maxX).toBeLessThan(r.x0 + 15);
    });
    it(`${id}: holding up flies up`, () => {
      const r = fly(0, -1);
      expect(r.minY).toBeLessThan(r.y0 - 40);
    });
    it(`${id}: no direction keeps the auto-lock (toward the enemy), a bot keeps it too`, () => {
      expect(fly(0, 0).maxX).toBeGreaterThan(240 + 40);
      expect(fly(-1, 0, true).maxX).toBeGreaterThan(240 + 40);
    });
  }
  it('every chain step follows the held direction (no enemy needed)', () => {
    const w = arena(['naruto', 'sasuke'], [240, 20]);
    const a = w.fighters[0];
    let chains = 0;
    for (let t = 0; t < 120; t++) {
      const press = t === 2 || (t > 14 && t % 4 === 0);
      w.step([intent({ attack: press, kick: press, moveX: 1, moveY: -1 }), intent()]);
      chains += count(w, 'slingChain');
      w.events.length = 0;
    }
    expect(chains).toBeGreaterThanOrEqual(1);
    expect(chains).toBeLessThanOrEqual(2);
    expect(a.y).toBeLessThan(FLOOR - 20);
  });
});

describe("luffy's telegraphed ultimate", () => {
  const luffyUlt = (others: string[], xs: number[], startForm = 4) => {
    const w = new World(FLAT, [{ ...spec('L'), hero: 'luffy', startForm }, ...others.map((o, i) => hero('E' + i, o))], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 5);
    for (let i = 0; i < 5; i++) w.step([]);
    w.fighters.forEach((g, i) => { g.x = g.px = xs[i]; g.y = g.py = FLOOR; g.vx = g.vy = g.invuln = 0; g.facing = 1; g.state = 'normal'; g.hp = g.maxHp = 1e6; });
    w.fighters[0].specialCd = 0;
    w.step([]);
    w.events.length = 0;
    return w;
  };
  const both = () => intent({ ability: true, kick: true });
  it('jumps up, charges the shared ult wind-up (1.4 to 1.7 s), then releases; the fist keeps its own timing', () => {
    const w = luffyUlt(['sasuke'], [100, 200]);
    const l = w.fighters[0];
    let phase = '', tRelease = -1, minY = FLOOR, kinds = new Set<string>();
    for (let t = 0; t < 200; t++) {
      w.step([t === 1 ? both() : intent(), intent()]);
      minY = Math.min(minY, l.y);
      kinds.add(l.specialKind);
      for (const e of w.events) if (e.t === 'ultCharge') { phase += e.phase + ','; if (e.phase === 'release') tRelease = t; }
      w.events.length = 0;
    }
    expect(kinds.has('ultCharge')).toBe(true);
    expect(kinds.has('superFist')).toBe(true);
    expect(minY).toBeLessThan(FLOOR - 20); // (in the air)
    expect(phase.startsWith('start,')).toBe(true);
    expect(phase).toContain('release');
    const secs = (tRelease - 1) / 60;
    expect(secs).toBeGreaterThan(1.4);
    expect(secs).toBeLessThan(1.7);
  });
  it('is not a sure hit: an enemy who steps away during the telegraph is not hit', () => {
    const w = luffyUlt(['sasuke'], [100, 160]);
    const e = w.fighters[1];
    for (let t = 0; t < 220; t++) {
      if (t === 70) { e.x = e.px = 440; e.vx = e.vy = 0; } // (steps out of the line after the aim froze)
      w.step([t === 1 ? both() : intent(), intent()]);
    }
    expect(e.hp).toBe(1e6);
  });
  it('aims at the real enemy over a shadow clone', () => {
    const w = luffyUlt(['sasuke', 'sasuke'], [100, 300, 180]);
    const [l, real, decoy] = w.fighters;
    decoy.master = l.id === 0 ? 0 : 0; // (a decoy clone: master is another fighter, not the real enemy)
    decoy.master = real.id;
    let seen = -1;
    for (let t = 0; t < 70; t++) { w.step([t === 1 ? both() : intent(), intent(), intent()]); if (l.specialKind === 'ultCharge' && t > 40) seen = l.anchorX; }
    expect(l.lockOn).toBe(real.id);
    expect(Math.abs(seen - 300)).toBeLessThan(40); // (the aim point during the charge: the real enemy, not the clone at 180)
  });
  it('meets an enemy ultimate that is flying at it (so the two can clash)', () => {
    const w = luffyUlt(['goku'], [100, 420]);
    const [l, g] = w.fighters;
    g.facing = -1; g.lockOn = l.id;
    fireBomb(w, g, heroDef('goku')!.super.bomb!, 1);
    let seen = -1, bx = -1;
    for (let t = 0; t < 40; t++) {
      w.step([t === 1 ? both() : intent(), intent()]);
      const b = w.bullets.find((x) => x.active && x.tier === 2);
      if (b && l.specialKind === 'ultCharge') { seen = l.anchorX; bx = b.x; }
    }
    expect(bx).toBeGreaterThan(0);
    // (the aim point is the flying ultimate, which is well in front of Goku who stands at x 420)
    expect(seen).toBeLessThan(g.x - 30);
  });
});
