// Public job boards / feeds (no keys): Remotive, Remote OK, We Work Remotely, Arbeitnow, Himalayas, Jobicy, generic RSS/Atom.
import { XMLParser } from "fast-xml-parser";
import { getJson, getText } from "../http";
import { decodeEntities } from "../../shared/text";
import type { RawJob } from "../../shared/types";
import type { Connector } from "./types";

// ---------------------------------------------------------------------------------------------
// Remotive — https://remotive.com/api-documentation. Keep to ≤4 requests/day; credit Remotive (source link shown on each job).
// ---------------------------------------------------------------------------------------------
export const remotive: Connector = {
  type: "remotive",
  label: "Remotive",
  description: "Remote jobs (public API, no key). Please keep to about 4 requests per day.",
  supportsQuery: true,
  exampleConfig: { categories: [], limit: 1000 },
  async run(ctx) {
    const cats: string[] = ctx.config.categories?.length ? ctx.config.categories : [""];
    const jobs: RawJob[] = [];
    let requests = 0;
    for (const cat of cats) {
      const p = new URLSearchParams();
      if (cat) p.set("category", cat);
      if (ctx.query) p.set("search", ctx.query);
      if (ctx.config.limit) p.set("limit", String(ctx.config.limit));
      const data = await getJson<any>(`https://remotive.com/api/remote-jobs?${p}`);
      requests++;
      for (const r of data.jobs ?? []) {
        jobs.push({
          source_job_id: String(r.id),
          title: r.title,
          company: r.company_name ?? null,
          description_html: r.description ?? null,
          location: r.candidate_required_location ? `Remote (${r.candidate_required_location})` : "Remote",
          remote: true,
          remote_eligible_text: r.candidate_required_location ?? null,
          employment_hint: r.job_type ? [r.job_type] : [],
          category: r.category ?? null,
          tags: r.tags ?? [],
          salary_text: r.salary || null,
          posted_at: r.publication_date ?? null,
          apply_url: r.url ?? null,
          source_url: r.url ?? null,
        });
      }
    }
    return { jobs, requests };
  },
};

// ---------------------------------------------------------------------------------------------
// Remote OK — https://remoteok.com/api. Terms: link back to Remote OK as the source.
// ---------------------------------------------------------------------------------------------
export const remoteok: Connector = {
  type: "remoteok",
  label: "Remote OK",
  description: "Latest remote jobs from Remote OK (public API, no key).",
  exampleConfig: {},
  async run() {
    const data = await getJson<any[]>("https://remoteok.com/api");
    const jobs: RawJob[] = [];
    for (const r of data) {
      if (!r || !r.id || !r.position) continue; // first element is the legal notice
      const hasSal = Boolean(r.salary_min || r.salary_max);
      jobs.push({
        source_job_id: String(r.id),
        title: r.position,
        company: r.company ?? null,
        description_html: r.description ?? null,
        location: r.location ? `Remote (${r.location})` : "Remote",
        remote: true,
        remote_eligible_text: r.location || null,
        tags: r.tags ?? [],
        salary_min: r.salary_min || null,
        salary_max: r.salary_max || null,
        salary_currency: hasSal ? "USD" : null,
        salary_period: hasSal ? "year" : null,
        posted_at: r.date ?? (r.epoch ? new Date(r.epoch * 1000).toISOString() : null),
        apply_url: r.apply_url || r.url || null,
        source_url: r.url ?? null,
      });
    }
    return { jobs, requests: 1 };
  },
};

// ---------------------------------------------------------------------------------------------
// RSS / Atom helpers
// ---------------------------------------------------------------------------------------------
// processEntities off: feeds embed lots of HTML entities; we decode them ourselves (avoids the parser's expansion limit)
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_", textNodeName: "#text", cdataPropName: "#cdata", processEntities: false, htmlEntities: false });

function txt(v: any): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "string" || typeof v === "number") return decodeEntities(String(v)).trim();
  if (Array.isArray(v)) return txt(v[0]);
  return txt(v["#cdata"] ?? v["#text"] ?? v["@_href"] ?? "");
}

export function parseFeed(body: string): Record<string, any>[] {
  const doc = xml.parse(body);
  const items = doc?.rss?.channel?.item ?? doc?.feed?.entry ?? doc?.["rdf:RDF"]?.item ?? [];
  return (Array.isArray(items) ? items : [items]).filter(Boolean);
}

// ---------------------------------------------------------------------------------------------
// We Work Remotely — public RSS feeds.
// ---------------------------------------------------------------------------------------------
export const weworkremotely: Connector = {
  type: "weworkremotely",
  label: "We Work Remotely",
  description: "Remote jobs from We Work Remotely RSS feeds.",
  exampleConfig: {
    feeds: [
      "https://weworkremotely.com/remote-jobs.rss",
      "https://weworkremotely.com/categories/remote-customer-support-jobs.rss",
    ],
  },
  async run(ctx) {
    const feeds: string[] = ctx.config.feeds ?? ["https://weworkremotely.com/remote-jobs.rss"];
    const jobs: RawJob[] = [];
    const seen = new Set<string>();
    let requests = 0;
    for (const url of feeds) {
      try {
        const items = parseFeed(await getText(url, { headers: { Accept: "application/rss+xml, application/xml" } }));
        requests++;
        for (const it of items) {
          const link = txt(it.link) || txt(it.guid);
          if (!link || seen.has(link)) continue;
          seen.add(link);
          const full = txt(it.title);
          const idx = full.indexOf(":");
          const company = idx > 0 ? full.slice(0, idx).trim() : null;
          const title = idx > 0 ? full.slice(idx + 1).trim() : full;
          const region = txt(it.region);
          jobs.push({
            source_job_id: link.replace(/^https?:\/\/[^/]+/, ""),
            title,
            company,
            description_html: txt(it.description) || null,
            location: region ? `Remote (${region})` : "Remote",
            remote: true,
            remote_eligible_text: [region, txt(it.country)].filter(Boolean).join(", ") || null,
            category: txt(it.category) || null,
            tags: txt(it.skills) ? txt(it.skills).split(/,\s*/) : [],
            employment_hint: txt(it.type) ? [txt(it.type)] : [],
            posted_at: txt(it.pubDate) || null,
            closing_at: txt(it.expires_at) || null,
            apply_url: link,
            source_url: link,
          });
        }
      } catch (e) {
        ctx.log(`  wwr ${url}: ${(e as Error).message}`);
      }
    }
    return { jobs, requests };
  },
};

// ---------------------------------------------------------------------------------------------
// Arbeitnow — https://www.arbeitnow.com/api/job-board-api (Europe-focused, many visa-sponsorship roles).
// ---------------------------------------------------------------------------------------------
export const arbeitnow: Connector = {
  type: "arbeitnow",
  label: "Arbeitnow",
  description: "European jobs incl. visa-sponsorship and remote roles (public API, no key).",
  exampleConfig: { pages: 3 },
  async run(ctx) {
    const jobs: RawJob[] = [];
    let requests = 0;
    for (let page = 1; page <= Number(ctx.config.pages ?? 3); page++) {
      const data = await getJson<any>(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
      requests++;
      for (const r of data.data ?? []) {
        jobs.push({
          source_job_id: String(r.slug),
          title: r.title,
          company: r.company_name ?? null,
          description_html: r.description ?? null,
          location: r.remote ? `Remote${r.location ? ` (${r.location})` : ""}` : r.location ?? null,
          remote: Boolean(r.remote),
          tags: r.tags ?? [],
          employment_hint: r.job_types ?? [],
          posted_at: r.created_at ? new Date(r.created_at * 1000).toISOString() : null,
          apply_url: r.url ?? null,
          source_url: r.url ?? null,
        });
      }
      if (!data.links?.next) break;
    }
    return { jobs, requests };
  },
};

// ---------------------------------------------------------------------------------------------
// Himalayas — https://himalayas.app/api (remote jobs, public).
// ---------------------------------------------------------------------------------------------
export const himalayas: Connector = {
  type: "himalayas",
  label: "Himalayas",
  description: "Remote jobs with location restrictions and seniority (public API, no key).",
  exampleConfig: { maxPages: 10 },
  async run(ctx) {
    const jobs: RawJob[] = [];
    let requests = 0;
    for (let page = 0; page < Number(ctx.config.maxPages ?? 10); page++) {
      const data = await getJson<any>(`https://himalayas.app/jobs/api?limit=20&offset=${page * 20}`);
      requests++;
      const list = data.jobs ?? [];
      for (const r of list) {
        const restrictions: string[] = r.locationRestrictions ?? [];
        const currency = r.currency ?? r.salaryCurrency ?? null;
        const hasSal = Boolean(currency && (r.minSalary || r.maxSalary));
        jobs.push({
          source_job_id: String(r.guid ?? r.applicationLink ?? `${r.companySlug}-${r.title}`),
          title: r.title,
          company: r.companyName ?? null,
          description_html: r.description ?? r.excerpt ?? null,
          location: restrictions.length ? `Remote (${restrictions.join(", ")})` : "Remote (Worldwide)",
          remote: true,
          remote_eligible_text: restrictions.length ? restrictions.join(", ") : "Worldwide",
          employment_hint: r.employmentType ? [r.employmentType] : [],
          category: (r.categories ?? [])[0] ?? null,
          tags: [...(r.categories ?? []), ...(r.seniority ?? [])],
          salary_min: hasSal ? r.minSalary ?? null : null,
          salary_max: hasSal ? r.maxSalary ?? null : null,
          salary_currency: hasSal ? currency : null,
          salary_period: hasSal ? "year" : null,
          posted_at: r.pubDate ? new Date(r.pubDate * (r.pubDate < 1e12 ? 1000 : 1)).toISOString() : null,
          closing_at: r.expiryDate ? new Date(r.expiryDate * (r.expiryDate < 1e12 ? 1000 : 1)).toISOString() : null,
          apply_url: r.applicationLink ?? null,
          source_url: r.applicationLink ?? null,
          employer_type: null,
        });
      }
      if (list.length < 20) break;
    }
    return { jobs, requests };
  },
};

// ---------------------------------------------------------------------------------------------
// Jobicy — https://jobicy.com/jobs-rss-feed (remote jobs API, public).
// ---------------------------------------------------------------------------------------------
export const jobicy: Connector = {
  type: "jobicy",
  label: "Jobicy",
  description: "Remote jobs with region & industry (public API, no key). Optional geo/industry/tag filters.",
  supportsQuery: true,
  exampleConfig: { count: 100, geo: "", industry: "", tag: "" },
  async run(ctx) {
    const p = new URLSearchParams({ count: String(ctx.config.count ?? 100) });
    if (ctx.config.geo) p.set("geo", ctx.config.geo);
    if (ctx.config.industry) p.set("industry", ctx.config.industry);
    const tag = ctx.query ?? ctx.config.tag;
    if (tag) p.set("tag", tag);
    const data = await getJson<any>(`https://jobicy.com/api/v2/remote-jobs?${p}`);
    const jobs: RawJob[] = [];
    for (const r of data.jobs ?? []) {
      const hasSal = Boolean(r.salaryCurrency && (r.annualSalaryMin || r.annualSalaryMax));
      jobs.push({
        source_job_id: String(r.id),
        title: r.jobTitle,
        company: r.companyName ?? null,
        description_html: r.jobDescription ?? r.jobExcerpt ?? null,
        location: r.jobGeo ? `Remote (${r.jobGeo})` : "Remote",
        remote: true,
        remote_eligible_text: r.jobGeo ?? null,
        employment_hint: Array.isArray(r.jobType) ? r.jobType : r.jobType ? [r.jobType] : [],
        category: Array.isArray(r.jobIndustry) ? r.jobIndustry[0] : r.jobIndustry ?? null,
        tags: [...(Array.isArray(r.jobIndustry) ? r.jobIndustry : []), r.jobLevel].filter(Boolean),
        salary_min: hasSal ? Number(r.annualSalaryMin) || null : null,
        salary_max: hasSal ? Number(r.annualSalaryMax) || null : null,
        salary_currency: hasSal ? r.salaryCurrency : null,
        salary_period: hasSal ? "year" : null,
        posted_at: r.pubDate ?? null,
        apply_url: r.url ?? null,
        source_url: r.url ?? null,
      });
    }
    return { jobs, requests: 1 };
  },
};

// ---------------------------------------------------------------------------------------------
// Generic RSS / Atom feed (any job board or company that publishes a feed)
// ---------------------------------------------------------------------------------------------
export const rss: Connector = {
  type: "rss",
  label: "RSS / Atom feed",
  description: "Any job RSS/Atom feed. Optional per-feed company, location and remote flags.",
  exampleConfig: { feeds: [{ url: "https://example.com/jobs.rss", company: "", location: "", remote: false }] },
  async run(ctx) {
    const feeds: { url: string; company?: string; location?: string; remote?: boolean }[] = (ctx.config.feeds ?? []).map((f: any) => (typeof f === "string" ? { url: f } : f));
    const jobs: RawJob[] = [];
    let requests = 0;
    for (const f of feeds) {
      try {
        const items = parseFeed(await getText(f.url, { headers: { Accept: "application/rss+xml, application/atom+xml, application/xml" } }));
        requests++;
        for (const it of items) {
          const link = txt(it.link) || (Array.isArray(it.link) ? txt(it.link.find((l: any) => l["@_rel"] !== "self")) : "") || txt(it.guid) || txt(it.id);
          if (!link) continue;
          jobs.push({
            source_job_id: link.slice(0, 400),
            title: txt(it.title),
            company: f.company || txt(it["job:company"]) || txt(it.author?.name ?? it.author) || null,
            description_html: txt(it["content:encoded"]) || txt(it.content) || txt(it.description) || txt(it.summary) || null,
            location: f.location || txt(it["job:location"]) || txt(it.location) || null,
            remote: f.remote ?? null,
            category: txt(it.category) || null,
            posted_at: txt(it.pubDate) || txt(it.published) || txt(it.updated) || txt(it["dc:date"]) || null,
            apply_url: link,
            source_url: link,
          });
        }
      } catch (e) {
        ctx.log(`  rss ${f.url}: ${(e as Error).message}`);
      }
    }
    return { jobs, requests };
  },
};
