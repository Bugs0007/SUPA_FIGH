// Crash-through platforms: a hit fighter falling hard smashes one-way platforms (losing speed on each), a normal fall breaks none.
import { describe, expect, it } from 'vitest';
import { CRASH, TILE } from '../../src/sim/constants';
import type { SimEvent } from '../../src/sim/events';
import type { MapDef } from '../../src/sim/map/mapData';
import { World } from '../../src/sim/world';
import { spec } from './helpers';

const row = (s: string) => s.padEnd(20, '.');
/** open sky, three stacked one-way platforms (rows 6, 10, 14) and a stone floor (row 18) */
const TOWER: MapDef = {
  id: 'tower',
  name: 'tower',
  theme: 'arena',
  rows: [
    ...Array.from({ length: 6 }, () => row('')),
    row('--------'), row(''), row(''), row(''),
    row('--------'), row(''), row(''), row(''),
    row('--------'), row(''), row(''), row(''),
    '####################', '####################',
  ].map((r, i) => (i === 7 ? row('S') : r)),
  fastRegenRows: [14],
};

function run(state: 'flinch' | 'knockdown' | 'normal', vy: number, seconds = 4): { w: World; crashes: number; tilesBroken: number; ys: number } {
  const w = new World(TOWER, [spec('dummy')], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 5);
  const f = w.fighters[0];
  f.x = 4 * TILE + 8;
  f.y = 5 * TILE;
  f.vx = 0;
  f.vy = vy;
  f.invuln = 0;
  if (state !== 'normal') {
    f.state = state;
    f.flinchTime = 99;
    f.stateTime = 0;
  }
  let crashes = 0;
  let tilesBroken = 0;
  for (let t = 0; t < 60 * seconds; t++) {
    w.step([]);
    for (const e of w.events as SimEvent[]) if (e.t === 'crash') { crashes++; tilesBroken += e.tiles; }
    w.events.length = 0;
    if (t === 5 && state !== 'normal') f.state = state; // (keep the hit-stun going while he falls)
  }
  return { w, crashes, tilesBroken, ys: f.y };
}

describe('crash-through platforms', () => {
  it('a fast hit fighter smashes platforms, loses speed on each, takes damage and ends on the floor', () => {
    const w = new World(TOWER, [spec('dummy')], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 5);
    const f = w.fighters[0];
    f.x = 4 * TILE + 8;
    f.y = 5 * TILE;
    f.vy = 520;
    f.invuln = 0;
    f.state = 'knockdown';
    f.flinchTime = 99;
    let crashes = 0;
    const speeds: number[] = [];
    for (let t = 0; t < 60 * 3; t++) {
      f.state = 'knockdown';
      w.step([]);
      for (const e of w.events as SimEvent[]) if (e.t === 'crash') { crashes++; speeds.push(e.speed); expect(e.tiles).toBeGreaterThanOrEqual(1); }
      w.events.length = 0;
    }
    expect(crashes).toBeGreaterThanOrEqual(1);
    expect(speeds.every((s, i) => i === 0 || s < speeds[i - 1])).toBe(true); // (each crash costs speed)
    expect(f.alive && f.y === 18 * TILE).toBe(true); // (and he ends on the stone floor)
    expect(f.hp).toBeLessThan(f.maxHp);
    expect(speeds.every((s) => s >= CRASH.minVy)).toBe(true);
    // the first platform's tiles are gone
    expect(w.map.isOneWay(4, 6)).toBe(false);
  });

  it('a normal fall and a normal drop break nothing', () => {
    const r = run('normal', 520);
    expect(r.crashes).toBe(0);
    expect(r.w.map.isOneWay(4, 6)).toBe(true);
  });

  it('a slow hit fighter lands on the platform like anyone else', () => {
    const r = run('knockdown', 100);
    expect(r.crashes).toBe(0);
  });

  it('broken platforms come back, and the run is deterministic', () => {
    const a = run('knockdown', 520, 20);
    expect(a.crashes).toBeGreaterThanOrEqual(1);
    expect(a.w.map.isOneWay(4, 6)).toBe(true); // regenerated after CRASH.regen s
    const b = run('knockdown', 520, 20);
    expect(b.ys).toBe(a.ys);
    expect(b.tilesBroken).toBe(a.tilesBroken);
    expect(JSON.stringify(b.w.snapshot().tiles)).toBe(JSON.stringify(a.w.snapshot().tiles));
  });
});
