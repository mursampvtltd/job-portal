"use client";
import { Search, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { parseNaturalQuery } from "@shared/nlparse";
import type { SearchParams } from "@shared/types";
import { aiParse } from "@/lib/api";

export function useAiPreference(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(false);
  useEffect(() => { try { setV(localStorage.getItem("gjp-ai") === "1"); } catch { /* private mode */ } }, []);
  return [v, (x: boolean) => { setV(x); try { localStorage.setItem("gjp-ai", x ? "1" : "0"); } catch { /* ignore */ } }];
}

/**
 * Keyword box. Plain keywords / Boolean expressions go straight to search.
 * Sentences ("remote senior accountant jobs in UK paying at least…") are converted into filters.
 */
export function SearchBar({ initial = "", onSearch, big = false }: { initial?: string; onSearch: (p: SearchParams, notes: string[]) => void; big?: boolean }) {
  const [text, setText] = useState(initial);
  const [smart, setSmart] = useState(true);
  const [useAi] = useAiPreference();
  const [busy, setBusy] = useState(false);
  useEffect(() => setText(initial), [initial]);

  const looksNatural = (s: string) => s.trim().split(/\s+/).length >= 4 && !/\b(AND|OR|NOT)\b|["()]/.test(s);

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    const s = text.trim();
    if (smart && looksNatural(s)) {
      setBusy(true);
      try {
        if (useAi) {
          try {
            const r = await aiParse(s);
            onSearch(r.params, ["AI: " + (r.notes?.join(" · ") || "converted to filters")]);
            return;
          } catch (err) {
            // fall back to the built-in parser
            const r = parseNaturalQuery(s);
            onSearch(r.params, [`AI unavailable (${(err as Error).message}) — used built-in parser`, ...r.notes]);
            return;
          }
        }
        const r = parseNaturalQuery(s);
        onSearch(r.params, r.notes);
      } finally {
        setBusy(false);
      }
    } else onSearch({ q: s || undefined, sort: s ? "relevance" : "date" }, []);
  }

  return (
    <form onSubmit={submit} className="w-full">
      <div className={`flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 shadow-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20 dark:border-slate-700 dark:bg-slate-900 ${big ? "py-2" : "py-1"}`}>
        <Search className="h-5 w-5 shrink-0 text-slate-400" />
        <input
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-slate-400 ${big ? "py-2 text-base" : "py-1.5 text-sm"}`}
          placeholder='Job title, skills or a sentence — e.g. "remote senior accountant in UK or UAE, 3-5 years, at least USD 1500 monthly"'
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="button" title="Understand natural-language queries" onClick={() => setSmart((s) => !s)}
          className={`btn px-2 py-1 text-xs ${smart ? "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300" : "text-slate-400"}`}>
          <Sparkles className="h-4 w-4" /> <span className="hidden sm:inline">Smart</span>
        </button>
        <button className="btn-primary" disabled={busy}>{busy ? "…" : "Search"}</button>
      </div>
      <p className="mt-1.5 text-xs text-slate-500">
        Boolean: <code>accountant AND (remote OR hybrid) NOT intern</code>, <code>"senior accountant" -bookkeeper</code>. Smart mode turns sentences into filters.
      </p>
    </form>
  );
}
