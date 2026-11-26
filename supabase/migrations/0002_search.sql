-- =====================================================================
-- search_jobs(p jsonb): every portal filter in one indexed query.
-- SECURITY INVOKER → RLS applies, so only the owner gets rows.
-- Parameters (all optional) — see shared/types.ts SearchParams and
-- src/lib/search.ts for how the portal builds them.
-- =====================================================================

create or replace function _jarr(p jsonb, k text) returns text[]
language sql immutable as $$
  select case when p ? k and jsonb_typeof(p->k) = 'array' and jsonb_array_length(p->k) > 0
              then array(select jsonb_array_elements_text(p->k)) else null end;
$$;

create or replace function search_jobs(p jsonb)
returns table (job jsonb, total bigint)
language plpgsql stable security invoker set search_path = public as $$
declare
  tsq tsquery := null;
  title_only boolean := coalesce((p->>'titleOnly')::boolean, false);
  v_countries text[] := _jarr(p, 'countries');
  v_regions text[] := _jarr(p, 'regions');
  v_eligible text[] := _jarr(p, 'eligible');
  v_states text[] := _jarr(p, 'states');
  v_cities text[] := _jarr(p, 'cities');
  v_industries text[] := _jarr(p, 'industries');
  v_emp text[] := _jarr(p, 'employmentTypes');
  v_work text[] := _jarr(p, 'workArrangements');
  v_levels text[] := _jarr(p, 'careerLevels');
  v_skills text[] := (select array_agg(lower(x)) from unnest(_jarr(p, 'skills')) x);
  v_certs text[] := (select array_agg(lower(x)) from unnest(_jarr(p, 'certifications')) x);
  v_edu text[] := _jarr(p, 'education');
  v_langs text[] := (select array_agg(lower(x)) from unnest(_jarr(p, 'languages')) x);
  v_emptypes text[] := _jarr(p, 'employerTypes');
  v_companies text[] := (select array_agg('%' || x || '%') from unnest(_jarr(p, 'companies')) x);
  v_sources text[] := _jarr(p, 'sources');
  v_statuses text[] := coalesce(_jarr(p, 'statuses'), array['active', 'unverified']);
  v_exp_min int := (p->>'expMin')::int;
  v_exp_max int := (p->>'expMax')::int;
  v_sal_min numeric := (p->>'salaryMinUsd')::numeric;
  v_sal_max numeric := (p->>'salaryMaxUsd')::numeric;
  v_days int := (p->>'postedWithinDays')::int;
  v_from timestamptz := (p->>'postedFrom')::timestamptz;
  v_to timestamptz := (p->>'postedTo')::timestamptz;
  v_closing_after timestamptz := (p->>'closingAfter')::timestamptz;
  v_sort text := coalesce(p->>'sort', 'relevance');
  v_limit int := least(greatest(coalesce((p->>'pageSize')::int, 25), 1), 200);
  v_offset int := greatest(coalesce((p->>'page')::int, 1) - 1, 0) * least(greatest(coalesce((p->>'pageSize')::int, 25), 1), 200);
begin
  if coalesce(p->>'tsq', '') <> '' then
    tsq := to_tsquery('english', p->>'tsq');
  end if;
  if tsq is null and v_sort = 'relevance' then v_sort := 'date'; end if;

  return query
  with f as (
    select j.*,
           case when tsq is not null then ts_rank_cd(j.search_vector, tsq) else 0 end as rank
    from jobs j
    where j.status = any(v_statuses)
      and (coalesce((p->>'includeDuplicates')::boolean, false) or j.duplicate_of is null)
      and (tsq is null or (case when title_only then to_tsvector('english', j.title) @@ tsq else j.search_vector @@ tsq end))
      and (v_countries is null or j.countries && v_countries)
      and (v_regions is null or j.regions && v_regions)
      and (v_eligible is null or j.remote_eligible && v_eligible)
      and (not coalesce((p->>'worldwide')::boolean, false) or 'WW' = any(j.remote_eligible))
      and (v_states is null or j.state = any(v_states))
      and (v_cities is null or j.city ilike any (select '%' || c || '%' from unnest(v_cities) c) or j.location_raw ilike any (select '%' || c || '%' from unnest(v_cities) c))
      and (v_industries is null or j.industries && v_industries)
      and (v_emp is null or j.employment_types && v_emp)
      and (v_work is null or j.work_arrangements && v_work)
      and (v_levels is null or j.career_level = any(v_levels))
      and (v_exp_min is null or coalesce(j.experience_max, j.experience_min) is null or coalesce(j.experience_max, j.experience_min) >= v_exp_min)
      and (v_exp_max is null or j.experience_min is null or j.experience_min <= v_exp_max)
      and (v_sal_min is null or coalesce(j.salary_max_usd_month, j.salary_min_usd_month) >= v_sal_min)
      and (v_sal_max is null or coalesce(j.salary_min_usd_month, j.salary_max_usd_month) <= v_sal_max)
      and (not coalesce((p->>'salaryOnly')::boolean, false) or j.salary_min is not null or j.salary_max is not null)
      and (v_skills is null or exists (select 1 from unnest(j.skills) s where lower(s) = any(v_skills)))
      and (v_certs is null or exists (select 1 from unnest(j.certifications) s where lower(s) = any(v_certs)))
      and (v_edu is null or j.education && v_edu)
      and (v_langs is null or exists (select 1 from unnest(j.languages) s where lower(s) = any(v_langs)))
      and (not coalesce((p->>'visa')::boolean, false) or j.visa_sponsorship is true)
      and (not coalesce((p->>'relocation')::boolean, false) or j.relocation is true)
      and (v_emptypes is null or j.employer_type = any(v_emptypes))
      and (v_companies is null or j.company ilike any (v_companies))
      and (v_sources is null or j.source_id = any(v_sources))
      and (v_days is null or coalesce(j.posted_at, j.first_seen_at) >= now() - make_interval(days => v_days))
      and (v_from is null or coalesce(j.posted_at, j.first_seen_at) >= v_from)
      and (v_to is null or coalesce(j.posted_at, j.first_seen_at) < v_to + interval '1 day')
      and (v_closing_after is null or j.closing_at is null or j.closing_at >= v_closing_after)
      and (not coalesce((p->>'hasClosingDate')::boolean, false) or j.closing_at is not null)
      and (not coalesce((p->>'verifiedOnly')::boolean, false) or (j.status = 'active' and j.last_verified_at is not null))
      and (not coalesce((p->>'hasApplyLink')::boolean, false) or j.apply_url is not null)
      and (not coalesce((p->>'remoteOnly')::boolean, false) or j.is_remote)
  )
  select (to_jsonb(f) - 'raw' - 'search_vector' - 'description_html' - 'rank')
           || jsonb_build_object('description', left(f.description, 500), 'rank', f.rank) as job,
         count(*) over () as total
  from f
  order by
    case when v_sort = 'relevance' then f.rank end desc nulls last,
    case when v_sort = 'salary' then coalesce(f.salary_max_usd_month, f.salary_min_usd_month) end desc nulls last,
    case when v_sort = 'closing' then f.closing_at end asc nulls last,
    case when v_sort = 'verified' then f.last_verified_at end desc nulls last,
    coalesce(f.posted_at, f.first_seen_at) desc
  limit v_limit offset v_offset;
end $$;

grant execute on function search_jobs(jsonb) to authenticated;
grant execute on function _jarr(jsonb, text) to authenticated;

-- Simple schema-version table so the migrate command can skip applied files
create table if not exists schema_migrations (
  filename text primary key,
  applied_at timestamptz not null default now()
);
alter table schema_migrations enable row level security;

-- Explicit API grants (don't rely on the project's "grant access to new tables" setting).
-- RLS policies above still restrict every row to the portal owner.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke all on all tables in schema public from anon;
