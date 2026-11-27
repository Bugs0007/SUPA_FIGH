// Anonymous identity: a random device id (localStorage brawlkai.device), a session id per page load,
// and the "Share anonymous play stats" opt-out (localStorage brawlkai.stats = "on" | "off", default "on").

const DEVICE_KEY = 'brawlkai.device';
const STATS_KEY = 'brawlkai.stats';

export function uuid(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

let device: string | null = null;

/** Random id for this browser, created on first use (kept in memory if storage is blocked). */
export function deviceId(): string {
  if (device) return device;
  const s = storage();
  try {
    const old = s?.getItem(DEVICE_KEY);
    if (old && /^[0-9a-f-]{36}$/i.test(old)) return (device = old);
  } catch {
    /* storage blocked */
  }
  device = uuid();
  try {
    s?.setItem(DEVICE_KEY, device);
  } catch {
    /* storage blocked: this page load keeps the id */
  }
  return device;
}

/** Random id for this page load. */
export const sessionId: string = uuid();

let statsMemory: boolean | null = null;

/** "Share anonymous play stats" (default on). */
export function statsEnabled(): boolean {
  if (statsMemory !== null) return statsMemory;
  try {
    return storage()?.getItem(STATS_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setStatsEnabled(on: boolean): void {
  statsMemory = on;
  try {
    storage()?.setItem(STATS_KEY, on ? 'on' : 'off');
  } catch {
    /* storage blocked: kept for this page load */
  }
}

/** Tests: forget the cached ids and opt-out. */
export function resetIdsForTests(): void {
  device = null;
  statsMemory = null;
}
