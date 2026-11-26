-- =====================================================================
-- Global Job Portal — initial schema
-- Single-user: every table is protected by Row Level Security and only
-- the user listed in portal_owner can read/write. The GitHub Actions
-- worker uses the service-role key, which bypasses RLS.
-- =====================================================================

create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------
-- Owner (single user)
-- ---------------------------------------------------------------------
create table if not exists portal_owner (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  -- Owner only; if the owner has enrolled two-factor auth, the session must be aal2.
  select exists (select 1 from portal_owner where user_id = auth.uid())
     and (coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
          or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'));
$$;
revoke all on function is_owner() from public;
grant execute on function is_owner() to authenticated;

-- ---------------------------------------------------------------------
-- Job sources (unlimited; each row = one connector instance)
-- ---------------------------------------------------------------------
create table if not exists sources (
  id text primary key,                         -- slug, e.g. "adzuna", "greenhouse-tech"
  name text not null,
  type text not null,                          -- connector type (see worker/sources/index.ts)
  enabled boolean not null default true,
  priority int not null default 50,            -- higher = preferred when de-duplicating
  config jsonb not null default '{}'::jsonb,   -- per-connector settings (no secrets!)
  state jsonb not null default '{}'::jsonb,    -- rotation cursors etc. (worker-managed)
  last_run_at timestamptz,
  last_status text,                            -- ok | error | skipped
  last_error text,
  last_found int,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Jobs
-- ---------------------------------------------------------------------
create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references sources(id) on delete cascade,
  source_job_id text not null,
  source_priority int not null default 50,
  fingerprint text not null,
  duplicate_of uuid references jobs(id) on delete set null,

  title text not null,
  company text,
  company_url text,
  employer_type text not null default 'unknown', -- direct|agency|startup|mnc|outsourcing|government|ngo|unknown

  description text,                 -- plain text
  description_html text,            -- original HTML (sanitised on render)
  responsibilities text[] not null default '{}',
  qualifications text[] not null default '{}',
  skills text[] not null default '{}',
  certifications text[] not null default '{}',
  languages text[] not null default '{}',
  education text[] not null default '{}',

  location_raw text,
  city text,
  state text,
  countries text[] not null default '{}',          -- ISO-3166 alpha-2 of job location
  regions text[] not null default '{}',            -- europe, mena, gcc, apac, ...
  is_remote boolean not null default false,
  work_arrangements text[] not null default '{}',  -- remote, worldwide_remote, country_remote, anywhere, hybrid, onsite, wfh, flexible, day_shift, night_shift
  remote_eligible text[] not null default '{}',    -- ISO2 codes candidates may live in; 'WW' = worldwide

  employment_types text[] not null default '{}',   -- full_time, part_time, permanent, contract, ...
  career_level text,                               -- internship ... c_suite
  experience_min int,
  experience_max int,
  industries text[] not null default '{}',         -- category slugs
  category_raw text,

  salary_min numeric,
  salary_max numeric,
  salary_currency text,
  salary_period text,                              -- hour|day|week|month|year
  salary_min_usd_month numeric,
  salary_max_usd_month numeric,
  salary_text text,

  visa_sponsorship boolean,
  relocation boolean,

  posted_at timestamptz,
  closing_at timestamptz,
  apply_url text,
  source_url text,

  status text not null default 'unverified',       -- active | unverified | expired
  status_reason text,
  last_verified_at timestamptz,
  last_checked_at timestamptz,
  verify_fail_count int not null default 0,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  search_vector tsvector,
  raw jsonb,
  unique (source_id, source_job_id)
);

create index if not exists jobs_posted_idx on jobs (posted_at desc nulls last);
create index if not exists jobs_status_idx on jobs (status);
create index if not exists jobs_fingerprint_idx on jobs (fingerprint);
create index if not exists jobs_dup_idx on jobs (duplicate_of);
create index if not exists jobs_verified_idx on jobs (last_verified_at nulls first);
create index if not exists jobs_checked_idx on jobs (last_checked_at nulls first);
create index if not exists jobs_source_idx on jobs (source_id, last_seen_at);
create index if not exists jobs_salary_idx on jobs (salary_max_usd_month desc nulls last);
create index if not exists jobs_closing_idx on jobs (closing_at);
create index if not exists jobs_search_idx on jobs using gin (search_vector);
create index if not exists jobs_countries_idx on jobs using gin (countries);
create index if not exists jobs_regions_idx on jobs using gin (regions);
create index if not exists jobs_industries_idx on jobs using gin (industries);
create index if not exists jobs_emp_idx on jobs using gin (employment_types);
create index if not exists jobs_work_idx on jobs using gin (work_arrangements);
create index if not exists jobs_eligible_idx on jobs using gin (remote_eligible);
create index if not exists jobs_skills_idx on jobs using gin (skills);
create index if not exists jobs_languages_idx on jobs using gin (languages);
create index if not exists jobs_company_trgm on jobs using gin (company gin_trgm_ops);
create index if not exists jobs_city_trgm on jobs using gin (city gin_trgm_ops);
create index if not exists jobs_title_trgm on jobs using gin (title gin_trgm_ops);

create or replace function jobs_search_vector_update() returns trigger
language plpgsql as $$
begin
  new.search_vector :=
      setweight(to_tsvector('english', coalesce(new.title, '')), 'A')
   || setweight(to_tsvector('english', coalesce(new.company, '')), 'B')
   || setweight(to_tsvector('english', array_to_string(new.skills, ' ')), 'B')
   || setweight(to_tsvector('english', coalesce(new.location_raw, '') || ' ' || coalesce(new.city, '') || ' ' || coalesce(new.state, '')), 'C')
   || setweight(to_tsvector('english', left(coalesce(new.description, ''), 20000)), 'D');
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists jobs_search_vector_trg on jobs;
create trigger jobs_search_vector_trg before insert or update of title, company, skills, location_raw, city, state, description
  on jobs for each row execute function jobs_search_vector_update();

-- ---------------------------------------------------------------------
-- Taxonomy (expandable from the UI)
-- ---------------------------------------------------------------------
create table if not exists categories (
  slug text primary key,
  name text not null,
  parent_slug text references categories(slug) on delete cascade,
  keywords text[] not null default '{}',   -- words that classify a job into this category
  titles text[] not null default '{}',     -- typical job titles (used for suggestions)
  skills text[] not null default '{}',
  sort int not null default 100,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Personal data
-- ---------------------------------------------------------------------
create table if not exists saved_jobs (
  job_id uuid primary key references jobs(id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists saved_searches (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  params jsonb not null,
  notify boolean not null default false,
  last_run_at timestamptz,
  last_count int,
  created_at timestamptz not null default now()
);

create table if not exists search_history (
  id bigint generated always as identity primary key,
  query text,
  params jsonb not null,
  result_count int,
  created_at timestamptz not null default now()
);
create index if not exists search_history_created_idx on search_history (created_at desc);

-- ---------------------------------------------------------------------
-- Automation logs & FX
-- ---------------------------------------------------------------------
create table if not exists runs (
  id bigint generated always as identity primary key,
  task text not null,                 -- discover | verify | dedupe | maintain | backup
  trigger text,                       -- schedule | manual | ui
  status text not null default 'running', -- running | ok | partial | error
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  stats jsonb not null default '{}'::jsonb,
  log text,
  github_run_url text
);
create index if not exists runs_started_idx on runs (started_at desc);

create table if not exists fx_rates (
  currency text primary key,          -- units of currency per 1 USD
  per_usd numeric not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Row Level Security: owner only
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['sources','jobs','categories','saved_jobs','saved_searches','search_history','runs','fx_rates','portal_owner'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists owner_all on %I', t);
    execute format('create policy owner_all on %I for all to authenticated using (is_owner()) with check (is_owner())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Helper RPCs
-- ---------------------------------------------------------------------

-- Re-compute duplicate groups: one canonical job per fingerprint
-- (highest source priority, then earliest seen). Returns rows changed.
create or replace function recompute_duplicates() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with ranked as (
    select id,
           row_number() over w as rn,
           first_value(id) over w as canon
    from jobs
    where status <> 'expired'
    window w as (partition by fingerprint order by source_priority desc, (apply_url is not null) desc, first_seen_at asc)
  ), upd as (
    update jobs j
       set duplicate_of = case when r.rn = 1 then null else r.canon end
      from ranked r
     where j.id = r.id
       and j.duplicate_of is distinct from (case when r.rn = 1 then null else r.canon end)
    returning 1
  )
  select count(*) into n from upd;
  -- expired jobs never act as canonical
  update jobs set duplicate_of = null where status = 'expired' and duplicate_of is not null;
  return n;
end $$;
revoke all on function recompute_duplicates() from public, anon, authenticated;
grant execute on function recompute_duplicates() to service_role;

-- Facet counts for the dashboard (owner only)
create or replace function job_stats() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'total', (select count(*) from jobs where duplicate_of is null),
    'active', (select count(*) from jobs where duplicate_of is null and status = 'active'),
    'unverified', (select count(*) from jobs where duplicate_of is null and status = 'unverified'),
    'expired', (select count(*) from jobs where duplicate_of is null and status = 'expired'),
    'last24h', (select count(*) from jobs where duplicate_of is null and status <> 'expired' and posted_at > now() - interval '24 hours'),
    'remote_ww', (select count(*) from jobs where duplicate_of is null and status <> 'expired' and 'WW' = any(remote_eligible)),
    'verified24h', (select count(*) from jobs where last_verified_at > now() - interval '24 hours'),
    'industries', (select coalesce(jsonb_object_agg(k, c), '{}'::jsonb) from (
        select unnest(industries) k, count(*) c from jobs where duplicate_of is null and status <> 'expired' group by 1) s),
    'countries', (select coalesce(jsonb_object_agg(k, c), '{}'::jsonb) from (
        select unnest(countries) k, count(*) c from jobs where duplicate_of is null and status <> 'expired' group by 1) s),
    'sources', (select coalesce(jsonb_object_agg(source_id, c), '{}'::jsonb) from (
        select source_id, count(*) c from jobs where duplicate_of is null and status <> 'expired' group by 1) s)
  ) where is_owner();
$$;
grant execute on function job_stats() to authenticated;

-- City / company suggestions for filter autocompletes
create or replace function suggest_values(field text, q text, lim int default 15) returns setof text
language plpgsql stable security invoker set search_path = public as $$
begin
  if not is_owner() then return; end if;
  if field = 'city' then
    return query select city from jobs where city ilike '%' || q || '%' group by city order by count(*) desc limit lim;
  elsif field = 'state' then
    return query select state from jobs where state ilike '%' || q || '%' group by state order by count(*) desc limit lim;
  elsif field = 'company' then
    return query select company from jobs where company ilike '%' || q || '%' group by company order by count(*) desc limit lim;
  elsif field = 'skill' then
    return query select s from (select unnest(skills) s from jobs) x where s ilike '%' || q || '%' group by s order by count(*) desc limit lim;
  end if;
end $$;
grant execute on function suggest_values(text, text, int) to authenticated;
