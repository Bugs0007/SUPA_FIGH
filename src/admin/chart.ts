// Inline SVG chart: matches as bars, unique devices as a line (no chart library).

export interface DailyRow {
  day: string;
  devices: number;
  sessions: number;
  matches: number;
}

const NS = 'http://www.w3.org/2000/svg';

function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
}

export function dailyChart(rows: DailyRow[]): SVGSVGElement {
  const W = 760;
  const H = 220;
  const pad = { l: 36, r: 12, t: 12, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.devices, r.matches)));
  const n = Math.max(1, rows.length);
  const step = iw / n;
  const y = (v: number) => pad.t + ih - (v / max) * ih;

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img' });
  const title = s('title', {});
  title.textContent = 'Unique devices (line) and matches (bars) per day';
  svg.appendChild(title);

  // grid + y labels
  for (let i = 0; i <= 4; i++) {
    const v = Math.round((max * i) / 4);
    const yy = y(v);
    svg.appendChild(s('line', { x1: pad.l, x2: W - pad.r, y1: yy, y2: yy, class: 'grid' }));
    const t = s('text', { x: pad.l - 6, y: yy + 4, 'text-anchor': 'end', class: 'axis' });
    t.textContent = String(v);
    svg.appendChild(t);
  }

  rows.forEach((r, i) => {
    const x = pad.l + i * step;
    const bh = (r.matches / max) * ih;
    const bar = s('rect', { x: x + step * 0.2, y: pad.t + ih - bh, width: Math.max(1, step * 0.6), height: bh, class: 'bar' });
    const tip = s('title', {});
    tip.textContent = `${r.day}: ${r.devices} devices, ${r.sessions} sessions, ${r.matches} matches`;
    bar.appendChild(tip);
    svg.appendChild(bar);
    if (i % 7 === 0 || i === rows.length - 1) {
      const t = s('text', { x: x + step / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis' });
      t.textContent = r.day.slice(5);
      svg.appendChild(t);
    }
  });

  const pts = rows.map((r, i) => `${pad.l + i * step + step / 2},${y(r.devices)}`).join(' ');
  svg.appendChild(s('polyline', { points: pts, class: 'line' }));
  rows.forEach((r, i) => {
    const c = s('circle', { cx: pad.l + i * step + step / 2, cy: y(r.devices), r: 2.5, class: 'dot' });
    const tip = s('title', {});
    tip.textContent = `${r.day}: ${r.devices} devices`;
    c.appendChild(tip);
    svg.appendChild(c);
  });
  return svg;
}
