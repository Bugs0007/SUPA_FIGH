// GHOSTS rule (lobby / ?ghosts / LAN / share link / clip config) and the impact slow-mo (Match.timeScale only).
import { describe, expect, it } from 'vitest';
import { applyHit, killFighter } from '../../src/sim/combat';
import { GHOST_DELAY } from '../../src/sim/constants';
import { emptyIntent } from '../../src/sim/intent';
import { Match, type MatchConfig } from '../../src/sim/match';
import { defaultLobby, lobbyToMatch } from '../../src/scenes/lobby';
import { decodeLobby, encodeLobby } from '../../src/scenes/shareLink';
import { DEFAULT_ROOM_CONFIG, sanitizeConfig } from '../../src/net/protocol';

function cfg(extra: Partial<MatchConfig> = {}): MatchConfig {
  return {
    mapId: 'test',
    mode: 'brawl',
    fighters: [0, 1, 2].map((i) => ({ name: 'F' + i, team: i, isBot: false, upJumps: true })),
    roundsToWin: 3,
    friendlyFire: false,
    weaponSpawnRate: 0,
    seed: 5,
    heroPowers: false,
    countdown: false,
    ...extra,
  };
}
const idle = (m: Match) => m.world.fighters.map(() => emptyIntent());
const kill = (m: Match, id: number) => killFighter(m.world, m.world.fighters[id], { damage: 999, kbX: 0, kbY: 0, attacker: -1, weapon: 'test', kind: 'fall' });

function ghostAfterDeath(extra: Partial<MatchConfig>): boolean {
  const m = new Match(cfg(extra));
  for (let i = 0; i < 5; i++) m.step(idle(m));
  kill(m, 0);
  for (let i = 0; i < Math.ceil(GHOST_DELAY * 60) + 10; i++) m.step(idle(m));
  return m.world.fighters[0].ghost;
}

describe('ghosts rule', () => {
  it('default ON in brawl, none when switched off', () => {
    expect(ghostAfterDeath({})).toBe(true);
    expect(ghostAfterDeath({ ghosts: true })).toBe(true);
    expect(ghostAfterDeath({ ghosts: false })).toBe(false);
  });
  it('lobby -> match config, share link and LAN config carry it', () => {
    const c = defaultLobby();
    expect(c.ghosts).toBe(true);
    expect(lobbyToMatch(c, 1).config.ghosts).toBe(true);
    c.ghosts = false;
    expect(lobbyToMatch(c, 1).config.ghosts).toBe(false);
    expect(decodeLobby(encodeLobby(c))?.ghosts).toBe(false);
    expect(DEFAULT_ROOM_CONFIG.ghosts).toBe(true);
    expect(sanitizeConfig({ ghosts: false })?.ghosts).toBe(false);
  });
});

describe('impact slow-mo', () => {
  const bigHit = (m: Match, victim: number) => applyHit(m.world, m.world.fighters[victim], { damage: 40, kbX: 100, kbY: 0, attacker: 1, weapon: 'test', kind: 'melee', ignoreInvuln: true });

  it('off by default: a kill changes nothing', () => {
    const m = new Match(cfg());
    kill(m, 0);
    m.processWorldEvents(0);
    m.step(idle(m));
    expect(m.timeScale).toBe(1);
  });

  it('a kill slows to 0.25, a big hit to 0.35, and the cooldown stops a second hit', () => {
    const m = new Match(cfg({ impactSlowmo: true }));
    for (let i = 0; i < 3; i++) m.step(idle(m));
    bigHit(m, 2);
    m.processWorldEvents(0);
    expect(m.events.filter((e) => e.t === 'impactSlow').length).toBe(1);
    m.step(idle(m));
    expect(m.timeScale).toBeCloseTo(0.35, 5);
    m.world.events.length = 0;
    bigHit(m, 2);
    m.processWorldEvents(0);
    expect(m.events.filter((e) => e.t === 'impactSlow').length).toBe(1); // cooldown
    m.world.events.length = 0;
    kill(m, 2);
    m.processWorldEvents(0);
    expect(m.events.filter((e) => e.t === 'impactSlow').length).toBe(2); // kills ignore it
    m.step(idle(m));
    expect(m.timeScale).toBeCloseTo(0.25, 5);
    for (let i = 0; i < 40; i++) m.step(idle(m));
    expect(m.timeScale).toBe(1);
  });

  it('small hits do not slow the game', () => {
    const m = new Match(cfg({ impactSlowmo: true }));
    applyHit(m.world, m.world.fighters[1], { damage: 8, kbX: 100, kbY: 0, attacker: 0, weapon: 'test', kind: 'melee', ignoreInvuln: true });
    m.processWorldEvents(0);
    m.step(idle(m));
    expect(m.timeScale).toBe(1);
  });

  it('the sim is the same with or without it (only the pace differs), and snapshots keep the state', () => {
    const run = (on: boolean) => {
      const m = new Match(cfg({ impactSlowmo: on }));
      for (let i = 0; i < 120; i++) {
        if (i === 20) bigHit(m, 1);
        if (i === 50) kill(m, 2);
        m.step(idle(m));
        m.events.length = 0;
      }
      return m;
    };
    const a = run(false);
    const b = run(true);
    expect(JSON.stringify(a.world.fighters.map((f) => [f.x, f.y, f.hp, f.alive]))).toBe(JSON.stringify(b.world.fighters.map((f) => [f.x, f.y, f.hp, f.alive])));
    const c = new Match(cfg({ impactSlowmo: true }));
    c.restore(b.snapshot());
    expect(c.timeScale).toBe(b.timeScale);
  });
});
