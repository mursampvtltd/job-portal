// schema.org JobPosting extraction (used by the career-page connector and by verification),
// plus a minimal robots.txt check so we only read pages site owners allow.
import * as cheerio from "cheerio";
import { getText, http, USER_AGENT } from "./http";
import type { RawJob, SalaryPeriod } from "../shared/types";

function asArray<T>(v: T | T[] | undefined | null): T[] {
  return v === undefined || v === null ? [] : Array.isArray(v) ? v : [v];
}

function isJobPosting(o: any): boolean {
  const t = o?.["@type"];
  return t === "JobPosting" || (Array.isArray(t) && t.includes("JobPosting"));
}

export function extractJobPostings(html: string): any[] {
  const $ = cheerio.load(html);
  const out: any[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text().trim();
    if (!raw) return;
    try {
      const data = JSON.parse(raw);
      const visit = (o: any) => {
        for (const x of asArray(o)) {
          if (!x || typeof x !== "object") continue;
          if (isJobPosting(x)) out.push(x);
          if (x["@graph"]) visit(x["@graph"]);
          if (x.mainEntity) visit(x.mainEntity);
          if (x.itemListElement) visit(asArray(x.itemListElement).map((i: any) => i.item ?? i));
        }
      };
      visit(data);
    } catch {
      /* malformed JSON-LD — ignore */
    }
  });
  return out;
}

const UNIT: Record<string, SalaryPeriod> = { HOUR: "hour", DAY: "day", WEEK: "week", MONTH: "month", YEAR: "year" };
const EMP: Record<string, string> = { FULL_TIME: "full_time", PART_TIME: "part_time", CONTRACTOR: "contract", TEMPORARY: "temporary", INTERN: "internship", PER_DIEM: "temporary", VOLUNTEER: "project_based" };

export function jobPostingToRaw(jp: any, pageUrl: string, fallbackCompany?: string): RawJob {
  const locs = asArray(jp.jobLocation).map((l: any) => l?.address ?? l).filter(Boolean);
  const addr = locs[0] ?? {};
  const country = typeof addr.addressCountry === "string" ? addr.addressCountry : addr.addressCountry?.name ?? null;
  const remote = String(jp.jobLocationType ?? "").toUpperCase().includes("TELECOMMUTE");
  const eligible = asArray(jp.applicantLocationRequirements).map((r: any) => r?.name ?? r).filter((x: any) => typeof x === "string");
  const sal = jp.baseSalary ?? jp.estimatedSalary;
  const val = sal?.value ?? {};
  const salMin = Number(val.minValue ?? (typeof val.value === "number" ? val.value : NaN));
  const salMax = Number(val.maxValue ?? (typeof val.value === "number" ? val.value : NaN));
  const id = typeof jp.identifier === "object" ? jp.identifier?.value : jp.identifier;
  const url = jp.url || pageUrl;
  return {
    source_job_id: String(id ?? url).slice(0, 400),
    title: String(jp.title ?? "").trim(),
    company: jp.hiringOrganization?.name ?? fallbackCompany ?? null,
    company_url: jp.hiringOrganization?.sameAs ?? jp.hiringOrganization?.url ?? null,
    description_html: jp.description ?? null,
    location: locs.map((a: any) => [a.addressLocality, a.addressRegion, typeof a.addressCountry === "string" ? a.addressCountry : a.addressCountry?.name].filter(Boolean).join(", ")).join("; ") || (remote ? "Remote" : null),
    city: addr.addressLocality ?? null,
    state: addr.addressRegion ?? null,
    countries: country && /^[A-Z]{2}$/i.test(country) ? [country.toUpperCase()] : [],
    remote: remote || null,
    remote_eligible_text: eligible.join(", ") || null,
    employment_hint: asArray(jp.employmentType).map((e: string) => EMP[String(e).toUpperCase()] ?? String(e)),
    category: typeof jp.occupationalCategory === "string" ? jp.occupationalCategory : jp.industry ?? null,
    tags: typeof jp.skills === "string" ? jp.skills.split(/,\s*/).slice(0, 20) : [],
    salary_min: Number.isFinite(salMin) && salMin > 0 ? salMin : null,
    salary_max: Number.isFinite(salMax) && salMax > 0 ? salMax : null,
    salary_currency: sal?.currency ?? null,
    salary_period: UNIT[String(val.unitText ?? sal?.unitText ?? "").toUpperCase()] ?? null,
    posted_at: jp.datePosted ?? null,
    closing_at: jp.validThrough ?? null,
    apply_url: url,
    source_url: pageUrl,
    authoritative: true,
  };
}

// ---------------------------------------------------------------------------------------------
// robots.txt
// ---------------------------------------------------------------------------------------------
const robotsCache = new Map<string, string[]>();

export async function robotsAllowed(url: string): Promise<boolean> {
  const u = new URL(url);
  let rules = robotsCache.get(u.origin);
  if (!rules) {
    rules = [];
    try {
      const res = await http(`${u.origin}/robots.txt`, { retries: 1, timeoutMs: 10000 });
      if (res.ok) {
        const body = await res.text();
        let applies = false;
        for (const line of body.split(/\r?\n/)) {
          const [k, ...rest] = line.split(":");
          const key = k.trim().toLowerCase();
          const v = rest.join(":").trim();
          if (key === "user-agent") applies = v === "*" || USER_AGENT.toLowerCase().includes(v.toLowerCase());
          else if (applies && key === "disallow" && v) rules.push(v);
        }
      }
    } catch {
      /* unreachable robots.txt → allowed */
    }
    robotsCache.set(u.origin, rules);
  }
  const path = u.pathname + u.search;
  return !rules.some((r) => path.startsWith(r.replace(/\*.*$/, "")));
}

/** Fetch a career page and return JobPostings found on it, following likely job links when the page has none. */
export async function crawlCareerPage(pageUrl: string, maxLinks: number, log: (...a: unknown[]) => void, company?: string): Promise<RawJob[]> {
  if (!(await robotsAllowed(pageUrl))) {
    log(`  robots.txt disallows ${pageUrl} — skipped`);
    return [];
  }
  const html = await getText(pageUrl, { headers: { Accept: "text/html" } });
  let postings = extractJobPostings(html).map((jp) => jobPostingToRaw(jp, pageUrl, company));
  if (postings.length) return postings;
  const $ = cheerio.load(html);
  const base = new URL(pageUrl);
  const links = new Set<string>();
  $("a[href]").each((_, a) => {
    try {
      const href = new URL($(a).attr("href")!, base);
      if (href.host === base.host && /\/(job|jobs|career|careers|position|positions|vacanc|opening|openings|role|roles)[s]?\//i.test(href.pathname) && href.pathname !== base.pathname) {
        href.hash = "";
        links.add(href.toString());
      }
    } catch {
      /* bad href */
    }
  });
  postings = [];
  for (const link of Array.from(links).slice(0, maxLinks)) {
    try {
      if (!(await robotsAllowed(link))) continue;
      const page = await getText(link, { headers: { Accept: "text/html" }, retries: 1 });
      for (const jp of extractJobPostings(page)) postings.push(jobPostingToRaw(jp, link, company));
    } catch (e) {
      log(`  ${link}: ${(e as Error).message}`);
    }
  }
  return postings;
}
