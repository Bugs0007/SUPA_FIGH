// Custom start spots (Match Setup > START SPOTS): a point picked on the map is snapped to the floor below it, so a
// fighter always starts standing on something with room for its body. Pure: used by the sim and the placement screen.
import { FIGHTER_H, FIGHTER_W, TILE } from './constants';
import type { TileMap } from './map/tilemap';

export interface SpawnSpot {
  x: number;
  y: number;
}

/** Tiles of head room a fighter needs above its feet. */
const HEAD_TILES = Math.ceil(FIGHTER_H / TILE);

/**
 * The standing spot (feet) at or below (x, y): the first solid or one-way tile top under the point with free head room
 * above it. null = nothing to stand on in that column (a pit). The x is kept inside the map and off the walls.
 */
export function snapSpawn(map: TileMap, x: number, y: number): SpawnSpot | null {
  const half = FIGHTER_W / 2 + 1;
  const cx = Math.max(half, Math.min(map.pxW - half, x));
  const tx = Math.floor(cx / TILE);
  const start = Math.max(HEAD_TILES, Math.floor(Math.max(0, y - TILE / 2) / TILE));
  for (let ty = start; ty < map.h; ty++) {
    if (!map.isSolid(tx, ty) && !map.isOneWay(tx, ty)) continue;
    let room = true;
    for (let k = 1; k <= HEAD_TILES; k++) if (map.isSolid(tx, ty - k)) room = false;
    if (room) return { x: Math.round(cx), y: ty * TILE };
  }
  return null;
}
