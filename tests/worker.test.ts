import { describe, expect, it } from "vitest";
import { extractJobPostings, jobPostingToRaw } from "../worker/jsonld";
import { parseFeed } from "../worker/sources/boards";
import { rotate } from "../worker/sources/types";
import { CONNECTORS, DEFAULT_SOURCES } from "../worker/sources";

describe("schema.org JobPosting", () => {
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [{
      "@type": "JobPosting",
      title: "Tax Consultant",
      description: "<p>Great job</p>",
      datePosted: "2026-11-20",
      validThrough: "2026-12-31",
      employmentType: ["FULL_TIME"],
      hiringOrganization: { name: "Example LLP", sameAs: "https://example.com" },
      jobLocation: { address: { addressLocality: "Dubai", addressCountry: "AE" } },
      baseSalary: { currency: "AED", value: { minValue: 15000, maxValue: 20000, unitText: "MONTH" } },
      identifier: { value: "TX-9" },
    }],
  })}</script></head></html>`;
  it("extracts and maps", () => {
    const jps = extractJobPostings(html);
    expect(jps).toHaveLength(1);
    const raw = jobPostingToRaw(jps[0], "https://example.com/jobs/tx-9");
    expect(raw).toMatchObject({ source_job_id: "TX-9", title: "Tax Consultant", company: "Example LLP", countries: ["AE"], city: "Dubai", salary_min: 15000, salary_max: 20000, salary_currency: "AED", salary_period: "month", employment_hint: ["full_time"], authoritative: true });
  });
});

describe("feeds", () => {
  it("parses RSS items", () => {
    const items = parseFeed(`<?xml version="1.0"?><rss><channel><item><title>Acme: Bookkeeper</title><link>https://x.test/1</link><pubDate>Mon, 23 Nov 2026 10:00:00 GMT</pubDate><description><![CDATA[<p>Hi</p>]]></description></item></channel></rss>`);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Acme: Bookkeeper");
  });
});

describe("rotation", () => {
  it("cycles through work items across runs", () => {
    const items = [1, 2, 3, 4, 5];
    const a = rotate(items, {}, 2);
    expect(a).toEqual({ batch: [1, 2], next: 2 });
    const b = rotate(items, { cursor: a.next }, 4);
    expect(b).toEqual({ batch: [3, 4, 5, 1], next: 1 });
  });
});

describe("source registry", () => {
  it("every default source has a connector", () => {
    for (const s of DEFAULT_SOURCES) expect(CONNECTORS[s.type], s.type).toBeDefined();
  });
});
