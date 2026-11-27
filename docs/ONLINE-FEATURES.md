# Online features spec (v1): stats, admin dashboard, feedback, character requests, hero likes and reviews

Status: building (27 Nov 2026). Owner: Bhagath. Not committed. Decisions: character request = exactly 1 base + 4 forms; reviews need admin approval; no online servers yet (decide after 2 weeks of stats).

## Backend: Supabase (free tier), no own server
- The game talks to Supabase REST (PostgREST + Storage) with plain `fetch` and the public anon key. No `@supabase/supabase-js` in the game bundle.
- The admin page (separate Vite entry `admin.html`) may use `@supabase/supabase-js` for login (email magic link) and queries.
- Security is in Postgres Row Level Security (RLS). The anon key can only INSERT (and upsert its own vote). Only the admin email can read everything.
- Admin email: `samallabhagath@gmail.com`. SQL helper `public.is_admin()` = `coalesce(auth.jwt()->>'email','') = 'samallabhagath@gmail.com'`.
- Env vars (Vite): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (in `.env.local` for dev, Vercel env for prod). If either is missing, every online feature turns off quietly (no errors, the Feedback screen says "Feedback is not available right now").
- Country: Vercel function `api/geo.ts` (edge runtime) returns `{"country": "<x-vercel-ip-country or null>"}`. The client calls it once per session and caches it in sessionStorage. In dev it returns null. We never store IP addresses.

## Identity
- `device_id`: random UUID in localStorage key `brawlkai.device` (created on first use). `session_id`: random UUID per page load.
- No accounts, no names (except an optional display name on a review, max 24 chars).
- Settings toggle "Share anonymous play stats" (localStorage `brawlkai.stats` = "on"|"off", default "on"). Off = no events are sent. Feedback, votes and reviews still work (the user sends them on purpose).

## Tables (all in schema public, file `supabase/schema.sql`)
1. `events` (id bigserial pk, at timestamptz default now(), device_id text not null, session_id text not null, kind text not null check in ('session_start','heartbeat','match_start','match_end','screen'), country text null (2 letters), device text check in ('mobile','desktop'), props jsonb default '{}')
   - props by kind: session_start {ref: document.referrer host or '', lang, w, h}; heartbeat {} (every 120 s while the tab is visible); match_start {heroes: string[] (hero id or 'none' per human player), bots: number, map, mode, net: boolean}; match_end {winner_hero: string|null, secs: number, humans_won: boolean|null}; screen {name} (title, lobby, fighters, feedback, settings).
   - anon: insert only. admin: select.
2. `feedback` (id bigserial, at, device_id, kind text check in ('bug','idea','balance','other'), message text 1..2000 chars, contact text null max 120, screenshot_path text null, country text null, status text default 'new' check in ('new','read','done'))
   - anon: insert. admin: select, update.
3. `char_requests` (id bigserial, at, device_id, anime text 1..80, character text 1..80, base_image text not null (storage path), forms jsonb not null = array of exactly 4 objects {name: text 1..60, image: storage path}, abilities jsonb not null = array of 1..8 objects {name 1..60, description 1..300}, notes text null max 1000, country text null, status text default 'new' check in ('new','planned','added','rejected'))
   - anon: insert. admin: select, update.
4. `hero_votes` (device_id text, hero_id text, vote smallint check in (-1,1), at timestamptz default now(), primary key (device_id, hero_id))
   - anon: insert + update (upsert with `Prefer: resolution=merge-duplicates`). No anon select.
   - view `hero_vote_totals` (hero_id, likes, dislikes): public select (grant select to anon; view owned by postgres so it bypasses RLS).
5. `hero_reviews` (id bigserial, at, device_id, hero_id text, stars smallint 1..5, body text 1..280, name text null max 24, approved boolean default false)
   - anon: insert; anon select only where approved. admin: select, update (approve), delete.
- Rate limits: BEFORE INSERT triggers (security definer) raise an error when a device_id passes: events 600 per hour; feedback 10 per day; char_requests 5 per day; hero_reviews 5 per day.
- Storage: private bucket `requests` (file_size_limit 5 MB, allowed mime image/webp, image/png, image/jpeg). anon may insert objects in it; only admin may select. Paths: `<device_id>/<uuid>.webp`. Feedback screenshots go in the same bucket under `<device_id>/fb-<uuid>.webp`.

## REST calls the game makes (no SDK)
- Insert: `POST {URL}/rest/v1/<table>` headers `apikey`, `Authorization: Bearer <anon>`, `Content-Type: application/json`, `Prefer: return=minimal`. Events batched: array body, flush every 15 s, on 20 queued, and on `visibilitychange` hidden (fetch with `keepalive: true`).
- Vote upsert: `POST {URL}/rest/v1/hero_votes?on_conflict=device_id,hero_id` with `Prefer: resolution=merge-duplicates,return=minimal`.
- Read totals: `GET {URL}/rest/v1/hero_vote_totals?select=*`. Read approved reviews: `GET {URL}/rest/v1/hero_reviews?hero_id=eq.<id>&approved=eq.true&order=at.desc&limit=20&select=stars,body,name,at`.
- Upload: `POST {URL}/storage/v1/object/requests/<path>` with `apikey`, `Authorization`, `Content-Type: image/webp`, `x-upsert: false`.
- All network code is fire-and-forget for events (never throws into the game loop).

## Code layout (game side)
- `src/online/config.ts` (env, enabled flag), `src/online/ids.ts` (device/session ids, stats opt-out), `src/online/rest.ts` (insert, upsert, select, upload), `src/online/telemetry.ts` (track(kind, props), batching, heartbeat, geo), `src/online/images.ts` (File -> resized WebP Blob, max side 1024 px, quality 0.85, reject > 5 MB after resize).
- `src/feedback/feedbackOverlay.ts`: DOM overlay (HTML form over the canvas; Phaser keyboard capture must be paused while it is open). Two tabs: "Feedback" and "Request a character". Works on phones. Close with Esc or X.
- Hero rating: DOM overlay `src/feedback/heroRatingOverlay.ts` opened from FightersScene for the selected hero: like/dislike buttons with counts, approved reviews list, form (stars, text, optional name). Note under the form: "Reviews show after a check."
- Hooks: main.ts (session_start + heartbeat), TitleScene (menu item "Feedback"), FightersScene (open rating overlay; key R / button), MatchScene (match_start, match_end), SettingsScene (stats toggle + one-line privacy note).
- Rule: nothing in `src/sim/**` imports `src/online` or `src/feedback`.

## Admin dashboard (`admin.html`, `src/admin/*`)
- Separate Vite entry, not linked from the game. Login with email magic link (Supabase Auth). If the user is not the admin, show "No access" and nothing else.
- Sections: KPIs (unique devices today / 7 d / 28 d, sessions, matches, live now = devices with an event in the last 5 min); daily chart of devices and matches (last 28 days, inline SVG); countries table; mobile vs desktop; referrers; most picked heroes (from match_start.heroes, humans only); hero likes/dislikes table; reviews queue (approve / delete); feedback list (mark read/done); character requests as cards with the 5 images (signed URLs, 1 h), abilities, status dropdown, and a "same character" count (case-insensitive anime+character).
- Aggregation is done in SQL views or RPC functions that check `is_admin()`, not by downloading all rows.

## Setup steps for Bhagath (one time)
1. Create a free Supabase project (region: Mumbai ap-south-1).
2. SQL editor: run `supabase/schema.sql`.
3. Auth > URL config: add `https://brawlkai.vercel.app/admin.html` and `http://localhost:5173/admin.html` as redirect URLs.
4. Copy the project URL and anon key into `.env.local` and into Vercel > Settings > Environment Variables.
