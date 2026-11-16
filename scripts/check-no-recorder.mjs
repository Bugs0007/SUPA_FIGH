// Builds the production bundle and fails if any dev clip recorder code ended up in dist/.
// usage: npm run check:no-recorder   (src/dev/clipRecorder.ts must only load behind import.meta.env.DEV)
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MARKERS = ['BRAWLKAI_CLIP_RECORDER', 'clipRecorder', '__clips'];
execSync('npm run build', { stdio: 'inherit', env: { ...process.env, VITE_CLIP_RECORDER: '' } });
const hits = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs|html|css|map)$/.test(name)) {
      const text = readFileSync(p, 'utf8');
      for (const m of MARKERS) if (text.includes(m)) hits.push(`${p}: ${m}`);
    }
  }
};
walk('dist');
if (hits.length) {
  console.error('Clip recorder code found in the production build:\n' + hits.join('\n'));
  process.exit(1);
}
console.log('OK: no clip recorder code in dist/');
