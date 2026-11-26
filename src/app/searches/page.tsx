"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Play, Trash2 } from "lucide-react";
import type { SearchParams } from "@shared/types";
import { Empty, Section, Spinner } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { countActiveFilters, paramsToQuery, searchJobs } from "@/lib/search";
import { supabase } from "@/lib/supabase";

interface Saved { id: string; name: string; params: SearchParams; created_at: string; last_run_at: string | null; last_count: number | null }
interface Hist { id: number; query: string | null; params: SearchParams; result_count: number | null; created_at: string }

function describe(p: SearchParams): string {
  const parts: string[] = [];
  if (p.q) parts.push(`“${p.q}”`);
  if (p.countries?.length) parts.push(p.countries.join(", "));
  if (p.worldwide) parts.push("worldwide remote");
  const n = countActiveFilters(p) - (p.countries?.length ? 1 : 0) - (p.worldwide ? 1 : 0);
  if (n > 0) parts.push(`+${n} filter${n > 1 ? "s" : ""}`);
  return parts.join(" · ") || "All jobs";
}

export default function Searches() {
  const [saved, setSaved] = useState<Saved[] | null>(null);
  const [hist, setHist] = useState<Hist[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  const load = () => {
    supabase().from("saved_searches").select("*").order("created_at", { ascending: false }).then(({ data }) => setSaved((data ?? []) as Saved[]));
    supabase().from("search_history").select("*").order("created_at", { ascending: false }).limit(100).then(({ data }) => setHist((data ?? []) as Hist[]));
  };
  useEffect(load, []);

  // Show how many jobs each saved search matches now, and how many are new in the last 24h
  useEffect(() => {
    for (const s of saved ?? []) {
      searchJobs({ ...s.params, page: 1, pageSize: 1, postedWithinDays: 1 }).then((r) => setCounts((c) => ({ ...c, [s.id]: r.total }))).catch(() => {});
    }
  }, [saved]);

  async function remove(id: string) {
    if (!confirm("Delete this saved search?")) return;
    await supabase().from("saved_searches").delete().eq("id", id);
    load();
  }
  async function rename(s: Saved) {
    const name = prompt("Rename search", s.name);
    if (!name) return;
    await supabase().from("saved_searches").update({ name }).eq("id", s.id);
    load();
  }
  async function clearHistory() {
    if (!confirm("Clear all search history?")) return;
    await supabase().from("search_history").delete().gte("id", 0);
    load();
  }
  const open = async (s: Saved) => {
    await supabase().from("saved_searches").update({ last_run_at: new Date().toISOString() }).eq("id", s.id);
  };

  if (!saved) return <div className="flex justify-center py-16"><Spinner /></div>;

  return (
    <div>
      <h1 className="text-2xl font-semibold">Saved searches & history</h1>
      <Section title={`Saved searches (${saved.length})`}>
        {saved.length ? (
          <div className="card divide-y divide-slate-100 dark:divide-slate-800">
            {saved.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <button className="font-medium hover:underline" onClick={() => rename(s)} title="Rename">{s.name}</button>
                  <div className="text-xs text-slate-500">{describe(s.params)} · saved {timeAgo(s.created_at)}{s.last_run_at ? ` · opened ${timeAgo(s.last_run_at)}` : ""}</div>
                </div>
                {counts[s.id] !== undefined && <span className="chip bg-emerald-50 text-emerald-700">{counts[s.id]} new in 24h</span>}
                <Link className="btn-primary" href={`/search/?${paramsToQuery(s.params)}`} onClick={() => open(s)}><Play className="h-4 w-4" /> Run</Link>
                <button className="btn-ghost" onClick={() => remove(s.id)} aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        ) : <Empty title="No saved searches">Run a search and click “Save search”.</Empty>}
      </Section>

      <Section title="Search history" action={hist.length ? <button className="btn-ghost text-xs" onClick={clearHistory}>Clear history</button> : null}>
        {hist.length ? (
          <div className="card divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {hist.map((h) => (
              <Link key={h.id} href={`/search/?${paramsToQuery(h.params)}`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="truncate">{describe(h.params)}</span>
                <span className="shrink-0 text-xs text-slate-500">{h.result_count ?? 0} results · {timeAgo(h.created_at)}</span>
              </Link>
            ))}
          </div>
        ) : <Empty title="No searches yet" />}
      </Section>
    </div>
  );
}
