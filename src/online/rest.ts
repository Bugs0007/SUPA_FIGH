// Plain fetch calls to Supabase REST (PostgREST) and Storage with the public anon key. No SDK.
// Every call rejects with a RestError on failure; callers decide what to show (events ignore errors).

import { online } from './config';

export class RestError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
    this.name = 'RestError';
  }
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  return { apikey: online.key, Authorization: `Bearer ${online.key}`, ...extra };
}

async function send(url: string, init: RequestInit): Promise<Response> {
  if (!online.enabled) throw new RestError('Online features are off');
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new RestError('No connection. Please try again.');
  }
  if (!res.ok) {
    let msg = `Server error ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string; error?: string };
      if (body?.message) msg = body.message;
      else if (body?.error) msg = body.error;
    } catch {
      /* not JSON */
    }
    throw new RestError(msg, res.status);
  }
  return res;
}

/** POST rows into a table (Prefer: return=minimal). keepalive = the page may be closing. */
export async function insert(table: string, rows: object | object[], opts: { keepalive?: boolean } = {}): Promise<void> {
  await send(`${online.url}/rest/v1/${table}`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
    body: JSON.stringify(rows),
    keepalive: !!opts.keepalive,
  });
}

/** Insert or update on the given conflict columns (merge-duplicates). */
export async function upsert(table: string, rows: object | object[], onConflict: string): Promise<void> {
  await send(`${online.url}/rest/v1/${table}?on_conflict=${onConflict}`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify(rows),
  });
}

/** GET {URL}/rest/v1/<query>, e.g. "hero_vote_totals?select=*". */
export async function select<T>(query: string): Promise<T[]> {
  const res = await send(`${online.url}/rest/v1/${query}`, { method: 'GET', headers: headers() });
  const data = (await res.json()) as unknown;
  return Array.isArray(data) ? (data as T[]) : [];
}

/** Upload a file into a Storage bucket (no overwrite). Returns the path inside the bucket. */
export async function upload(bucket: string, path: string, blob: Blob): Promise<string> {
  await send(`${online.url}/storage/v1/object/${bucket}/${path}`, {
    method: 'POST',
    headers: headers({ 'Content-Type': blob.type || 'image/webp', 'x-upsert': 'false' }),
    body: blob,
  });
  return path;
}
