import type { Fighter } from '../sim/fighter';
import { formLevel } from './formLevel';

/**
 * Battle-damage look of a fighter (visual only): 0 = none, 1 = below 30% hp, 2 = below 15% hp.
 * Only in the base look: a transformed fighter keeps the form look; when the form ends at low hp the damage shows.
 */
export function damageLevel(f: Fighter): 0 | 1 | 2 {
  if (!f.alive || f.gone || f.maxHp <= 0 || formLevel(f) > 0) return 0;
  const r = f.hp / f.maxHp;
  return r < 0.15 ? 2 : r < 0.3 ? 1 : 0;
}
