-- BRAWLKAI online features (spec: docs/ONLINE-FEATURES.md).
-- Paste this whole file in the Supabase SQL editor and run it. It is safe to run again.

-- ---------------------------------------------------------------------------
-- Admin helper
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(auth.jwt()->>'email', '') = 'samallabhagath@gmail.com';
$$;

-- ---------------------------------------------------------------------------
-- Validation helpers for jsonb columns (used by check constraints)
-- ---------------------------------------------------------------------------
create or replace function public.valid_forms(f jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(f) = 'array'
     and jsonb_array_length(f) = 4
     and not exists (
       select 1 from jsonb_array_elements(f) e
       where jsonb_typeof(e) <> 'object'
          or jsonb_typeof(e->'name') <> 'string'
          or jsonb_typeof(e->'image') <> 'string'
          or char_length(e->>'name') not between 1 and 60
          or char_length(e->>'image') not between 1 and 200
     );
$$;

create or replace function public.valid_abilities(a jsonb)
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(a) = 'array'
     and jsonb_array_length(a) between 1 and 8
     and not exists (
       select 1 from jsonb_array_elements(a) e
       where jsonb_typeof(e) <> 'object'
          or jsonb_typeof(e->'name') <> 'string'
          or jsonb_typeof(e->'description') <> 'string'
          or char_length(e->>'name') not between 1 and 60
          or char_length(e->>'description') not between 1 and 300
     );
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table if not exists public.events (
  id bigserial primary key,
  at timestamptz not null default now(),
  device_id text not null check (char_length(device_id) between 1 and 64),
  session_id text not null check (char_length(session_id) between 1 and 64),
  kind text not null check (kind in ('session_start', 'heartbeat', 'match_start', 'match_end', 'screen')),
  country text null check (country is null or char_length(country) = 2),
  device text check (device in ('mobile', 'desktop')),
  props jsonb not null default '{}'::jsonb check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 4000)
);
create index if not exists events_at_idx on public.events (at);
create index if not exists events_kind_at_idx on public.events (kind, at);
create index if not exists events_device_id_idx on public.events (device_id, at);

create table if not exists public.feedback (
  id bigserial primary key,
  at timestamptz not null default now(),
  device_id text not null check (char_length(device_id) between 1 and 64),
  kind text not null check (kind in ('bug', 'idea', 'balance', 'other')),
  message text not null check (char_length(message) between 1 and 2000),
  contact text null check (contact is null or char_length(contact) <= 120),
  screenshot_path text null check (screenshot_path is null or char_length(screenshot_path) <= 200),
  country text null check (country is null or char_length(country) = 2),
  status text not null default 'new' check (status in ('new', 'read', 'done'))
);
create index if not exists feedback_device_at_idx on public.feedback (device_id, at);
create index if not exists feedback_at_idx on public.feedback (at);

create table if not exists public.char_requests (
  id bigserial primary key,
  at timestamptz not null default now(),
  device_id text not null check (char_length(device_id) between 1 and 64),
  anime text not null check (char_length(anime) between 1 and 80),
  "character" text not null check (char_length("character") between 1 and 80),
  base_image text not null check (char_length(base_image) between 1 and 200),
  forms jsonb not null check (public.valid_forms(forms)),
  abilities jsonb not null check (public.valid_abilities(abilities)),
  notes text null check (notes is null or char_length(notes) <= 1000),
  country text null check (country is null or char_length(country) = 2),
  status text not null default 'new' check (status in ('new', 'planned', 'added', 'rejected'))
);
create index if not exists char_requests_device_at_idx on public.char_requests (device_id, at);
create index if not exists char_requests_at_idx on public.char_requests (at);

create table if not exists public.hero_votes (
  device_id text not null check (char_length(device_id) between 1 and 64),
  hero_id text not null check (char_length(hero_id) between 1 and 40),
  vote smallint not null check (vote in (-1, 1)),
  at timestamptz not null default now(),
  primary key (device_id, hero_id)
);

create table if not exists public.hero_reviews (
  id bigserial primary key,
  at timestamptz not null default now(),
  device_id text not null check (char_length(device_id) between 1 and 64),
  hero_id text not null check (char_length(hero_id) between 1 and 40),
  stars smallint not null check (stars between 1 and 5),
  body text not null check (char_length(body) between 1 and 280),
  name text null check (name is null or char_length(name) <= 24),
  approved boolean not null default false
);
create index if not exists hero_reviews_device_at_idx on public.hero_reviews (device_id, at);
create index if not exists hero_reviews_hero_idx on public.hero_reviews (hero_id, approved, at);

-- ---------------------------------------------------------------------------
-- Privileges. Supabase grants everything to anon/authenticated by default;
-- RLS below does the real filtering. Column grants hide device_id from anon reads.
-- ---------------------------------------------------------------------------
revoke select on public.hero_reviews from anon;
grant select (id, at, hero_id, stars, body, name, approved) on public.hero_reviews to anon;
-- the vote upsert (ON CONFLICT DO UPDATE) needs to read the conflict key columns, not the vote
revoke select on public.hero_votes from anon;
grant select (device_id, hero_id) on public.hero_votes to anon;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.events enable row level security;
alter table public.feedback enable row level security;
alter table public.char_requests enable row level security;
alter table public.hero_votes enable row level security;
alter table public.hero_reviews enable row level security;

-- events: anyone inserts, admin reads
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to anon, authenticated with check (true);
drop policy if exists events_admin_select on public.events;
create policy events_admin_select on public.events for select to authenticated using (public.is_admin());

-- feedback: anyone inserts (new only), admin reads + updates
drop policy if exists feedback_insert on public.feedback;
create policy feedback_insert on public.feedback for insert to anon, authenticated with check (status = 'new');
drop policy if exists feedback_admin_select on public.feedback;
create policy feedback_admin_select on public.feedback for select to authenticated using (public.is_admin());
drop policy if exists feedback_admin_update on public.feedback;
create policy feedback_admin_update on public.feedback for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- char_requests: anyone inserts (new only), admin reads + updates
drop policy if exists char_requests_insert on public.char_requests;
create policy char_requests_insert on public.char_requests for insert to anon, authenticated with check (status = 'new');
drop policy if exists char_requests_admin_select on public.char_requests;
create policy char_requests_admin_select on public.char_requests for select to authenticated using (public.is_admin());
drop policy if exists char_requests_admin_update on public.char_requests;
create policy char_requests_admin_update on public.char_requests for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- hero_votes: anyone inserts + updates (upsert). The select policy exists only because
-- INSERT ... ON CONFLICT DO UPDATE checks it; anon can see only device_id + hero_id (column grant above).
drop policy if exists hero_votes_insert on public.hero_votes;
create policy hero_votes_insert on public.hero_votes for insert to anon, authenticated with check (true);
drop policy if exists hero_votes_update on public.hero_votes;
create policy hero_votes_update on public.hero_votes for update to anon, authenticated using (true) with check (true);
drop policy if exists hero_votes_upsert_select on public.hero_votes;
create policy hero_votes_upsert_select on public.hero_votes for select to anon, authenticated using (true);

-- hero_reviews: anyone inserts (unapproved), anyone reads approved, admin reads all + approves + deletes
drop policy if exists hero_reviews_insert on public.hero_reviews;
create policy hero_reviews_insert on public.hero_reviews for insert to anon, authenticated with check (approved = false);
drop policy if exists hero_reviews_public_select on public.hero_reviews;
create policy hero_reviews_public_select on public.hero_reviews for select to anon, authenticated using (approved or public.is_admin());
drop policy if exists hero_reviews_admin_update on public.hero_reviews;
create policy hero_reviews_admin_update on public.hero_reviews for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists hero_reviews_admin_delete on public.hero_reviews;
create policy hero_reviews_admin_delete on public.hero_reviews for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Rate limits (per device_id). BEFORE INSERT triggers, security definer so they can count rows.
-- ---------------------------------------------------------------------------
create or replace function public.rate_limit_events()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.events
      where device_id = new.device_id and at > now() - interval '1 hour') >= 600 then
    raise exception 'rate limit: events' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.rate_limit_feedback()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.feedback
      where device_id = new.device_id and at > now() - interval '1 day') >= 10 then
    raise exception 'rate limit: feedback' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.rate_limit_char_requests()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.char_requests
      where device_id = new.device_id and at > now() - interval '1 day') >= 5 then
    raise exception 'rate limit: char_requests' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.rate_limit_hero_reviews()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.hero_reviews
      where device_id = new.device_id and at > now() - interval '1 day') >= 5 then
    raise exception 'rate limit: hero_reviews' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists events_rate_limit on public.events;
create trigger events_rate_limit before insert on public.events
  for each row execute function public.rate_limit_events();
drop trigger if exists feedback_rate_limit on public.feedback;
create trigger feedback_rate_limit before insert on public.feedback
  for each row execute function public.rate_limit_feedback();
drop trigger if exists char_requests_rate_limit on public.char_requests;
create trigger char_requests_rate_limit before insert on public.char_requests
  for each row execute function public.rate_limit_char_requests();
drop trigger if exists hero_reviews_rate_limit on public.hero_reviews;
create trigger hero_reviews_rate_limit before insert on public.hero_reviews
  for each row execute function public.rate_limit_hero_reviews();

-- trigger functions are not meant to be called through the API
revoke execute on function public.rate_limit_events() from public, anon, authenticated;
revoke execute on function public.rate_limit_feedback() from public, anon, authenticated;
revoke execute on function public.rate_limit_char_requests() from public, anon, authenticated;
revoke execute on function public.rate_limit_hero_reviews() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Public vote totals (view owned by postgres, so it reads past RLS)
-- ---------------------------------------------------------------------------
create or replace view public.hero_vote_totals as
  select hero_id,
         count(*) filter (where vote = 1)::bigint as likes,
         count(*) filter (where vote = -1)::bigint as dislikes
  from public.hero_votes
  group by hero_id;
grant select on public.hero_vote_totals to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket "requests" (character request images + feedback screenshots)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('requests', 'requests', false, 5242880, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

drop policy if exists requests_insert on storage.objects;
create policy requests_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'requests');
drop policy if exists requests_admin_select on storage.objects;
create policy requests_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'requests' and public.is_admin());

-- ---------------------------------------------------------------------------
-- Admin aggregate RPCs. Days and "today" use India time (Asia/Kolkata).
-- Each one checks is_admin() first. Execute: authenticated only.
-- ---------------------------------------------------------------------------
create or replace function public.admin_kpis()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  today_start timestamptz := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'not admin';
  end if;
  select jsonb_build_object(
    'devices_today', (select count(distinct e.device_id) from public.events e where e.at >= today_start),
    'devices_7d', (select count(distinct e.device_id) from public.events e where e.at >= now() - interval '7 days'),
    'devices_28d', (select count(distinct e.device_id) from public.events e where e.at >= now() - interval '28 days'),
    'sessions_today', (select count(*) from public.events e where e.kind = 'session_start' and e.at >= today_start),
    'sessions_28d', (select count(*) from public.events e where e.kind = 'session_start' and e.at >= now() - interval '28 days'),
    'matches_today', (select count(*) from public.events e where e.kind = 'match_start' and e.at >= today_start),
    'matches_28d', (select count(*) from public.events e where e.kind = 'match_start' and e.at >= now() - interval '28 days'),
    'live_now', (select count(distinct e.device_id) from public.events e where e.at >= now() - interval '5 minutes')
  ) into result;
  return result;
end;
$$;

create or replace function public.admin_daily(days int default 28)
returns table (day date, devices bigint, sessions bigint, matches bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'not admin';
  end if;
  return query
  with d as (
    select generate_series(
      (now() at time zone 'Asia/Kolkata')::date - (greatest(days, 1) - 1),
      (now() at time zone 'Asia/Kolkata')::date,
      interval '1 day'
    )::date as day
  ),
  e as (
    select (ev.at at time zone 'Asia/Kolkata')::date as day, ev.device_id, ev.kind
    from public.events ev
    where ev.at >= now() - make_interval(days => greatest(days, 1) + 1)
  )
  select d.day,
         count(distinct e.device_id)::bigint,
         count(*) filter (where e.kind = 'session_start')::bigint,
         count(*) filter (where e.kind = 'match_start')::bigint
  from d left join e on e.day = d.day
  group by d.day
  order by d.day;
end;
$$;

create or replace function public.admin_countries(days int default 28)
returns table (country text, devices bigint, sessions bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'not admin';
  end if;
  return query
  select coalesce(e.country, '??'),
         count(distinct e.device_id)::bigint,
         count(*) filter (where e.kind = 'session_start')::bigint
  from public.events e
  where e.at >= now() - make_interval(days => greatest(days, 1))
  group by 1
  order by 2 desc, 1;
end;
$$;

create or replace function public.admin_devices(days int default 28)
returns table (device text, devices bigint, sessions bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'not admin';
  end if;
  return query
  select coalesce(e.device, 'unknown'),
         count(distinct e.device_id)::bigint,
         count(*) filter (where e.kind = 'session_start')::bigint
  from public.events e
  where e.at >= now() - make_interval(days => greatest(days, 1))
  group by 1
  order by 2 desc, 1;
end;
$$;

create or replace function public.admin_referrers(days int default 28)
returns table (referrer text, sessions bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'not admin';
  end if;
  return query
  select coalesce(nullif(e.props->>'ref', ''), '(direct)'),
         count(*)::bigint
  from public.events e
  where e.kind = 'session_start'
    and e.at >= now() - make_interval(days => greatest(days, 1))
  group by 1
  order by 2 desc, 1
  limit 50;
end;
$$;

create or replace function public.admin_top_heroes(days int default 28)
returns table (hero_id text, picks bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'not admin';
  end if;
  return query
  select h.hero, count(*)::bigint
  from public.events e
  cross join lateral jsonb_array_elements_text(
    case when jsonb_typeof(e.props->'heroes') = 'array' then e.props->'heroes' else '[]'::jsonb end
  ) as h(hero)
  where e.kind = 'match_start'
    and e.at >= now() - make_interval(days => greatest(days, 1))
    and h.hero <> 'none'
  group by 1
  order by 2 desc, 1;
end;
$$;

create or replace function public.admin_live_now()
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not admin';
  end if;
  return (select count(distinct e.device_id) from public.events e where e.at >= now() - interval '5 minutes');
end;
$$;

-- how many requests ask for the same character (case-insensitive anime + character)
create or replace function public.admin_char_request_dupes()
returns table (anime_key text, character_key text, requests bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'not admin';
  end if;
  return query
  select lower(trim(r.anime)), lower(trim(r."character")), count(*)::bigint
  from public.char_requests r
  group by 1, 2
  order by 3 desc;
end;
$$;

revoke execute on function public.admin_kpis() from public, anon;
revoke execute on function public.admin_daily(int) from public, anon;
revoke execute on function public.admin_countries(int) from public, anon;
revoke execute on function public.admin_devices(int) from public, anon;
revoke execute on function public.admin_referrers(int) from public, anon;
revoke execute on function public.admin_top_heroes(int) from public, anon;
revoke execute on function public.admin_live_now() from public, anon;
revoke execute on function public.admin_char_request_dupes() from public, anon;
grant execute on function public.admin_kpis() to authenticated;
grant execute on function public.admin_daily(int) to authenticated;
grant execute on function public.admin_countries(int) to authenticated;
grant execute on function public.admin_devices(int) to authenticated;
grant execute on function public.admin_referrers(int) to authenticated;
grant execute on function public.admin_top_heroes(int) to authenticated;
grant execute on function public.admin_live_now() to authenticated;
grant execute on function public.admin_char_request_dupes() to authenticated;


-- Table privileges (new Supabase projects do not grant these by default). RLS policies above still decide which rows.
grant usage on schema public to anon, authenticated;
grant insert on public.events, public.feedback, public.char_requests, public.hero_reviews to anon, authenticated;
grant insert, update on public.hero_votes to anon, authenticated;
grant select, update, delete on public.events, public.feedback, public.char_requests, public.hero_reviews, public.hero_votes to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
