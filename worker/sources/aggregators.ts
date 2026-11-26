// Keyword / aggregator APIs: Adzuna, Jooble, USAJobs, Google Jobs (SerpApi), The Muse.
import { env } from "../env";
import { getJson } from "../http";
import { parseRelativeDate } from "../../shared/text";
import type { RawJob, SalaryPeriod } from "../../shared/types";
import { rotate, type Connector } from "./types";

const isAuthError = (e: unknown) => /HTTP 40[13]/.test((e as Error).message);

// ---------------------------------------------------------------------------------------------
// Adzuna — https://developer.adzuna.com/ (free key). Returns a description snippet; full ad is on the Apply link.
// ---------------------------------------------------------------------------------------------
export const ADZUNA_COUNTRIES = ["gb", "us", "au", "ca", "de", "fr", "in", "nl", "nz", "pl", "sg", "za", "at", "be", "br", "ch", "es", "it", "mx"];

export const adzuna: Connector = {
  type: "adzuna",
  label: "Adzuna",
  description: "Job search API for 19 countries (UK, US, AU, CA, DE, FR, IN, NL, NZ, PL, SG, ZA, AT, BE, BR, CH, ES, IT, MX). Combos of country × query × page are rotated across runs.",
  requiredEnv: ["ADZUNA_APP_ID", "ADZUNA_APP_KEY"],
  supportsQuery: true,
  exampleConfig: { countries: ["gb", "us", "au", "ca", "de", "nl", "sg", "in", "nz", "za"], queries: ["", "accountant", "finance", "remote"], pages: 2, maxRequests: 40, maxDaysOld: 3 },
  async run(ctx) {
    const id = env("ADZUNA_APP_ID", true)!;
    const key = env("ADZUNA_APP_KEY", true)!;
    const cfg = ctx.config;
    const countries: string[] = (ctx.country ? [ctx.country.toLowerCase()] : cfg.countries ?? ["gb", "us"])
      .map((c: string) => c.toLowerCase())
      .filter((c: string) => ADZUNA_COUNTRIES.includes(c));
    const manual = ctx.query !== undefined;
    const queries: string[] = manual ? [ctx.query!] : cfg.queries ?? [""];
    const pages = Number(cfg.pages ?? 1);
    const combos: { c: string; q: string; p: number }[] = [];
    for (const q of queries) for (const c of countries) for (let p = 1; p <= pages; p++) combos.push({ c, q, p });
    const { batch, next } = rotate(combos, manual ? {} : ctx.state, manual ? 30 : Number(cfg.maxRequests ?? 40));
    const jobs: RawJob[] = [];
    let requests = 0;
    for (const { c, q, p } of batch) {
      const params = new URLSearchParams({ app_id: id, app_key: key, results_per_page: "50", sort_by: "date", max_days_old: String(cfg.maxDaysOld ?? 3) });
      if (q) params.set("what", q);
      try {
        const data = await getJson<any>(`https://api.adzuna.com/v1/api/jobs/${c}/search/${p}?${params}`);
        requests++;
        for (const r of data.results ?? []) {
          const area: string[] = r.location?.area ?? [];
          const predicted = String(r.salary_is_predicted) === "1";
          const hasSalary = !predicted && (r.salary_min || r.salary_max);
          jobs.push({
            source_job_id: `${c}:${r.id}`,
            title: String(r.title ?? "").replace(/<\/?strong>/g, ""),
            company: r.company?.display_name ?? null,
            description: String(r.description ?? "").replace(/<\/?strong>/g, "") || null,
            location: r.location?.display_name ?? null,
            city: area.length >= 3 ? area[area.length - 1] : null,
            state: area.length >= 2 ? area[1] : null,
            countries: [c.toUpperCase()],
            employment_hint: [r.contract_time, r.contract_type].filter(Boolean),
            category: r.category?.label ?? null,
            // Adzuna "predicted" salaries are model estimates, not employer-stated → not stored.
            salary_min: hasSalary ? r.salary_min ?? null : null,
            salary_max: hasSalary ? r.salary_max ?? null : null,
            salary_period: hasSalary ? "year" : null,
            posted_at: r.created ?? null,
            apply_url: r.redirect_url ?? null,
            source_url: r.redirect_url ?? null,
            raw: { id: r.id, category: r.category?.tag },
          });
        }
      } catch (e) {
        ctx.log(`  adzuna ${c} "${q}" p${p}: ${(e as Error).message}`);
        if (isAuthError(e)) throw e;
      }
    }
    return { jobs, state: manual ? ctx.state : { ...ctx.state, cursor: next }, requests };
  },
};

// ---------------------------------------------------------------------------------------------
// Jooble — https://jooble.org/api/about (free key). Worldwide aggregator.
// ---------------------------------------------------------------------------------------------
export const jooble: Connector = {
  type: "jooble",
  label: "Jooble",
  description: "Worldwide job aggregator API (70+ countries). Keyword/location searches are rotated across runs.",
  requiredEnv: ["JOOBLE_API_KEY"],
  supportsQuery: true,
  exampleConfig: {
    searches: [
      { keywords: "accountant", location: "United Kingdom" },
      { keywords: "accountant", location: "United Arab Emirates" },
      { keywords: "remote accountant", location: "" },
      { keywords: "finance", location: "Australia" },
    ],
    pages: 1,
    maxRequests: 20,
  },
  async run(ctx) {
    const key = env("JOOBLE_API_KEY", true)!;
    const manual = ctx.query !== undefined;
    const searches: { keywords: string; location?: string }[] = manual
      ? [{ keywords: ctx.query!, location: ctx.country ?? "" }]
      : ctx.config.searches ?? [{ keywords: "", location: "" }];
    const pages = Number(ctx.config.pages ?? 1);
    const combos = searches.flatMap((s) => Array.from({ length: pages }, (_, i) => ({ ...s, page: i + 1 })));
    const { batch, next } = rotate(combos, manual ? {} : ctx.state, manual ? 5 : Number(ctx.config.maxRequests ?? 20));
    const jobs: RawJob[] = [];
    let requests = 0;
    for (const s of batch) {
      try {
        const data = await getJson<any>(`https://jooble.org/api/${key}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ keywords: s.keywords, location: s.location ?? "", page: String(s.page), ResultOnPage: "50" }),
        });
        requests++;
        for (const r of data.jobs ?? []) {
          jobs.push({
            source_job_id: String(r.id ?? r.link),
            title: r.title ?? "",
            company: r.company || null,
            description_html: r.snippet ?? null,
            location: r.location || s.location || null,
            employment_hint: r.type ? [r.type] : [],
            salary_text: r.salary || null,
            posted_at: r.updated ? (/ago|today|yesterday/i.test(r.updated) ? parseRelativeDate(r.updated) : r.updated) : null,
            apply_url: r.link ?? null,
            source_url: r.link ?? null,
            raw: { via: r.source },
          });
        }
      } catch (e) {
        ctx.log(`  jooble "${s.keywords}" @ "${s.location}": ${(e as Error).message}`);
        if (isAuthError(e)) throw e;
      }
    }
    return { jobs, state: manual ? ctx.state : { ...ctx.state, cursor: next }, requests };
  },
};

// ---------------------------------------------------------------------------------------------
// USAJobs — https://developer.usajobs.gov/ (free key; User-Agent must be the email you registered with).
// ---------------------------------------------------------------------------------------------
const USA_INTERVAL: Record<string, SalaryPeriod> = { PA: "year", "Per Year": "year", PH: "hour", "Per Hour": "hour", PD: "day", "Per Day": "day", PW: "week", "Per Week": "week", PM: "month", "Per Month": "month" };

export const usajobs: Connector = {
  type: "usajobs",
  label: "USAJobs",
  description: "Official US federal government vacancies.",
  requiredEnv: ["USAJOBS_API_KEY", "USAJOBS_EMAIL"],
  supportsQuery: true,
  exampleConfig: { keywords: ["", "accountant", "auditor", "financial"], datePosted: 3, maxPages: 3 },
  async run(ctx) {
    const key = env("USAJOBS_API_KEY", true)!;
    const email = env("USAJOBS_EMAIL", true)!;
    const manual = ctx.query !== undefined;
    const keywords: string[] = manual ? [ctx.query!] : ctx.config.keywords ?? [""];
    const { batch, next } = rotate(keywords, manual ? {} : ctx.state, manual ? 1 : Number(ctx.config.keywordsPerRun ?? 2));
    const jobs: RawJob[] = [];
    let requests = 0;
    for (const kw of batch) {
      for (let page = 1; page <= Number(ctx.config.maxPages ?? 3); page++) {
        const p = new URLSearchParams({ ResultsPerPage: "500", Page: String(page), DatePosted: String(ctx.config.datePosted ?? 3), SortField: "opendate", SortDirection: "desc" });
        if (kw) p.set("Keyword", kw);
        if (ctx.config.remoteOnly) p.set("RemoteIndicator", "True");
        let data: any;
        try {
          data = await getJson<any>(`https://data.usajobs.gov/api/search?${p}`, { headers: { Host: "data.usajobs.gov", "User-Agent": email, "Authorization-Key": key } });
          requests++;
        } catch (e) {
          ctx.log(`  usajobs "${kw}" p${page}: ${(e as Error).message}`);
          if (isAuthError(e)) throw e;
          break;
        }
        const items = data?.SearchResult?.SearchResultItems ?? [];
        for (const it of items) {
          const d = it.MatchedObjectDescriptor ?? {};
          const det = d.UserArea?.Details ?? {};
          const rem = d.PositionRemuneration?.[0];
          const locs: any[] = d.PositionLocation ?? [];
          const html = [
            det.JobSummary && `<h3>Summary</h3><p>${det.JobSummary}</p>`,
            det.MajorDuties?.length && `<h3>Duties</h3><ul>${det.MajorDuties.map((x: string) => `<li>${x}</li>`).join("")}</ul>`,
            d.QualificationSummary && `<h3>Qualifications</h3><p>${d.QualificationSummary}</p>`,
            det.Education && `<h3>Education</h3><p>${det.Education}</p>`,
            det.Requirements && `<h3>Requirements</h3><p>${det.Requirements}</p>`,
            det.WhoMayApply?.Name && `<p><strong>Who may apply:</strong> ${det.WhoMayApply.Name}</p>`,
          ].filter(Boolean).join("\n");
          const remote = det.RemoteIndicator === true || String(det.RemoteIndicator).toLowerCase() === "true";
          jobs.push({
            source_job_id: String(d.PositionID ?? it.MatchedObjectId),
            title: d.PositionTitle ?? "",
            company: [d.OrganizationName, d.DepartmentName].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" — ") || null,
            description_html: html || null,
            location: d.PositionLocationDisplay ?? locs.map((l) => l.LocationName).join("; "),
            city: locs[0]?.CityName?.split(",")[0] ?? null,
            state: locs[0]?.CountrySubDivisionCode ?? null,
            countries: locs.some((l) => /united states/i.test(l.CountryCode ?? "")) || !locs.length ? ["US"] : [],
            remote,
            remote_eligible_text: remote ? "United States" : null,
            employment_hint: [...(d.PositionSchedule ?? []).map((x: any) => x.Name), ...(d.PositionOfferingType ?? []).map((x: any) => x.Name)],
            category: d.JobCategory?.[0]?.Name ?? null,
            salary_min: rem?.MinimumRange ? Number(rem.MinimumRange) : null,
            salary_max: rem?.MaximumRange ? Number(rem.MaximumRange) : null,
            salary_currency: rem ? "USD" : null,
            salary_period: rem ? USA_INTERVAL[rem.RateIntervalCode] ?? null : null,
            posted_at: d.PublicationStartDate ?? null,
            closing_at: d.ApplicationCloseDate ?? null,
            apply_url: d.ApplyURI?.[0] ?? d.PositionURI ?? null,
            source_url: d.PositionURI ?? null,
            employer_type: "government",
            authoritative: true,
          });
        }
        if (items.length < 500) break;
      }
    }
    return { jobs, state: manual ? ctx.state : { ...ctx.state, cursor: next }, requests };
  },
};

// ---------------------------------------------------------------------------------------------
// Google Jobs via SerpApi — https://serpapi.com/google-jobs-api (paid key; free tier 100 searches/month).
// Google Jobs also surfaces LinkedIn, Indeed, Glassdoor etc. listings — the authorised way to include them.
// ---------------------------------------------------------------------------------------------
const AGGREGATOR_HOSTS = /linkedin|indeed|glassdoor|ziprecruiter|monster|jooble|talent\.com|simplyhired|bebee|jobrapido|adzuna|careerjet/i;

export const googleJobs: Connector = {
  type: "google_jobs",
  label: "Google Jobs (SerpApi)",
  description: "Google for Jobs results via SerpApi — includes listings from LinkedIn, Indeed, Glassdoor and company sites.",
  requiredEnv: ["SERPAPI_KEY"],
  supportsQuery: true,
  exampleConfig: { searches: [{ q: "senior accountant", location: "United Kingdom" }, { q: "remote accountant", location: "" }], maxRequests: 3, pagesPerSearch: 1 },
  async run(ctx) {
    const key = env("SERPAPI_KEY", true)!;
    const manual = ctx.query !== undefined;
    const searches: { q: string; location?: string }[] = manual ? [{ q: ctx.query!, location: ctx.country ?? "" }] : ctx.config.searches ?? [];
    const { batch, next } = rotate(searches, manual ? {} : ctx.state, manual ? 1 : Number(ctx.config.maxRequests ?? 3));
    const jobs: RawJob[] = [];
    let requests = 0;
    for (const s of batch) {
      let token: string | undefined;
      for (let page = 0; page < Number(ctx.config.pagesPerSearch ?? 1); page++) {
        const p = new URLSearchParams({ engine: "google_jobs", q: s.q, api_key: key, hl: "en" });
        if (s.location) p.set("location", s.location);
        if (token) p.set("next_page_token", token);
        let data: any;
        try {
          data = await getJson<any>(`https://serpapi.com/search.json?${p}`);
          requests++;
        } catch (e) {
          ctx.log(`  google_jobs "${s.q}": ${(e as Error).message}`);
          if (isAuthError(e)) throw e;
          break;
        }
        for (const r of data.jobs_results ?? []) {
          const opts: { title: string; link: string }[] = r.apply_options ?? [];
          const direct = opts.find((o) => !AGGREGATOR_HOSTS.test(o.link)) ?? opts[0];
          const highlights = (r.job_highlights ?? [])
            .map((h: any) => `<h3>${h.title ?? ""}</h3><ul>${(h.items ?? []).map((i: string) => `<li>${i}</li>`).join("")}</ul>`)
            .join("");
          const ext = r.detected_extensions ?? {};
          jobs.push({
            source_job_id: String(r.job_id ?? `${r.title}|${r.company_name}|${r.location}`).slice(0, 400),
            title: r.title ?? "",
            company: r.company_name ?? null,
            description_html: `<p>${String(r.description ?? "").replace(/\n/g, "<br>")}</p>${highlights}`,
            location: r.location ?? null,
            remote: ext.work_from_home === true ? true : null,
            employment_hint: ext.schedule_type ? [ext.schedule_type] : [],
            salary_text: ext.salary ?? null,
            posted_at: parseRelativeDate(ext.posted_at),
            apply_url: direct?.link ?? r.share_link ?? null,
            source_url: r.share_link ?? direct?.link ?? null,
            raw: { via: r.via, apply_options: opts.slice(0, 6) },
          });
        }
        token = data.serpapi_pagination?.next_page_token;
        if (!token) break;
      }
    }
    return { jobs, state: manual ? ctx.state : { ...ctx.state, cursor: next }, requests };
  },
};

// ---------------------------------------------------------------------------------------------
// The Muse — https://www.themuse.com/developers/api/v2 (key optional; raises the rate limit).
// ---------------------------------------------------------------------------------------------
export const themuse: Connector = {
  type: "themuse",
  label: "The Muse",
  description: "Jobs at well-known companies (US, UK, EU and remote). Public API; THEMUSE_API_KEY optional. Note: the site may block automated requests (HTTP 403) from cloud runners.",
  exampleConfig: { pages: 5, categories: ["Accounting", "Finance", "Data and Analytics", "Software Engineering"], levels: [] },
  async run(ctx) {
    const key = env("THEMUSE_API_KEY");
    const jobs: RawJob[] = [];
    let requests = 0;
    for (let page = 0; page < Number(ctx.config.pages ?? 5); page++) {
      const p = new URLSearchParams({ page: String(page), descending: "true" });
      for (const c of ctx.config.categories ?? []) p.append("category", c);
      for (const l of ctx.config.levels ?? []) p.append("level", l);
      if (key) p.set("api_key", key);
      const data = await getJson<any>(`https://www.themuse.com/api/public/jobs?${p}`);
      requests++;
      for (const r of data.results ?? []) {
        const locs: string[] = (r.locations ?? []).map((l: any) => l.name);
        const remote = locs.some((l) => /remote|flexible/i.test(l));
        jobs.push({
          source_job_id: String(r.id),
          title: r.name ?? "",
          company: r.company?.name ?? null,
          description_html: r.contents ?? null,
          location: locs.join("; ") || null,
          remote,
          remote_eligible_text: remote ? locs.join("; ") : null,
          category: r.categories?.[0]?.name ?? null,
          tags: (r.levels ?? []).map((l: any) => l.name),
          employment_hint: r.type ? [r.type] : [],
          posted_at: r.publication_date ?? null,
          apply_url: r.refs?.landing_page ?? null,
          source_url: r.refs?.landing_page ?? null,
        });
      }
      if (page + 1 >= Number(data.page_count ?? 0)) break;
    }
    return { jobs, requests };
  },
};
