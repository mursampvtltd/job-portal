"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import DOMPurify from "dompurify";
import { ArrowLeft, Bookmark, BookmarkCheck, ExternalLink, ShieldCheck } from "lucide-react";
import { countryFlag, countryName } from "@shared/countries";
import { CAREER_LEVELS, EDUCATION_LEVELS, EMPLOYER_TYPES, EMPLOYMENT_TYPES, WORK_ARRANGEMENTS, labelOf } from "@shared/taxonomy";
import type { Job } from "@shared/types";
import { ErrorBox, Spinner, StatusBadge } from "@/components/ui";
import { fmtDate, hostOf, locationLabel, salaryLabel, timeAgo, usdMonthly } from "@/lib/format";
import { useCategories } from "@/lib/options";
import { useSavedJobs } from "@/lib/saved";
import { supabase } from "@/lib/supabase";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  if (children === null || children === undefined || children === "" || (Array.isArray(children) && !children.length)) return null;
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 border-b border-slate-100 py-2 text-sm last:border-0 dark:border-slate-800">
      <dt className="text-slate-500">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

const yesNo = (v: boolean | null) => (v === null ? "Not stated" : v ? "Yes" : "No");

function JobDetail() {
  const id = useSearchParams().get("id");
  const [job, setJob] = useState<Job | null>(null);
  const [dups, setDups] = useState<Pick<Job, "id" | "source_id" | "apply_url">[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const { saved, toggle } = useSavedJobs();
  const cats = useCategories();

  useEffect(() => {
    if (!id) return;
    supabase().from("jobs").select("*").eq("id", id).single().then(({ data, error }) => {
      if (error) setError(error.message);
      else setJob(data as Job);
    });
    supabase().from("jobs").select("id,source_id,apply_url").eq("duplicate_of", id).then(({ data }) => setDups((data ?? []) as any));
    supabase().from("saved_jobs").select("note").eq("job_id", id).maybeSingle().then(({ data }) => setNote((data as any)?.note ?? ""));
  }, [id]);

  const html = useMemo(() => {
    if (!job?.description_html) return null;
    return DOMPurify.sanitize(job.description_html, { FORBID_TAGS: ["style", "form", "input", "iframe", "img"], FORBID_ATTR: ["style", "onerror", "onclick"] });
  }, [job?.description_html]);

  if (!id) return <ErrorBox error="No job id given." />;
  if (error) return <ErrorBox error={error} />;
  if (!job) return <div className="flex justify-center py-16"><Spinner /></div>;

  const catName = (s: string) => cats.find((c) => c.slug === s)?.name ?? s;
  const salary = salaryLabel(job);
  const usd = usdMonthly(job);
  const isSaved = saved.has(job.id);

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/search/" className="btn-ghost -ml-2 mb-3"><ArrowLeft className="h-4 w-4" /> Back to search</Link>
      <div className="card p-6">
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold">{job.title}</h1>
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              {job.company_url ? <a className="hover:underline" href={job.company_url} target="_blank" rel="noopener noreferrer">{job.company}</a> : job.company ?? "Company not stated"} · {locationLabel(job)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <StatusBadge status={job.status} verifiedAt={job.last_verified_at} />
              {job.work_arrangements.map((w) => <span key={w} className="chip">{labelOf(WORK_ARRANGEMENTS, w)}</span>)}
              {job.employment_types.map((t) => <span key={t} className="chip">{labelOf(EMPLOYMENT_TYPES, t)}</span>)}
              {job.duplicate_of && <Link href={`/job/?id=${job.duplicate_of}`} className="chip bg-amber-50 text-amber-700">Duplicate — view original listing</Link>}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {job.apply_url && (
              <a href={job.apply_url} target="_blank" rel="noopener noreferrer nofollow" className="btn-primary px-5 py-2.5">
                Apply on {hostOf(job.apply_url)} <ExternalLink className="h-4 w-4" />
              </a>
            )}
            <button className="btn-secondary" onClick={() => toggle(job.id)}>
              {isSaved ? <><BookmarkCheck className="h-4 w-4 text-brand-600" /> Saved</> : <><Bookmark className="h-4 w-4" /> Save job</>}
            </button>
          </div>
        </div>
        {job.status !== "active" && job.status_reason && (
          <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">Status: {job.status_reason}</p>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {(job.responsibilities.length > 0 || job.qualifications.length > 0) && (
            <div className="card grid gap-6 p-6 md:grid-cols-2">
              {job.responsibilities.length > 0 && (
                <div><h2 className="mb-2 font-semibold">Responsibilities</h2><ul className="list-disc space-y-1 pl-5 text-sm">{job.responsibilities.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
              )}
              {job.qualifications.length > 0 && (
                <div><h2 className="mb-2 font-semibold">Qualifications</h2><ul className="list-disc space-y-1 pl-5 text-sm">{job.qualifications.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
              )}
            </div>
          )}
          <div className="card p-6">
            <h2 className="mb-3 font-semibold">Job description</h2>
            {html ? <div className="prose-job text-sm" dangerouslySetInnerHTML={{ __html: html }} /> : <div className="whitespace-pre-line text-sm">{job.description || "The source did not provide a description. Open the original listing for full details."}</div>}
            {["adzuna", "jooble"].includes(job.source_id) && <p className="mt-4 text-xs text-slate-500">This source provides a summary only — the full advert is on the original listing.</p>}
          </div>
        </div>

        <aside className="space-y-6">
          <div className="card p-5">
            <h2 className="mb-2 font-semibold">Overview</h2>
            <dl>
              <Row label="Salary">{salary ? <span className="font-medium text-emerald-700 dark:text-emerald-400">{salary}{usd && job.salary_currency !== "USD" ? <span className="block text-xs font-normal text-slate-500">{usd}</span> : null}</span> : "Not stated"}</Row>
              <Row label="Career level">{job.career_level ? labelOf(CAREER_LEVELS, job.career_level) : null}</Row>
              <Row label="Experience">{job.experience_min !== null ? `${job.experience_min}${job.experience_max ? `–${job.experience_max}` : "+"} years` : null}</Row>
              <Row label="Industry">{job.industries.map(catName).join(", ")}</Row>
              <Row label="Location">{job.countries.map((c) => `${countryFlag(c)} ${countryName(c)}`).join(", ") || job.location_raw}</Row>
              <Row label="Remote">{job.is_remote ? (job.remote_eligible.includes("WW") ? "Yes — worldwide" : job.remote_eligible.length ? `Yes — open to ${job.remote_eligible.map(countryName).join(", ")}` : "Yes") : "No"}</Row>
              <Row label="Visa sponsorship">{yesNo(job.visa_sponsorship)}</Row>
              <Row label="Relocation">{yesNo(job.relocation)}</Row>
              <Row label="Education">{job.education.map((e) => labelOf(EDUCATION_LEVELS, e)).join(", ")}</Row>
              <Row label="Certifications">{job.certifications.join(", ")}</Row>
              <Row label="Languages">{job.languages.join(", ")}</Row>
              <Row label="Employer type">{labelOf(EMPLOYER_TYPES, job.employer_type)}</Row>
            </dl>
          </div>
          {job.skills.length > 0 && (
            <div className="card p-5">
              <h2 className="mb-2 font-semibold">Skills</h2>
              <div className="flex flex-wrap gap-1.5">{job.skills.map((s) => <Link key={s} href={`/search/?skills=${encodeURIComponent(s)}`} className="chip hover:bg-brand-50">{s}</Link>)}</div>
            </div>
          )}
          <div className="card p-5">
            <h2 className="mb-2 flex items-center gap-1.5 font-semibold"><ShieldCheck className="h-4 w-4" /> Verification</h2>
            <dl>
              <Row label="Published">{job.posted_at ? `${fmtDate(job.posted_at)} (${timeAgo(job.posted_at)})` : "Not stated by source"}</Row>
              <Row label="Closing date">{job.closing_at ? fmtDate(job.closing_at) : "Not stated"}</Row>
              <Row label="Status"><StatusBadge status={job.status} /></Row>
              <Row label="Last verified">{job.last_verified_at ? `${fmtDate(job.last_verified_at)} (${timeAgo(job.last_verified_at)})` : "Not yet"}</Row>
              <Row label="Last checked">{job.last_checked_at ? timeAgo(job.last_checked_at) : "—"}</Row>
              <Row label="Check result">{job.status_reason}</Row>
              <Row label="Source">{job.source_id}{job.source_url && <> · <a className="text-brand-600 hover:underline" href={job.source_url} target="_blank" rel="noopener noreferrer">original listing</a></>}</Row>
              <Row label="First seen">{fmtDate(job.first_seen_at)}</Row>
              <Row label="Also listed on">{dups.length ? dups.map((d) => <a key={d.id} className="mr-2 text-brand-600 hover:underline" href={d.apply_url ?? "#"} target="_blank" rel="noopener noreferrer">{d.source_id}</a>) : null}</Row>
            </dl>
          </div>
          {isSaved && (
            <div className="card p-5">
              <h2 className="mb-2 font-semibold">My note</h2>
              <textarea className="input h-24" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => supabase().from("saved_jobs").update({ note }).eq("job_id", job.id)} placeholder="Private note (saved automatically)" />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex justify-center py-16"><Spinner /></div>}><JobDetail /></Suspense>;
}
