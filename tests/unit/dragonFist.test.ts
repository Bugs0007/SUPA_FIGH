import { describe, expect, it } from 'vitest';
import { DRAGON_FIST, HEROES, gokuFormComboName } from '../../src/sim/data/heroes';

describe('Dragon Fist', () => {
  it('is off: Goku has no Super Saiyan 3, so no form level matches it and every form uses Vanish Strike', () => {
    expect(HEROES.goku.forms.map((f) => f.name)).not.toContain('SUPER SAIYAN 3');
    for (let level = 0; level <= HEROES.goku.forms.length; level++) {
      expect(level).not.toBe(DRAGON_FIST.level);
      expect(gokuFormComboName(level)).toBe('VANISH STRIKE');
    }
  });
});
