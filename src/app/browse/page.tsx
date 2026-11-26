"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { COUNTRY_REGION, GROUP_COUNTRIES, REGION_COUNTRIES, REGION_LABELS, countryFlag, countryName } from "@shared/countries";
import { CAREER_LEVELS, EMPLOYMENT_TYPES, WORK_ARRANGEMENTS } from "@shared/taxonomy";
import { Section } from "@/components/ui";
import { useCategories } from "@/lib/options";
import { paramsToQuery } from "@/lib/search";
import { supabase } from "@/lib/supabase";

export default function Browse() {
  const cats = useCategories();
  const [stats, setStats] = useState<{ industries: Record<string, number>; countries: Record<string, number> } | null>(null);
  const [filter, setFilter] = useState("");
  useEffect(() => { supabase().rpc("job_stats").then(({ data }) => setStats(data as any)); }, []);

  const top = cats.filter((c) => !c.parent_slug);
  const byRegion = useMemo(() => {
    const m: Record<string, [string, number][]> = {};
    for (const [cc, n] of Object.entries(stats?.countries ?? {})) {
      const r = COUNTRY_REGION[cc] ?? "other";
      (m[r] ??= []).push([cc, n]);
    }
    for (const r of Object.keys(m)) m[r].sort((a, b) => b[1] - a[1]);
    return m;
  }, [stats]);
  const f = filter.toLowerCase();

  return (
    <div>
      <h1 className="text-2xl font-semibold">Browse jobs</h1>
      <input className="input mt-4 max-w-md" placeholder="Filter industries & countries…" value={filter} onChange={(e) => setFilter(e.target.value)} />

      <Section title="Industries & professions">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {top.filter((c) => !f || c.name.toLowerCase().includes(f) || cats.some((s) => s.parent_slug === c.slug && s.name.toLowerCase().includes(f))).map((c) => {
            const subs = cats.filter((s) => s.parent_slug === c.slug);
            return (
              <div key={c.slug} className="card p-4">
                <Link href={`/search/?${paramsToQuery({ industries: [c.slug], sort: "date" })}`} className="flex items-center justify-between font-medium hover:text-brand-700">
                  {c.name} <span className="text-sm font-normal text-slate-500">{(stats?.industries[c.slug] ?? 0).toLocaleString()}</span>
                </Link>
                {subs.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {subs.map((s) => <Link key={s.slug} href={`/search/?${paramsToQuery({ industries: [s.slug], sort: "date" })}`} className="chip hover:bg-brand-50">{s.name} · {stats?.industries[s.slug] ?? 0}</Link>)}
                  </div>
                )}
                {c.titles.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {c.titles.slice(0, 6).map((t) => <Link key={t} href={`/search/?${paramsToQuery({ q: `"${t}"`, titleOnly: true })}`} className="text-xs text-slate-500 hover:text-brand-600 hover:underline">{t}</Link>)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Countries with open jobs">
        {Object.keys(byRegion).length === 0 && <p className="text-sm text-slate-500">No jobs yet.</p>}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Object.keys(REGION_COUNTRIES).filter((r) => byRegion[r]?.length).map((r) => {
            const list = byRegion[r].filter(([cc]) => !f || countryName(cc).toLowerCase().includes(f));
            if (!list.length) return null;
            return (
              <div key={r} className="card p-4">
                <Link href={`/search/?${paramsToQuery({ regions: [r], sort: "date" })}`} className="font-medium hover:text-brand-700">{REGION_LABELS[r]}</Link>
                <ul className="mt-2 space-y-1 text-sm">
                  {list.map(([cc, n]) => (
                    <li key={cc}><Link className="flex justify-between hover:text-brand-700" href={`/search/?${paramsToQuery({ countries: [cc], sort: "date" })}`}><span>{countryFlag(cc)} {countryName(cc)}</span><span className="text-slate-500">{n.toLocaleString()}</span></Link></li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </Section>

      <Section title="Regions & groups">
        <div className="flex flex-wrap gap-2">
          {Object.keys(GROUP_COUNTRIES).map((g) => <Link key={g} className="btn-secondary" href={`/search/?${paramsToQuery({ regions: [g], sort: "date" })}`}>{REGION_LABELS[g]}</Link>)}
          <Link className="btn-secondary" href={`/search/?${paramsToQuery({ worldwide: true, sort: "date" })}`}>🌐 Worldwide remote</Link>
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-3">
        <Section title="Work arrangement">
          <div className="flex flex-wrap gap-2">{WORK_ARRANGEMENTS.map(([k, l]) => <Link key={k} className="chip px-3 py-1 hover:bg-brand-50" href={`/search/?${paramsToQuery({ workArrangements: [k], sort: "date" })}`}>{l}</Link>)}</div>
        </Section>
        <Section title="Employment type">
          <div className="flex flex-wrap gap-2">{EMPLOYMENT_TYPES.map(([k, l]) => <Link key={k} className="chip px-3 py-1 hover:bg-brand-50" href={`/search/?${paramsToQuery({ employmentTypes: [k], sort: "date" })}`}>{l}</Link>)}</div>
        </Section>
        <Section title="Career level">
          <div className="flex flex-wrap gap-2">{CAREER_LEVELS.map(([k, l]) => <Link key={k} className="chip px-3 py-1 hover:bg-brand-50" href={`/search/?${paramsToQuery({ careerLevels: [k], sort: "date" })}`}>{l}</Link>)}</div>
        </Section>
      </div>
    </div>
  );
}
