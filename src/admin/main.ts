// Brawlkai admin dashboard (admin.html). Separate Vite entry: nothing here is part of the game bundle.
// Spec: docs/ONLINE-FEATURES.md "Admin dashboard". All reads go through RLS / admin RPCs (is_admin()).
import './admin.css';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { dailyChart, type DailyRow } from './chart';
import { append, button, clear, el, fmtTime, section, select, table } from './dom';

const ADMIN_EMAIL = 'samallabhagath@gmail.com';
const DAYS = 28;
const BUCKET = 'requests';
const SIGNED_URL_SECS = 3600;

const app = document.getElementById('app') as HTMLElement;

const url = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const key = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

function header(session: Session | null): HTMLElement {
  const right = el('div', { class: 'who' });
  if (session) {
    append(right, [
      el('span', { class: 'muted' }, session.user.email ?? ''),
      button('Refresh', () => void showDashboard(session), 'ghost'),
      button('Sign out', () => void sb?.auth.signOut(), 'ghost'),
    ]);
  }
  return el('header', {}, el('h1', {}, 'BRAWLKAI // ADMIN'), right);
}

function errorBox(msg: string): HTMLElement {
  return el('p', { class: 'error' }, msg);
}

let sb: SupabaseClient | null = null;
let shownFor: string | null | undefined;

if (!url || !key) {
  append(app, [
    header(null),
    section('Not configured', el('p', {}, 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (in .env.local for dev, in Vercel env vars for prod), then rebuild.')),
  ]);
} else {
  sb = createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true } });
  void sb.auth.getSession().then(({ data }) => route(data.session));
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') route(session);
  });
}

function route(session: Session | null): void {
  const id = session?.user.id ?? null;
  if (shownFor === id) return;
  shownFor = id;
  if (!session) showLogin();
  else if ((session.user.email ?? '').toLowerCase() !== ADMIN_EMAIL) showNoAccess(session);
  else void showDashboard(session);
}

function showLogin(): void {
  clear(app);
  const email = el('input', { type: 'email', placeholder: 'email', autocomplete: 'email', required: '' });
  const msg = el('p', { class: 'muted' });
  const form = el('form', { class: 'login' }, email, el('button', { type: 'submit' }, 'Send magic link'), msg);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!sb) return;
    msg.textContent = 'Sending...';
    const { error } = await sb.auth.signInWithOtp({
      email: email.value.trim(),
      options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true },
    });
    msg.textContent = error ? `Error: ${error.message}` : 'Check your inbox and open the link in this browser.';
  });
  append(app, [header(null), section('Sign in', form)]);
}

function showNoAccess(session: Session): void {
  clear(app);
  append(app, [header(session), section('No access')]);
}

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb!.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

/** Runs one section loader; a failing section shows its error and does not stop the others. */
function slot(title: string, load: (body: HTMLElement) => Promise<void>): HTMLElement {
  const body = el('div', {}, el('p', { class: 'muted' }, 'Loading...'));
  const card = section(title, body);
  load(body).catch((e: unknown) => {
    clear(body);
    body.appendChild(errorBox(e instanceof Error ? e.message : String(e)));
  });
  return card;
}

async function showDashboard(session: Session): Promise<void> {
  clear(app);
  append(app, [
    header(session),
    slot('Overview', loadKpis),
    slot(`Last ${DAYS} days`, loadDaily),
    el(
      'div',
      { class: 'grid' },
      slot(`Countries (${DAYS} d)`, loadCountries),
      slot(`Mobile vs desktop (${DAYS} d)`, loadDevices),
      slot(`Referrers (${DAYS} d)`, loadReferrers),
      slot(`Most picked heroes (${DAYS} d)`, loadTopHeroes),
      slot('Hero likes / dislikes', loadVotes),
    ),
    slot('Reviews waiting for approval', loadReviews),
    slot('Feedback', loadFeedback),
    slot('Character requests', loadRequests),
  ]);
}

// --- stats -----------------------------------------------------------------

async function loadKpis(body: HTMLElement): Promise<void> {
  const k = await rpc<Record<string, number>>('admin_kpis');
  const items: [string, string][] = [
    ['Live now', 'live_now'],
    ['Devices today', 'devices_today'],
    ['Devices 7 d', 'devices_7d'],
    ['Devices 28 d', 'devices_28d'],
    ['Sessions today', 'sessions_today'],
    ['Sessions 28 d', 'sessions_28d'],
    ['Matches today', 'matches_today'],
    ['Matches 28 d', 'matches_28d'],
  ];
  clear(body);
  body.appendChild(
    el('div', { class: 'kpis' }, ...items.map(([label, id]) => el('div', { class: 'kpi' }, el('b', {}, String(k[id] ?? 0)), el('span', {}, label)))),
  );
}

async function loadDaily(body: HTMLElement): Promise<void> {
  const rows = await rpc<DailyRow[]>('admin_daily', { days: DAYS });
  clear(body);
  append(body, [
    dailyChart(rows.map((r) => ({ day: String(r.day), devices: Number(r.devices), sessions: Number(r.sessions), matches: Number(r.matches) }))),
    el('p', { class: 'legend' }, el('span', { class: 'sw line' }), 'unique devices  ', el('span', { class: 'sw bar' }), 'matches'),
  ]);
}

async function loadCountries(body: HTMLElement): Promise<void> {
  const rows = await rpc<{ country: string; devices: number; sessions: number }[]>('admin_countries', { days: DAYS });
  clear(body);
  body.appendChild(table(['Country', 'Devices', 'Sessions'], rows.map((r) => [r.country, r.devices, r.sessions])));
}

async function loadDevices(body: HTMLElement): Promise<void> {
  const rows = await rpc<{ device: string; devices: number; sessions: number }[]>('admin_devices', { days: DAYS });
  const total = rows.reduce((a, r) => a + Number(r.devices), 0) || 1;
  clear(body);
  body.appendChild(
    table(['Type', 'Devices', 'Share', 'Sessions'], rows.map((r) => [r.device, r.devices, `${Math.round((Number(r.devices) / total) * 100)}%`, r.sessions])),
  );
}

async function loadReferrers(body: HTMLElement): Promise<void> {
  const rows = await rpc<{ referrer: string; sessions: number }[]>('admin_referrers', { days: DAYS });
  clear(body);
  body.appendChild(table(['Referrer', 'Sessions'], rows.map((r) => [r.referrer, r.sessions])));
}

async function loadTopHeroes(body: HTMLElement): Promise<void> {
  const rows = await rpc<{ hero_id: string; picks: number }[]>('admin_top_heroes', { days: DAYS });
  clear(body);
  body.appendChild(table(['Hero', 'Picks'], rows.map((r) => [r.hero_id, r.picks])));
}

async function loadVotes(body: HTMLElement): Promise<void> {
  const { data, error } = await sb!.from('hero_vote_totals').select('*');
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { hero_id: string; likes: number; dislikes: number }[];
  rows.sort((a, b) => Number(b.likes) - Number(b.dislikes) - (Number(a.likes) - Number(a.dislikes)));
  clear(body);
  body.appendChild(
    table(
      ['Hero', 'Likes', 'Dislikes', 'Like %'],
      rows.map((r) => {
        const t = Number(r.likes) + Number(r.dislikes);
        return [r.hero_id, r.likes, r.dislikes, t ? `${Math.round((Number(r.likes) / t) * 100)}%` : '-'];
      }),
    ),
  );
}

// --- moderation ------------------------------------------------------------

interface Review {
  id: number;
  at: string;
  hero_id: string;
  stars: number;
  body: string;
  name: string | null;
}

async function loadReviews(body: HTMLElement): Promise<void> {
  const { data, error } = await sb!
    .from('hero_reviews')
    .select('id,at,hero_id,stars,body,name')
    .eq('approved', false)
    .order('at', { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Review[];
  clear(body);
  if (rows.length === 0) {
    body.appendChild(el('p', { class: 'muted' }, 'No reviews waiting.'));
    return;
  }
  for (const r of rows) {
    const status = el('span', { class: 'muted' });
    const item = el(
      'div',
      { class: 'item' },
      el('div', { class: 'meta' }, `${r.hero_id}  ${'*'.repeat(r.stars)}${'.'.repeat(5 - r.stars)}  ${r.name ?? 'anonymous'}  ${fmtTime(r.at)}`),
      el('p', { class: 'text' }, r.body),
    );
    const actions = el(
      'div',
      { class: 'actions' },
      button('Approve', async (b) => {
        b.disabled = true;
        const { error: e } = await sb!.from('hero_reviews').update({ approved: true }).eq('id', r.id);
        if (e) {
          status.textContent = e.message;
          b.disabled = false;
        } else item.remove();
      }),
      button(
        'Delete',
        async (b) => {
          if (!confirm('Delete this review?')) return;
          b.disabled = true;
          const { error: e } = await sb!.from('hero_reviews').delete().eq('id', r.id);
          if (e) {
            status.textContent = e.message;
            b.disabled = false;
          } else item.remove();
        },
        'danger',
      ),
      status,
    );
    item.appendChild(actions);
    body.appendChild(item);
  }
}

interface Feedback {
  id: number;
  at: string;
  kind: string;
  message: string;
  contact: string | null;
  screenshot_path: string | null;
  country: string | null;
  status: string;
}

async function loadFeedback(body: HTMLElement): Promise<void> {
  const { data, error } = await sb!.from('feedback').select('*').order('at', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Feedback[];
  clear(body);
  if (rows.length === 0) {
    body.appendChild(el('p', { class: 'muted' }, 'No feedback yet.'));
    return;
  }
  for (const f of rows) {
    const status = el('span', { class: 'muted' });
    const shot = el('div', {});
    const item = el(
      'div',
      { class: `item status-${f.status}` },
      el('div', { class: 'meta' }, `[${f.kind}]  ${f.country ?? '??'}  ${fmtTime(f.at)}${f.contact ? `  contact: ${f.contact}` : ''}`),
      el('p', { class: 'text' }, f.message),
      shot,
    );
    const actions = el(
      'div',
      { class: 'actions' },
      select(['new', 'read', 'done'], f.status, async (v) => {
        status.textContent = 'Saving...';
        const { error: e } = await sb!.from('feedback').update({ status: v }).eq('id', f.id);
        status.textContent = e ? e.message : 'Saved';
        if (!e) item.className = `item status-${v}`;
      }),
      f.screenshot_path
        ? button('Screenshot', async (b) => {
            b.disabled = true;
            const { data: s, error: e } = await sb!.storage.from(BUCKET).createSignedUrl(f.screenshot_path!, SIGNED_URL_SECS);
            if (e || !s) {
              status.textContent = e?.message ?? 'No URL';
              b.disabled = false;
              return;
            }
            clear(shot);
            shot.appendChild(link(s.signedUrl, el('img', { src: s.signedUrl, alt: 'screenshot', class: 'shot' })));
          })
        : null,
      status,
    );
    item.appendChild(actions);
    body.appendChild(item);
  }
}

interface CharRequest {
  id: number;
  at: string;
  anime: string;
  character: string;
  base_image: string;
  forms: { name: string; image: string }[];
  abilities: { name: string; description: string }[];
  notes: string | null;
  country: string | null;
  status: string;
}

function link(href: string, child: Node): HTMLAnchorElement {
  const a = el('a', { target: '_blank', rel: 'noopener noreferrer' }, child);
  a.href = href;
  return a;
}

const dupeKey = (anime: string, character: string) => `${anime.trim().toLowerCase()}\u0000${character.trim().toLowerCase()}`;

async function loadRequests(body: HTMLElement): Promise<void> {
  const [{ data, error }, dupes] = await Promise.all([
    sb!.from('char_requests').select('*').order('at', { ascending: false }).limit(100),
    rpc<{ anime_key: string; character_key: string; requests: number }[]>('admin_char_request_dupes'),
  ]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as CharRequest[];
  const counts = new Map(dupes.map((d) => [dupeKey(d.anime_key, d.character_key), Number(d.requests)]));
  clear(body);
  if (rows.length === 0) {
    body.appendChild(el('p', { class: 'muted' }, 'No requests yet.'));
    return;
  }
  const wrap = el('div', { class: 'requests' });
  body.appendChild(wrap);
  for (const r of rows) {
    const forms = Array.isArray(r.forms) ? r.forms : [];
    const abilities = Array.isArray(r.abilities) ? r.abilities : [];
    const same = counts.get(dupeKey(r.anime, r.character)) ?? 1;
    const status = el('span', { class: 'muted' });
    const imgs = el('div', { class: 'imgs' });
    const labels = ['Base', ...forms.map((f) => f.name)];
    const paths = [r.base_image, ...forms.map((f) => f.image)];
    const card = el(
      'div',
      { class: `req status-${r.status}` },
      el('div', { class: 'req-head' }, el('b', {}, r.character), el('span', {}, ` (${r.anime})`), same > 1 ? el('span', { class: 'badge' }, `x${same} requests`) : null),
      el('div', { class: 'meta' }, `${r.country ?? '??'}  ${fmtTime(r.at)}`),
      imgs,
      el('h3', {}, 'Abilities'),
      el('ul', {}, ...abilities.map((a) => el('li', {}, el('b', {}, a.name), ': ', a.description))),
      r.notes ? el('p', { class: 'text' }, 'Notes: ', r.notes) : null,
      el(
        'div',
        { class: 'actions' },
        select(['new', 'planned', 'added', 'rejected'], r.status, async (v) => {
          status.textContent = 'Saving...';
          const { error: e } = await sb!.from('char_requests').update({ status: v }).eq('id', r.id);
          status.textContent = e ? e.message : 'Saved';
          if (!e) card.className = `req status-${v}`;
        }),
        status,
      ),
    );
    wrap.appendChild(card);
    void sb!.storage
      .from(BUCKET)
      .createSignedUrls(paths, SIGNED_URL_SECS)
      .then(({ data: signed, error: e }) => {
        if (e || !signed) {
          imgs.appendChild(errorBox(e?.message ?? 'Images failed'));
          return;
        }
        signed.forEach((s, i) => {
          const fig = el('figure', {});
          if (s.signedUrl) fig.appendChild(link(s.signedUrl, el('img', { src: s.signedUrl, alt: labels[i] ?? '', loading: 'lazy' })));
          else fig.appendChild(el('div', { class: 'noimg' }, 'missing'));
          fig.appendChild(el('figcaption', {}, labels[i] ?? ''));
          imgs.appendChild(fig);
        });
      });
  }
}
