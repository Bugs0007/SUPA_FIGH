// Online features (src/online, src/feedback/validate.ts): event batching and flush rules with a mocked fetch,
// the disabled mode without env vars, REST call shapes, and the form checks.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureOnline } from '../../src/online/config';
import { resetIdsForTests, setStatsEnabled } from '../../src/online/ids';
import { insert, select, upload, upsert } from '../../src/online/rest';
import { flush, FLUSH_AT, FLUSH_MS, pending, resetTelemetryForTests, track, trackScreen } from '../../src/online/telemetry';
import { fitSize, imageExt } from '../../src/online/images';
import { validateCharRequest, validateFeedback, validateReview, type CharRequestDraft } from '../../src/feedback/validate';

const URL_ = 'https://demo.supabase.co';
const KEY = 'anon-key';

function okFetch() {
  return vi.fn(async (_url: string, _init?: RequestInit) => new Response('[]', { status: 200 }));
}

beforeEach(() => {
  vi.useFakeTimers();
  resetTelemetryForTests();
  resetIdsForTests();
  setStatsEnabled(true);
  configureOnline({ url: URL_, key: KEY });
});

afterEach(() => {
  resetTelemetryForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('telemetry batching', () => {
  it('does nothing when the env vars are missing', () => {
    const f = okFetch();
    vi.stubGlobal('fetch', f);
    configureOnline({ url: '', key: '' });
    track('match_start', { bots: 1 });
    trackScreen('title');
    expect(pending()).toBe(0);
    flush();
    vi.advanceTimersByTime(FLUSH_MS * 2);
    expect(f).not.toHaveBeenCalled();
  });

  it('flushes queued events as one array after 15 s', async () => {
    const f = okFetch();
    vi.stubGlobal('fetch', f);
    track('session_start', { ref: '', lang: 'en', w: 1, h: 1 });
    track('heartbeat');
    track('screen', { name: 'title' });
    expect(pending()).toBe(3);
    vi.advanceTimersByTime(FLUSH_MS - 1);
    expect(f).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(f).toHaveBeenCalledTimes(1);
    expect(pending()).toBe(0);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`${URL_}/rest/v1/events`);
    expect(init!.method).toBe('POST');
    const h = init!.headers as Record<string, string>;
    expect(h.apikey).toBe(KEY);
    expect(h.Authorization).toBe(`Bearer ${KEY}`);
    expect(h.Prefer).toBe('return=minimal');
    const rows = JSON.parse(init!.body as string);
    expect(rows).toHaveLength(3);
    expect(rows.map((r: { kind: string }) => r.kind)).toEqual(['session_start', 'heartbeat', 'screen']);
    expect(rows[0].device_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(rows[0].session_id).toBe(rows[1].session_id);
    expect(rows[0].device).toBe('desktop');
    expect(rows[0].country).toBeNull();
  });

  it('flushes at once when 20 events are queued', () => {
    const f = okFetch();
    vi.stubGlobal('fetch', f);
    for (let i = 0; i < FLUSH_AT - 1; i++) track('heartbeat');
    expect(f).not.toHaveBeenCalled();
    track('heartbeat');
    expect(f).toHaveBeenCalledTimes(1);
    expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toHaveLength(FLUSH_AT);
    expect(pending()).toBe(0);
  });

  it('uses keepalive for the page-hidden flush', () => {
    const f = okFetch();
    vi.stubGlobal('fetch', f);
    track('heartbeat');
    flush(true);
    expect(f.mock.calls[0][1]!.keepalive).toBe(true);
  });

  it('sends nothing when the player turned stats off', () => {
    const f = okFetch();
    vi.stubGlobal('fetch', f);
    setStatsEnabled(false);
    track('match_end', { secs: 10 });
    expect(pending()).toBe(0);
    vi.advanceTimersByTime(FLUSH_MS);
    expect(f).not.toHaveBeenCalled();
  });

  it('skips a repeated screen event', () => {
    vi.stubGlobal('fetch', okFetch());
    trackScreen('fighters');
    trackScreen('fighters');
    trackScreen('title');
    expect(pending()).toBe(2);
  });

  it('never throws when the network fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    track('heartbeat');
    expect(() => flush()).not.toThrow();
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 0));
  });
});

describe('rest calls', () => {
  it('upserts votes with merge-duplicates', async () => {
    const f = okFetch();
    vi.stubGlobal('fetch', f);
    await upsert('hero_votes', { device_id: 'd', hero_id: 'naruto', vote: 1 }, 'device_id,hero_id');
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`${URL_}/rest/v1/hero_votes?on_conflict=device_id,hero_id`);
    expect((init!.headers as Record<string, string>).Prefer).toBe('resolution=merge-duplicates,return=minimal');
  });

  it('reads rows with GET and uploads with x-upsert false', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify([{ hero_id: 'goku', likes: 2, dislikes: 1 }]), { status: 200 }));
    vi.stubGlobal('fetch', f);
    const rows = await select<{ likes: number }>('hero_vote_totals?select=*');
    expect(rows[0].likes).toBe(2);
    await upload('requests', 'dev/x.webp', new Blob(['a'], { type: 'image/webp' }));
    const [url, init] = f.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe(`${URL_}/storage/v1/object/requests/dev/x.webp`);
    expect((init.headers as Record<string, string>)['x-upsert']).toBe('false');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('image/webp');
  });

  it('rejects with the server message on errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ message: 'rate limit' }), { status: 400 })));
    await expect(insert('feedback', {})).rejects.toThrow('rate limit');
  });

  it('rejects when online features are off', async () => {
    configureOnline({ url: '' });
    await expect(insert('feedback', {})).rejects.toThrow();
  });
});

describe('images', () => {
  it('fits the longest side into 1024 px and never scales up', () => {
    expect(fitSize(4000, 2000)).toEqual({ w: 1024, h: 512 });
    expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 });
    expect(imageExt('image/webp')).toBe('webp');
    expect(imageExt('image/jpeg')).toBe('jpg');
  });
});

describe('form checks', () => {
  const good = (): CharRequestDraft => ({
    anime: 'Jujutsu Kaisen',
    character: 'Gojo',
    baseImage: true,
    forms: [1, 2, 3, 4].map((i) => ({ name: 'Form ' + i, image: true })),
    abilities: [{ name: 'Hollow Purple', description: 'A huge beam.' }],
    notes: '',
    consent: true,
  });

  it('accepts a complete character request', () => {
    expect(validateCharRequest(good())).toBeNull();
  });

  it('rejects missing parts of a character request', () => {
    expect(validateCharRequest({ ...good(), anime: '  ' })).toMatch(/anime/);
    expect(validateCharRequest({ ...good(), character: '' })).toMatch(/character/);
    expect(validateCharRequest({ ...good(), baseImage: false })).toMatch(/base form/);
    expect(validateCharRequest({ ...good(), forms: good().forms.slice(0, 3) })).toMatch(/exactly 4/);
    const noPic = good();
    noPic.forms[2].image = false;
    expect(validateCharRequest(noPic)).toMatch(/power form 3/);
    const noName = good();
    noName.forms[0].name = '';
    expect(validateCharRequest(noName)).toMatch(/power form 1/);
    expect(validateCharRequest({ ...good(), abilities: [] })).toMatch(/at least 1/);
    const nine = Array.from({ length: 9 }, () => ({ name: 'a', description: 'b' }));
    expect(validateCharRequest({ ...good(), abilities: nine })).toMatch(/at most 8/);
    expect(validateCharRequest({ ...good(), abilities: [{ name: 'a', description: '' }] })).toMatch(/description/);
    expect(validateCharRequest({ ...good(), abilities: [{ name: 'a', description: 'x'.repeat(301) }] })).toMatch(/too long/);
    expect(validateCharRequest({ ...good(), anime: 'x'.repeat(81) })).toMatch(/too long/);
    expect(validateCharRequest({ ...good(), notes: 'x'.repeat(1001) })).toMatch(/notes/);
    expect(validateCharRequest({ ...good(), consent: false })).toMatch(/reference pictures/);
  });

  it('checks feedback and reviews', () => {
    expect(validateFeedback({ kind: 'bug', message: 'It crashed', contact: '' })).toBeNull();
    expect(validateFeedback({ kind: 'spam', message: 'x', contact: '' })).toMatch(/type/);
    expect(validateFeedback({ kind: 'idea', message: ' ', contact: '' })).toMatch(/message/);
    expect(validateFeedback({ kind: 'idea', message: 'x'.repeat(2001), contact: '' })).toMatch(/too long/);
    expect(validateFeedback({ kind: 'idea', message: 'x', contact: 'c'.repeat(121) })).toMatch(/contact/);
    expect(validateReview({ stars: 5, body: 'Great', name: '' })).toBeNull();
    expect(validateReview({ stars: 0, body: 'Great', name: '' })).toMatch(/stars/);
    expect(validateReview({ stars: 3, body: 'x'.repeat(281), name: '' })).toMatch(/too long/);
    expect(validateReview({ stars: 3, body: 'ok', name: 'n'.repeat(25) })).toMatch(/name/);
  });
});
