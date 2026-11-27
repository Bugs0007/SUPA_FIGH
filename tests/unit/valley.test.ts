import { describe, expect, it } from 'vitest';
import { MAPS, MAP_LIST } from '../../src/sim/map/maps';
import { parseMap } from '../../src/sim/map/mapData';
import { VALLEY_H, VALLEY_LAND, VALLEY_STATUE, VALLEY_W } from '../../src/sim/map/maps/valley';
import { TileMap } from '../../src/sim/map/tilemap';
import { World } from '../../src/sim/world';

const def = MAPS.valley;
const map = new TileMap(parseMap(def));
const inBoulder = (x: number, y: number) => VALLEY_LAND.boulders.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);

describe('Valley of the End map', () => {
  it('is registered as "valley" in the old Waterfall Valley slot, with its own theme and blurb', () => {
    expect(def.name).toBe('VALLEY OF THE END');
    expect(def.theme).toBe('valley');
    expect(def.blurb).toBeTruthy();
    const ids = MAP_LIST.map((m) => m.id);
    expect(ids.indexOf('valley')).toBe(ids.indexOf('alien') + 1);
    expect(ids.indexOf('citadel')).toBe(ids.indexOf('valley') + 1);
  });

  it('is 80x44 and mirror-symmetric (Madara mirrors Hashirama), apart from the power orbs and the boulders in the falls', () => {
    expect(def.rows.length).toBe(VALLEY_H);
    def.rows.forEach((r, y) => {
      expect(r.length).toBe(VALLEY_W);
      const strip = (s: string, flip: boolean) => s.split('').map((c, x) => (c === 'P' || inBoulder(flip ? VALLEY_W - 1 - x : x, y) ? '.' : c)).join('');
      expect(strip(r, false)).toBe(strip(r.split('').reverse().join(''), true));
    });
  });

  it('every statue part is solid stone on both sides (the art paints exactly these cells)', () => {
    for (const [name, [x0, y0, x1, y1]] of Object.entries(VALLEY_STATUE)) {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        expect(def.rows[y][x], `${name} ${x},${y}`).toBe('#');
        expect(def.rows[y][VALLEY_W - 1 - x], `${name} mirrored`).toBe('#');
      }
    }
  });

  it('the river is a standable riverbed across the whole gorge, and the falls drop 20 rows from the lip to it', () => {
    expect(def.rows.join('')).not.toContain('~');
    for (let x = 0; x < VALLEY_W; x++) expect(map.def(x, VALLEY_LAND.riverBed).solid, `riverbed at ${x}`).toBe(true);
    expect(VALLEY_LAND.riverBed - VALLEY_LAND.lip).toBeGreaterThanOrEqual(16);
    // open water / air under the lip, between the statues: only the one-way boulders stand in the falls
    for (let y = VALLEY_LAND.lip + 1; y < VALLEY_LAND.riverBed; y++) for (let x = VALLEY_LAND.lipX0; x <= VALLEY_LAND.lipX1; x++) {
      expect(map.def(x, y).solid, `${x},${y}`).toBe(false);
      if (inBoulder(x, y)) expect(map.isOneWay(x, y), `boulder ${x},${y}`).toBe(true);
    }
  });

  it('spawns on both heads first (Naruto left, Sasuke right); power orbs on the heads and the river', () => {
    const p = parseMap(def);
    const head = VALLEY_STATUE.head;
    expect(def.orderedSpawns).toBe(true);
    expect(p.spawns[0]).toEqual({ x: 14 * 16 + 8, y: head[1] * 16 });
    expect(p.spawns[1]).toEqual({ x: (VALLEY_W - 1 - 14) * 16 + 8, y: head[1] * 16 });
    expect(p.spawns.filter((s) => s.y === VALLEY_LAND.riverBed * 16).length).toBe(2);
    expect(p.powerSpawns.map((s) => s.y / 16).sort((a, b) => a - b)).toEqual([head[1], head[1], VALLEY_LAND.riverBed]);
    expect(p.weaponSpawns.length).toBe(8);
  });

  it('the lip of the falls spans the gap between the statues, and a fighter falling from the sky lands on it, alive', () => {
    const w = new World(def, [{ name: 'A', team: 1, isBot: false, upJumps: false }], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 3);
    const f = w.fighters[0];
    f.x = 30 * 16 + 8;
    f.y = 2 * 16;
    f.vx = 0;
    f.vy = 0;
    for (let t = 0; t < 60 * 4; t++) {
      w.step([]);
      w.events.length = 0;
    }
    expect(f.alive).toBe(true);
    expect(f.grounded).toBe(true);
    expect(f.y).toBe(VALLEY_LAND.lip * 16);
    for (let x = VALLEY_LAND.lipX0; x <= VALLEY_LAND.lipX1; x++) expect(map.isOneWay(x, VALLEY_LAND.lip), `lip ${x}`).toBe(true);
  });
});
