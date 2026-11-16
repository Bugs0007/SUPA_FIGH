// Dev clip recorder (src/dev/clipRecorder.ts): a headless bot match recorded through botsim, written to JSON and
// replayed from that file must give the same world events, winner and final tick, tick for tick.
import { describe, expect, it } from 'vitest';
import { runBotSim } from '../../src/ai/botsim';
import { ClipRecorder, clipFileName, replayClip, rosterFromConfig, validateClip, type Clip } from '../../src/dev/clipRecorder';
import type { Match } from '../../src/sim/match';

function recordBotRounds(heroes: string[], seed: number): { clips: Clip[]; live: Map<number, string>[] } {
  const clips: Clip[] = [];
  const live: Map<number, string>[] = [];
  let rec: ClipRecorder | null = null;
  let log = new Map<number, string>();
  runBotSim({
    matches: 1,
    bots: heroes.length,
    map: 'test',
    difficulty: 'hard',
    seed,
    roundCap: 90,
    heroes,
    heroPowers: true,
    observe: {
      before(match: Match, intents) {
        // a round that timed out is restarted outside step(): drop that unfinished recording
        if (rec && rec.round !== match.round) rec = null;
        if (!rec && match.phase === 'fight' && match.world.tick === 0) {
          rec = new ClipRecorder(match, rosterFromConfig(match.cfg));
          log = new Map();
        }
        rec?.before(intents);
      },
      after(match: Match) {
        if (!rec) return;
        if (match.world.events.length) log.set(match.world.tick, JSON.stringify(match.world.events));
        rec.after();
        if (rec.done) {
          clips.push(rec.toClip());
          live.push(log);
          rec = null;
        }
      },
    },
  });
  return { clips, live };
}

describe('clip recorder', () => {
  it('replays a recorded bot round from its JSON file exactly (events, winner, final tick)', () => {
    const { clips, live } = recordBotRounds(['naruto', 'goku', 'luffy'], 4242);
    // round 1 and later rounds (those start from a mid-match snapshot)
    expect(clips.length).toBeGreaterThanOrEqual(2);
    clips.forEach((recorded, i) => {
      const file = JSON.stringify(recorded);
      const clip: unknown = JSON.parse(file);
      validateClip(clip);
      expect(clip.version).toBe(1);
      expect(clipFileName(clip)).toMatch(/^brawlkai-clip-test-naruto-vs-goku-seed4242-r\d+\.json$/);
      expect(clip.result.endedBy).toBe('roundEnd');
      expect(clip.track.length).toBeGreaterThan(0);
      expect(clip.highlights.some((h) => h.type === 'roundEnd')).toBe(true);

      const out = replayClip(clip);
      expect(out.result?.endedBy).toBe(clip.result.endedBy);
      expect(out.result?.winnerTeam).toBe(clip.result.winnerTeam);
      expect(out.result?.winners).toEqual(clip.result.winners);
      expect(out.result?.scores).toEqual(clip.result.scores);
      expect(out.result?.finalTick).toBe(clip.result.finalTick);
      expect(out.events.size).toBeGreaterThan(0);
      expect(clip.clones.length).toBeGreaterThan(0); // Naruto's clone slots are recorded too
      expect([...out.events.entries()]).toEqual([...live[i].entries()]);
    });
  });
});
