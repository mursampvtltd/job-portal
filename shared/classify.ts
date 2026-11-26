// Turns a RawJob from any connector into a normalized, classified job row.
// Everything here is derived strictly from the source's own text — when a
// field cannot be determined it stays null/empty (nothing is invented).

import { COUNTRY_CURRENCY, SUBDIVISIONS, countriesForRegion, countryIndex, isCountryWord, regionsForCountry } from "./countries";
import { CERTIFICATIONS, LANGUAGES } from "./taxonomy";
import { DEFAULT_FX, parseSalaryText, toUsdMonthly } from "./salary";
import { containsTerm, extractSections, htmlToText, jobFingerprint, toIso } from "./text";
import type { RawJob, SalaryPeriod } from "./types";

export interface CategoryDef {
  slug: string;
  parent_slug?: string | null;
  keywords: string[];
  skills?: string[];
}

// --------------------------------------------------------------------------------------------
// Location
// --------------------------------------------------------------------------------------------

const REGION_WORDS: [RegExp, string][] = [
  [/\bemea\b/i, "emea"], [/\bapac\b|asia[- ]pacific/i, "apac"], [/\blatam\b|latin america/i, "latam"], [/\beurope(an)?\b/i, "europe"],
  [/\b(eu|european union)\b/, "eu"], [/\bgcc\b|\bgulf\b/i, "gcc"], [/\bmena\b/i, "mena"], [/\bmiddle east\b/i, "middle_east"],
  [/\bnorth america\b/i, "north_america"], [/\bamericas\b/i, "americas"], [/\bsouth america\b/i, "south_america"], [/\bafrica\b/i, "sub_saharan_africa"],
  [/\bsouth[- ]?east asia\b|\bsea\b(?= region)/i, "southeast_asia"], [/\bsouth asia\b/i, "south_asia"], [/\boceania\b/i, "oceania"],
  [/\bdach\b/i, "dach"], [/\bnordics?\b/i, "nordics"], [/\bbenelux\b/i, "benelux"], [/\buk ?(&|and) ?ireland\b/i, "uk_ireland"], [/\banz\b/, "anz"],
];

const WORLDWIDE_RE = /\b(worldwide|world[- ]wide|anywhere|global(ly)?|international|work from anywhere|any ?where in the world|any location|all countries|location independent)\b/i;
const CASE_SENSITIVE_ALIASES: Record<string, string> = { US: "US", USA: "US", UK: "GB", UAE: "AE", KSA: "SA", EU: "" };

export interface ParsedLocation {
  countries: string[];
  regions: string[];
  city: string | null;
  state: string | null;
  worldwide: boolean;
  remoteMentioned: boolean;
}

export function parseLocation(text: string | null | undefined): ParsedLocation {
  const out: ParsedLocation = { countries: [], regions: [], city: null, state: null, worldwide: false, remoteMentioned: false };
  if (!text) return out;
  const original = text.trim();
  const lower = original.toLowerCase();
  out.remoteMentioned = /\b(remote|work from home|wfh|telecommute|distributed)\b/i.test(original);
  out.worldwide = WORLDWIDE_RE.test(original);
  const countries = new Set<string>();

  for (const [re, region] of REGION_WORDS) if (re.test(original)) out.regions.push(region);

  // Case-sensitive acronyms (avoid matching the word "us")
  for (const [alias, code] of Object.entries(CASE_SENSITIVE_ALIASES)) {
    if (code && new RegExp(`(^|[^A-Za-z])${alias}([^A-Za-z]|$)`).test(original)) countries.add(code);
  }
  // Names, aliases and major cities
  for (const [name, code] of countryIndex()) {
    if (name.length <= 3) continue; // handled above / too ambiguous
    if (!lower.includes(name)) continue;
    if (!containsTerm(lower, name)) continue;
    if (name === "jersey" && lower.includes("new jersey")) continue;
    if (name === "georgia" && (countries.has("US") || /,\s*ga\b/i.test(original))) continue;
    if (name === "washington" && countries.size) continue;
    countries.add(code);
  }

  // City, ST (US/CA/AU style)
  const parts = original.split(/[,;|/()·•]+|\s[-–]\s/).map((p) => p.trim()).filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    for (const [cc, subs] of Object.entries(SUBDIVISIONS)) {
      const codeHit = /^[A-Z]{2,3}$/.test(p) && subs[p] && i > 0;
      const nameHit = Object.values(subs).find((n) => n.toLowerCase() === p.toLowerCase());
      if (codeHit || nameHit) {
        const st = codeHit ? subs[p] : nameHit!;
        // Ambiguous 2-letter codes: only accept for the country already detected or US by default
        if (codeHit && countries.size && !countries.has(cc)) continue;
        if (codeHit && !countries.size && cc !== "US" && cc !== "CA" && cc !== "AU") continue;
        if (codeHit && cc !== "US" && !countries.has(cc)) continue;
        out.state ??= st;
        countries.add(cc);
        break;
      }
    }
  }
  const first = parts[0];
  if (
    first && first.length <= 60 && !/^[A-Z]{2,3}$/.test(first) &&
    !/remote|anywhere|worldwide|global|hybrid|home|multiple|various|flexible|on-?site|location|international/i.test(first) &&
    !isCountryWord(first) && !REGION_WORDS.some(([re]) => re.test(first)) &&
    (/^[A-Z]{2}$/.test(parts[1] ?? "") || !Object.values(SUBDIVISIONS).some((subs) => Object.values(subs).some((n) => n.toLowerCase() === first.toLowerCase())))
  ) out.city = first;
  out.countries = Array.from(countries);
  for (const c of out.countries) for (const r of regionsForCountry(c)) if (!out.regions.includes(r)) out.regions.push(r);
  return out;
}

/** Candidate-location eligibility for remote roles. 'WW' = worldwide. Regions are expanded to countries. */
export function parseEligibility(text: string | null | undefined): string[] {
  if (!text) return [];
  const loc = parseLocation(text);
  if (loc.worldwide && !loc.countries.length) return ["WW"];
  const set = new Set<string>(loc.countries);
  for (const [re, region] of REGION_WORDS) if (re.test(text)) for (const c of countriesForRegion(region)) set.add(c);
  if (loc.worldwide) set.add("WW");
  return Array.from(set);
}

// --------------------------------------------------------------------------------------------
// Attributes
// --------------------------------------------------------------------------------------------

const EMPLOYMENT_RULES: [string, RegExp][] = [
  ["full_time", /\bfull[- ]?time\b|\bfulltime\b/i],
  ["part_time", /\bpart[- ]?time\b/i],
  ["permanent", /\bpermanent\b/i],
  ["contract", /\b(contract(or)?|fixed[- ]term|c2c|corp[- ]to[- ]corp)\b(?!\s+(management|manager|administrat|law|negotiat|drafting|review|specialist|analyst))/i],
  ["temporary", /\btemp(orary)?\b(?!\s*agency)|\bmaternity cover\b|\binterim\b/i],
  ["freelance", /\bfreelanc(e|er|ing)\b/i],
  ["internship", /\bintern(ship)?s?\b|\bco-?op\b/i],
  ["apprenticeship", /\bapprentice(ship)?\b/i],
  ["graduate_trainee", /\bgraduate (trainee|program(me)?|scheme)\b|\bmanagement trainee\b|\btrainee\b/i],
  ["seasonal", /\bseasonal\b/i],
  ["consultancy", /\bconsultancy\b|\bconsulting (basis|engagement)\b/i],
  ["project_based", /\bproject[- ]based\b|\bper project\b/i],
  ["self_employed", /\bself[- ]employed\b|\bcommission[- ]only\b|\b1099\b/i],
];

const HINT_MAP: Record<string, string> = {
  full_time: "full_time", "full-time": "full_time", fulltime: "full_time", "full time": "full_time", part_time: "part_time", "part-time": "part_time", parttime: "part_time",
  permanent: "permanent", contract: "contract", contractor: "contract", temporary: "temporary", temp: "temporary", freelance: "freelance", internship: "internship",
  intern: "internship", apprenticeship: "apprenticeship", seasonal: "seasonal", volunteer: "project_based", other: "",
};

export function detectEmploymentTypes(title: string, text: string, hints: string[] = []): string[] {
  const set = new Set<string>();
  for (const h of hints) {
    const k = HINT_MAP[h.toLowerCase().trim()];
    if (k) set.add(k);
    else for (const [t, re] of EMPLOYMENT_RULES) if (re.test(h)) set.add(t);
  }
  const head = `${title}\n${text.slice(0, 3000)}`;
  for (const [t, re] of EMPLOYMENT_RULES) if (re.test(head)) set.add(t);
  // "intern" in description often refers to other people; require title for internship/trainee
  if (set.has("internship") && !EMPLOYMENT_RULES[6][1].test(title) && !hints.some((h) => /intern/i.test(h))) set.delete("internship");
  if (set.has("graduate_trainee") && !/trainee|graduate/i.test(title)) set.delete("graduate_trainee");
  return Array.from(set);
}

export function detectExperience(text: string): { min: number | null; max: number | null } {
  const t = text.replace(/–|—/g, "-");
  const patterns: RegExp[] = [
    /(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*\+?\s*(?:years?|yrs?)/i,
    /(?:minimum|min\.?|at least|over|more than)\s*(?:of\s*)?(\d{1,2})\s*\+?\s*(?:years?|yrs?)/i,
    /(\d{1,2})\s*\+\s*(?:years?|yrs?)/i,
    /(\d{1,2})\s*(?:years?|yrs?)(?:'|’)?\s*(?:of\s+)?(?:\w+\s+){0,4}experience/i,
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) {
      const a = +m[1];
      const b = m[2] ? +m[2] : null;
      if (a > 40 || (b !== null && b > 45)) continue;
      return { min: a, max: b ?? null };
    }
  }
  if (/\b(no (prior )?experience (required|needed)|fresh graduates?|freshers?)\b/i.test(t)) return { min: 0, max: 1 };
  return { min: null, max: null };
}

const LEVEL_RULES: [string, RegExp][] = [
  ["internship", /\bintern(ship)?\b|\bco-?op\b/i],
  ["c_suite", /\b(chief\s+\w+\s+officer|ceo|cfo|coo|cto|cio|cmo|chro|ciso|cpo|cro)\b/i],
  ["executive", /\b(vice president|vp|svp|evp|executive director|managing director|general counsel|managing partner|equity partner)\b/i],
  ["director", /\bdirector\b/i],
  ["head", /\bhead of\b|\bhead\b/i],
  ["senior_manager", /\bsenior manager\b|\bsr\.? manager\b/i],
  ["assistant_manager", /\bassistant manager\b|\basst\.? manager\b|\bdeputy manager\b/i],
  ["manager", /\bmanager\b|\bmgr\b/i],
  ["team_lead", /\b(team|tech|technical) lead\b|\blead\b/i],
  ["supervisor", /\bsupervisor\b|\bforeman\b/i],
  ["fresh_graduate", /\b(graduate|trainee|fresher|new grad)\b/i],
  ["entry", /\bentry[- ]level\b/i],
  ["junior", /\bjunior\b|\bjr\.?\b/i],
  ["senior", /\bsenior\b|\bsr\.?\b|\bprincipal\b|\bstaff\b/i],
  ["associate", /\bassociate\b/i],
  ["mid", /\bmid[- ]?(level|senior)?\b|\bintermediate\b/i],
];

export function detectCareerLevel(title: string, expMin: number | null): string | null {
  for (const [lvl, re] of LEVEL_RULES) if (re.test(title)) return lvl;
  if (expMin === null) return null;
  if (expMin <= 0) return "entry";
  if (expMin <= 2) return "junior";
  if (expMin <= 5) return "mid";
  return "senior";
}

export function detectWorkArrangements(text: string, remote: boolean, eligible: string[], hasLocation: boolean): string[] {
  const set = new Set<string>();
  const hybrid = /\bhybrid\b/i.test(text);
  if (remote && !hybrid) set.add("remote");
  if (hybrid) set.add("hybrid");
  if (/\b(on[- ]?site|in[- ]office|office[- ]based|in[- ]person)\b/i.test(text) && !remote) set.add("onsite");
  if (/\b(work from home|wfh|home[- ]based)\b/i.test(text)) set.add("wfh");
  if (/\b(flexible (hours|working|schedule|time)|flexi[- ]?time|choose your (own )?hours)\b/i.test(text)) set.add("flexible");
  if (/\b(night shift|overnight shift|graveyard shift|evening shift|us shift|uk shift)\b/i.test(text)) set.add("night_shift");
  if (/\b(day shift|morning shift|day time shift|daytime shift)\b/i.test(text)) set.add("day_shift");
  if (/\b(work from anywhere|anywhere in the world|location[- ]independent|digital nomad)\b/i.test(text)) set.add("anywhere");
  if (remote && eligible.includes("WW")) set.add("worldwide_remote");
  if (remote && eligible.length && !eligible.includes("WW")) set.add("country_remote");
  if (!remote && !hybrid && hasLocation && !set.has("wfh")) set.add("onsite");
  return Array.from(set);
}

export function detectVisa(text: string): boolean | null {
  if (/\b(no (visa )?sponsorship|unable to (provide |offer )?sponsor|not (be )?(able to )?(offer|provide|support) (visa |work permit )?sponsorship|cannot (provide |offer )?sponsor|can ?not sponsor|without (the need for )?(current or future )?sponsorship|sponsorship (is )?not (available|offered|provided)|will not sponsor|does not sponsor|do not sponsor|not sponsor)\b/i.test(text)) return false;
  if (/\b(visa sponsorship (is )?(available|provided|offered|possible)|(we|will|can|able to) sponsor|sponsor (your |a |the )?(work )?visa|visa support|work permit (support|sponsorship|assistance)|h-?1b (sponsorship|transfer)|skilled worker (visa )?sponsorship|offer(s)? (visa )?sponsorship|sponsorship available|visa (and|&) relocation)\b/i.test(text)) return true;
  return null;
}

export function detectRelocation(text: string): boolean | null {
  if (/\b(no relocation|relocation (is )?not (provided|available|offered|supported)|not offer(ing)? relocation)\b/i.test(text)) return false;
  if (/\b(relocation (assistance|package|support|bonus|allowance|provided|offered|available|budget)|relocate (you|candidates)|help (you )?relocate|paid relocation|relocation (and|&) visa|visa (and|&) relocation)\b/i.test(text)) return true;
  return null;
}

const CERT_SPECIAL: Record<string, RegExp> = {
  CA: /\b(chartered accountants?|ACA|CA qualified|qualified CA|CA \(?inter|CA finalist)\b/,
  EA: /\benrolled agent\b/i,
  CIA: /\b(certified internal auditor|CIA)\b/,
  CMA: /\b(CMA|certified management accountant)\b/,
  CPA: /\b(CPA|certified public accountant)\b/,
  CAT: /\bCAT (qualified|certificate)\b/,
  ICAP: /\bICAP\b/,
};

export function detectCertifications(text: string): string[] {
  const out: string[] = [];
  for (const cert of CERTIFICATIONS) {
    const re = CERT_SPECIAL[cert] ?? new RegExp(`(^|[^A-Za-z0-9])${cert.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9]|$)`, cert.length <= 4 ? "" : "i");
    if (re.test(text)) out.push(cert);
  }
  return out;
}

export function detectLanguages(text: string): string[] {
  const out: string[] = [];
  for (const lang of LANGUAGES) {
    const re = new RegExp(`(fluen\\w*|proficien\\w*|native|speak\\w*|spoken|written|bilingual|business[- ]level|command of|knowledge of|language)[^.\\n]{0,60}\\b${lang}\\b|\\b${lang}\\b[^.\\n]{0,40}(fluen\\w*|proficien\\w*|speak\\w*|spoken|written|native|language|skills|required|essential|is a must|a plus)`, "i");
    if (re.test(text)) out.push(lang);
  }
  return out;
}

export function detectEducation(text: string, certs: string[]): string[] {
  const out: string[] = [];
  if (/\b(ph\.?d|doctorate|doctoral)\b/i.test(text)) out.push("phd");
  if (/\b(master'?s|masters|msc|m\.sc|mba|m\.com|mcom|ma degree|postgraduate)\b/i.test(text)) out.push("master");
  if (/\b(bachelor'?s?|bachelors|bsc|b\.sc|b\.s\.|bcom|b\.com|ba degree|undergraduate degree|university degree|degree in|4[- ]year degree)\b/i.test(text)) out.push("bachelor");
  if (/\b(diploma|associate'?s degree|hnd|higher national)\b/i.test(text)) out.push("diploma");
  if (/\b(high school|secondary school|ged|matric(ulation)?|a[- ]levels?|o[- ]levels?|intermediate|fsc|f\.sc)\b/i.test(text)) out.push("high_school");
  if (certs.length) out.push("professional");
  return out;
}

const AGENCY_RE = /\b(recruit\w*|staffing|talent (solutions|partners|group)|personnel|resourcing|headhunt\w*|executive search|search partners|manpower|hays|robert half|michael page|page group|pagegroup|randstad|adecco|kelly services|harvey nash|hudson|morgan mckinley|reed|spherion|aerotek|teksystems|insight global|kforce|jobs? (bank|board)|careers? (ltd|group|international))\b/i;
const OUTSOURCE_RE = /\b(bpo|outsourc\w*|offshore|nearshore|teleperformance|concentrix|genpact|wns|ttec|sitel|alorica|startek|ibex|transcosmos|taskus|telus international|cognizant|infosys|wipro|tcs|hcl)\b/i;
const GOV_RE = /\b(government|ministry|department of|county of|city of|state of|federal|public service|council|authority|agency for|u\.?s\.? (army|navy|air force)|veterans affairs|nhs)\b/i;
const NGO_RE = /\b(foundation|charity|charitable|ngo|non[- ]?profit|unicef|unhcr|undp|unops|unfpa|wfp|world food|red cross|red crescent|save the children|oxfam|care international|msf|médecins|world vision|mercy corps|international rescue committee|irc|plan international|unesco|who\b|world health organi[sz]ation|world bank|united nations)\b/i;
const MNC_RE = /\b(google|alphabet|microsoft|amazon|aws|apple|meta|facebook|ibm|oracle|sap|salesforce|deloitte|pwc|pricewaterhouse|ernst ?& ?young|\bey\b|kpmg|accenture|mckinsey|bcg|bain|unilever|nestl[eé]|pepsico|coca[- ]cola|procter|p&g|johnson ?& ?johnson|pfizer|novartis|roche|siemens|bosch|hsbc|citi(group|bank)?|jpmorgan|jp morgan|goldman sachs|morgan stanley|standard chartered|barclays|bnp paribas|deutsche bank|ubs|shell|bp\b|exxon|chevron|totalenergies|toyota|samsung|lg\b|sony|huawei|tata|reliance|walmart|nike|visa\b|mastercard|paypal|cisco|intel|nvidia|adobe|dell|hp\b|hewlett|lenovo|philips|ge\b|general electric|3m|abb|maersk|dhl|fedex|ups\b|emirates group|aramco|sabic|adnoc|qatar airways|etihad)\b/i;
const STARTUP_RE = /\b(start-?up|series [abc]\b|seed[- ](stage|funded)|venture[- ]backed|vc[- ]backed|y combinator|yc [sw]\d{2}|early[- ]stage company|fast[- ]growing startup)\b/i;

export function detectEmployerType(company: string | null | undefined, text: string, hint?: string | null, authoritative = false): string {
  if (hint) return hint;
  const c = company ?? "";
  if (AGENCY_RE.test(c) || /\b(on behalf of (our|a|an) client|our client(,)? (is|a)|we are recruiting (for|on behalf)|my client|exclusive(ly)? partnered with)\b/i.test(text.slice(0, 4000))) return "agency";
  if (NGO_RE.test(c)) return "ngo";
  if (GOV_RE.test(c)) return "government";
  if (OUTSOURCE_RE.test(c)) return "outsourcing";
  if (MNC_RE.test(c)) return "mnc";
  if (STARTUP_RE.test(text.slice(0, 5000))) return "startup";
  return authoritative ? "direct" : "unknown";
}

// Common extra skills not tied to a specific category
const COMMON_SKILLS = [
  "Excel", "Microsoft Office", "Google Sheets", "SQL", "Python", "R", "Power BI", "Tableau", "Looker", "SAP", "Oracle", "NetSuite", "QuickBooks", "Xero", "Sage",
  "Zoho Books", "FreshBooks", "Dynamics 365", "Salesforce", "HubSpot", "Jira", "Confluence", "Notion", "Slack", "Asana", "Trello", "AWS", "Azure", "GCP", "Docker",
  "Kubernetes", "Terraform", "Linux", "Git", "JavaScript", "TypeScript", "React", "Angular", "Vue", "Next.js", "Node.js", "Java", "C#", ".NET", "Go", "Rust", "PHP",
  "Laravel", "Django", "Flask", "Ruby on Rails", "Swift", "Kotlin", "Flutter", "React Native", "GraphQL", "REST APIs", "PostgreSQL", "MySQL", "MongoDB", "Redis",
  "Snowflake", "Databricks", "Spark", "Airflow", "dbt", "Machine Learning", "Deep Learning", "PyTorch", "TensorFlow", "LLMs", "NLP", "Figma", "Photoshop", "Illustrator",
  "AutoCAD", "Revit", "SolidWorks", "MATLAB", "Primavera", "IFRS", "GAAP", "US GAAP", "VAT", "Payroll", "Budgeting", "Forecasting", "Financial Modelling",
  "Financial Modeling", "Variance Analysis", "Reconciliation", "Accounts Payable", "Accounts Receivable", "General Ledger", "Month-end Close", "Audit", "Tax Compliance",
  "Internal Controls", "SOX", "KYC", "AML", "Risk Management", "Project Management", "Agile", "Scrum", "Six Sigma", "Lean", "Customer Service", "Communication",
  "Negotiation", "Leadership", "Data Entry", "Bookkeeping", "SEO", "Google Ads", "Google Analytics", "Content Writing", "Copywriting", "Social Media", "Shopify",
  "Amazon Seller Central", "WordPress", "Zendesk", "Intercom", "ICD-10", "CPT", "Epic", "EHR", "Cerner",
];

export function detectSkills(text: string, categories: CategoryDef[], tags: string[] = []): string[] {
  const dict = new Set<string>(COMMON_SKILLS);
  for (const c of categories) for (const s of c.skills ?? []) dict.add(s);
  const lower = text.toLowerCase();
  const out: string[] = [];
  for (const s of dict) {
    if (s.length <= 2 ? new RegExp(`(^|[^A-Za-z0-9#+])${s}([^A-Za-z0-9#+]|$)`).test(text) : containsTerm(lower, s)) out.push(s);
    if (out.length >= 30) break;
  }
  for (const t of tags) {
    const tag = t.trim();
    if (tag && tag.length <= 40 && !out.some((o) => o.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  return out.slice(0, 40);
}

export function classifyIndustries(title: string, category: string | null | undefined, tags: string[], description: string, categories: CategoryDef[]): string[] {
  const titleL = title.toLowerCase();
  const catL = `${category ?? ""} ${tags.join(" ")}`.toLowerCase();
  const descL = description.slice(0, 1500).toLowerCase();
  const scored: { slug: string; score: number; titleHits: string[] }[] = [];
  for (const c of categories) {
    let score = 0;
    const titleHits: string[] = [];
    let descScore = 0;
    for (const kw of c.keywords) {
      if (containsTerm(titleL, kw)) { score += 3; titleHits.push(kw.toLowerCase()); }
      if (catL && containsTerm(catL, kw)) score += 2;
      if (descScore < 1.5 && containsTerm(descL, kw)) descScore += 0.5;
    }
    score += descScore;
    if (score > 0) scored.push({ slug: c.slug, score, titleHits });
  }
  // Drop matches whose only title hits are generic words contained in another category's longer hit
  // (e.g. "engineer" when "software engineer" matched).
  const allHits = scored.flatMap((s) => s.titleHits);
  const filtered = scored.filter((s) => {
    if (!s.titleHits.length) return true;
    const generic = s.titleHits.every((h) => allHits.some((o) => o !== h && o.includes(h)));
    if (!generic) return true;
    s.score -= 3 * s.titleHits.length;
    return s.score >= 2;
  });
  const chosen = filtered.filter((s) => s.score >= 2).sort((a, b) => b.score - a.score).slice(0, 3).map((s) => s.slug);
  // add parents
  for (const slug of [...chosen]) {
    const parent = categories.find((c) => c.slug === slug)?.parent_slug;
    if (parent && !chosen.includes(parent)) chosen.push(parent);
  }
  return chosen.length ? chosen : ["other"];
}

// --------------------------------------------------------------------------------------------
// Full enrichment
// --------------------------------------------------------------------------------------------

export interface EnrichContext {
  sourceId: string;
  sourcePriority: number;
  categories: CategoryDef[];
  fx?: Record<string, number>;
  now?: Date;
}

export function enrichJob(raw: RawJob, ctx: EnrichContext) {
  const description = (raw.description && raw.description.trim()) || htmlToText(raw.description_html);
  const title = raw.title.replace(/\s+/g, " ").trim();
  const fullText = `${title}\n${raw.location ?? ""}\n${description}`;

  const loc = parseLocation([raw.location, raw.city, raw.state].filter(Boolean).join(", "));
  const countries = Array.from(new Set([...(raw.countries ?? []).map((c) => c.toUpperCase()), ...loc.countries])).filter((c) => /^[A-Z]{2}$/.test(c));
  const regions = Array.from(new Set([...loc.regions, ...countries.flatMap(regionsForCountry)]));

  const remote = Boolean(raw.remote ?? (loc.remoteMentioned || /\b(fully remote|100% remote|remote[- ]first|remote position|remote role|this is a remote|work remotely|remote work)\b/i.test(`${title}\n${description.slice(0, 2000)}`)));
  let eligible = parseEligibility(raw.remote_eligible_text);
  if (remote && !eligible.length) {
    if (loc.worldwide || /\b(work from anywhere|anywhere in the world|remote[- ]worldwide|worldwide remote|open to (candidates|applicants) (from )?(anywhere|worldwide|globally)|hire (from )?anywhere|fully distributed)\b/i.test(description)) eligible = ["WW"];
    else if (countries.length) eligible = [...countries];
  }

  const exp = detectExperience(description);
  const certs = detectCertifications(fullText);
  const sections = extractSections(description);

  // Salary — only what the source states
  const defaultCurrency = countries.length === 1 ? COUNTRY_CURRENCY[countries[0]] ?? null : null;
  let sMin = raw.salary_min ?? null;
  let sMax = raw.salary_max ?? null;
  let sCur = raw.salary_currency?.toUpperCase() ?? null;
  let sPer: SalaryPeriod | null = raw.salary_period ?? null;
  if ((sMin === null && sMax === null) && raw.salary_text) {
    const p = parseSalaryText(raw.salary_text, defaultCurrency);
    sMin = p.min; sMax = p.max; sCur = sCur ?? p.currency; sPer = sPer ?? p.period;
  }
  if ((sMin !== null || sMax !== null) && !sCur) sCur = defaultCurrency;
  if (sMin !== null && sMin <= 0) sMin = null;
  if (sMax !== null && sMax <= 0) sMax = null;
  const fx = ctx.fx ?? DEFAULT_FX;

  const industries = classifyIndustries(title, raw.category, raw.tags ?? [], description, ctx.categories);
  const employmentTypes = detectEmploymentTypes(title, description, raw.employment_hint ?? []);
  const place = countries[0] ?? loc.city ?? (remote ? "remote" : raw.location ?? "");

  return {
    source_id: ctx.sourceId,
    source_job_id: String(raw.source_job_id).slice(0, 500),
    source_priority: ctx.sourcePriority,
    fingerprint: jobFingerprint(title, raw.company, place),
    title: title.slice(0, 500),
    company: raw.company?.trim() || null,
    company_url: raw.company_url ?? null,
    employer_type: detectEmployerType(raw.company, description, raw.employer_type, raw.authoritative),
    description: description.slice(0, 60000) || null,
    description_html: raw.description_html ? raw.description_html.slice(0, 120000) : null,
    responsibilities: sections.responsibilities,
    qualifications: sections.qualifications,
    skills: detectSkills(fullText, ctx.categories, raw.tags ?? []),
    certifications: certs,
    languages: detectLanguages(description),
    education: detectEducation(description, certs),
    location_raw: raw.location?.slice(0, 500) ?? null,
    city: raw.city ?? loc.city,
    state: raw.state ?? loc.state,
    countries,
    regions,
    is_remote: remote,
    work_arrangements: detectWorkArrangements(fullText, remote, eligible, Boolean(loc.city || countries.length)),
    remote_eligible: eligible,
    employment_types: employmentTypes,
    career_level: detectCareerLevel(title, exp.min),
    experience_min: exp.min,
    experience_max: exp.max,
    industries,
    category_raw: raw.category ?? null,
    salary_min: sMin,
    salary_max: sMax,
    salary_currency: sMin !== null || sMax !== null ? sCur : null,
    salary_period: sMin !== null || sMax !== null ? sPer : null,
    salary_min_usd_month: toUsdMonthly(sMin, sCur, sPer, fx),
    salary_max_usd_month: toUsdMonthly(sMax ?? sMin, sCur, sPer, fx),
    salary_text: raw.salary_text?.slice(0, 200) ?? null,
    visa_sponsorship: detectVisa(description),
    relocation: detectRelocation(description),
    posted_at: toIso(raw.posted_at),
    closing_at: toIso(raw.closing_at),
    apply_url: raw.apply_url ?? raw.source_url ?? null,
    source_url: raw.source_url ?? raw.apply_url ?? null,
    raw: raw.raw ?? null,
  };
}

export type EnrichedJob = ReturnType<typeof enrichJob>;
