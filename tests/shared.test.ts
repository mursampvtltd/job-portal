import { describe, expect, it } from "vitest";
import { buildTsQuery } from "../shared/query";
import { parseSalaryText, toUsdMonthly } from "../shared/salary";
import { classifyIndustries, detectCareerLevel, detectEmploymentTypes, detectExperience, detectVisa, enrichJob, parseEligibility, parseLocation } from "../shared/classify";
import { extractSections, htmlToText, jobFingerprint, parseRelativeDate } from "../shared/text";
import { parseNaturalQuery, suggestRelated } from "../shared/nlparse";
import { CATEGORY_SEED } from "../shared/taxonomy";

const CATS = CATEGORY_SEED.map((c) => ({ slug: c.slug, parent_slug: c.parent ?? null, keywords: c.keywords, skills: c.skills }));

describe("boolean query → tsquery", () => {
  it("implicit AND + prefix", () => expect(buildTsQuery("senior accountant")).toBe("senior:* & accountant:*"));
  it("AND / OR / NOT with groups", () => expect(buildTsQuery("accountant AND (remote OR hybrid) NOT intern")).toBe("accountant:* & (remote:* | hybrid:*) & ! intern:*"));
  it("phrases and minus", () => expect(buildTsQuery('"senior accountant" -bookkeeper')).toBe("(senior <-> accountant:*) & ! bookkeeper:*"));
  it("excluded keywords", () => expect(buildTsQuery("finance", "intern, sales manager")).toBe("finance:* & ! intern:* & ! (sales <-> manager:*)"));
  it("unbalanced parens are ignored", () => expect(buildTsQuery("(a OR b")).toBe("a:* | b:*"));
  it("dangling operators removed", () => expect(buildTsQuery("tax AND")).toBe("tax:*"));
  it("empty", () => expect(buildTsQuery("  ")).toBe(""));
  it("strips punctuation safely", () => expect(buildTsQuery("c# .net 'drop table'")).toBe("c:* & net:* & drop:* & table:*"));
});

describe("salary parsing", () => {
  it("annual USD range", () => expect(parseSalaryText("$50,000 - $70,000 a year")).toEqual({ min: 50000, max: 70000, currency: "USD", period: "year" }));
  it("k suffix and monthly AED", () => expect(parseSalaryText("AED 15k-20k monthly")).toEqual({ min: 15000, max: 20000, currency: "AED", period: "month" }));
  it("up to GBP", () => expect(parseSalaryText("Up to £45k per annum")).toMatchObject({ min: null, max: 45000, currency: "GBP", period: "year" }));
  it("hourly", () => expect(parseSalaryText("€25 per hour")).toMatchObject({ min: 25, max: 25, currency: "EUR", period: "hour" }));
  it("ignores experience years", () => expect(parseSalaryText("3+ years experience, $4,000/month")).toMatchObject({ min: 4000, currency: "USD", period: "month" }));
  it("PKR via Rs with country default", () => expect(parseSalaryText("Rs 150,000 per month", "PKR")).toMatchObject({ currency: "PKR", min: 150000 }));
  it("no number → empty", () => expect(parseSalaryText("Competitive")).toEqual({ min: null, max: null, currency: null, period: null }));
  it("converts to USD per month", () => {
    expect(toUsdMonthly(60000, "USD", "year")).toBe(5000);
    expect(toUsdMonthly(10, "USD", null)).toBeNull();
  });
});

describe("location parsing", () => {
  it("city + country", () => expect(parseLocation("London, UK")).toMatchObject({ countries: ["GB"], city: "London" }));
  it("US state code", () => expect(parseLocation("Austin, TX")).toMatchObject({ countries: ["US"], city: "Austin", state: "Texas" }));
  it("New York, NY keeps city", () => expect(parseLocation("New York, NY")).toMatchObject({ city: "New York", countries: ["US"] }));
  it("multiple countries", () => expect(parseLocation("Dubai, UAE; Riyadh, Saudi Arabia").countries.sort()).toEqual(["AE", "SA"]));
  it("remote worldwide", () => expect(parseLocation("Remote - Worldwide")).toMatchObject({ worldwide: true, remoteMentioned: true, city: null }));
  it("does not match 'us' as a word", () => expect(parseLocation("join us remotely").countries).toEqual([]));
  it("eligibility regions expand", () => {
    const el = parseEligibility("EMEA");
    expect(el).toContain("DE");
    expect(el).toContain("AE");
    expect(el).not.toContain("US");
  });
  it("eligibility worldwide", () => expect(parseEligibility("Anywhere in the world")).toEqual(["WW"]));
});

describe("classification", () => {
  it("industries", () => {
    expect(classifyIndustries("Senior Accountant", null, [], "", CATS)).toContain("accounting");
    expect(classifyIndustries("Software Engineer", null, [], "", CATS)).toEqual(expect.arrayContaining(["software"]));
    expect(classifyIndustries("Software Engineer", null, [], "", CATS)).not.toContain("engineering");
    expect(classifyIndustries("Bookkeeper", null, [], "", CATS)).toEqual(expect.arrayContaining(["bookkeeping", "accounting"]));
    expect(classifyIndustries("Zzz Qqq", null, [], "", CATS)).toEqual(["other"]);
  });
  it("career level", () => {
    expect(detectCareerLevel("Senior Accountant", null)).toBe("senior");
    expect(detectCareerLevel("Chief Financial Officer", null)).toBe("c_suite");
    expect(detectCareerLevel("Assistant Manager Finance", null)).toBe("assistant_manager");
    expect(detectCareerLevel("Accountant", 6)).toBe("senior");
    expect(detectCareerLevel("Accountant", null)).toBeNull();
  });
  it("experience", () => {
    expect(detectExperience("We need 3-5 years of experience")).toEqual({ min: 3, max: 5 });
    expect(detectExperience("Minimum of 2 years in audit")).toEqual({ min: 2, max: null });
    expect(detectExperience("5+ years")).toEqual({ min: 5, max: null });
    expect(detectExperience("No requirements")).toEqual({ min: null, max: null });
  });
  it("employment types", () => {
    expect(detectEmploymentTypes("Accountant (Contract)", "", [])).toContain("contract");
    expect(detectEmploymentTypes("Accountant", "This is a full-time permanent role", [])).toEqual(expect.arrayContaining(["full_time", "permanent"]));
    expect(detectEmploymentTypes("Accountant", "Experience in contract management", [])).not.toContain("contract");
  });
  it("visa", () => {
    expect(detectVisa("Visa sponsorship is available for the right candidate")).toBe(true);
    expect(detectVisa("We are unable to sponsor visas")).toBe(false);
    expect(detectVisa("Great team")).toBeNull();
  });
});

describe("text helpers", () => {
  it("html to text", () => expect(htmlToText("<p>Hello&nbsp;<b>world</b></p><ul><li>One</li><li>Two</li></ul>")).toBe("Hello world\n\n• One\n• Two"));
  it("sections", () => {
    const s = extractSections("About us\nWe are great.\nResponsibilities:\n• Prepare reports\n• Reconcile accounts\nRequirements\n- ACCA qualified\n- 3 years experience\nBenefits\n• Gym");
    expect(s.responsibilities).toEqual(["Prepare reports", "Reconcile accounts"]);
    expect(s.qualifications).toEqual(["ACCA qualified", "3 years experience"]);
  });
  it("fingerprint ignores company suffixes and case", () => expect(jobFingerprint("Senior Accountant", "Acme Ltd", "GB")).toBe(jobFingerprint("senior  accountant", "ACME Limited", "gb")));
  it("relative dates", () => {
    const now = new Date("2026-01-10T00:00:00Z");
    expect(parseRelativeDate("3 days ago", now)).toBe("2026-01-07T00:00:00.000Z");
    expect(parseRelativeDate("nonsense", now)).toBeNull();
  });
});

describe("natural language search", () => {
  it("parses the full example query", () => {
    const { params } = parseNaturalQuery("Find remote Senior Accountant jobs in Australia, UK, Canada and UAE accepting candidates from Pakistan, requiring 3–5 years of experience and paying at least USD 1,500 monthly.");
    expect(params.workArrangements).toContain("remote");
    expect(params.careerLevels).toEqual(["senior"]);
    expect(params.countries?.sort()).toEqual(["AE", "AU", "CA", "GB"]);
    expect(params.eligible).toEqual(["PK"]);
    expect(params.expMin).toBe(3);
    expect(params.expMax).toBe(5);
    expect(params.salaryMin).toBe(1500);
    expect(params.salaryCurrency).toBe("USD");
    expect(params.salaryPeriod).toBe("month");
    expect(params.q?.toLowerCase()).toBe("accountant");
  });
  it("posted today, visa, full-time", () => {
    const { params } = parseNaturalQuery("full-time data analyst jobs in Germany with visa sponsorship posted today");
    expect(params.employmentTypes).toEqual(["full_time"]);
    expect(params.countries).toEqual(["DE"]);
    expect(params.visa).toBe(true);
    expect(params.postedWithinDays).toBe(1);
    expect(params.q?.toLowerCase()).toBe("data analyst");
  });
  it("worldwide remote", () => {
    const { params } = parseNaturalQuery("worldwide remote bookkeeper part-time");
    expect(params.worldwide).toBe(true);
    expect(params.employmentTypes).toEqual(["part_time"]);
    expect(params.q?.toLowerCase()).toBe("bookkeeper");
  });
  it("related suggestions", () => expect(suggestRelated("accountant").titles.length).toBeGreaterThan(0));
});

describe("enrichJob", () => {
  it("builds a normalized row without inventing data", () => {
    const row = enrichJob(
      {
        source_job_id: "1",
        title: "Senior Accountant (Remote)",
        company: "Acme Inc",
        description_html: "<p>Fully remote role open to candidates in EMEA.</p><h3>Responsibilities</h3><ul><li>Month-end close</li></ul><p>Requirements:</p><ul><li>ACCA qualified</li><li>4+ years experience with Xero</li></ul><p>Visa sponsorship is not available.</p>",
        location: "Remote (EMEA)",
        remote_eligible_text: "EMEA",
        apply_url: "https://acme.example/jobs/1",
      },
      { sourceId: "test", sourcePriority: 50, categories: CATS },
    );
    expect(row.is_remote).toBe(true);
    expect(row.remote_eligible).toContain("AE");
    expect(row.industries).toContain("accounting");
    expect(row.career_level).toBe("senior");
    expect(row.experience_min).toBe(4);
    expect(row.certifications).toContain("ACCA");
    expect(row.skills).toEqual(expect.arrayContaining(["Xero"]));
    expect(row.visa_sponsorship).toBe(false);
    expect(row.salary_min).toBeNull();
    expect(row.salary_min_usd_month).toBeNull();
    expect(row.responsibilities).toEqual(["Month-end close"]);
    expect(row.posted_at).toBeNull();
  });
});
