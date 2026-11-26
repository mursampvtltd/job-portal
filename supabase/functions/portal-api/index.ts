// Supabase Edge Function: portal-api
// Server-side helper for the static portal. Holds secrets that must never reach the browser:
//   GH_DISPATCH_TOKEN  fine-grained GitHub token (Actions: read & write) for the portal repo
//   GH_REPO            "owner/repo"
//   GH_REF             branch to run workflows on (default "main")
//   ANTHROPIC_API_KEY  optional, enables Claude-powered natural-language search
//   AI_MODEL           optional, defaults to claude-opus-5-5
// Only the portal owner (is_owner() in the database) may call it.
import { createClient } from "jsr:@supabase/supabase-js@2";
import Anthropic from "npm:@anthropic-ai/sdk@1.14.0";

const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const TASKS = new Set(["discover", "verify", "maintain", "backup", "all"]);

async function dispatch(body: Record<string, unknown>) {
  const token = Deno.env.get("GH_DISPATCH_TOKEN");
  const repo = Deno.env.get("GH_REPO");
  if (!token || !repo) return json({ error: "GitHub trigger not configured: set GH_DISPATCH_TOKEN and GH_REPO function secrets." }, 400);
  const task = String(body.task ?? "discover");
  if (!TASKS.has(task)) return json({ error: "Unknown task" }, 400);
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[^\p{L}\p{N} ,._"'()+&|-]/gu, "").slice(0, max) : "");
  const inputs: Record<string, string> = { task };
  const q = clean(body.query, 200);
  const country = clean(body.country, 2).toLowerCase();
  const sources = clean(body.sources, 300);
  if (q) inputs.query = q;
  if (country) inputs.country = country;
  if (sources) inputs.sources = sources;
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/jobs.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "job-portal" },
    body: JSON.stringify({ ref: Deno.env.get("GH_REF") ?? "main", inputs }),
  });
  if (!res.ok) return json({ error: `GitHub API ${res.status}: ${(await res.text()).slice(0, 300)}` }, 502);
  return json({ ok: true, message: `Started “${task}”${q ? ` for “${q}”` : ""} on GitHub Actions.` });
}

// ---------------------------------------------------------------------------------------------
// Natural language → search filters with Claude (structured JSON output)
// ---------------------------------------------------------------------------------------------
const arr = (desc: string, items: Record<string, unknown> = { type: "string" }) => ({ type: "array", items, description: desc });
const PARAMS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    params: {
      type: "object",
      additionalProperties: false,
      properties: {
        q: { type: "string", description: "Keywords (job title/skills). Supports AND/OR/NOT and quoted phrases. Do not include locations, salary or experience here." },
        exclude: { type: "string", description: "Comma separated words to exclude" },
        countries: arr("ISO 3166-1 alpha-2 codes where the job is located"),
        regions: arr("Region keys", { type: "string", enum: ["north_america", "caribbean_central_america", "south_america", "europe", "middle_east", "north_africa", "sub_saharan_africa", "caucasus_central_asia", "south_asia", "east_asia", "southeast_asia", "oceania", "eu", "gcc", "mena", "emea", "apac", "latam", "americas", "dach", "nordics", "benelux", "anz", "uk_ireland"] }),
        eligible: arr("ISO2 codes of where the candidate lives, for remote eligibility (e.g. 'accepting candidates from Pakistan' → PK)"),
        cities: arr("City names"),
        worldwide: { type: "boolean" },
        remoteOnly: { type: "boolean" },
        industries: arr("Industry slugs", { type: "string", enum: ["accounting", "bookkeeping", "payroll", "finance", "audit", "taxation", "banking", "insurance", "investment", "it", "cybersecurity", "software", "qa", "ai", "data", "engineering", "manufacturing", "healthcare", "medical_billing", "pharma", "hr", "administration", "management", "sales", "marketing", "logistics", "supply_chain", "procurement", "construction", "real_estate", "legal", "compliance", "education", "research", "customer_support", "ecommerce", "hospitality", "agriculture", "government", "ngo", "consulting", "business_analysis", "design", "writing", "freelancing", "virtual_assistance", "telecom", "energy", "aviation", "security_services", "other"] }),
        employmentTypes: arr("", { type: "string", enum: ["full_time", "part_time", "permanent", "contract", "temporary", "freelance", "internship", "apprenticeship", "graduate_trainee", "seasonal", "consultancy", "project_based", "self_employed"] }),
        workArrangements: arr("", { type: "string", enum: ["remote", "worldwide_remote", "country_remote", "anywhere", "hybrid", "onsite", "wfh", "flexible", "day_shift", "night_shift"] }),
        careerLevels: arr("", { type: "string", enum: ["internship", "fresh_graduate", "entry", "junior", "associate", "mid", "senior", "supervisor", "team_lead", "assistant_manager", "manager", "senior_manager", "head", "director", "executive", "c_suite"] }),
        expMin: { type: "integer" },
        expMax: { type: "integer" },
        salaryMin: { type: "number" },
        salaryMax: { type: "number" },
        salaryCurrency: { type: "string", description: "ISO 4217 code" },
        salaryPeriod: { type: "string", enum: ["hour", "day", "week", "month", "year"] },
        skills: arr("Skills"),
        certifications: arr("e.g. ACCA, CPA, CMA, CFA, PMP"),
        languages: arr("Languages required, English names"),
        education: arr("", { type: "string", enum: ["high_school", "diploma", "bachelor", "master", "phd", "professional"] }),
        visa: { type: "boolean" },
        relocation: { type: "boolean" },
        employerTypes: arr("", { type: "string", enum: ["direct", "agency", "startup", "mnc", "outsourcing", "government", "ngo", "unknown"] }),
        postedWithinDays: { type: "integer" },
      },
    },
    notes: arr("Short human-readable list of how the request was interpreted"),
    related: arr("Up to 8 related job titles or alternative keywords"),
  },
  required: ["params", "notes", "related"],
};

const SYSTEM = `You convert a job seeker's request into structured search filters for a job search portal.
Only set a filter when the request clearly asks for it. Put job titles and skills into "q" (use OR between alternatives the user lists, e.g. "accountant OR bookkeeper").
Locations where the job is based go in "countries" (ISO2) or "regions"; where the candidate lives goes in "eligible".
"Remote" means workArrangements ["remote"] and remoteOnly true; "worldwide remote / work from anywhere" also sets worldwide true.
Salary amounts keep the user's currency and period. Never invent constraints the user did not state.`;

async function aiParse(text: string) {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "AI search not configured: set the ANTHROPIC_API_KEY function secret." }, 400);
  const client = new Anthropic({ apiKey: key });
  const response = await client.beta.messages.create({
    model: Deno.env.get("AI_MODEL") ?? "claude-opus-5-5",
    max_tokens: 2048,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: PARAMS_SCHEMA } },
    system: SYSTEM,
    messages: [{ role: "user", content: text.slice(0, 2000) }],
  } as any);
  if (response.stop_reason === "refusal") return json({ error: "The AI declined this request; the built-in parser will be used." }, 422);
  const block = response.content.find((b: { type: string }) => b.type === "text") as { text: string } | undefined;
  if (!block) return json({ error: "Empty AI response" }, 502);
  const parsed = JSON.parse(block.text);
  const p = parsed.params ?? {};
  // Normalise country codes and drop anything unexpected
  for (const k of ["countries", "eligible"]) if (Array.isArray(p[k])) p[k] = p[k].map((c: string) => String(c).toUpperCase()).filter((c: string) => /^[A-Z]{2}$/.test(c));
  p.sort = p.q ? "relevance" : "date";
  return json({ params: p, notes: parsed.notes ?? [], related: parsed.related ?? [] });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: owner, error } = await sb.rpc("is_owner");
    if (error || owner !== true) return json({ error: "Not authorised" }, 403);

    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "status":
        return json({ ok: true, github: Boolean(Deno.env.get("GH_DISPATCH_TOKEN") && Deno.env.get("GH_REPO")), ai: Boolean(Deno.env.get("ANTHROPIC_API_KEY")) });
      case "dispatch":
        return await dispatch(body);
      case "ai-parse":
        if (typeof body.text !== "string" || !body.text.trim()) return json({ error: "text required" }, 400);
        return await aiParse(body.text);
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
