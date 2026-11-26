"use client";
import { buildTsQuery } from "@shared/query";
import { DEFAULT_FX, PERIOD_TO_MONTH } from "@shared/salary";
import type { Job, SearchParams } from "@shared/types";
import { supabase } from "./supabase";

export type JobRow = Job & { rank?: number };

let fxCache: Record<string, number> | null = null;
export async function getFx(): Promise<Record<string, number>> {
  if (fxCache) return fxCache;
  const { data } = await supabase().from("fx_rates").select("currency,per_usd");
  fxCache = { ...DEFAULT_FX };
  for (const r of (data ?? []) as { currency: string; per_usd: number }[]) fxCache[r.currency] = Number(r.per_usd);
  return fxCache;
}

/** Converts UI params into the JSON the search_jobs() SQL function expects. */
export async function toRpcParams(p: SearchParams): Promise<Record<string, unknown>> {
  const fx = await getFx();
  const out: Record<string, unknown> = { ...p };
  delete out.q; delete out.exclude; delete out.salaryMin; delete out.salaryMax; delete out.salaryCurrency; delete out.salaryPeriod;
  const tsq = buildTsQuery(p.q, p.exclude);
  if (tsq) out.tsq = tsq;
  const cur = p.salaryCurrency ?? "USD";
  const per = p.salaryPeriod ?? "month";
  const toUsdM = (v: number) => (v / (fx[cur] ?? 1)) * PERIOD_TO_MONTH[per];
  if (p.salaryMin) out.salaryMinUsd = Math.round(toUsdM(p.salaryMin));
  if (p.salaryMax) out.salaryMaxUsd = Math.round(toUsdM(p.salaryMax));
  // Remote eligibility: jobs open to my country OR to anyone worldwide
  if (p.eligible?.length) out.eligible = Array.from(new Set([...p.eligible, "WW"]));
  for (const [k, v] of Object.entries(out)) if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete out[k];
  return out;
}

export async function searchJobs(p: SearchParams): Promise<{ jobs: JobRow[]; total: number }> {
  const params = await toRpcParams(p);
  const { data, error } = await supabase().rpc("search_jobs", { p: params });
  if (error) throw new Error(error.message.includes("tsquery") ? "Could not understand the keyword expression. Check quotes and brackets." : error.message);
  const rows = (data ?? []) as { job: JobRow; total: number }[];
  return { jobs: rows.map((r) => r.job), total: rows[0]?.total ?? 0 };
}

export async function recordHistory(p: SearchParams, total: number) {
  const { page: _p, pageSize: _s, ...rest } = p;
  await supabase().from("search_history").insert({ query: p.q ?? null, params: rest, result_count: total });
}

// ------------------------------------------------------------------------------------
// URL <-> params
// ------------------------------------------------------------------------------------
const ARRAY_KEYS = ["countries", "regions", "eligible", "states", "cities", "industries", "employmentTypes", "workArrangements", "careerLevels", "skills", "certifications", "education", "languages", "employerTypes", "companies", "sources", "statuses"] as const;
const NUM_KEYS = ["expMin", "expMax", "salaryMin", "salaryMax", "postedWithinDays", "page", "pageSize"] as const;
const BOOL_KEYS = ["titleOnly", "worldwide", "remoteOnly", "salaryOnly", "visa", "relocation", "hasClosingDate", "verifiedOnly", "hasApplyLink", "includeDuplicates"] as const;
const STR_KEYS = ["q", "exclude", "salaryCurrency", "salaryPeriod", "postedFrom", "postedTo", "closingAfter", "sort"] as const;

export function paramsToQuery(p: SearchParams): string {
  const u = new URLSearchParams();
  for (const k of STR_KEYS) if (p[k]) u.set(k, String(p[k]));
  for (const k of NUM_KEYS) if (p[k] !== undefined && p[k] !== null && !Number.isNaN(p[k])) u.set(k, String(p[k]));
  for (const k of BOOL_KEYS) if (p[k]) u.set(k, "1");
  for (const k of ARRAY_KEYS) if (p[k]?.length) u.set(k, p[k]!.join(","));
  return u.toString();
}

export function queryToParams(qs: URLSearchParams): SearchParams {
  const p: SearchParams = {};
  for (const k of STR_KEYS) { const v = qs.get(k); if (v) (p as any)[k] = v; }
  for (const k of NUM_KEYS) { const v = qs.get(k); if (v !== null && v !== "") (p as any)[k] = Number(v); }
  for (const k of BOOL_KEYS) if (qs.get(k) === "1") (p as any)[k] = true;
  for (const k of ARRAY_KEYS) { const v = qs.get(k); if (v) (p as any)[k] = v.split(",").filter(Boolean); }
  return p;
}

export function countActiveFilters(p: SearchParams): number {
  let n = 0;
  for (const k of ARRAY_KEYS) if (p[k]?.length) n++;
  for (const k of BOOL_KEYS) if (p[k]) n++;
  for (const k of ["expMin", "expMax", "salaryMin", "salaryMax", "postedWithinDays", "postedFrom", "postedTo", "closingAfter", "exclude"] as const) if (p[k]) n++;
  return n;
}
