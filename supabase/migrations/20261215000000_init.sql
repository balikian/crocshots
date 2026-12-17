-- Crocshots: initial schema.
--
-- The browser never talks to these tables. Every read and write goes through
-- server code using the service role key, so RLS is on with no policies and the
-- anon/authenticated roles get no grants at all.
--
-- Everything lives in its own `crocshots` schema, because the Supabase project
-- is shared with another app that has its own tables in `public` (including
-- one called `photos`). Add `crocshots` to the Data API's exposed schemas so
-- the server client can reach it.

-- ---------------------------------------------------------------------------
-- Schema: only the server (service role) may use it.
-- ---------------------------------------------------------------------------

create schema crocshots;
revoke all on schema crocshots from public, anon, authenticated;
grant usage on schema crocshots to service_role;

-- Future tables and functions here are the server's too, so later migrations
-- don't need to repeat the grants below. Without usage on the schema, anon and
-- authenticated can't reach anything in it, whatever else they are granted.
alter default privileges in schema crocshots grant all on tables to service_role;
alter default privileges in schema crocshots grant all on sequences to service_role;
alter default privileges in schema crocshots grant execute on functions to service_role;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table crocshots.photos (
  id          text primary key check (id ~ '^[A-Za-z0-9_-]{12}$'),
  caption     text not null default '' check (char_length(caption) <= 140),
  author      text not null default '' check (char_length(author) <= 40),
  width       int  not null check (width  between 100 and 4096),
  height      int  not null check (height between 100 and 4096),
  created_at  timestamptz not null default now(),
  croc        int  not null default 0,
  nots        int  not null default 0,
  score       double precision not null default 0,  -- Wilson lower bound
  votes_total int generated always as (croc + nots) stored,  -- Hall of Fame filter
  reports     int  not null default 0,
  hidden      boolean not null default false,
  uploader    text not null                         -- voter id of the uploader
);
create index photos_fresh on crocshots.photos (hidden, created_at desc);
create index photos_top   on crocshots.photos (hidden, score desc);

create table crocshots.votes (
  photo_id   text references crocshots.photos(id) on delete cascade,
  voter_id   text not null,
  value      smallint not null check (value in (0, 1)),  -- 1 = Croc
  created_at timestamptz not null default now(),
  primary key (photo_id, voter_id)
);
-- next_photo() looks up "has this voter voted on it" per voter.
create index votes_voter on crocshots.votes (voter_id);

create table crocshots.reports (
  photo_id   text references crocshots.photos(id) on delete cascade,
  voter_id   text not null,
  reason     text not null check (reason in ('no_crocs', 'no_permission', 'offensive', 'spam')),
  created_at timestamptz not null default now(),
  primary key (photo_id, voter_id)
);

-- Rate-limit counters. One row per key per window; shared by every serverless
-- instance because it lives in Postgres.
create table crocshots.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (bucket, window_start)
);

alter table crocshots.photos      enable row level security;
alter table crocshots.votes       enable row level security;
alter table crocshots.reports     enable row level security;
alter table crocshots.rate_limits enable row level security;

revoke all on crocshots.photos, crocshots.votes, crocshots.reports, crocshots.rate_limits
  from anon, authenticated;
grant all on crocshots.photos, crocshots.votes, crocshots.reports, crocshots.rate_limits
  to service_role;

-- ---------------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------------

-- Lower bound of the Wilson score interval, z = 1.96. Same formula as
-- src/lib/wilson.ts.
create function crocshots.wilson_lower(croc int, total int)
returns double precision
language sql immutable
set search_path = ''
as $$
  select case when total <= 0 then 0::double precision else (
    (croc::double precision / total) + 1.96 * 1.96 / (2 * total)
    - 1.96 * sqrt(
        ((croc::double precision / total) * (1 - croc::double precision / total)
         + 1.96 * 1.96 / (4 * total)) / total
      )
  ) / (1 + 1.96 * 1.96 / total) end
$$;

-- Cast one vote. A second vote by the same voter changes nothing and returns
-- the vote they already cast. Raises photo_not_found (missing or hidden) or
-- own_photo.
create function crocshots.cast_vote(p_photo_id text, p_voter_id text, p_croc boolean)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_photo    crocshots.photos%rowtype;
  v_inserted int;
  v_value    smallint;
begin
  select * into v_photo from crocshots.photos where id = p_photo_id for update;
  if not found or v_photo.hidden then
    raise exception 'photo_not_found' using errcode = 'P0002';
  end if;
  if v_photo.uploader = p_voter_id then
    raise exception 'own_photo' using errcode = 'P0001';
  end if;

  insert into crocshots.votes (photo_id, voter_id, value)
  values (p_photo_id, p_voter_id, case when p_croc then 1 else 0 end)
  on conflict (photo_id, voter_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    update crocshots.photos p
       set croc  = p.croc + case when p_croc then 1 else 0 end,
           nots  = p.nots + case when p_croc then 0 else 1 end,
           score = crocshots.wilson_lower(
                     p.croc + case when p_croc then 1 else 0 end,
                     p.croc + p.nots + 1)
     where p.id = p_photo_id
    returning * into v_photo;
  end if;

  select v.value into v_value
    from crocshots.votes v
   where v.photo_id = p_photo_id and v.voter_id = p_voter_id;

  return jsonb_build_object(
    'croc',    v_photo.croc,
    'nots',    v_photo.nots,
    'value',   v_value,
    'counted', v_inserted = 1
  );
end
$$;

-- Report a photo once per voter. The third report hides it.
create function crocshots.report_photo(p_photo_id text, p_voter_id text, p_reason text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_photo    crocshots.photos%rowtype;
  v_inserted int;
begin
  select * into v_photo from crocshots.photos where id = p_photo_id for update;
  if not found or v_photo.hidden then
    raise exception 'photo_not_found' using errcode = 'P0002';
  end if;

  insert into crocshots.reports (photo_id, voter_id, reason)
  values (p_photo_id, p_voter_id, p_reason)
  on conflict (photo_id, voter_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    update crocshots.photos p
       set reports = p.reports + 1,
           hidden  = p.hidden or p.reports + 1 >= 3
     where p.id = p_photo_id
    returning * into v_photo;
  end if;

  return jsonb_build_object(
    'counted', v_inserted = 1,
    'hidden',  v_photo.hidden
  );
end
$$;

-- A random visible photo this voter hasn't voted on and didn't upload,
-- leaving out p_exclude (shots they skipped this session).
create function crocshots.next_photo(p_voter_id text, p_exclude text[] default '{}')
returns setof crocshots.photos
language sql stable
set search_path = ''
as $$
  select p.*
    from crocshots.photos p
   where not p.hidden
     and p.uploader <> p_voter_id
     and not (p.id = any (coalesce(p_exclude, '{}')))
     and not exists (
       select 1 from crocshots.votes v
        where v.photo_id = p.id and v.voter_id = p_voter_id)
   order by random()
   limit 1
$$;

-- Admin "Approve": clear every report and unhide.
create function crocshots.approve_photo(p_photo_id text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from crocshots.reports where photo_id = p_photo_id;
  update crocshots.photos set reports = 0, hidden = false where id = p_photo_id;
end
$$;

-- Count one hit against a rate limit and say whether it is allowed.
-- Sliding-window estimate: the previous window's hits, weighted by how much of
-- it still overlaps the last p_window_seconds, plus this window's hits.
create function crocshots.rate_hit(p_bucket text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_now      double precision := extract(epoch from clock_timestamp());
  v_start    double precision := floor(v_now / p_window_seconds) * p_window_seconds;
  v_hits     int;
  v_prev     int;
  v_estimate double precision;
begin
  insert into crocshots.rate_limits (bucket, window_start, hits)
  values (p_bucket, to_timestamp(v_start), 1)
  on conflict (bucket, window_start)
    do update set hits = crocshots.rate_limits.hits + 1
  returning hits into v_hits;

  select hits into v_prev
    from crocshots.rate_limits
   where bucket = p_bucket and window_start = to_timestamp(v_start - p_window_seconds);

  v_estimate := v_hits
    + coalesce(v_prev, 0) * (1 - (v_now - v_start) / p_window_seconds);

  -- Occasional cleanup so the table doesn't grow forever.
  if random() < 0.01 then
    delete from crocshots.rate_limits where window_start < now() - interval '2 days';
  end if;

  return v_estimate <= p_limit;
end
$$;

-- Supabase grants EXECUTE on new functions to everyone by default. Only the
-- server (service role) may call these.
revoke execute on function
  crocshots.wilson_lower(int, int),
  crocshots.cast_vote(text, text, boolean),
  crocshots.report_photo(text, text, text),
  crocshots.next_photo(text, text[]),
  crocshots.approve_photo(text),
  crocshots.rate_hit(text, int, int)
from public, anon, authenticated;

grant execute on function
  crocshots.wilson_lower(int, int),
  crocshots.cast_vote(text, text, boolean),
  crocshots.report_photo(text, text, text),
  crocshots.next_photo(text, text[]),
  crocshots.approve_photo(text),
  crocshots.rate_hit(text, int, int)
to service_role;

-- ---------------------------------------------------------------------------
-- Storage: public-read bucket, written only by the server. Named after the
-- app, since bucket names are shared across the whole project.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crocshots', 'crocshots', true, 4194304, array['image/jpeg']);
