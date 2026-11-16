// Battle music command line (see scripts/shorts/musicTracks.ts for the tracks):
//   npx vite-node scripts/shorts/battleMusic.ts list
//   npx vite-node scripts/shorts/battleMusic.ts <trackId> <seconds> <out.wav>
// Run by the dev server (scripts/shorts/devServer.ts) for previews and mixes. TRACK_LIST is re-exported for convenience.
import { renderTrack, TRACK_LIST, writeWav } from './musicTracks';

export { TRACK_LIST };

const [a, b, c] = process.argv.slice(2);
if (a === 'list' || !a) {
  for (const tr of TRACK_LIST) console.log(`${tr.id.padEnd(14)} ${tr.name}${tr.bpm ? ` (${tr.bpm} bpm)` : ''}`);
} else {
  if (!b || !c) throw new Error('usage: battleMusic.ts <trackId> <seconds> <out.wav>   |   battleMusic.ts list');
  if (a === 'none') throw new Error('"none" renders nothing');
  const secs = Number(b);
  if (!(secs > 0 && secs < 600)) throw new Error('seconds must be 0..600');
  const t0 = Date.now();
  writeWav(c, renderTrack(a, secs));
  console.log(`battle music "${a}": ${secs.toFixed(1)} s -> ${c} (${Date.now() - t0} ms)`);
}
