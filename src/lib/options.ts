"use client";
import { useEffect, useState } from "react";
import { ALL_COUNTRY_CODES, COUNTRY_REGION, GROUP_COUNTRIES, REGION_COUNTRIES, REGION_LABELS, SUBDIVISIONS, countryFlag, countryName } from "@shared/countries";
import { CATEGORY_SEED } from "@shared/taxonomy";
import type { Option } from "@/components/MultiSelect";
import { supabase } from "./supabase";

export const COUNTRY_OPTIONS: Option[] = ALL_COUNTRY_CODES.map((c) => ({ value: c, label: `${countryFlag(c)} ${countryName(c)}`, group: REGION_LABELS[COUNTRY_REGION[c]] }))
  .sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || a.label.slice(5).localeCompare(b.label.slice(5)));

export const COUNTRY_OPTIONS_FLAT: Option[] = ALL_COUNTRY_CODES.map((c) => ({ value: c, label: `${countryFlag(c)} ${countryName(c)}` })).sort((a, b) => countryName(a.value).localeCompare(countryName(b.value)));

export const REGION_OPTIONS: Option[] = [
  ...Object.keys(REGION_COUNTRIES).map((r) => ({ value: r, label: REGION_LABELS[r], group: "Regions" })),
  ...Object.keys(GROUP_COUNTRIES).map((r) => ({ value: r, label: REGION_LABELS[r], group: "Groups" })),
];

export const STATE_OPTIONS: Option[] = Object.entries(SUBDIVISIONS).flatMap(([cc, subs]) =>
  Object.values(subs).map((name) => ({ value: name, label: name, group: countryName(cc) })),
);

export interface CategoryRow {
  slug: string;
  name: string;
  parent_slug: string | null;
  keywords: string[];
  titles: string[];
  skills: string[];
  sort: number;
}

let catCache: CategoryRow[] | null = null;
export function useCategories(): CategoryRow[] {
  const fallback = CATEGORY_SEED.map((c, i) => ({ slug: c.slug, name: c.name, parent_slug: c.parent ?? null, keywords: c.keywords, titles: c.titles ?? [], skills: c.skills ?? [], sort: i * 10 }));
  const [cats, setCats] = useState<CategoryRow[]>(catCache ?? fallback);
  useEffect(() => {
    if (catCache) return;
    supabase().from("categories").select("*").order("sort").then(({ data }) => {
      if (data?.length) { catCache = data as CategoryRow[]; setCats(catCache); }
    });
  }, []);
  return cats;
}
export function invalidateCategories() { catCache = null; }

export function categoryOptions(cats: CategoryRow[]): Option[] {
  const top = cats.filter((c) => !c.parent_slug);
  const out: Option[] = [];
  for (const t of top) {
    out.push({ value: t.slug, label: t.name });
    for (const s of cats.filter((c) => c.parent_slug === t.slug)) out.push({ value: s.slug, label: `↳ ${s.name}` });
  }
  return out;
}

export function skillOptions(cats: CategoryRow[]): Option[] {
  const set = new Set<string>();
  for (const c of cats) for (const s of c.skills ?? []) set.add(s);
  return Array.from(set).sort().map((s) => ({ value: s, label: s }));
}

export async function suggest(field: "city" | "state" | "company" | "skill", q: string): Promise<string[]> {
  const { data } = await supabase().rpc("suggest_values", { field, q, lim: 15 });
  return ((data ?? []) as string[]).filter(Boolean);
}

export const tupleOptions = (list: readonly (readonly [string, string])[]): Option[] => list.map(([value, label]) => ({ value, label }));

let srcCache: Option[] | null = null;
export function useSourceOptions(): Option[] {
  const [opts, setOpts] = useState<Option[]>(srcCache ?? []);
  useEffect(() => {
    if (srcCache) return;
    supabase().from("sources").select("id,name").order("name").then(({ data }) => {
      srcCache = (data ?? []).map((s: any) => ({ value: s.id, label: s.name }));
      setOpts(srcCache);
    });
  }, []);
  return opts;
}
