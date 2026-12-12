-- FREX on Supabase (Postgres + PostGIS + Realtime).
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run more than once.

create extension if not exists postgis;

-- Responders: one row per on-call phone (and per simulated demo responder).
create table if not exists public.frex_responders (
  id text primary key,
  lat double precision not null,
  lng double precision not null,
  location geography(Point, 4326)
    generated always as (st_setsrid(st_makepoint(lng, lat), 4326)::geography) stored,
  available boolean not null default true,
  simulated boolean not null default false,
  sim_incident_id text,
  last_seen timestamptz not null default now(),
  data jsonb not null
);
create index if not exists frex_responders_location_idx on public.frex_responders using gist (location);

create table if not exists public.frex_incidents (
  id text primary key,
  status text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  data jsonb not null
);

create table if not exists public.frex_alerts (
  id text primary key,
  incident_id text not null,
  responder_id text not null,
  status text not null,
  sent_at timestamptz not null default now(),
  data jsonb not null
);
create index if not exists frex_alerts_incident_idx on public.frex_alerts (incident_id);
create index if not exists frex_alerts_responder_idx on public.frex_alerts (responder_id);

-- "Who is within R metres, nearest first" - the core dispatch query.
create or replace function public.frex_nearby_responders(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision,
  p_exclude text[],
  p_limit int,
  p_sim_incident text,
  p_stale_seconds int default 120
)
returns table (id text, distance_m double precision, data jsonb, lat double precision, lng double precision)
language sql stable as $$
  select r.id,
         st_distance(r.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography) as distance_m,
         r.data, r.lat, r.lng
  from public.frex_responders r
  where r.available
    and not (r.id = any(coalesce(p_exclude, '{}')))
    and st_dwithin(r.location, st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography, p_radius_m)
    and (
      (r.simulated and p_sim_incident is not null and r.sim_incident_id = p_sim_incident)
      or (not r.simulated and r.last_seen > now() - make_interval(secs => p_stale_seconds))
    )
  order by r.location <-> st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography
  limit p_limit;
$$;

-- Row level security: the browser (anon key) may only READ, so it can
-- receive realtime changes. All writes go through the Next.js server with
-- the service-role key. Demo setting: anyone with the anon key can read
-- incident and responder locations. Tighten before real use.
alter table public.frex_responders enable row level security;
alter table public.frex_incidents enable row level security;
alter table public.frex_alerts enable row level security;

drop policy if exists "frex read responders" on public.frex_responders;
create policy "frex read responders" on public.frex_responders for select using (true);
drop policy if exists "frex read incidents" on public.frex_incidents;
create policy "frex read incidents" on public.frex_incidents for select using (true);
drop policy if exists "frex read alerts" on public.frex_alerts;
create policy "frex read alerts" on public.frex_alerts for select using (true);

-- Live updates.
do $$
begin
  begin alter publication supabase_realtime add table public.frex_responders; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.frex_incidents; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.frex_alerts; exception when duplicate_object then null; end;
end $$;

-- Lock-screen alerts (web push). One row per phone. No read policy: only the
-- server (service-role key) can see these.
create table if not exists public.frex_push (
  endpoint text primary key,
  responder_id text not null,
  subscription jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists frex_push_responder_idx on public.frex_push (responder_id);
alter table public.frex_push enable row level security;
