import { describe, expect, it } from 'vitest';
import { POWER_UP } from '../../src/sim/data/heroes';
import { hasBankedLevels, powerUpReady, transform } from '../../src/sim/hero';
import { World } from '../../src/sim/world';
import type { Intent } from '../../src/sim/intent';
import { FLAT, intent, run } from './helpers';

const sp = (hero: string | undefined, team: number, startForm?: number) => ({ name: 'X' + team, team, isBot: false, upJumps: false, hero, startForm });
const worldOf = (startForm = 4, seed = 7) =>
  new World(FLAT, [sp('naruto', 0, startForm), sp('sasuke', 1)], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, seed);
const none = intent();
const chord = intent({ block: true, attack: true });
const ticks = (s: number) => Math.round(s * 60);
/** run with fighter 0 driven by fn(tick) and fighter 1 idle */
const drive = (w: World, n: number, fn: (t: number) => Intent) => run(w, n, (t) => [fn(t), none]);

describe('power-up charge timer', () => {
  it('is ready POWER_UP.charge s after the round starts for a start form', () => {
    const w = worldOf(3);
    const f = w.fighters[0];
    expect(hasBankedLevels(f)).toBe(true);
    expect(powerUpReady(f)).toBe(false);
    drive(w, ticks(POWER_UP.charge) - 5, () => none);
    expect(powerUpReady(f)).toBe(false);
    drive(w, 10, () => none);
    expect(powerUpReady(f)).toBe(true);
  });

  it('restarts for POWER_UP.charge s after each power orb', () => {
    const w = worldOf(0);
    const f = w.fighters[0];
    expect(powerUpReady(f)).toBe(false);
    transform(w, f);
    expect(f.puCd).toBe(POWER_UP.charge);
    drive(w, ticks(6), () => none);
    transform(w, f); // another orb: the charge starts again
    expect(f.puCd).toBe(POWER_UP.charge);
    expect(f.formBank).toBe(2);
    drive(w, ticks(POWER_UP.charge) + 5, () => none);
    expect(powerUpReady(f)).toBe(true);
  });

  it('a start form shown at once (showForm) has nothing to power up', () => {
    const w = new World(FLAT, [{ ...sp('goku', 0, 3), showForm: true }, sp('naruto', 1)], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 1);
    expect(hasBankedLevels(w.fighters[0])).toBe(false);
    expect(powerUpReady(w.fighters[0])).toBe(false);
  });
});

describe('power-up chord (BLOCK + PUNCH)', () => {
  const readyWorld = (startForm = 4) => {
    const w = worldOf(startForm);
    drive(w, ticks(POWER_UP.charge) + 10, () => none);
    return w;
  };

  it('jumps to the HIGHEST banked level at once, after the windup', () => {
    const w = readyWorld(4);
    const f = w.fighters[0];
    expect(powerUpReady(f)).toBe(true);
    drive(w, 2, () => chord);
    expect(f.state).toBe('special');
    expect(f.specialKind).toBe('powerUp');
    expect(f.powerLevel).toBe(0);
    drive(w, ticks(POWER_UP.windup) + 5, () => none);
    expect(f.powerLevel).toBe(4);
    expect(f.formHp).toBeGreaterThan(0);
    expect(powerUpReady(f)).toBe(false);
    drive(w, ticks(POWER_UP.recover) + 5, () => none);
    expect(f.state).not.toBe('special');
  });

  it('works when the second button comes within the chord window, either order', () => {
    for (const first of ['block', 'attack'] as const) {
      const w = readyWorld(2);
      const f = w.fighters[0];
      const second = first === 'block' ? 'attack' : 'block';
      drive(w, 3, () => intent({ [first]: true }));
      drive(w, 2, () => intent({ [first]: true, [second]: true }));
      expect(f.specialKind).toBe('powerUp');
      // after the power-up the chord does not leave a guard or a swing behind
      drive(w, ticks(POWER_UP.windup + POWER_UP.recover) + 10, () => chord);
      expect(f.state).not.toBe('block');
      expect(f.state).not.toBe('melee');
      expect(f.powerLevel).toBe(2);
    }
  });

  it('a second press after the window is a normal block + punch (no power-up)', () => {
    const w = readyWorld(2);
    const f = w.fighters[0];
    drive(w, ticks(0.3), () => intent({ block: true }));
    drive(w, 3, () => chord);
    expect(f.specialKind).toBe('');
    expect(f.powerLevel).toBe(0);
    expect(f.state).toBe('block');
  });

  it('while the power-up is not ready the chord does nothing harmful', () => {
    const w = worldOf(3);
    const f = w.fighters[0];
    drive(w, 5, () => none);
    drive(w, 3, () => chord);
    expect(f.specialKind).toBe('');
    expect(f.powerLevel).toBe(0);
    expect(f.formBank).toBe(3);
    expect(f.hp).toBe(f.maxHp);
    drive(w, ticks(1), () => none);
    expect(f.state).toBe('normal');
  });

  it('normal blocking and punching still work on their own', () => {
    const w = readyWorld(2);
    const f = w.fighters[0];
    drive(w, 5, () => intent({ block: true }));
    expect(f.state).toBe('block');
    drive(w, 5, () => none);
    drive(w, 3, () => intent({ attack: true }));
    expect(['melee', 'normal', 'aim']).toContain(f.state);
    expect(f.specialKind).toBe('');
    expect(f.powerLevel).toBe(0);
  });

  it('the windup cannot be cut by hits and the burst pushes a near enemy away', () => {
    const w = readyWorld(3);
    const f = w.fighters[0], e = w.fighters[1];
    e.x = f.x + 30;
    e.y = f.y;
    const hp = e.hp;
    drive(w, 2, () => chord);
    expect(f.specialKind).toBe('powerUp');
    const hf = f.hp;
    drive(w, ticks(POWER_UP.windup) - 4, () => none);
    expect(f.hp).toBe(hf);
    const x0 = e.x;
    drive(w, 12, () => none);
    expect(f.powerLevel).toBe(3);
    expect(e.x - x0).toBeGreaterThan(8);
    expect(e.hp).toBeGreaterThanOrEqual(hp - POWER_UP.damage * 2 - 1);
  });

  it('emits start and burst events', () => {
    const w = readyWorld(2);
    const seen: string[] = [];
    run(w, ticks(1.5), (t) => {
      for (const ev of w.events) if (ev.t === 'powerUp') seen.push(ev.phase);
      return [t < 2 ? chord : none, none];
    });
    for (const ev of w.events) if (ev.t === 'powerUp') seen.push(ev.phase);
    expect(seen).toContain('start');
    expect(seen).toContain('burst');
  });

  it('is deterministic', () => {
    const go = () => {
      const w = worldOf(4, 11);
      w.fighters[1].x = w.fighters[0].x + 25;
      run(w, ticks(POWER_UP.charge) + 200, (t) => [t > ticks(POWER_UP.charge) + 20 && t < ticks(POWER_UP.charge) + 22 ? chord : none, none]);
      const f = w.fighters[0], e = w.fighters[1];
      return JSON.stringify([f.x, f.y, f.powerLevel, f.formHp, f.puCd, e.x, e.hp]);
    };
    expect(go()).toBe(go());
  });

  it('survives a snapshot taken mid power-up', () => {
    const a = worldOf(3, 5);
    drive(a, ticks(POWER_UP.charge) + 10, () => none);
    drive(a, 20, () => chord);
    const snap = a.snapshot();
    const b = worldOf(3, 5);
    b.restore(snap);
    drive(a, 80, () => none);
    drive(b, 80, () => none);
    expect(b.fighters[0].powerLevel).toBe(a.fighters[0].powerLevel);
    expect(JSON.stringify(b.fighters[0])).toBe(JSON.stringify(a.fighters[0]));
  });
});

describe('giant spirit only with the ultimate', () => {
  const collect = (w: World, n: number, fn: (t: number) => Intent) => {
    const out: any[] = [];
    w.events.length = 0;
    run(w, n, (t) => {
      for (const ev of w.events) out.push(ev);
      w.events.length = 0;
      return [fn(t), none];
    });
    for (const ev of w.events) out.push(ev);
    return out;
  };
  for (const hero of ['naruto', 'sasuke']) {
    it(`${hero}: the manual power-up to the final form shows no spirit, the ultimate does`, () => {
      const mk = () => new World(FLAT, [sp(hero, 0, 4), sp('goku', 1)], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 3);
      const a = mk();
      drive(a, ticks(POWER_UP.charge) + 10, () => none);
      const evA = collect(a, ticks(2), (t) => (t < 2 ? chord : none));
      const tfA = evA.filter((e) => e.t === 'transform');
      expect(tfA.length).toBe(1);
      expect(tfA[0].level).toBe(4);
      expect(tfA[0].spirit).toBe(false);
      expect(evA.some((e) => e.t === 'superStart')).toBe(false);
      // the ultimate (ability + kick together) while the levels are still banked: it shows the form and the spirit
      const b = mk();
      drive(b, 5, () => none);
      b.fighters[0].specialCd = 0;
      const evB = collect(b, 20, (t) => (t < 3 ? intent({ ability: true, kick: true }) : none));
      const tfB = evB.filter((e) => e.t === 'transform');
      expect(tfB.length).toBe(1);
      expect(tfB[0].spirit).toBe(true);
      expect(evB.some((e) => e.t === 'superStart')).toBe(true);
    });
  }
});

