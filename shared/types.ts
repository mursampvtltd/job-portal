export type JobStatus = "active" | "unverified" | "expired";
export type SalaryPeriod = "hour" | "day" | "week" | "month" | "year";

export interface Job {
  id: string;
  source_id: string;
  source_job_id: string;
  source_priority: number;
  fingerprint: string;
  duplicate_of: string | null;
  title: string;
  company: string | null;
  company_url: string | null;
  employer_type: string;
  description: string | null;
  description_html: string | null;
  responsibilities: string[];
  qualifications: string[];
  skills: string[];
  certifications: string[];
  languages: string[];
  education: string[];
  location_raw: string | null;
  city: string | null;
  state: string | null;
  countries: string[];
  regions: string[];
  is_remote: boolean;
  work_arrangements: string[];
  remote_eligible: string[];
  employment_types: string[];
  career_level: string | null;
  experience_min: number | null;
  experience_max: number | null;
  industries: string[];
  category_raw: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: SalaryPeriod | null;
  salary_min_usd_month: number | null;
  salary_max_usd_month: number | null;
  salary_text: string | null;
  visa_sponsorship: boolean | null;
  relocation: boolean | null;
  posted_at: string | null;
  closing_at: string | null;
  apply_url: string | null;
  source_url: string | null;
  status: JobStatus;
  status_reason: string | null;
  last_verified_at: string | null;
  last_checked_at: string | null;
  verify_fail_count: number;
  first_seen_at: string;
  last_seen_at: string;
}

/** What a connector returns before enrichment. Only fields present at the source are filled — nothing is invented. */
export interface RawJob {
  source_job_id: string;
  title: string;
  company?: string | null;
  company_url?: string | null;
  description_html?: string | null;
  description?: string | null;
  location?: string | null;
  city?: string | null;
  state?: string | null;
  countries?: string[];
  remote?: boolean | null;
  remote_eligible_text?: string | null;
  employment_hint?: string[];
  category?: string | null;
  tags?: string[];
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: SalaryPeriod | null;
  salary_text?: string | null;
  posted_at?: string | null;
  closing_at?: string | null;
  apply_url?: string | null;
  source_url?: string | null;
  employer_type?: string | null;
  /** true when the job came from the employer's own ATS/career feed */
  authoritative?: boolean;
  raw?: unknown;
}

export interface SearchParams {
  q?: string;              // keywords; supports AND / OR / NOT, "quoted phrases", -exclusion
  exclude?: string;        // comma/space separated words to exclude
  titleOnly?: boolean;
  countries?: string[];    // ISO2 job location
  regions?: string[];
  eligible?: string[];     // ISO2 where the candidate lives (remote eligibility)
  states?: string[];
  cities?: string[];
  worldwide?: boolean;     // only worldwide-remote
  remoteOnly?: boolean;
  industries?: string[];
  employmentTypes?: string[];
  workArrangements?: string[];
  careerLevels?: string[];
  expMin?: number;
  expMax?: number;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string; // currency of salaryMin/Max (converted via FX)
  salaryPeriod?: SalaryPeriod;
  salaryOnly?: boolean;    // only jobs that state a salary
  skills?: string[];
  certifications?: string[];
  education?: string[];
  languages?: string[];
  visa?: boolean;
  relocation?: boolean;
  employerTypes?: string[];
  companies?: string[];
  sources?: string[];
  postedWithinDays?: number;
  postedFrom?: string;
  postedTo?: string;
  closingAfter?: string;   // closes on/after date
  hasClosingDate?: boolean;
  statuses?: string[];     // default: active + unverified
  verifiedOnly?: boolean;
  hasApplyLink?: boolean;
  includeDuplicates?: boolean;
  sort?: "relevance" | "date" | "salary" | "closing" | "verified";
  page?: number;
  pageSize?: number;
}
