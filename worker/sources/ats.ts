// Direct employer career systems (public job-board APIs that companies publish themselves).
// Each returns the company's COMPLETE list of open roles, so jobs that disappear are marked closed.
import { getJson } from "../http";
import { crawlCareerPage } from "../jsonld";
import { decodeEntities } from "../../shared/text";
import type { RawJob, SalaryPeriod } from "../../shared/types";
import type { Connector, ConnectorResult } from "./types";

const titleCase = (s: string) => s.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

type Entry = string | { id: string; name?: string };
const norm = (e: Entry) => (typeof e === "string" ? { id: e, name: undefined } : e);

async function perCompany(ctx: { config: Record<string, any>; log: (...a: unknown[]) => void }, key: string, fn: (id: string, name?: string) => Promise<RawJob[]>): Promise<ConnectorResult> {
  const jobs: RawJob[] = [];
  const completeScopes: string[] = [];
  let requests = 0;
  for (const raw of (ctx.config[key] ?? []) as Entry[]) {
    const { id, name } = norm(raw);
    try {
      const list = await fn(id, name);
      requests++;
      for (const j of list) j.source_job_id = `${id}:${j.source_job_id}`;
      jobs.push(...list);
      completeScopes.push(`${id}:`);
    } catch (e) {
      ctx.log(`  ${id}: ${(e as Error).message}`);
    }
  }
  return { jobs, completeScopes, requests };
}

// ---------------------------------------------------------------------------------------------
// Greenhouse — https://developers.greenhouse.io/job-board.html
// ---------------------------------------------------------------------------------------------
export const greenhouse: Connector = {
  type: "greenhouse",
  label: "Greenhouse career boards",
  description: "Company career boards hosted on Greenhouse (boards.greenhouse.io/<token>). Add board tokens.",
  exampleConfig: { boards: ["stripe", "airbnb", { id: "gitlab", name: "GitLab" }] },
  run: (ctx) =>
    perCompany(ctx, "boards", async (board, name) => {
      const data = await getJson<any>(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs?content=true`);
      let company = name;
      if (!company) {
        try { company = (await getJson<any>(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}`)).name; } catch { company = titleCase(board); }
      }
      return (data.jobs ?? []).map((r: any): RawJob => ({
        source_job_id: String(r.id),
        title: r.title,
        company: company ?? titleCase(board),
        description_html: r.content ? decodeEntities(r.content) : null,
        location: r.location?.name ?? null,
        category: r.departments?.[0]?.name ?? null,
        posted_at: r.first_published ?? r.updated_at ?? null,
        apply_url: r.absolute_url ?? null,
        source_url: r.absolute_url ?? null,
        authoritative: true,
      }));
    }),
};

// ---------------------------------------------------------------------------------------------
// Lever — https://github.com/lever/postings-api
// ---------------------------------------------------------------------------------------------
const LEVER_INTERVAL: Record<string, SalaryPeriod> = { "per-year-salary": "year", "per-month-salary": "month", "per-week-salary": "week", "per-day-wage": "day", "per-hour-wage": "hour" };

export const lever: Connector = {
  type: "lever",
  label: "Lever career sites",
  description: "Company career sites hosted on Lever (jobs.lever.co/<company>). Add company slugs.",
  exampleConfig: { companies: ["leverdemo", { id: "palantir", name: "Palantir" }], region: "global" },
  run: (ctx) =>
    perCompany(ctx, "companies", async (company, name) => {
      const host = ctx.config.region === "eu" ? "api.eu.lever.co" : "api.lever.co";
      const data = await getJson<any[]>(`https://${host}/v0/postings/${encodeURIComponent(company)}?mode=json`);
      return data.map((r): RawJob => {
        const lists = (r.lists ?? []).map((l: any) => `<h3>${l.text}</h3><ul>${l.content}</ul>`).join("");
        const sr = r.salaryRange;
        return {
          source_job_id: r.id,
          title: r.text,
          company: name ?? titleCase(company),
          description_html: `${r.description ?? ""}${lists}${r.additional ?? ""}`,
          location: [r.categories?.location, ...(r.categories?.allLocations ?? []).filter((l: string) => l !== r.categories?.location)].filter(Boolean).join("; "),
          countries: r.country ? [String(r.country).toUpperCase()] : [],
          remote: r.workplaceType ? r.workplaceType === "remote" : null,
          employment_hint: r.categories?.commitment ? [r.categories.commitment] : [],
          category: r.categories?.department ?? r.categories?.team ?? null,
          salary_min: sr?.min ?? null,
          salary_max: sr?.max ?? null,
          salary_currency: sr?.currency ?? null,
          salary_period: sr ? LEVER_INTERVAL[sr.interval] ?? null : null,
          posted_at: r.createdAt ? new Date(r.createdAt).toISOString() : null,
          apply_url: r.applyUrl ?? r.hostedUrl ?? null,
          source_url: r.hostedUrl ?? null,
          authoritative: true,
        };
      });
    }),
};

// ---------------------------------------------------------------------------------------------
// Ashby — https://developers.ashbyhq.com/docs/public-job-posting-api
// ---------------------------------------------------------------------------------------------
const ASHBY_EMP: Record<string, string> = { FullTime: "full_time", PartTime: "part_time", Intern: "internship", Contract: "contract", Temporary: "temporary" };
const ASHBY_INT: Record<string, SalaryPeriod> = { "1 YEAR": "year", "1 MONTH": "month", "1 WEEK": "week", "1 DAY": "day", "1 HOUR": "hour" };

export const ashby: Connector = {
  type: "ashby",
  label: "Ashby career boards",
  description: "Company job boards hosted on Ashby (jobs.ashbyhq.com/<name>). Add board names.",
  exampleConfig: { boards: ["ashby", { id: "notion", name: "Notion" }] },
  run: (ctx) =>
    perCompany(ctx, "boards", async (board, name) => {
      const data = await getJson<any>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}?includeCompensation=true`);
      return (data.jobs ?? [])
        .filter((r: any) => r.isListed !== false)
        .map((r: any): RawJob => {
          const comp = (r.compensation?.summaryComponents ?? []).find((c: any) => c.compensationType === "Salary");
          const pa = r.address?.postalAddress ?? {};
          return {
            source_job_id: r.id,
            title: r.title,
            company: name ?? titleCase(board),
            description_html: r.descriptionHtml ?? null,
            description: r.descriptionHtml ? null : r.descriptionPlain ?? null,
            location: [r.location, ...(r.secondaryLocations ?? []).map((s: any) => s.location)].filter(Boolean).join("; "),
            city: pa.addressLocality ?? null,
            state: pa.addressRegion ?? null,
            remote: r.isRemote ?? (r.workplaceType ? r.workplaceType === "Remote" : null),
            employment_hint: r.employmentType ? [ASHBY_EMP[r.employmentType] ?? r.employmentType] : [],
            category: r.department ?? r.team ?? null,
            salary_min: comp?.minValue ?? null,
            salary_max: comp?.maxValue ?? null,
            salary_currency: comp?.currencyCode ?? null,
            salary_period: comp ? ASHBY_INT[comp.interval] ?? null : null,
            salary_text: r.compensation?.compensationTierSummary ?? null,
            posted_at: r.publishedAt ?? null,
            apply_url: r.applyUrl ?? r.jobUrl ?? null,
            source_url: r.jobUrl ?? null,
            authoritative: true,
          };
        });
    }),
};

// ---------------------------------------------------------------------------------------------
// SmartRecruiters — https://developers.smartrecruiters.com/docs/posting-api
// ---------------------------------------------------------------------------------------------
export const smartrecruiters: Connector = {
  type: "smartrecruiters",
  label: "SmartRecruiters career sites",
  description: "Company career sites on SmartRecruiters (jobs.smartrecruiters.com/<CompanyId>). Fetches details for up to `detailsPerRun` postings.",
  exampleConfig: { companies: ["Visa", "BoschGroup"], detailsPerRun: 60 },
  run: (ctx) => {
    let detailBudget = Number(ctx.config.detailsPerRun ?? 60);
    return perCompany(ctx, "companies", async (company, name) => {
      const all: any[] = [];
      for (let offset = 0; offset < 2000; offset += 100) {
        const page = await getJson<any>(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings?limit=100&offset=${offset}`);
        all.push(...(page.content ?? []));
        if ((page.content ?? []).length < 100) break;
      }
      const out: RawJob[] = [];
      for (const r of all) {
        let html: string | null = null;
        let applyUrl: string | null = null;
        if (detailBudget > 0) {
          detailBudget--;
          try {
            const d = await getJson<any>(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings/${r.id}`, { retries: 1 });
            const s = d.jobAd?.sections ?? {};
            html = [s.jobDescription, s.qualifications, s.additionalInformation].filter((x: any) => x?.text).map((x: any) => `<h3>${x.title ?? ""}</h3>${x.text}`).join("\n") || null;
            applyUrl = d.applyUrl ?? null;
          } catch { /* summary only */ }
        }
        const loc = r.location ?? {};
        out.push({
          source_job_id: String(r.id),
          title: r.name,
          company: r.company?.name ?? name ?? company,
          description_html: html,
          location: loc.fullLocation ?? [loc.city, loc.region, loc.country?.toUpperCase()].filter(Boolean).join(", "),
          city: loc.city ?? null,
          state: loc.region ?? null,
          countries: loc.country ? [String(loc.country).toUpperCase()] : [],
          remote: loc.remote ?? null,
          employment_hint: r.typeOfEmployment?.label ? [r.typeOfEmployment.label] : [],
          category: r.function?.label ?? r.department?.label ?? null,
          tags: r.experienceLevel?.label ? [r.experienceLevel.label] : [],
          posted_at: r.releasedDate ?? null,
          apply_url: applyUrl ?? `https://jobs.smartrecruiters.com/${company}/${r.id}`,
          source_url: `https://jobs.smartrecruiters.com/${company}/${r.id}`,
          authoritative: true,
        });
      }
      return out;
    });
  },
};

// ---------------------------------------------------------------------------------------------
// Workable — public widget API (apply.workable.com/<account>)
// ---------------------------------------------------------------------------------------------
export const workable: Connector = {
  type: "workable",
  label: "Workable career pages",
  description: "Company career pages on Workable (apply.workable.com/<account>). Add account subdomains.",
  exampleConfig: { accounts: ["workable"] },
  run: (ctx) =>
    perCompany(ctx, "accounts", async (account, name) => {
      const data = await getJson<any>(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(account)}?details=true`);
      return (data.jobs ?? []).map((r: any): RawJob => {
        const locs: any[] = r.locations ?? [];
        return {
          source_job_id: String(r.shortcode ?? r.id),
          title: r.title,
          company: name ?? data.name ?? titleCase(account),
          description_html: r.description ?? null,
          location: locs.length ? locs.map((l) => [l.city, l.region, l.country].filter(Boolean).join(", ")).join("; ") : [r.city, r.state, r.country].filter(Boolean).join(", "),
          city: r.city || locs[0]?.city || null,
          state: r.state || locs[0]?.region || null,
          countries: locs.map((l) => l.countryCode).filter(Boolean),
          remote: r.telecommuting ?? null,
          employment_hint: r.employment_type ? [r.employment_type] : [],
          category: r.function || r.department || r.industry || null,
          tags: [r.experience, r.education].filter(Boolean),
          posted_at: r.published_on ?? r.created_at ?? null,
          apply_url: r.application_url ?? r.url ?? null,
          source_url: r.url ?? r.shortlink ?? null,
          authoritative: true,
        };
      });
    }),
};

// ---------------------------------------------------------------------------------------------
// Recruitee — https://docs.recruitee.com/reference/offers (public careers API)
// ---------------------------------------------------------------------------------------------
export const recruitee: Connector = {
  type: "recruitee",
  label: "Recruitee career sites",
  description: "Company career sites on Recruitee (<company>.recruitee.com). Add company subdomains.",
  exampleConfig: { companies: ["recruitee"] },
  run: (ctx) =>
    perCompany(ctx, "companies", async (company, name) => {
      const data = await getJson<any>(`https://${encodeURIComponent(company)}.recruitee.com/api/offers/`);
      return (data.offers ?? []).map((r: any): RawJob => ({
        source_job_id: String(r.id),
        title: r.title,
        company: name ?? r.company_name ?? titleCase(company),
        description_html: `${r.description ?? ""}${r.requirements ? `<h3>Requirements</h3>${r.requirements}` : ""}`,
        location: r.location ?? [r.city, r.country].filter(Boolean).join(", "),
        city: r.city ?? null,
        state: r.state_name ?? null,
        countries: r.country_code ? [String(r.country_code).toUpperCase()] : [],
        remote: r.remote ?? null,
        employment_hint: r.employment_type_code ? [r.employment_type_code] : [],
        category: r.department ?? null,
        salary_min: r.salary?.min ? Number(r.salary.min) : null,
        salary_max: r.salary?.max ? Number(r.salary.max) : null,
        salary_currency: r.salary?.currency ?? null,
        salary_period: r.salary?.period ? ({ year: "year", month: "month", hour: "hour", week: "week", day: "day" } as Record<string, SalaryPeriod>)[r.salary.period] ?? null : null,
        posted_at: r.published_at ?? r.created_at ?? null,
        closing_at: r.close_at ?? null,
        apply_url: r.careers_apply_url ?? r.careers_url ?? null,
        source_url: r.careers_url ?? null,
        authoritative: true,
      }));
    }),
};

// ---------------------------------------------------------------------------------------------
// Any company career page that publishes schema.org JobPosting data (most modern career sites do).
// ---------------------------------------------------------------------------------------------
export const careerPages: Connector = {
  type: "career_pages",
  label: "Company career pages (schema.org)",
  description: "Reads schema.org JobPosting data from company career pages you list. Respects robots.txt.",
  exampleConfig: { pages: [{ url: "https://careers.example.com/jobs", company: "Example Ltd" }], maxLinksPerPage: 30 },
  async run(ctx) {
    const pages: { url: string; company?: string }[] = (ctx.config.pages ?? []).map((p: any) => (typeof p === "string" ? { url: p } : p));
    const jobs: RawJob[] = [];
    let requests = 0;
    for (const p of pages) {
      try {
        const list = await crawlCareerPage(p.url, Number(ctx.config.maxLinksPerPage ?? 30), ctx.log, p.company);
        requests++;
        jobs.push(...list);
      } catch (e) {
        ctx.log(`  ${p.url}: ${(e as Error).message}`);
      }
    }
    return { jobs, requests };
  },
};
