// Custom start spots (Match Setup > START SPOTS): snapping a picked point to the floor, the sim using it, and the
// lobby passing it to the match.
import { describe, expect, it } from 'vitest';
import { TILE } from '../../src/sim/constants';
import { parseMap } from '../../src/sim/map/mapData';
import { TileMap } from '../../src/sim/map/tilemap';
import { snapSpawn } from '../../src/sim/spawnSpot';
import { World } from '../../src/sim/world';
import { defaultLobby, lobbyToMatch, placedSpawns } from '../../src/scenes/lobby';
import { FLAT, spec } from './helpers';

const map = new TileMap(parseMap(FLAT));

describe('snapSpawn', () => {
  it('drops a point in the air onto the ground below it', () => {
    expect(snapSpawn(map, 400, 20)).toEqual({ x: 400, y: 9 * TILE });
  });
  it('lands on a one-way platform when the point is above it', () => {
    expect(snapSpawn(map, 8 * TILE + 4, 3 * TILE)).toEqual({ x: 8 * TILE + 4, y: 5 * TILE });
  });
  it('a point just inside the ground top still stands on the ground', () => {
    expect(snapSpawn(map, 300, 9 * TILE + 3)).toEqual({ x: 300, y: 9 * TILE });
  });
  it('keeps the spot inside the map', () => {
    expect(snapSpawn(map, -50, 10)!.x).toBeGreaterThan(0);
    expect(snapSpawn(map, 99999, 10)!.x).toBeLessThan(map.pxW);
  });
});

describe('custom start spots in a match', () => {
  it('the world starts a fighter at its picked spot, the others at map spawns', () => {
    const w = new World(FLAT, [{ ...spec('A'), spawnAt: { x: 250, y: 40 } }, spec('B', 1)], { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 }, 7);
    expect(w.fighters[0].x).toBe(250);
    expect(w.fighters[0].y).toBe(9 * TILE);
    expect([2 * TILE + TILE / 2, 24 * TILE + TILE / 2]).toContain(w.fighters[1].x);
  });

  it('match setup passes the spots of the current map only', () => {
    const c = defaultLobby();
    c.mapId = 'valley';
    c.spawns = { valley: [{ x: 300, y: 100 }, null], test: [null, { x: 10, y: 10 }] };
    expect(placedSpawns(c)).toBe(1);
    const data = lobbyToMatch(c, 1);
    expect(data.config.fighters[0].spawnAt).toEqual({ x: 300, y: 100 });
    expect(data.config.fighters[1].spawnAt).toBeUndefined();
    c.mapId = 'random';
    expect(lobbyToMatch(c, 1).config.fighters[0].spawnAt).toBeUndefined();
  });
});
