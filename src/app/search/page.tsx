"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, Filter, Grid2X2, List, Radar, Save, X } from "lucide-react";
import { suggestRelated } from "@shared/nlparse";
import type { SearchParams } from "@shared/types";
import { FilterPanel } from "@/components/FilterPanel";
import { JobList } from "@/components/JobCard";
import { SearchBar } from "@/components/SearchBar";
import { Empty, ErrorBox, Spinner } from "@/components/ui";
import { dispatchWorkflow } from "@/lib/api";
import { exportCsv, exportXlsx } from "@/lib/export";
import { countActiveFilters, paramsToQuery, queryToParams, recordHistory, searchJobs, type JobRow } from "@/lib/search";
import { supabase } from "@/lib/supabase";

const PAGE_SIZES = [25, 50, 100];

function SearchPage() {
  const router = useRouter();
  const pathname = usePathname();
  const qs = useSearchParams();
  const params = queryToParams(new URLSearchParams(qs.toString()));
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [view, setView] = useState<"list" | "grid">("list");
  const [showFilters, setShowFilters] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const lastHistory = useRef("");
  const key = qs.toString();

  useEffect(() => { try { const v = localStorage.getItem("gjp-view"); if (v === "grid" || v === "list") setView(v); } catch { /* ignore */ } }, []);

  const update = useCallback((p: SearchParams) => {
    router.push(`${pathname}?${paramsToQuery(p)}`, { scroll: false });
  }, [router, pathname]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const p = { pageSize: 25, page: 1, ...params };
    searchJobs(p)
      .then((r) => {
        if (cancelled) return;
        setJobs(r.jobs);
        setTotal(r.total);
        const histKey = paramsToQuery({ ...p, page: undefined, pageSize: undefined, sort: undefined });
        if (histKey && histKey !== lastHistory.current && (p.page ?? 1) === 1) { lastHistory.current = histKey; recordHistory(p, r.total).catch(() => {}); }
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const related = suggestRelated(params.q);

  async function saveSearch() {
    const name = prompt("Name this search", params.q || "My search");
    if (!name) return;
    const { page: _p, ...rest } = params;
    const { error } = await supabase().from("saved_searches").insert({ name, params: rest });
    setMsg(error ? error.message : `Saved “${name}”`);
  }

  async function exportAll(kind: "csv" | "xlsx") {
    setMsg("Preparing export…");
    try {
      const all: JobRow[] = [];
      for (let pg = 1; pg <= 20; pg++) {
        const r = await searchJobs({ ...params, page: pg, pageSize: 200 });
        all.push(...r.jobs);
        if (all.length >= r.total || r.jobs.length < 200) break;
      }
      if (kind === "csv") exportCsv(all); else await exportXlsx(all);
      setMsg(`Exported ${all.length} jobs`);
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function liveSearch() {
    if (!params.q) { setMsg("Enter keywords first — live search queries the job APIs for them."); return; }
    setMsg("Starting live search on GitHub Actions…");
    try {
      const country = params.countries?.length === 1 ? params.countries[0].toLowerCase() : undefined;
      const r = await dispatchWorkflow("discover", { query: params.q, country });
      setMsg(r.message + " New jobs appear here in 2–5 minutes.");
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  const activeFilters = countActiveFilters(params);

  return (
    <div>
      <h1 className="mb-4 text-2xl font-semibold">Search jobs</h1>
      <SearchBar initial={params.q ?? ""} onSearch={(p, n) => { setNotes(n); update({ ...(n.length ? p : { ...params, ...p }), page: 1 }); }} />

      {notes.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-medium text-violet-700 dark:text-violet-300">Understood as:</span>
          {notes.map((n) => <span key={n} className="chip bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300">{n}</span>)}
          <button className="ml-1 text-slate-400 hover:text-slate-600" onClick={() => setNotes([])} aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {related.titles.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500">Related titles:</span>
          {related.titles.map((t) => (
            <button key={t} className="chip hover:bg-brand-50 hover:text-brand-700" onClick={() => update({ ...params, q: `"${t}"`, page: 1 })}>{t}</button>
          ))}
          {related.categories.length > 0 && !params.industries?.length && (
            <button className="chip bg-brand-50 text-brand-700" onClick={() => update({ ...params, industries: related.categories.slice(0, 2), page: 1 })}>Filter by category: {related.categories.slice(0, 2).join(", ")}</button>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[300px_1fr]">
        <div className={`${showFilters ? "block" : "hidden"} lg:block`}>
          <FilterPanel value={params} onChange={update} onReset={() => { setNotes([]); update({ q: params.q }); }} />
        </div>

        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button className="btn-secondary lg:hidden" onClick={() => setShowFilters((s) => !s)}><Filter className="h-4 w-4" /> Filters{activeFilters ? ` (${activeFilters})` : ""}</button>
            <div className="text-sm text-slate-600 dark:text-slate-400">{loading ? "Searching…" : `${total.toLocaleString()} job${total === 1 ? "" : "s"}`}</div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <select className="input w-auto py-1.5" value={params.sort ?? (params.q ? "relevance" : "date")} onChange={(e) => update({ ...params, sort: e.target.value as SearchParams["sort"], page: 1 })}>
                <option value="relevance">Most relevant</option>
                <option value="date">Newest</option>
                <option value="salary">Highest salary</option>
                <option value="closing">Closing soon</option>
                <option value="verified">Recently verified</option>
              </select>
              <div className="flex rounded-lg border border-slate-300 dark:border-slate-700">
                {(["list", "grid"] as const).map((v) => (
                  <button key={v} className={`px-2 py-1.5 ${view === v ? "bg-slate-100 dark:bg-slate-800" : ""}`} onClick={() => { setView(v); try { localStorage.setItem("gjp-view", v); } catch { /* ignore */ } }} aria-label={`${v} view`}>
                    {v === "list" ? <List className="h-4 w-4" /> : <Grid2X2 className="h-4 w-4" />}
                  </button>
                ))}
              </div>
              <button className="btn-secondary" onClick={saveSearch}><Save className="h-4 w-4" /> Save search</button>
              <button className="btn-secondary" onClick={() => exportAll("xlsx")}><Download className="h-4 w-4" /> Excel</button>
              <button className="btn-secondary" onClick={() => exportAll("csv")}>CSV</button>
              <button className="btn-secondary" title="Query the job APIs right now for these keywords" onClick={liveSearch}><Radar className="h-4 w-4" /> Live search</button>
            </div>
          </div>
          {msg && <div className="mb-3 flex items-center justify-between rounded-lg bg-brand-50 p-2 text-sm text-brand-700 dark:bg-brand-900/40 dark:text-brand-100">{msg}<button onClick={() => setMsg(null)}><X className="h-4 w-4" /></button></div>}
          <ErrorBox error={error} />
          {loading ? (
            <div className="flex justify-center py-16"><Spinner /></div>
          ) : jobs.length ? (
            <JobList jobs={jobs} view={view} />
          ) : (
            !error && (
              <Empty title="No matching jobs yet">
                Try fewer filters, a broader keyword, or click <strong>Live search</strong> to fetch fresh results from the job APIs.
              </Empty>
            )
          )}

          {pages > 1 && !loading && (
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm">
              <button className="btn-secondary" disabled={page <= 1} onClick={() => update({ ...params, page: page - 1 })}>Previous</button>
              <span>Page {page} of {pages.toLocaleString()}</span>
              <button className="btn-secondary" disabled={page >= pages} onClick={() => update({ ...params, page: page + 1 })}>Next</button>
              <select className="input w-auto py-1.5" value={pageSize} onChange={(e) => update({ ...params, pageSize: Number(e.target.value), page: 1 })}>
                {PAGE_SIZES.map((s) => <option key={s} value={s}>{s} / page</option>)}
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex justify-center py-16"><Spinner /></div>}><SearchPage /></Suspense>;
}
