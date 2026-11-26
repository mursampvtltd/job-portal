// Rule-based natural-language → SearchParams converter. Runs entirely in the browser
// (free, instant). An optional Claude-powered parser lives in the Supabase Edge Function.

import { parseLocation, parseEligibility } from "./classify";
import { CATEGORY_SEED } from "./taxonomy";
import { parseSalaryText } from "./salary";
import type { SearchParams } from "./types";

export interface NLResult {
  params: SearchParams;
  notes: string[];
}

const STOP = new Set(
  "find show me get search look looking for i im i'm want need some any all please the a an and or of to with that which who are is be can could would jobs job roles role positions position vacancies vacancy openings opening opportunities opportunity work working list give based located located candidate candidates applicant applicants people paying pays pay requiring require requires required accepting accept open from at least in on within across around near hiring new latest recent recently posted salary salaries minimum min maximum max experience years year yrs plus more than over above under below between per month monthly annual annually yearly hour hourly week weekly day daily also only just where there".split(" "),
);

const LEVEL_WORDS: [RegExp, string][] = [
  [/\b(c[- ]?suite|c[- ]?level|chief \w+ officer|ceo|cfo|coo|cto|cio|cmo)\b/i, "c_suite"],
  [/\b(vice president|vp|svp|evp)\b/i, "executive"],
  [/\bdirector(s)?\b/i, "director"],
  [/\bhead of\b/i, "head"],
  [/\bsenior managers?\b/i, "senior_manager"],
  [/\bassistant managers?\b/i, "assistant_manager"],
  [/\bteam leads?\b|\bteam leaders?\b/i, "team_lead"],
  [/\bsupervisors?\b/i, "supervisor"],
  [/\binterns?(hips?)?\b/i, "internship"],
  [/\b(fresh graduates?|freshers?|new grads?)\b/i, "fresh_graduate"],
  [/\bentry[- ]level\b/i, "entry"],
  [/\bjunior\b|\bjr\b/i, "junior"],
  [/\bmid[- ]?level\b|\bintermediate\b/i, "mid"],
  [/\bsenior\b|\bsr\b/i, "senior"],
];

const EMP_WORDS: [RegExp, string][] = [
  [/\bfull[- ]?time\b/i, "full_time"], [/\bpart[- ]?time\b/i, "part_time"], [/\bpermanent\b/i, "permanent"], [/\bcontract(s|ual|or)?\b/i, "contract"],
  [/\btemp(orary)?\b/i, "temporary"], [/\bfreelanc\w*\b/i, "freelance"], [/\bapprentice\w*\b/i, "apprenticeship"], [/\bgraduate trainee|trainee programs?\b/i, "graduate_trainee"],
  [/\bseasonal\b/i, "seasonal"], [/\bconsultancy\b/i, "consultancy"], [/\bproject[- ]based\b/i, "project_based"], [/\bself[- ]employed\b/i, "self_employed"],
];

const SYNONYMS: Record<string, string[]> = {
  accountant: ["Bookkeeper", "Financial Accountant", "Management Accountant", "Accounts Officer", "Finance Officer", "Staff Accountant"],
  bookkeeper: ["Accounts Assistant", "Accountant", "Virtual Bookkeeper", "Accounts Payable Clerk"],
  auditor: ["Internal Auditor", "Audit Associate", "Assurance Associate", "Compliance Auditor"],
  developer: ["Software Engineer", "Programmer", "Full Stack Developer", "Web Developer"],
  engineer: ["Developer", "Technical Specialist", "Project Engineer"],
  analyst: ["Data Analyst", "Business Analyst", "Financial Analyst", "Research Analyst"],
  manager: ["Lead", "Head", "Supervisor", "Coordinator"],
  "virtual assistant": ["Executive Assistant", "Remote Assistant", "Admin Assistant", "Personal Assistant"],
  tax: ["Tax Accountant", "Tax Consultant", "VAT Specialist", "Tax Associate"],
  finance: ["FP&A Analyst", "Financial Analyst", "Finance Manager", "Controller"],
  nurse: ["Registered Nurse", "Staff Nurse", "Clinical Nurse", "Care Assistant"],
  teacher: ["Tutor", "Instructor", "Lecturer", "Educator"],
  recruiter: ["Talent Acquisition Specialist", "Sourcer", "HR Generalist"],
  "customer service": ["Customer Support", "Call Center Agent", "Client Success", "Help Desk"],
  marketing: ["Digital Marketing", "Growth Marketing", "SEO Specialist", "Content Marketing"],
};

function cut(text: string, re: RegExp): [string, RegExpMatchArray | null] {
  const m = text.match(re);
  if (!m || m.index === undefined) return [text, null];
  return [text.slice(0, m.index) + " " + text.slice(m.index + m[0].length), m];
}

export function parseNaturalQuery(input: string): NLResult {
  const notes: string[] = [];
  const params: SearchParams = {};
  let t = ` ${input.replace(/[–—]/g, "-").replace(/\s+/g, " ")} `;

  // Salary
  {
    const cur = "(?:usd|us\\$|eur|gbp|aed|sar|qar|pkr|inr|cad|aud|nzd|sgd|chf|\\$|€|£)";
    const per = "(?:\\s*(?:/|per|a|an|each)?\\s*(?:month|monthly|mo|year|yearly|annual(?:ly)?|annum|hour|hourly|hr|week|weekly|day|daily))?";
    const amt = "\\d[\\d,.]*\\s*k?";
    const re = new RegExp(`(?:(?:paying|pays|pay|salary(?: of)?|earning|with)\\s+)?(at least|minimum(?: of)?|min\\.?|over|above|more than|from|starting at|up to|max(?:imum)?|under|below|between)?\\s*((?:${cur}\\s*${amt}(?:\\s*(?:-|to|and)\\s*${cur}?\\s*${amt})?|${amt}(?:\\s*(?:-|to|and)\\s*${amt})?\\s*${cur})${per})(?=\\W|$)`, "i");
    const [rest, m] = cut(t, re);
    if (m) {
      const p = parseSalaryText(m[2]);
      const qual = (m[1] ?? "").toLowerCase();
      if (p.currency && (p.min !== null || p.max !== null)) {
        params.salaryCurrency = p.currency;
        params.salaryPeriod = p.period ?? "month";
        if (/up to|max|under|below/.test(qual)) params.salaryMax = p.max ?? p.min ?? undefined;
        else {
          params.salaryMin = p.min ?? p.max ?? undefined;
          if (qual === "between" || (p.min !== null && p.max !== null && p.min !== p.max)) params.salaryMax = p.max ?? undefined;
        }
        notes.push(`Salary ${params.salaryMin ? `≥ ${params.salaryMin}` : ""}${params.salaryMax ? ` ≤ ${params.salaryMax}` : ""} ${params.salaryCurrency} per ${params.salaryPeriod}`);
        t = rest;
      }
    }
  }

  // Experience
  {
    let [rest, m] = cut(t, /(?:requiring|with|having|needs?)?\s*(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(?:\+)?\s*(?:years?|yrs?)(?:'|’)?(?:\s+of)?(?:\s+experience)?/i);
    if (m) { params.expMin = +m[1]; params.expMax = +m[2]; t = rest; }
    else {
      [rest, m] = cut(t, /(?:requiring|with|having|at least|minimum(?: of)?)?\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)(?:'|’)?(?:\s+of)?(?:\s+experience)?/i);
      if (m) { params.expMin = +m[1]; t = rest; }
    }
    if (params.expMin !== undefined) notes.push(`Experience ${params.expMin}${params.expMax !== undefined ? `–${params.expMax}` : "+"} years`);
  }

  // Candidate eligibility ("accepting candidates from Pakistan")
  {
    const [rest, m] = cut(t, /\b(?:accepting|open to|for|hiring|that hire|which hire|welcoming)\s+(?:candidates|applicants|people|talent|workers|residents)?\s*(?:from|in|based in|living in|located in|residing in)\s+(.+?)(?=\s+(?:requiring|with|paying|that|which|posted|and paying|and requiring|offering)\b|[.;]|$)/i);
    if (m) {
      const el = parseEligibility(m[1]).filter((c) => c !== "WW");
      if (el.length) { params.eligible = el; notes.push(`Open to candidates in ${el.join(", ")} (plus worldwide-remote)`); t = rest; }
    }
  }

  // Remote / arrangement
  const work = new Set<string>();
  if (/\b(worldwide|anywhere|global)\b/i.test(t) && /\bremote\b/i.test(t)) { params.worldwide = true; notes.push("Worldwide remote"); }
  t = t.replace(/\b(fully |100% )?remote(ly)?\b|\bwork from home\b|\bwfh\b/gi, () => { work.add("remote"); return " "; });
  t = t.replace(/\bhybrid\b/gi, () => { work.add("hybrid"); return " "; });
  t = t.replace(/\bon[- ]?site\b|\bin[- ]office\b/gi, () => { work.add("onsite"); return " "; });
  t = t.replace(/\bnight shifts?\b/gi, () => { work.add("night_shift"); return " "; });
  t = t.replace(/\bday shifts?\b/gi, () => { work.add("day_shift"); return " "; });
  t = t.replace(/\bflexible hours\b/gi, () => { work.add("flexible"); return " "; });
  t = t.replace(/\b(worldwide|anywhere in the world|anywhere|globally|global)\b/gi, " ");
  if (work.size) { params.workArrangements = Array.from(work); notes.push(`Work: ${params.workArrangements.join(", ")}`); }

  // Posted within
  {
    const rules: [RegExp, number][] = [
      [/\b(?:posted|published|added)?\s*(?:today|in the (?:last|past) 24 hours|(?:last|past) 24 hours|last day)\b/i, 1],
      [/\b(?:posted|published|added)?\s*(?:in the )?(?:last|past) (\d{1,2}) days\b/i, -1],
      [/\b(?:posted|published|added)?\s*(?:this|last|past) week\b/i, 7],
      [/\b(?:posted|published|added)?\s*(?:this|last|past) (?:two|2) weeks\b/i, 14],
      [/\b(?:posted|published|added)?\s*(?:this|last|past) month\b/i, 30],
    ];
    for (const [re, d] of rules) {
      const [rest, m] = cut(t, re);
      if (m) { params.postedWithinDays = d === -1 ? +m[1] : d; t = rest; notes.push(`Posted within ${params.postedWithinDays} day(s)`); break; }
    }
  }

  // Visa / relocation
  if (/\bvisa\b/i.test(t)) { params.visa = true; t = t.replace(/\b(with |offering |that offer |providing )?visa( sponsorship| support)?\b/gi, " "); notes.push("Visa sponsorship"); }
  if (/\breloc/i.test(t)) { params.relocation = true; t = t.replace(/\b(with |offering )?relocation( support| assistance| package)?\b/gi, " "); notes.push("Relocation support"); }

  // Employer type
  if (/\b(no|without|exclude|excluding) (recruitment )?agenc(y|ies)\b|\bdirect employers?( only)?\b/i.test(t)) {
    params.employerTypes = ["direct", "startup", "mnc", "government", "ngo", "unknown"];
    t = t.replace(/\b(no|without|exclude|excluding) (recruitment )?agenc(y|ies)\b|\bdirect employers?( only)?\b/gi, " ");
    notes.push("Excluding recruitment agencies");
  }
  if (/\bstartups?\b/i.test(t)) { params.employerTypes = ["startup"]; t = t.replace(/\bstartups?\b/gi, " "); }

  // Exclusions ("excluding intern", "not bookkeeping")
  {
    const ex: string[] = [];
    t = t.replace(/\b(?:excluding|except|without|but not|exclude|not)\s+([a-z][a-z ]{1,30}?)(?=,|\.|;|$|\s+(?:and|in|with|paying|requiring)\b)/gi, (_, w: string) => { ex.push(w.trim()); return " "; });
    if (ex.length) { params.exclude = ex.join(", "); notes.push(`Excluding: ${params.exclude}`); }
  }

  // Employment types
  {
    const emp: string[] = [];
    for (const [re, k] of EMP_WORDS) if (re.test(t)) { emp.push(k); t = t.replace(new RegExp(re.source, "gi"), " "); }
    if (emp.length) { params.employmentTypes = emp; notes.push(`Type: ${emp.join(", ")}`); }
  }

  // Location ("in Australia, UK, Canada and UAE")
  {
    const [rest, m] = cut(t, /\b(?:in|within|across|located in|based in|at)\s+((?:[A-Za-z][A-Za-z.'-]*(?:\s+|,\s*|\s+and\s+|\s+or\s+|\s*&\s*|\s*\/\s*)?){1,14})(?=\s+(?:requiring|with|paying|that|which|posted|for|offering|accepting)\b|[.;]|$)/);
    if (m) {
      const loc = parseLocation(m[1]);
      const regionOnly = loc.regions.filter((r) => !["eu"].includes(r) || /\beu\b/i.test(m[1]));
      if (loc.countries.length || regionOnly.length) {
        if (loc.countries.length) params.countries = loc.countries;
        else params.regions = regionOnly;
        if (loc.city && loc.countries.length === 1 && loc.city.toLowerCase() !== m[1].toLowerCase()) params.cities = [loc.city];
        notes.push(`Location: ${(params.countries ?? params.regions ?? []).join(", ")}`);
        t = rest;
      }
    }
  }

  // Career level
  {
    const levels: string[] = [];
    for (const [re, k] of LEVEL_WORDS) if (re.test(t)) { levels.push(k); t = t.replace(new RegExp(re.source, "gi"), " "); break; }
    if (levels.length) { params.careerLevels = levels; notes.push(`Level: ${levels.join(", ")}`); }
  }

  // Industries named explicitly ("in healthcare", "finance sector")
  {
    const inds: string[] = [];
    for (const c of CATEGORY_SEED) {
      const name = c.name.toLowerCase().split(/ [&,] | and /)[0];
      const re = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+(industry|sector|field|domain|companies|firms)\\b`, "i");
      if (re.test(t)) { inds.push(c.slug); t = t.replace(re, " "); }
    }
    if (inds.length) { params.industries = inds; notes.push(`Industry: ${inds.join(", ")}`); }
  }

  // Remaining words = keywords
  const kw = (t.match(/[\p{L}\p{N}#+.&/-]+/gu) ?? [])
    .map((w) => w.replace(/^[.\-/]+|[.\-/,]+$/g, ""))
    .filter((w) => w && !STOP.has(w.toLowerCase()) && !/^\d+$/.test(w));
  if (kw.length) params.q = kw.join(" ");
  if (params.q) notes.unshift(`Keywords: ${params.q}`);
  params.sort = params.q ? "relevance" : "date";
  return { params, notes };
}

/** Related titles / alternative keywords for the "Did you also mean" panel. */
export function suggestRelated(q: string | null | undefined, limit = 10): { titles: string[]; categories: string[] } {
  const ql = (q ?? "").toLowerCase().trim();
  if (!ql) return { titles: [], categories: [] };
  const titles = new Set<string>();
  const cats = new Set<string>();
  for (const [k, list] of Object.entries(SYNONYMS)) if (ql.includes(k)) list.forEach((x) => titles.add(x));
  const words = ql.split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
  for (const c of CATEGORY_SEED) {
    const hit = c.keywords.some((k) => ql.includes(k.toLowerCase())) || (c.titles ?? []).some((tt) => words.some((w) => tt.toLowerCase().includes(w)));
    if (hit) {
      cats.add(c.slug);
      for (const tt of c.titles ?? []) if (words.some((w) => tt.toLowerCase().includes(w)) && tt.toLowerCase() !== ql) titles.add(tt);
    }
  }
  return { titles: Array.from(titles).slice(0, limit), categories: Array.from(cats).slice(0, 6) };
}
