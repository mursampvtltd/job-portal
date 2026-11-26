import { countryFlag, countryName } from "@shared/countries";
import { formatSalaryRange, formatMoney } from "@shared/salary";
import type { Job } from "@shared/types";

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 0) return new Date(iso).toLocaleDateString();
  if (d < 3600) return `${Math.max(1, Math.round(d / 60))}m ago`;
  if (d < 86400) return `${Math.round(d / 3600)}h ago`;
  if (d < 86400 * 30) return `${Math.round(d / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function locationLabel(j: Pick<Job, "city" | "state" | "countries" | "location_raw" | "is_remote" | "remote_eligible">): string {
  const parts: string[] = [];
  if (j.city) parts.push(j.city);
  if (j.state && j.state !== j.city) parts.push(j.state);
  if (j.countries?.length) parts.push(j.countries.slice(0, 3).map((c) => countryName(c)).join(" / ") + (j.countries.length > 3 ? ` +${j.countries.length - 3}` : ""));
  if (!parts.length && j.location_raw && !(j.is_remote && /^remote\b/i.test(j.location_raw))) parts.push(j.location_raw);
  if (j.is_remote) {
    const el = j.remote_eligible ?? [];
    const label = el.includes("WW") ? "Remote · Worldwide" : el.length ? `Remote · ${el.length > 4 ? `${el.length} countries` : el.map(countryName).join(", ")}` : "Remote";
    return parts.length ? `${label} (${parts.join(", ")})` : label;
  }
  return parts.join(", ") || "Location not stated";
}

export function flags(codes: string[] | null | undefined): string {
  return (codes ?? []).slice(0, 4).map(countryFlag).join(" ");
}

export function salaryLabel(j: Pick<Job, "salary_min" | "salary_max" | "salary_currency" | "salary_period" | "salary_text">): string | null {
  return formatSalaryRange(j.salary_min, j.salary_max, j.salary_currency, j.salary_period) ?? (j.salary_text || null);
}

export function usdMonthly(j: Pick<Job, "salary_min_usd_month" | "salary_max_usd_month">): string | null {
  const a = j.salary_min_usd_month, b = j.salary_max_usd_month;
  if (!a && !b) return null;
  if (a && b && a !== b) return `≈ ${formatMoney(a, "USD")}–${formatMoney(b, "USD")}/mo`;
  return `≈ ${formatMoney((b ?? a)!, "USD")}/mo`;
}

export function hostOf(url: string | null | undefined): string {
  if (!url) return "";
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return ""; }
}
