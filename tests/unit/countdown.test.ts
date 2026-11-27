// Round-start countdown ("3, 2, 1, FIGHT!"): the whole sim is frozen for ROUND_COUNTDOWN seconds at the start of every round.
import { describe, expect, it } from 'vitest';
import { DT } from '../../src/sim/constants';
import { emptyIntent, type Intent } from '../../src/sim/intent';
import { Match, ROUND_COUNTDOWN, type MatchConfig } from '../../src/sim/match';

const TICKS = Math.round(ROUND_COUNTDOWN / DT);

function cfg(extra: Partial<MatchConfig> = {}): MatchConfig {
  return {
    mapId: 'test',
    mode: 'brawl',
    fighters: [
      { name: 'A', team: 0, isBot: false, upJumps: true, hero: 'naruto' },
      { name: 'B', team: 1, isBot: false, upJumps: true },
    ],
    roundsToWin: 3,
    friendlyFire: false,
    weaponSpawnRate: 1,
    seed: 11,
    heroPowers: true,
    ...extra,
  };
}

/** every fighter holds right + attack + ability the whole time */
function held(m: Match): Intent[] {
  return m.world.fighters.map(() => ({ ...emptyIntent(), moveX: 1, attack: true, ability: true }));
}

describe('round countdown', () => {
  it('freezes fighters and clocks, then releases them', () => {
    const m = new Match(cfg());
    const before = m.world.fighters.map((f) => [f.x, f.y, f.state, f.hp, f.specialCd]);
    expect(m.countdown).toBeCloseTo(ROUND_COUNTDOWN, 5);
    for (let t = 0; t < TICKS; t++) {
      expect(m.countdown).toBeGreaterThan(0);
      m.step(held(m));
    }
    expect(m.countdown).toBe(0);
    expect(m.world.tick).toBe(0);
    expect(m.phaseTime).toBe(0);
    expect(m.world.fighters.map((f) => [f.x, f.y, f.state, f.hp, f.specialCd])).toEqual(before);
    // attack + ability together is a super (the hero stands still), so walk with moveX only
    const walk = () => m.world.fighters.map(() => ({ ...emptyIntent(), moveX: 1 }));
    for (let t = 0; t < 30; t++) m.step(walk());
    expect(m.world.tick).toBe(30);
    expect(m.world.fighters[0].x).not.toBe(before[0][0]);
  });

  it('does not run cooldowns or the round clock during the countdown', () => {
    const m = new Match(cfg());
    const f = m.world.fighters[0];
    f.specialCd = 10;
    for (let t = 0; t < TICKS; t++) m.step(held(m));
    expect(f.specialCd).toBe(10);
    m.step(held(m));
    expect(f.specialCd).toBeLessThan(10);
  });

  it('emits 3, 2, 1, 0 (FIGHT) countdown events', () => {
    const m = new Match(cfg());
    const ns: number[] = [];
    const grab = () => {
      for (const e of m.events) if (e.t === 'countdown') ns.push(e.n);
      m.events.length = 0;
    };
    grab();
    for (let t = 0; t < TICKS + 5; t++) {
      m.step(held(m));
      grab();
    }
    expect(ns).toEqual([3, 2, 1, 0]);
  });

  it('can be turned off', () => {
    const m = new Match(cfg({ countdown: false }));
    expect(m.countdown).toBe(0);
    m.step(held(m));
    expect(m.world.tick).toBe(1);
  });

  it('runs again at the start of every round', () => {
    const m = new Match(cfg());
    for (let t = 0; t < TICKS + 10; t++) m.step(held(m));
    expect(m.countdown).toBe(0);
    m.world.fighters[1].hp = 0;
    m.world.fighters[1].alive = false;
    const round = m.round;
    for (let t = 0; t < 60 * 10 && m.round === round; t++) m.step(held(m));
    expect(m.round).toBe(round + 1);
    expect(m.countdown).toBeCloseTo(ROUND_COUNTDOWN, 5);
    expect(m.world.tick).toBe(0);
  });

  it('survives snapshot / restore in the middle of the countdown', () => {
    const a = new Match(cfg());
    for (let t = 0; t < 70; t++) a.step(held(a));
    const b = new Match(cfg());
    b.restore(JSON.parse(JSON.stringify(a.snapshot())));
    expect(b.countdownTicks).toBe(a.countdownTicks);
    for (let t = 0; t < TICKS; t++) {
      a.step(held(a));
      b.step(held(b));
    }
    expect(b.countdown).toBe(0);
    expect(b.world.tick).toBe(a.world.tick);
    expect(b.world.fighters[0].x).toBe(a.world.fighters[0].x);
  });
});
