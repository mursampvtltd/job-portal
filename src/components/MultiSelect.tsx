"use client";
import { ChevronDown, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export interface Option {
  value: string;
  label: string;
  group?: string;
}

/** Searchable multi-select. With `suggest`, also allows free-text values fetched as you type. */
export function MultiSelect({
  label, options, value, onChange, placeholder = "Any", suggest, allowCustom = false,
}: {
  label: string;
  options: Option[];
  value: string[] | undefined;
  onChange: (v: string[]) => void;
  placeholder?: string;
  suggest?: (q: string) => Promise<string[]>;
  allowCustom?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  const selected = value ?? [];

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  useEffect(() => {
    if (!suggest || q.length < 2) { setRemote([]); return; }
    const t = setTimeout(() => suggest(q).then(setRemote).catch(() => setRemote([])), 250);
    return () => clearTimeout(t);
  }, [q, suggest]);

  const all = useMemo<Option[]>(() => {
    const extra = remote.filter((r) => !options.some((o) => o.value === r)).map((r) => ({ value: r, label: r }));
    const custom = selected.filter((s) => !options.some((o) => o.value === s) && !extra.some((e) => e.value === s)).map((s) => ({ value: s, label: s }));
    return [...options, ...extra, ...custom];
  }, [options, remote, selected]);

  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    return all.filter((o) => !ql || o.label.toLowerCase().includes(ql) || o.value.toLowerCase() === ql).slice(0, 300);
  }, [all, q]);

  const labelFor = (v: string) => all.find((o) => o.value === v)?.label ?? v;
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);

  return (
    <div className="relative" ref={ref}>
      <span className="label">{label}</span>
      <button type="button" onClick={() => setOpen((o) => !o)} className="input flex min-h-[38px] items-center gap-1 text-left">
        <span className="flex flex-1 flex-wrap gap-1">
          {selected.length === 0 && <span className="text-slate-400">{placeholder}</span>}
          {selected.slice(0, 3).map((v) => (
            <span key={v} className="chip bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-100">
              {labelFor(v)}
              <X className="h-3 w-3 cursor-pointer" onClick={(e) => { e.stopPropagation(); toggle(v); }} />
            </span>
          ))}
          {selected.length > 3 && <span className="chip">+{selected.length - 3}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[220px] rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <div className="p-2">
            <input autoFocus className="input" placeholder="Type to search…" value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && allowCustom && q.trim()) { e.preventDefault(); if (!selected.includes(q.trim())) onChange([...selected, q.trim()]); setQ(""); } }} />
          </div>
          <ul className="max-h-64 overflow-auto py-1 text-sm">
            {allowCustom && q.trim() && !filtered.some((o) => o.label.toLowerCase() === q.trim().toLowerCase()) && (
              <li><button type="button" className="w-full px-3 py-1.5 text-left text-brand-600 hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => { onChange([...selected, q.trim()]); setQ(""); }}>Add “{q.trim()}”</button></li>
            )}
            {filtered.map((o, i) => (
              <li key={o.value}>
                {o.group && (i === 0 || filtered[i - 1].group !== o.group) && <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase text-slate-400">{o.group}</div>}
                <label className="flex cursor-pointer items-center gap-2 px-3 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                  <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} />
                  <span className="truncate">{o.label}</span>
                </label>
              </li>
            ))}
            {!filtered.length && <li className="px-3 py-2 text-slate-400">No matches</li>}
          </ul>
          {selected.length > 0 && (
            <div className="border-t border-slate-200 p-2 text-right dark:border-slate-700">
              <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => onChange([])}>Clear</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
