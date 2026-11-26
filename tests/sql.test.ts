import { expect, it } from "vitest";
// Runs the real migrations on PGlite with a minimal Supabase auth stub, then exercises RLS + search_jobs.
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFileSync } from "node:fs";
import { enrichJob } from "../shared/classify";
import { buildTsQuery } from "../shared/query";
import { CATEGORY_SEED } from "../shared/taxonomy";

const P = "supabase/migrations/";
it("migrations, RLS, MFA and search_jobs work on real Postgres (PGlite)", async () => {
  const db = new PGlite({ extensions: { pg_trgm } });
  const ok = (cond: boolean, msg: string) => expect(cond, msg).toBe(true);

  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text);
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
    grant usage on schema auth to authenticated, anon, service_role;
    grant usage on schema public to authenticated, anon, service_role;
  `);
  await db.exec(readFileSync(P + "0001_init.sql", "utf8"));
  await db.exec(readFileSync(P + "0002_search.sql", "utf8"));
  await db.exec(`grant all on all tables in schema public to authenticated, service_role; grant all on all sequences in schema public to authenticated, service_role;`);

  const OWNER = "11111111-1111-1111-1111-111111111111";
  const OTHER = "22222222-2222-2222-2222-222222222222";
  await db.exec(`insert into auth.users values ('${OWNER}','me@x.test'),('${OTHER}','them@x.test'); insert into portal_owner values ('${OWNER}');
    insert into sources(id,name,type,priority) values ('a','A','remotive',60),('b','B','greenhouse',100);`);

  const cats = CATEGORY_SEED.map((c) => ({ slug: c.slug, parent_slug: c.parent ?? null, keywords: c.keywords, skills: c.skills }));
  const now = Date.now();
  const raws = [
    { src: "a", r: { source_job_id: "1", title: "Senior Accountant", company: "Acme", location: "Remote (Worldwide)", remote: true, remote_eligible_text: "Worldwide", description_html: "<p>Remote accountant role. 3-5 years experience. Xero.</p>", salary_text: "$2,000 - $3,000 per month", posted_at: new Date(now - 3600e3).toISOString(), apply_url: "https://a.test/1" } },
    { src: "a", r: { source_job_id: "2", title: "Bookkeeper", company: "Beta", location: "London, UK", description_html: "<p>Part-time bookkeeping. Visa sponsorship available.</p>", posted_at: new Date(now - 5 * 86400e3).toISOString(), apply_url: "https://a.test/2" } },
    { src: "a", r: { source_job_id: "3", title: "Software Engineer", company: "Gamma", location: "Remote (EMEA)", remote: true, remote_eligible_text: "EMEA", description_html: "<p>TypeScript, React. 5+ years.</p>", salary_min: 90000, salary_max: 120000, salary_currency: "EUR", salary_period: "year" as const, posted_at: new Date(now - 2 * 86400e3).toISOString(), apply_url: "https://a.test/3" } },
    // duplicate of #1 from a higher-priority source
    { src: "b", r: { source_job_id: "x:9", title: "Senior Accountant", company: "Acme Inc", location: "Remote (Worldwide)", remote: true, remote_eligible_text: "Worldwide", description_html: "<p>Remote accountant role.</p>", posted_at: new Date(now - 7200e3).toISOString(), apply_url: "https://b.test/9", authoritative: true } },
  ];
  for (const { src, r } of raws) {
    const e = enrichJob(r as any, { sourceId: src, sourcePriority: src === "b" ? 100 : 60, categories: cats });
    const cols = Object.keys(e);
    const vals = cols.map((c) => (e as any)[c]);
    await db.query(`insert into jobs (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")})`, vals.map((v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : v)));
  }
  await db.exec(`update jobs set status='active' where source_id='b';`);
  const dup = await db.query<{ n: number }>("select recompute_duplicates() as n");
  ok(dup.rows[0].n === 1, `recompute_duplicates marks 1 duplicate (got ${dup.rows[0].n})`);
  const canon = await db.query<{ source_id: string }>("select source_id from jobs where fingerprint = (select fingerprint from jobs where source_job_id='1') and duplicate_of is null");
  ok(canon.rows.length === 1 && canon.rows[0].source_id === "b", "higher-priority employer feed is the canonical listing");

  async function as(user: string | null, aal = "aal1") {
    await db.exec(`reset role; set request.jwt.claims = '${user ? JSON.stringify({ sub: user, aal }) : "{}"}'; set role ${user ? "authenticated" : "anon"};`);
  }
  async function search(p: Record<string, unknown>) {
    const r = await db.query<{ job: any; total: number }>("select * from search_jobs($1::jsonb)", [JSON.stringify(p)]);
    return { titles: r.rows.map((x) => x.job.title as string), total: Number(r.rows[0]?.total ?? 0), rows: r.rows };
  }

  // ---- RLS
  await as(OTHER);
  ok((await db.query("select * from jobs")).rows.length === 0, "non-owner sees no jobs (RLS)");
  ok((await search({})).total === 0, "non-owner search returns nothing");
  await as(OWNER);
  ok((await db.query("select * from jobs")).rows.length === 4, "owner sees all jobs");

  // ---- search
  let r = await search({});
  ok(r.total === 3, `default search hides duplicates (total ${r.total})`);
  r = await search({ tsq: buildTsQuery("accountant") });
  ok(r.total === 1 && r.titles[0] === "Senior Accountant", "keyword search");
  r = await search({ tsq: buildTsQuery("accountant OR bookkeeper") });
  ok(r.total === 2, `OR search (got ${r.total})`);
  r = await search({ tsq: buildTsQuery("accountant OR bookkeeper", "bookkeeper") });
  ok(r.total === 1, "excluded keyword");
  r = await search({ tsq: buildTsQuery("accountants") });
  ok(r.total === 1, "stemming: accountants → accountant");
  r = await search({ worldwide: true });
  ok(r.total === 1, `worldwide remote filter (got ${r.total})`);
  r = await search({ eligible: ["DE", "WW"] });
  ok(r.total === 2, `eligibility DE (EMEA) + worldwide (got ${r.total})`);
  r = await search({ eligible: ["PK", "WW"] });
  ok(r.total === 1, `eligibility PK only matches worldwide (got ${r.total})`);
  r = await search({ countries: ["GB"] });
  ok(r.total === 1 && r.titles[0] === "Bookkeeper", "country filter");
  r = await search({ visa: true });
  ok(r.total === 1 && r.titles[0] === "Bookkeeper", "visa filter");
  r = await search({ salaryMinUsd: 5000 });
  ok(r.total === 1 && r.titles[0] === "Software Engineer", `salary filter (got ${r.titles})`);
  r = await search({ sort: "salary" });
  ok(r.titles[0] === "Software Engineer", "salary sort");
  r = await search({ postedWithinDays: 1 });
  ok(r.total === 1, `posted within 24h (got ${r.total})`);
  r = await search({ industries: ["software"] });
  ok(r.total === 1, "industry filter");
  r = await search({ careerLevels: ["senior"] });
  ok(r.total === 1, `career level (got ${r.titles})`);
  r = await search({ expMin: 6, includeDuplicates: true });
  ok(!r.rows.some((x) => x.job.source_job_id === "1") && r.rows.some((x) => x.job.source_job_id === "2"), "experience filter: 3-5 yr job excluded for 6+, unknown kept");
  r = await search({ employmentTypes: ["part_time"] });
  ok(r.total === 1 && r.titles[0] === "Bookkeeper", "employment type filter");
  r = await search({ skills: ["xero"], includeDuplicates: true });
  ok(r.total === 1 && r.rows[0].job.source_job_id === "1", "skill filter (case-insensitive)");
  r = await search({ statuses: ["active"] });
  ok(r.total === 1, "status filter");
  r = await search({ includeDuplicates: true });
  ok(r.total === 4, "include duplicates");
  r = await search({ page: 2, pageSize: 2 });
  ok(r.rows.length === 1 && r.total === 3, "pagination");
  r = await search({ cities: ["london"] });
  ok(r.total === 1, "city filter");
  r = await search({ tsq: buildTsQuery("engineer"), titleOnly: true, sort: "relevance" });
  ok(r.total === 1, "title-only relevance search");
  const stats = await db.query<{ s: any }>("select job_stats() as s");
  ok(stats.rows[0].s.total === 3 && stats.rows[0].s.remote_ww === 1, "job_stats");
  const sug = await db.query("select * from suggest_values('city','lon',5)");
  ok(sug.rows.length === 1, "suggest_values city");

  // ---- MFA enforcement
  await db.exec(`reset role; insert into auth.mfa_factors(user_id,status) values ('${OWNER}','verified');`);
  await as(OWNER, "aal1");
  ok((await db.query("select * from jobs")).rows.length === 0, "with MFA enrolled, aal1 session is blocked");
  await as(OWNER, "aal2");
  ok((await db.query("select * from jobs")).rows.length === 4, "with MFA enrolled, aal2 session is allowed");


}, 120000);
