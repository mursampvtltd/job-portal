"use client";
import { ChevronDown, RotateCcw } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CURRENCIES } from "@shared/salary";
import { CAREER_LEVELS, CERTIFICATIONS, EDUCATION_LEVELS, EMPLOYER_TYPES, EMPLOYMENT_TYPES, LANGUAGES, POSTED_WITHIN, WORK_ARRANGEMENTS } from "@shared/taxonomy";
import type { SearchParams } from "@shared/types";
import { COUNTRY_OPTIONS, COUNTRY_OPTIONS_FLAT, REGION_OPTIONS, STATE_OPTIONS, categoryOptions, skillOptions, suggest, tupleOptions, useCategories, useSourceOptions } from "@/lib/options";
import { MultiSelect } from "./MultiSelect";
import { Toggle } from "./ui";

function Group({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-200 py-3 last:border-0 dark:border-slate-800">
      <button type="button" className="flex w-full items-center justify-between text-sm font-semibold" onClick={() => setOpen((o) => !o)}>
        {title} <ChevronDown className={`h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="mt-3 space-y-3">{children}</div>}
    </div>
  );
}

const num = (v: string) => (v === "" ? undefined : Number(v));

export function FilterPanel({ value, onChange, onReset }: { value: SearchParams; onChange: (p: SearchParams) => void; onReset: () => void }) {
  const cats = useCategories();
  const set = <K extends keyof SearchParams>(k: K, v: SearchParams[K]) => onChange({ ...value, [k]: v, page: 1 });
  const sourceOptions = useSourceOptions();

  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Filters</h2>
        <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={onReset}><RotateCcw className="h-3.5 w-3.5" /> Reset</button>
      </div>

      <Group title="Location">
        <MultiSelect label="Job location — countries" options={COUNTRY_OPTIONS} value={value.countries} onChange={(v) => set("countries", v)} placeholder="Worldwide" />
        <MultiSelect label="Regions" options={REGION_OPTIONS} value={value.regions} onChange={(v) => set("regions", v)} />
        <MultiSelect label="States / provinces" options={STATE_OPTIONS} value={value.states} onChange={(v) => set("states", v)} suggest={(q) => suggest("state", q)} allowCustom />
        <MultiSelect label="Cities" options={[]} value={value.cities} onChange={(v) => set("cities", v)} suggest={(q) => suggest("city", q)} allowCustom placeholder="Type a city…" />
        <MultiSelect label="I live in (remote eligibility)" options={COUNTRY_OPTIONS_FLAT} value={value.eligible} onChange={(v) => set("eligible", v)} placeholder="Not set" />
        <Toggle checked={Boolean(value.worldwide)} onChange={(v) => set("worldwide", v || undefined)} label="Worldwide remote only" />
        <Toggle checked={Boolean(value.remoteOnly)} onChange={(v) => set("remoteOnly", v || undefined)} label="Remote jobs only" />
      </Group>

      <Group title="Role">
        <MultiSelect label="Industry / profession" options={categoryOptions(cats)} value={value.industries} onChange={(v) => set("industries", v)} />
        <MultiSelect label="Career level" options={tupleOptions(CAREER_LEVELS)} value={value.careerLevels} onChange={(v) => set("careerLevels", v)} />
        <div>
          <span className="label">Experience (years)</span>
          <div className="flex gap-2">
            <input className="input" type="number" min={0} max={40} placeholder="Min" value={value.expMin ?? ""} onChange={(e) => set("expMin", num(e.target.value))} />
            <input className="input" type="number" min={0} max={40} placeholder="Max" value={value.expMax ?? ""} onChange={(e) => set("expMax", num(e.target.value))} />
          </div>
        </div>
        <Toggle checked={Boolean(value.titleOnly)} onChange={(v) => set("titleOnly", v || undefined)} label="Match keywords in job title only" />
      </Group>

      <Group title="Employment">
        <MultiSelect label="Employment type" options={tupleOptions(EMPLOYMENT_TYPES)} value={value.employmentTypes} onChange={(v) => set("employmentTypes", v)} />
        <MultiSelect label="Work arrangement" options={tupleOptions(WORK_ARRANGEMENTS)} value={value.workArrangements} onChange={(v) => set("workArrangements", v)} />
      </Group>

      <Group title="Salary">
        <div className="flex gap-2">
          <input className="input" type="number" min={0} placeholder="Min" value={value.salaryMin ?? ""} onChange={(e) => set("salaryMin", num(e.target.value))} />
          <input className="input" type="number" min={0} placeholder="Max" value={value.salaryMax ?? ""} onChange={(e) => set("salaryMax", num(e.target.value))} />
        </div>
        <div className="flex gap-2">
          <select className="input" value={value.salaryCurrency ?? "USD"} onChange={(e) => set("salaryCurrency", e.target.value)}>
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className="input" value={value.salaryPeriod ?? "month"} onChange={(e) => set("salaryPeriod", e.target.value as SearchParams["salaryPeriod"])}>
            <option value="hour">per hour</option><option value="day">per day</option><option value="week">per week</option><option value="month">per month</option><option value="year">per year</option>
          </select>
        </div>
        <p className="text-xs text-slate-500">Converted with daily exchange rates. Jobs that don’t state a salary are excluded when a salary filter is set.</p>
        <Toggle checked={Boolean(value.salaryOnly)} onChange={(v) => set("salaryOnly", v || undefined)} label="Only jobs that state a salary" />
      </Group>

      <Group title="Requirements" defaultOpen={false}>
        <MultiSelect label="Skills" options={skillOptions(cats)} value={value.skills} onChange={(v) => set("skills", v)} suggest={(q) => suggest("skill", q)} allowCustom />
        <MultiSelect label="Education" options={tupleOptions(EDUCATION_LEVELS)} value={value.education} onChange={(v) => set("education", v)} />
        <MultiSelect label="Certifications" options={CERTIFICATIONS.map((c) => ({ value: c, label: c }))} value={value.certifications} onChange={(v) => set("certifications", v)} />
        <MultiSelect label="Languages required" options={LANGUAGES.map((c) => ({ value: c, label: c }))} value={value.languages} onChange={(v) => set("languages", v)} />
        <Toggle checked={Boolean(value.visa)} onChange={(v) => set("visa", v || undefined)} label="Visa sponsorship offered" />
        <Toggle checked={Boolean(value.relocation)} onChange={(v) => set("relocation", v || undefined)} label="Relocation support offered" />
      </Group>

      <Group title="Employer" defaultOpen={false}>
        <MultiSelect label="Employer type" options={tupleOptions(EMPLOYER_TYPES)} value={value.employerTypes} onChange={(v) => set("employerTypes", v)} />
        <MultiSelect label="Companies" options={[]} value={value.companies} onChange={(v) => set("companies", v)} suggest={(q) => suggest("company", q)} allowCustom placeholder="Type a company…" />
        <MultiSelect label="Sources" options={sourceOptions} value={value.sources} onChange={(v) => set("sources", v)} />
      </Group>

      <Group title="Dates & status">
        <div>
          <span className="label">Posted within</span>
          <select className="input" value={value.postedWithinDays ?? ""} onChange={(e) => set("postedWithinDays", num(e.target.value))}>
            <option value="">Any time</option>
            {POSTED_WITHIN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          <div className="flex-1"><span className="label">From</span><input className="input" type="date" value={value.postedFrom ?? ""} onChange={(e) => set("postedFrom", e.target.value || undefined)} /></div>
          <div className="flex-1"><span className="label">To</span><input className="input" type="date" value={value.postedTo ?? ""} onChange={(e) => set("postedTo", e.target.value || undefined)} /></div>
        </div>
        <div><span className="label">Closing on/after</span><input className="input" type="date" value={value.closingAfter ?? ""} onChange={(e) => set("closingAfter", e.target.value || undefined)} /></div>
        <Toggle checked={Boolean(value.hasClosingDate)} onChange={(v) => set("hasClosingDate", v || undefined)} label="Has a closing date" />
        <MultiSelect label="Status" options={[{ value: "active", label: "Active (verified)" }, { value: "unverified", label: "Unverified" }, { value: "expired", label: "Expired / closed" }]} value={value.statuses} onChange={(v) => set("statuses", v)} placeholder="Active + Unverified" />
        <Toggle checked={Boolean(value.verifiedOnly)} onChange={(v) => set("verifiedOnly", v || undefined)} label="Verified employers/links only" />
        <Toggle checked={Boolean(value.hasApplyLink)} onChange={(v) => set("hasApplyLink", v || undefined)} label="Application link available" />
        <Toggle checked={Boolean(value.includeDuplicates)} onChange={(v) => set("includeDuplicates", v || undefined)} label="Show duplicates" />
      </Group>
    </div>
  );
}
