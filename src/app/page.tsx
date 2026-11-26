"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { countryFlag, countryName } from "@shared/countries";
import type { SearchParams } from "@shared/types";
import { JobList } from "@/components/JobCard";
import { SearchBar } from "@/components/SearchBar";
import { Empty, Section, Spinner, StatCard } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { useCategories } from "@/lib/options";
import { paramsToQuery, searchJobs, type JobRow } from "@/lib/search";
import { supabase } from "@/lib/supabase";

interface Stats {
  total: number; active: number; unverified: number; expired: number; last24h: number; remote_ww: number; verified24h: number;
  industries: Record<string, number>; countries: Record<string, number>; sources: Record<string, number>;
}

function useJobs(p: SearchParams) {
  const [jobs, setJobs] = useState<JobRow[] | null>(null);
  const key = JSON.stringify(p);
  useEffect(() => { searchJobs({ pageSize: 6, ...p }).then((r) => setJobs(r.jobs)).catch(() => setJobs([])); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return jobs;
}

function JobsBlock({ title, params, href }: { title: string; params: SearchParams; href: SearchParams }) {
  const jobs = useJobs(params);
  return (
    <Section title={title} action={<Link className="text-sm text-brand-600 hover:underline" href={`/search/?${paramsToQuery(href)}`}>View all →</Link>}>
      {jobs === null ? <div className="flex justify-center py-8"><Spinner /></div> : jobs.length ? <JobList jobs={jobs} view="grid" /> : <Empty title="Nothing here yet">Jobs appear after the first discovery run.</Empty>}
    </Section>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const cats = useCategories();
  const [stats, setStats] = useState<Stats | null>(null);
  const [lastRun, setLastRun] = useState<{ task: string; status: string; finished_at: string | null; started_at: string } | null>(null);
  const [savedSearches, setSavedSearches] = useState<{ id: string; name: string; params: SearchParams }[]>([]);

  useEffect(() => {
    supabase().rpc("job_stats").then(({ data }) => setStats(data as Stats));
    supabase().from("runs").select("task,status,finished_at,started_at").eq("task", "discover").order("started_at", { ascending: false }).limit(1).maybeSingle().then(({ data }) => setLastRun(data as any));
    supabase().from("saved_searches").select("id,name,params").order("created_at", { ascending: false }).limit(8).then(({ data }) => setSavedSearches((data ?? []) as any));
  }, []);

  const go = (p: SearchParams) => router.push(`/search/?${paramsToQuery(p)}`);
  const topIndustries = Object.entries(stats?.industries ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 12);
  const topCountries = Object.entries(stats?.countries ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 12);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          <p className="text-sm text-slate-500">
            {lastRun ? <>Last discovery {timeAgo(lastRun.finished_at ?? lastRun.started_at)} · {lastRun.status}</> : "No discovery run yet — see Sources & automation."}
          </p>
        </div>
      </div>

      <SearchBar big onSearch={(p) => go(p)} />

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Open jobs" value={stats ? (stats.active + stats.unverified).toLocaleString() : "…"} href="/search/" />
        <StatCard label="Posted last 24h" value={stats?.last24h.toLocaleString() ?? "…"} href="/search/?postedWithinDays=1&sort=date" />
        <StatCard label="Worldwide remote" value={stats?.remote_ww.toLocaleString() ?? "…"} href="/search/?worldwide=1&sort=date" />
        <StatCard label="Verified active" value={stats?.active.toLocaleString() ?? "…"} href="/search/?statuses=active&sort=verified" />
        <StatCard label="Verified today" value={stats?.verified24h.toLocaleString() ?? "…"} href="/search/?sort=verified&verifiedOnly=1" />
        <StatCard label="Expired / closed" value={stats?.expired.toLocaleString() ?? "…"} href="/search/?statuses=expired" />
      </div>

      {savedSearches.length > 0 && (
        <Section title="Saved searches" action={<Link href="/searches/" className="text-sm text-brand-600 hover:underline">Manage →</Link>}>
          <div className="flex flex-wrap gap-2">
            {savedSearches.map((s) => <button key={s.id} className="btn-secondary" onClick={() => go(s.params)}>{s.name}</button>)}
          </div>
        </Section>
      )}

      <JobsBlock title="Latest jobs" params={{ sort: "date" }} href={{ sort: "date" }} />
      <JobsBlock title="Posted in the last 24 hours" params={{ sort: "date", postedWithinDays: 1 }} href={{ sort: "date", postedWithinDays: 1 }} />
      <JobsBlock title="Worldwide remote" params={{ sort: "date", worldwide: true }} href={{ sort: "date", worldwide: true }} />
      <JobsBlock title="Recently verified" params={{ sort: "verified", verifiedOnly: true }} href={{ sort: "verified", verifiedOnly: true }} />
      <JobsBlock title="High-paying opportunities" params={{ sort: "salary", salaryOnly: true, postedWithinDays: 30 }} href={{ sort: "salary", salaryOnly: true }} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Browse by industry" action={<Link href="/browse/" className="text-sm text-brand-600 hover:underline">All →</Link>}>
          <div className="card divide-y divide-slate-100 dark:divide-slate-800">
            {topIndustries.length ? topIndustries.map(([slug, n]) => (
              <button key={slug} onClick={() => go({ industries: [slug], sort: "date" })} className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                <span>{cats.find((c) => c.slug === slug)?.name ?? slug}</span><span className="text-slate-500">{n.toLocaleString()}</span>
              </button>
            )) : <p className="p-4 text-sm text-slate-500">No data yet.</p>}
          </div>
        </Section>
        <Section title="Browse by country" action={<Link href="/browse/" className="text-sm text-brand-600 hover:underline">All →</Link>}>
          <div className="card divide-y divide-slate-100 dark:divide-slate-800">
            {topCountries.length ? topCountries.map(([cc, n]) => (
              <button key={cc} onClick={() => go({ countries: [cc], sort: "date" })} className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                <span>{countryFlag(cc)} {countryName(cc)}</span><span className="text-slate-500">{n.toLocaleString()}</span>
              </button>
            )) : <p className="p-4 text-sm text-slate-500">No data yet.</p>}
          </div>
        </Section>
      </div>
    </div>
  );
}
