// Team combo ultimate (sim/teamUlt.ts): trigger, gather, stack, synchronized release, clash vs a Spirit Bomb, never with allies.
import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../../src/sim/events';
import { revealForm, transform as bankForm } from '../../src/sim/hero';
import { TEAM_ULT, canTeamUlt, comboCount, comboHasHero } from '../../src/sim/teamUlt';
import { World } from '../../src/sim/world';
import { FLAT, intent } from './helpers';

const CALL = { ability: true, kick: true, block: true };

interface P { hero: string; x: number; y?: number; team: number; ult?: boolean }

function setup(ps: P[]): World {
  const w = new World(
    FLAT,
    ps.map((p, i) => ({ name: 'P' + i, hero: p.hero, team: p.team, isBot: false, upJumps: false })),
    { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 },
    77,
  );
  w.step(ps.map(() => intent()));
  ps.forEach((p, i) => {
    const f = w.fighters[i];
    f.x = f.px = p.x;
    f.y = f.py = p.y ?? 144;
    f.vx = f.vy = f.invuln = 0;
    f.facing = p.x < 240 ? 1 : -1;
    for (let k = 0; k < 4; k++) {
      bankForm(w, f);
      revealForm(w, f);
    }
    f.specialCd = p.ult === false ? 99 : 0;
  });
  w.events.length = 0;
  return w;
}

/** Step with `fn(tick, index)` intents, collecting events. */
function play(w: World, ticks: number, fn: (t: number, i: number) => Partial<ReturnType<typeof intent>> = () => ({}), after?: (t: number) => void): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let t = 0; t < ticks; t++) {
    w.step(w.fighters.map((_, i) => intent(fn(t, i))));
    ev.push(...w.events);
    w.events.length = 0;
    after?.(t);
  }
  return ev;
}

// team 1 = Naruto + Ichigo + Luffy, far from the team 2 enemy (Goku)
const TEAM: P[] = [
  { hero: 'naruto', x: 60, team: 1 },
  { hero: 'ichigo', x: 20, y: 144, team: 1 },
  { hero: 'luffy', x: 100, team: 1 },
  { hero: 'goku', x: 440, team: 2 },
];

describe('team combo ultimate: the call', () => {
  it('needs Naruto, an ultimate ready and at least one ally with an ultimate ready', () => {
    const w = setup(TEAM);
    expect(canTeamUlt(w, w.fighters[0])).toBe(true);
    expect(canTeamUlt(w, w.fighters[1])).toBe(false); // (only Naruto calls)
    w.fighters[0].specialCd = 5;
    expect(canTeamUlt(w, w.fighters[0])).toBe(false);
    w.fighters[0].specialCd = 0;
    w.fighters[1].specialCd = 5;
    w.fighters[2].specialCd = 5;
    expect(canTeamUlt(w, w.fighters[0])).toBe(false); // (no ally ready)
    w.fighters[2].specialCd = 0;
    expect(canTeamUlt(w, w.fighters[0])).toBe(true); // (one is enough; the one without an ultimate stays out)
  });

  it('ULT + BLOCK calls it: a call event, everyone with an ultimate in the combo state', () => {
    const w = setup(TEAM);
    const ev = play(w, 3, (t, i) => (i === 0 && t === 0 ? CALL : i === 0 ? { ability: true, kick: true } : {}));
    expect(ev.some((e) => e.t === 'comboCall' && e.n === 3)).toBe(true);
    expect(w.combo?.members).toEqual([0, 1, 2]);
    for (const i of [0, 1, 2]) expect(w.fighters[i].specialKind).toBe('teamUlt');
    expect(w.fighters[3].specialKind).not.toBe('teamUlt');
  });

  it('plain ULT (no block) is the normal ultimate, not the combo', () => {
    const w = setup(TEAM);
    play(w, 5, (t, i) => (i === 0 && t === 0 ? { ability: true, kick: true } : {}));
    expect(w.combo).toBeNull();
  });

  it('an ally without an ultimate ready does not join', () => {
    const w = setup(TEAM);
    w.fighters[2].specialCd = 99;
    play(w, 3, (t, i) => (i === 0 && t === 0 ? CALL : i === 0 ? { ability: true, kick: true } : {}));
    expect(w.combo?.members).toEqual([0, 1]);
    expect(w.fighters[2].specialKind).not.toBe('teamUlt');
  });
});

describe('team combo ultimate: gather, stack, release', () => {
  it('the allies fly to Naruto and hang stacked above him (Ichigo, then Luffy)', () => {
    const w = setup(TEAM);
    const hold = (t: number, i: number) => (i === 0 ? (t === 0 ? CALL : { ability: true, kick: true }) : {});
    play(w, 60, hold);
    const c = w.combo!;
    expect(c).toBeTruthy();
    expect(c.phase).toBe('charge');
    const [n, ich, lu] = [w.fighters[0], w.fighters[1], w.fighters[2]];
    expect(ich.x).toBeCloseTo(n.x, 0);
    expect(lu.x).toBeCloseTo(n.x, 0);
    expect(ich.y).toBeCloseTo(n.y - TEAM_ULT.slotGap, 0);
    expect(lu.y).toBeCloseTo(n.y - 2 * TEAM_ULT.slotGap, 0);
    expect(lu.y).toBeLessThan(ich.y);
  });

  it('gathering is fast (the fastest route of each hero), well inside the gather time', () => {
    const w = setup(TEAM);
    let arrivedAt = -1;
    play(w, 100, (t, i) => (i === 0 ? (t === 0 ? CALL : { ability: true, kick: true }) : {}), (t) => { if (arrivedAt < 0 && w.combo?.phase === 'charge') arrivedAt = t; });
    expect(arrivedAt).toBeGreaterThan(0);
    expect(arrivedAt / 60).toBeLessThan(TEAM_ULT.gatherMax);
  });

  it('an ally that cannot arrive in time is left out; the combo goes on with whoever came', () => {
    const w = setup(TEAM);
    // Luffy is boxed in far away behind a wall
    const lu = w.fighters[2];
    lu.x = lu.px = 460; // (the stack is at x = 60; 400 px away at 1100 px/s is fine, so slow him down by holding him with a wall)
    for (let ty = 0; ty < 9; ty++) w.map.set(15, ty, 1);
    play(w, Math.ceil((TEAM_ULT.gatherMax + 0.2) * 60), (t, i) => (i === 0 ? (t === 0 ? CALL : { ability: true, kick: true }) : {}));
    expect(w.combo?.members).toEqual([0, 1]);
    expect(w.fighters[2].specialKind).not.toBe('teamUlt');
  });

  it('release: ONE volley, the same speed and direction for the whole stack, every ultimate spent', () => {
    const w = setup(TEAM);
    const ev = play(w, 90, (t, i) => (i === 0 ? (t === 0 ? CALL : t < 75 ? { ability: true, kick: true } : {}) : {}));
    expect(ev.some((e) => e.t === 'comboRelease' && e.n === 3)).toBe(true);
    const shots = w.bullets.filter((b) => b.active && b.tier === 2);
    expect(shots).toHaveLength(1);
    expect(comboCount(shots[0].combo)).toBe(3);
    expect(comboHasHero(shots[0].combo, 'luffy')).toBe(true);
    expect(comboHasHero(shots[0].combo, 'ichigo')).toBe(true);
    expect(Math.hypot(shots[0].vx, shots[0].vy)).toBeCloseTo(TEAM_ULT.speed, 0);
    expect(shots[0].vx).toBeGreaterThan(0); // toward Goku
    for (const i of [0, 1, 2]) {
      expect(w.fighters[i].specialCd).toBeGreaterThan(0);
      expect(w.fighters[i].specialKind).not.toBe('teamUlt');
    }
    expect(w.combo).toBeNull();
  });

  it('a longer charge makes a bigger volley (capped)', () => {
    const size = (hold: number) => {
      const w = setup(TEAM);
      play(w, 200, (t, i) => (i === 0 ? (t === 0 ? CALL : t < hold ? { ability: true, kick: true } : {}) : {}), () => {});
      const ev: SimEvent[] = [];
      void ev;
      return w.bullets.find((b) => b.tier === 2 && b.combo > 0)?.size ?? 0;
    };
    const short = size(70);
    const long = size(130);
    const capped = size(400);
    expect(long).toBeGreaterThan(short);
    expect(capped).toBeLessThanOrEqual(long + 6.1);
  });

  it('the call falls apart (no ultimate spent) when the leader is knocked out of it', () => {
    const w = setup(TEAM);
    play(w, 20, (t, i) => (i === 0 ? (t === 0 ? CALL : { ability: true, kick: true }) : {}));
    const n = w.fighters[0];
    n.state = 'flinch';
    play(w, 2);
    expect(w.combo).toBeNull();
    expect(w.fighters[1].specialCd).toBe(0);
    expect(w.fighters[1].specialKind).not.toBe('teamUlt');
  });
});

describe('team combo ultimate: the clash', () => {
  it('Luffy joins when his ultimate is ready, and his fist flies with the volley: same speed and direction, to the clash point together', () => {
    const w = setup([
      { hero: 'naruto', x: 40, team: 1 }, { hero: 'ichigo', x: 20, team: 1 }, { hero: 'luffy', x: 90, team: 1 }, { hero: 'goku', x: 440, team: 2 },
    ]);
    expect(canTeamUlt(w, w.fighters[0])).toBe(true);
    let joined = false;
    const speeds: number[] = [], dirs: number[] = [];
    let clashX = -1, volleyX = -1;
    for (let t = 0; t < 700; t++) {
      const ints = w.fighters.map((_, i) => intent(i === 0 ? (t === 40 ? CALL : t > 40 && t < 200 ? { ability: true, kick: true } : {}) : i === 3 && t === 0 ? { ability: true, kick: true } : {}));
      w.step(ints);
      if (w.combo?.members.includes(1)) joined = true;
      const v = w.bullets.find((b) => b.active && b.tier === 2 && b.combo > 0);
      if (v) {
        speeds.push(Math.hypot(v.vx, v.vy));
        dirs.push(Math.atan2(v.vy, v.vx));
        volleyX = v.x;
        expect(comboHasHero(v.combo, 'luffy')).toBe(true); // (the renderer draws his fist at the front of THIS bullet)
      }
      for (const e of w.events) if (e.t === 'ultClash' && clashX < 0) clashX = e.x;
      w.events.length = 0;
    }
    expect(joined).toBe(true);
    expect(speeds.length).toBeGreaterThan(1);
    for (const sp of speeds) expect(sp).toBeCloseTo(TEAM_ULT.speed, 0);
    for (const d of dirs) expect(d).toBeCloseTo(dirs[0], 2);
    expect(clashX).toBeGreaterThan(120); // the volley (with the fist) reached the Spirit Bomb in the middle
    expect(volleyX).toBeGreaterThan(0);
    expect(w.fighters[1].specialCd).toBeGreaterThan(0); // his ultimate was spent in the volley
  });

  it('the combo volley meets a Spirit Bomb in the big combo blast (bigger than a normal ult clash)', () => {
    const w = setup([
      { hero: 'naruto', x: 40, team: 1 }, { hero: 'ichigo', x: 20, team: 1 }, { hero: 'luffy', x: 90, team: 1 }, { hero: 'goku', x: 440, team: 2 },
    ]);
    // Goku starts his Spirit Bomb first (he sees the combo coming), the combo is called 40 ticks later and held to its full charge
    const ev = play(w, 700, (t, i) => (i === 0 ? (t === 40 ? CALL : t > 40 && t < 200 ? { ability: true, kick: true } : {}) : i === 3 && t === 0 ? { ability: true, kick: true } : {}));
    const clash = ev.find((e) => e.t === 'ultClash');
    expect(clash).toBeTruthy();
    expect(clash && clash.t === 'ultClash' && clash.combo).toBe(true);
    const boom = ev.find((e) => e.t === 'projectileClash' && e.ult);
    expect(boom && boom.t === 'projectileClash' && boom.radius).toBe(TEAM_ULT.clash.radius);
    // the clash is in the middle of the map, in the air, not on either side
    expect(clash && clash.t === 'ultClash' && clash.x).toBeGreaterThan(120);
    expect(clash && clash.t === 'ultClash' && clash.x).toBeLessThan(400);
  });

  it('the volley never clashes with a teammate\'s ultimate and keeps flying', () => {
    const w = setup([
      { hero: 'naruto', x: 40, team: 1 }, { hero: 'ichigo', x: 20, team: 1 }, { hero: 'luffy', x: 90, team: 1 }, { hero: 'sasuke', x: 440, team: 1 }, { hero: 'goku', x: 300, y: 40, team: 2 },
    ]);
    w.fighters[4].invuln = 999;
    const ev = play(w, 300, (t, i) => (i === 0 ? (t === 0 ? CALL : t < 90 ? { ability: true, kick: true } : {}) : i === 3 && t === 60 ? { ability: true, kick: true } : {}));
    expect(ev.some((e) => e.t === 'ultClash')).toBe(false);
    expect(ev.some((e) => e.t === 'comboRelease')).toBe(true);
  });
});
