// Center-crops any 16:9 video to a 1080x1920 vertical video (audio kept). For videos made some other way.
// Usage: npm run vertical -- <input.mp4> [out.mp4]
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const [input, output] = process.argv.slice(2);
if (!input) {
  console.error('usage: npm run vertical -- <input.mp4> [out.mp4]');
  process.exit(1);
}
const out = output ?? path.join(path.dirname(input), path.basename(input, path.extname(input)) + '-vertical.mp4');
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
// centre 9:16 strip (full height), then scale: nearest-neighbour keeps pixel art crisp
const vf = 'crop=trunc(ih*9/16/2)*2:ih:(iw-trunc(ih*9/16/2)*2)/2:0,scale=1080:1920:flags=neighbor,setsar=1';
execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', input, '-vf', vf, '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { stdio: 'inherit' });
console.log('wrote', out);
