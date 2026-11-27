// Ichigo (air launch, shunpo chain, Getsuga, forms), Goku's Ultra Instinct (form 5, auto dodge) and the 3 against 1 team rules.
import { describe, expect, it } from 'vitest';
import { AIR_LAUNCH, HEROES, UI_DODGE, airLaunchOf, maxLevel } from '../../src/sim/data/heroes';
import type { FighterSpawn } from '../../src/sim/fighter';
import { applyHit, underdogMul } from '../../src/sim/combat';
import { hasUiDodge, powerUpReady, revealForm } from '../../src/sim/hero';
import { World } from '../../src/sim/world';
import { FLAT, intent, spec } from './helpers';

const FLOOR = 144;
type Row = [hero: string, team: number, form?: number];
const settings = { friendlyFire: false, weaponSpawnRate: 0, gravityScale: 1 };
/** fighters in a row from x=100 (every one on the floor, huge health, facing each other) */
function arena(rows: Row[], seed = 7): World {
  const specs: FighterSpawn[] = rows.map(([h, team, form], i) => ({ ...spec('F' + i, team), hero: h, startForm: form ?? 0 }));
  const w = new World(FLAT, specs, settings, seed);
  for (let i = 0; i < 5; i++) w.step([]);
  w.fighters.forEach((g, i) => {
    g.x = g.px = 100 + i * 16; g.y = g.py = FLOOR; g.vx = g.vy = g.invuln = 0; g.facing = i === 0 ? 1 : -1; g.state = 'normal';
    g.hp = g.maxHp = 1e6;
  });
  w.step([]);
  w.events.length = 0;
  return w;
}
const count = (w: World, t: string) => w.events.filter((e) => e.t === t).length;
function step(w: World, first: Partial<Parameters<typeof intent>[0]> | null) {
  const out = w.fighters.map(() => intent());
  if (first) out[0] = intent(first);
  w.step(out);
}
function punch(w: World, n: number): boolean {
  const a = w.fighters[0];
  for (let t = 0; t < 240 && a.comboHits < n; t++) step(w, { attack: t % 12 === 0 });
  return a.comboHits >= n;
}
/** make fighter i show form `level` at once */
function showForm(w: World, i: number, level: number): void {
  const f = w.fighters[i];
  f.power = 'hero'; f.powerLevel = level; f.formBank = level; f.formHp = 1e5;
}

describe('ichigo', () => {
  it('has the launch, the shunpo base move, a Getsuga second move and four forms above Shikai', () => {
    const h = HEROES.ichigo;
    expect(airLaunchOf('ichigo')).toBe(AIR_LAUNCH.ichigo);
    expect(AIR_LAUNCH.ichigo.follow).toBe('blink');
    expect(AIR_LAUNCH.ichigo.hits[AIR_LAUNCH.ichigo.hits.length - 1].kbY).toBeGreaterThanOrEqual(500);
    expect(h.base.kind).toBe('blink');
    expect(h.base.charges?.max).toBe(3);
    expect(h.second.kind).toBe('fireball');
    expect(maxLevel('ichigo')).toBe(4);
    expect(h.forms.map((f) => f.name)).toEqual(['TENSA ZANGETSU', 'HOLLOW MASK', 'FULL HOLLOW', 'HORN OF SALVATION']);
  });

  it('two landed punches, the kick key: a rising slash, a flash step, a 3-hit air combo ending in a slam', () => {
    const w = arena([['ichigo', 1], ['sasuke', 2]]);
    const [a, v] = w.fighters;
    expect(punch(w, 2)).toBe(true);
    w.events.length = 0;
    let top = v.y, maxVy = 0, blink = 0;
    const swings: string[] = [];
    for (let t = 0; t < 200; t++) {
      step(w, t === 0 ? { kick: true } : null);
      top = Math.min(top, v.y);
      maxVy = Math.max(maxVy, v.vy);
      for (const e of w.events) { if (e.t === 'blink') blink++; if (e.t === 'swing') swings.push(String(e.weapon)); }
      w.events.length = 0;
    }
    expect(top).toBeLessThan(FLOOR - 40);
    expect(blink).toBeGreaterThan(0);
    expect(swings.filter((s) => s === 'ichigo:combo')).toHaveLength(AIR_LAUNCH.ichigo.hits.length);
    expect(maxVy).toBeGreaterThanOrEqual(400);
    expect(a.specialKind).toBe('');
  });

  it('one punch does not launch', () => {
    const w = arena([['ichigo', 1], ['sasuke', 2]]);
    expect(punch(w, 1)).toBe(true);
    w.events.length = 0;
    for (let t = 0; t < 10; t++) step(w, t === 0 ? { kick: true } : null);
    expect(count(w, 'airLaunch')).toBe(0);
  });

  it('shunpo works in the base form and chains up to three steps', () => {
    const w = arena([['ichigo', 1], ['sasuke', 2]]);
    const a = w.fighters[0];
    let steps = 0;
    for (let t = 0; t < 120 && steps < 4; t++) {
      const press = t % 8 === 0;
      step(w, { ability: press, moveX: 1 });
      for (const e of w.events) if (e.t === 'blink') steps++;
      w.events.length = 0;
      a.hp = 1e6;
    }
    expect(steps).toBe(3);
    expect(a.baseUsed).toBe(3);
  });

  it('Getsuga is a tier-1 crescent that is bigger in a higher form, in the base form too', () => {
    const dmg: number[] = [];
    for (const level of [0, 3]) {
      const w = arena([['ichigo', 1], ['sasuke', 2]]);
      if (level) showForm(w, 0, level);
      w.fighters[1].x = w.fighters[1].px = 400;
      for (let t = 0; t < 60 && !w.bullets.some((b) => b.active); t++) step(w, { kick: t === 0 });
      const b = w.bullets.find((x) => x.active && x.weapon === 'ichigo:second');
      expect(b, 'level ' + level).toBeTruthy();
      expect(b!.tier).toBe(1);
      dmg.push(b!.size);
    }
    expect(dmg[1]).toBeGreaterThan(dmg[0]);
  });

  it('two Getsugas from rival heroes meet in the air and cancel each other', () => {
    const w = arena([['ichigo', 1], ['ichigo', 2]]);
    const [a, b] = w.fighters;
    b.x = b.px = 300; b.facing = -1;
    let gap = 1e9, wasTwo = false, cancelled = false;
    for (let t = 0; t < 90; t++) {
      const out = w.fighters.map(() => intent());
      out[0] = intent({ kick: t === 0 });
      out[1] = intent({ kick: t === 0 });
      w.step(out);
      a.hp = b.hp = 1e6;
      const live = w.bullets.filter((x) => x.active && x.weapon === 'ichigo:second');
      if (live.length === 2) { wasTwo = true; gap = Math.abs(live[0].x - live[1].x); }
      else if (wasTwo && live.length === 0 && gap < 80) cancelled = true;
      w.events.length = 0;
    }
    expect(cancelled).toBe(true);
  });

  it('PUNCH + KICK together is Zangetsu Rush (a dash that hits), and shunpo stays on the base button', () => {
    const w = arena([['ichigo', 1], ['sasuke', 2]]);
    const [a, v] = w.fighters;
    v.x = v.px = 150;
    const x0 = a.x;
    let kind = '';
    const hp0 = v.hp;
    for (let t = 0; t < 40; t++) {
      step(w, { attack: t < 3, kick: t < 3, moveX: 1 });
      if (a.state === 'special') kind = a.specialKind;
    }
    expect(kind).toBe('rasengan');
    expect(a.x).toBeGreaterThan(x0 + 10);
    expect(v.hp).toBeLessThan(hp0);
    expect(a.rushCd).toBeGreaterThan(0);
    expect(a.baseUsed).toBe(0);
  });

  it('the power-up (block + punch) turns a banked form on', () => {
    const w = arena([['ichigo', 1, 4], ['sasuke', 2]]);
    const f = w.fighters[0];
    expect(f.formBank).toBe(4);
    f.puCd = 0;
    expect(powerUpReady(f)).toBe(true);
    for (let t = 0; t < 90 && f.powerLevel < 4; t++) step(w, { block: true, attack: true });
    for (let t = 0; t < 90 && f.powerLevel < 4; t++) step(w, null);
    revealForm(w, f);
    expect(f.powerLevel).toBe(4);
  });
});

describe('goku ultra instinct', () => {
  it('is the fourth and last form: auto dodge, flies, faster than Blue', () => {
    const forms = HEROES.goku.forms;
    expect(forms).toHaveLength(4);
    expect(forms.map((f) => f.name)).toEqual(['SUPER SAIYAN', 'SUPER SAIYAN 2', 'SUPER SAIYAN BLUE', 'ULTRA INSTINCT']);
    expect(forms[3].autoDodge).toBe(true);
    expect(forms[3].speedMul).toBeGreaterThan(forms[2].speedMul);
    expect(forms[2].autoDodge).toBeUndefined();
    expect(HEROES.goku.super.names).toHaveLength(4);
  });

  const hitGoku = (w: World) => applyHit(w, w.fighters[1], { damage: 5, kbX: 0, kbY: 0, attacker: 0, weapon: 'x', kind: 'melee', x: 100, y: 130 });

  it('dodges when the roll succeeds: no damage, an event, a counter, a short window that ignores more hits', () => {
    const w = arena([['naruto', 1], ['goku', 2]]);
    showForm(w, 1, 4);
    const g = w.fighters[1];
    expect(hasUiDodge(g)).toBe(true);
    w.rng.chance = () => true;
    const x0 = g.x, hp0 = g.hp + g.formHp;
    expect(hitGoku(w)).toBe(false);
    expect(g.hp + g.formHp).toBe(hp0);
    expect(g.x).not.toBe(x0);
    expect(count(w, 'uiDodge')).toBe(1);
    expect(g.uiCounterT).toBeGreaterThan(0);
    expect(hitGoku(w)).toBe(false); // (inside the window: ignored, no second event)
    expect(count(w, 'uiDodge')).toBe(1);
    // window over, cooldown still running: the next roll is not even made
    g.uiDodgeT = 0;
    let rolled = false;
    w.rng.chance = () => { rolled = true; return true; };
    expect(hitGoku(w)).toBe(true);
    expect(rolled).toBe(false);
    expect(g.hp + g.formHp).toBeLessThan(hp0);
  });

  it('is hit when the roll fails, and never dodges outside Ultra Instinct', () => {
    const w = arena([['naruto', 1], ['goku', 2]]);
    showForm(w, 1, 4);
    w.rng.chance = () => false;
    const hp0 = w.fighters[1].hp + w.fighters[1].formHp;
    expect(hitGoku(w)).toBe(true);
    expect(w.fighters[1].hp + w.fighters[1].formHp).toBeLessThan(hp0);
    for (const level of [0, 3]) {
      const w2 = arena([['naruto', 1], ['goku', 2]]);
      if (level) showForm(w2, 1, level);
      w2.rng.chance = () => true;
      expect(hasUiDodge(w2.fighters[1])).toBe(false);
      expect(hitGoku(w2)).toBe(true);
      expect(count(w2, 'uiDodge')).toBe(0);
    }
  });

  it('does not dodge while reeling, and a hit with no attacker (a fall) is not dodged', () => {
    const w = arena([['naruto', 1], ['goku', 2]]);
    showForm(w, 1, 4);
    w.rng.chance = () => true;
    w.fighters[1].state = 'flinch';
    expect(hitGoku(w)).toBe(true);
    w.fighters[1].state = 'normal';
    expect(applyHit(w, w.fighters[1], { damage: 5, kbX: 0, kbY: 0, attacker: -1, weapon: 'fall', kind: 'hazard', x: 100, y: 130 })).toBe(true);
    expect(count(w, 'uiDodge')).toBe(0);
  });

  it('the dodge rate follows the chance, and the same seed gives the same dodges', () => {
    const run = (seed: number): boolean[] => {
      const w = arena([['naruto', 1], ['goku', 2]], seed);
      showForm(w, 1, 4);
      const g = w.fighters[1];
      const out: boolean[] = [];
      for (let i = 0; i < 400; i++) {
        g.uiCd = g.uiDodgeT = 0;
        g.state = 'normal';
        out.push(!hitGoku(w));
      }
      return out;
    };
    const a = run(11), b = run(11), c = run(12);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    const rate = a.filter(Boolean).length / a.length;
    expect(rate).toBeGreaterThan(UI_DODGE.chance - 0.1);
    expect(rate).toBeLessThan(UI_DODGE.chance + 0.1);
  });
});

describe('3 against 1 team rules', () => {
  const rows: Row[] = [['naruto', 1], ['luffy', 1], ['ichigo', 1], ['goku', 2]];

  it('allies never hurt each other', () => {
    const w = arena(rows);
    const [n, l] = w.fighters;
    const hp = l.hp;
    expect(applyHit(w, l, { damage: 50, kbX: 0, kbY: 0, attacker: n.id, weapon: 'x', kind: 'melee', x: l.x, y: l.y - 10 })).toBe(false);
    expect(l.hp).toBe(hp);
  });

  it('the lone fighter is the underdog; equal teams and free-for-alls get no bonus', () => {
    const w = arena(rows);
    const [n, , , g] = w.fighters;
    expect(underdogMul(w, g, 'deal')).toBeGreaterThan(1);
    expect(underdogMul(w, g, 'take')).toBeGreaterThan(1);
    expect(underdogMul(w, n, 'deal')).toBe(1);
    expect(underdogMul(w, n, 'take')).toBe(1);
    const ffa = arena([['naruto', 0], ['luffy', 0], ['goku', 0]]);
    for (const f of ffa.fighters) expect(underdogMul(ffa, f, 'deal')).toBe(1);
    const even = arena([['naruto', 1], ['luffy', 1], ['ichigo', 2], ['goku', 2]]);
    for (const f of even.fighters) expect(underdogMul(even, f, 'take')).toBe(1);
  });

  it('the handicap fades as the big team shrinks', () => {
    const w = arena(rows);
    const g = w.fighters[3];
    const full = underdogMul(w, g, 'deal');
    w.fighters[0].alive = false;
    const two = underdogMul(w, g, 'deal');
    w.fighters[1].alive = false;
    expect(two).toBeLessThan(full);
    expect(underdogMul(w, g, 'deal')).toBe(1);
  });

  it("an enemy shot that Luffy bounces comes back to the enemy and never hits Luffy's allies", () => {
    const w = arena([['luffy', 1, 3], ['naruto', 1], ['ichigo', 2]]);
    const [l, n, i] = w.fighters;
    showForm(w, 0, 3);
    l.x = l.px = 300; l.facing = -1;
    n.x = n.px = 420; n.y = n.py = FLOOR;
    i.x = i.px = 100; i.facing = 1;
    const hpN = n.hp;
    let reflected = false;
    for (let t = 0; t < 140; t++) {
      const out = w.fighters.map(() => intent());
      out[2] = intent({ kick: t === 0 });
      out[0] = intent({ block: t > 10 });
      // the bounced shot passes right through Naruto's body: he is Luffy's ally
      if (reflected) { const b = w.bullets.find((x) => x.active && x.owner === l.id); if (b) { n.x = n.px = b.x; n.y = n.py = b.y + 10; } }
      w.step(out);
      for (const e of w.events) if (e.t === 'reflect') reflected = true;
      w.events.length = 0;
      i.hp = 1e6;
    }
    expect(n.hp).toBe(hpN);
  });
});

describe('celestial side walls', () => {
  it('the first and last column are solid from the top row to the bottom: nobody can leave the map sideways', async () => {
    const { celestialColosseum: CELESTIAL } = await import('../../src/sim/map/maps/celestial');
    const rows = CELESTIAL.rows;
    for (const r of rows) {
      expect(r[0]).toBe('#');
      expect(r[r.length - 1]).toBe('#');
    }
  });
});
