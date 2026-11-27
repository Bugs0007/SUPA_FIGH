// Anonymous play stats: track(kind, props) queues an event row; rows go to the `events` table in batches
// (every 15 s, at 20 queued, and when the tab is hidden, with keepalive). Off when the env vars are missing
// or the player turned "Share anonymous play stats" off. Never throws into the game.

import { online } from './config';
import { deviceId, sessionId, statsEnabled } from './ids';
import { insert } from './rest';

export type EventKind = 'session_start' | 'heartbeat' | 'match_start' | 'match_end' | 'screen';

interface EventRow {
  device_id: string;
  session_id: string;
  kind: EventKind;
  country: string | null;
  device: 'mobile' | 'desktop';
  props: Record<string, unknown>;
}

export const FLUSH_MS = 15_000;
export const FLUSH_AT = 20;
export const HEARTBEAT_MS = 120_000;
const GEO_KEY = 'brawlkai.geo';

let queue: EventRow[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let country: string | null = null;
let lastScreen = '';
let started = false;

function deviceKind(): 'mobile' | 'desktop' {
  try {
    if (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return 'mobile';
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) return 'mobile';
  } catch {
    /* ignore */
  }
  return 'desktop';
}

/** Country code from /api/geo (null until known, in dev, or on failure). */
export function currentCountry(): string | null {
  return country;
}

/** Queue one event (no-op when online features or stats sharing are off). */
export function track(kind: EventKind, props: Record<string, unknown> = {}): void {
  try {
    if (!online.enabled || !statsEnabled()) return;
    queue.push({ device_id: deviceId(), session_id: sessionId, kind, country: null, device: deviceKind(), props });
    if (queue.length >= FLUSH_AT) flush();
    else if (!timer) timer = setTimeout(() => flush(), FLUSH_MS);
  } catch {
    /* never break the game */
  }
}

/** screen {name}, skipped when the same screen was the last one sent (scene restarts). */
export function trackScreen(name: string): void {
  if (name === lastScreen) return;
  lastScreen = name;
  track('screen', { name });
}

/** Send everything queued now (fire and forget). */
export function flush(keepalive = false): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!queue.length) return;
  const rows = queue;
  queue = [];
  try {
    if (!online.enabled || !statsEnabled()) return;
    for (const r of rows) r.country ??= country;
    insert('events', rows, { keepalive }).catch(() => undefined);
  } catch {
    /* never break the game */
  }
}

/** Number of queued events (tests). */
export function pending(): number {
  return queue.length;
}

/** Stats sharing turned off: drop what is queued. */
export function dropQueued(): void {
  queue = [];
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

function loadCountry(): void {
  try {
    const cached = sessionStorage.getItem(GEO_KEY);
    if (cached !== null) {
      country = cached || null;
      return;
    }
  } catch {
    /* storage blocked */
  }
  fetch('/api/geo')
    .then((r) => (r.ok ? r.json() : null))
    .then((g: { country?: unknown } | null) => {
      const c = typeof g?.country === 'string' && /^[A-Za-z]{2}$/.test(g.country) ? g.country.toUpperCase() : null;
      country = c;
      try {
        sessionStorage.setItem(GEO_KEY, c ?? '');
      } catch {
        /* storage blocked */
      }
    })
    .catch(() => undefined);
}

/** Page load (main.ts): session_start, heartbeat every 120 s while visible, flush when the tab is hidden. */
export function startTelemetry(): void {
  try {
    if (started || !online.enabled || typeof window === 'undefined') return;
    started = true;
    loadCountry();
    let ref = '';
    try {
      ref = document.referrer ? new URL(document.referrer).host : '';
    } catch {
      ref = '';
    }
    track('session_start', { ref, lang: navigator.language || '', w: window.innerWidth, h: window.innerHeight });
    setInterval(() => {
      if (document.visibilityState === 'visible') track('heartbeat');
    }, HEARTBEAT_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush(true);
    });
    window.addEventListener('pagehide', () => flush(true));
  } catch {
    /* never break the game */
  }
}

/** Tests: forget all state. */
export function resetTelemetryForTests(): void {
  dropQueued();
  country = null;
  lastScreen = '';
  started = false;
}
