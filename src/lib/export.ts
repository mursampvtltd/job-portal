"use client";
import writeXlsxFile from "write-excel-file";
import { countryName } from "@shared/countries";
import type { Job } from "@shared/types";
import { locationLabel, salaryLabel } from "./format";

const COLUMNS: [string, (j: Job) => string | number | null][] = [
  ["Title", (j) => j.title],
  ["Company", (j) => j.company],
  ["Location", (j) => locationLabel(j)],
  ["Countries", (j) => j.countries.map(countryName).join(", ")],
  ["Remote", (j) => (j.is_remote ? "Yes" : "No")],
  ["Open to (remote)", (j) => j.remote_eligible.map((c) => (c === "WW" ? "Worldwide" : countryName(c))).join(", ")],
  ["Work arrangement", (j) => j.work_arrangements.join(", ")],
  ["Employment type", (j) => j.employment_types.join(", ")],
  ["Career level", (j) => j.career_level],
  ["Experience (years)", (j) => (j.experience_min !== null ? `${j.experience_min}${j.experience_max ? `-${j.experience_max}` : "+"}` : null)],
  ["Industries", (j) => j.industries.join(", ")],
  ["Salary (as stated)", (j) => salaryLabel(j)],
  ["Salary min USD/month", (j) => j.salary_min_usd_month],
  ["Salary max USD/month", (j) => j.salary_max_usd_month],
  ["Visa sponsorship", (j) => (j.visa_sponsorship === null ? "" : j.visa_sponsorship ? "Yes" : "No")],
  ["Relocation", (j) => (j.relocation === null ? "" : j.relocation ? "Yes" : "No")],
  ["Skills", (j) => j.skills.join(", ")],
  ["Posted", (j) => j.posted_at?.slice(0, 10) ?? null],
  ["Closing", (j) => j.closing_at?.slice(0, 10) ?? null],
  ["Status", (j) => j.status],
  ["Last verified", (j) => j.last_verified_at?.slice(0, 10) ?? null],
  ["Source", (j) => j.source_id],
  ["Apply link", (j) => j.apply_url],
];

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function exportCsv(jobs: Job[], name = "jobs") {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [COLUMNS.map(([h]) => esc(h)).join(","), ...jobs.map((j) => COLUMNS.map(([, f]) => esc(f(j))).join(","))];
  download(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }), `${name}-${new Date().toISOString().slice(0, 10)}.csv`);
}

export async function exportXlsx(jobs: Job[], name = "jobs") {
  const header = COLUMNS.map(([h]) => ({ value: h, fontWeight: "bold" as const }));
  const rows = jobs.map((j) =>
    COLUMNS.map(([, f]) => {
      const v = f(j);
      return typeof v === "number" ? { type: Number, value: v } : { type: String, value: v ?? "" };
    }),
  );
  const blob = (await writeXlsxFile([header, ...rows] as any, { columns: COLUMNS.map(([h]) => ({ width: Math.min(Math.max(h.length + 4, 14), 50) })) })) as unknown as Blob;
  download(blob, `${name}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
