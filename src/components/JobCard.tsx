"use client";
import Link from "next/link";
import { Bookmark, BookmarkCheck, Building2, Clock, ExternalLink, MapPin, Plane, Wallet } from "lucide-react";
import { CAREER_LEVELS, EMPLOYMENT_TYPES, labelOf } from "@shared/taxonomy";
import type { JobRow } from "@/lib/search";
import { flags, hostOf, locationLabel, salaryLabel, timeAgo, usdMonthly } from "@/lib/format";
import { useSavedJobs } from "@/lib/saved";
import { StatusBadge } from "./ui";

export function JobCard({ job, view = "list" }: { job: JobRow; view?: "list" | "grid" }) {
  const { saved, toggle } = useSavedJobs();
  const isSaved = saved.has(job.id);
  const salary = salaryLabel(job);
  const usd = usdMonthly(job);
  const detail = `/job/?id=${job.id}`;

  return (
    <article className={`card group flex flex-col p-4 transition hover:border-brand-300 hover:shadow-md ${view === "grid" ? "h-full" : ""}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link href={detail} className="block">
            <h3 className="font-semibold leading-snug text-slate-900 group-hover:text-brand-700 dark:text-slate-100">{job.title}</h3>
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />{job.company ?? "Company not stated"}</span>
            <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{flags(job.countries)} {locationLabel(job)}</span>
          </div>
        </div>
        <button onClick={() => toggle(job.id)} className="btn-ghost p-1.5" title={isSaved ? "Remove from saved" : "Save job"} aria-label="Save job">
          {isSaved ? <BookmarkCheck className="h-5 w-5 text-brand-600" /> : <Bookmark className="h-5 w-5" />}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <StatusBadge status={job.status} verifiedAt={job.last_verified_at} />
        {job.employment_types.slice(0, 2).map((t) => <span key={t} className="chip">{labelOf(EMPLOYMENT_TYPES, t)}</span>)}
        {job.career_level && <span className="chip">{labelOf(CAREER_LEVELS, job.career_level)}</span>}
        {job.experience_min !== null && <span className="chip">{job.experience_min}{job.experience_max ? `–${job.experience_max}` : "+"} yrs</span>}
        {job.visa_sponsorship && <span className="chip bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300"><Plane className="h-3 w-3" /> Visa sponsorship</span>}
        {job.relocation && <span className="chip bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300">Relocation</span>}
        {job.employer_type === "agency" && <span className="chip">Agency</span>}
      </div>

      {view === "list" && job.description && (
        <p className="mt-3 line-clamp-2 text-sm text-slate-600 dark:text-slate-400">{job.description}</p>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 text-xs text-slate-500">
        {salary && <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400"><Wallet className="h-3.5 w-3.5" />{salary}{usd && job.salary_currency !== "USD" ? ` (${usd})` : ""}</span>}
        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />Posted {timeAgo(job.posted_at ?? job.first_seen_at)}</span>
        <span>via {job.source_id}</span>
        {job.apply_url && (
          <a href={job.apply_url} target="_blank" rel="noopener noreferrer nofollow" className="ml-auto inline-flex items-center gap-1 font-medium text-brand-600 hover:underline">
            Apply on {hostOf(job.apply_url)} <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </article>
  );
}

export function JobList({ jobs, view = "list" }: { jobs: JobRow[]; view?: "list" | "grid" }) {
  return (
    <div className={view === "grid" ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "space-y-3"}>
      {jobs.map((j) => <JobCard key={j.id} job={j} view={view} />)}
    </div>
  );
}
