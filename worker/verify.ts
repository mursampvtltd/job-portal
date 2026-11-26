// Re-checks vacancies: closing dates, original links (404/410), "position closed" wording,
// schema.org validThrough, and age. Updates status + last verification date.
import { check, db } from "./db";
import { envInt } from "./env";
import { http, pool } from "./http";
import { extractJobPostings } from "./jsonld";
import { log } from "./log";

const CLOSED_PATTERNS = [
  /no longer (accepting|available|open|active|exists)/i,
  /(job|position|vacancy|posting|role|listing|opening) (has been|is|was) (closed|filled|removed|expired|deleted)/i,
  /(this|the) (job|position|vacancy|posting|role|listing|advert) (has )?expired/i,
  /applications? (are |is )?(now )?closed/i,
  /(job|page|position) not found/i,
  /we('|’)re sorry,? (but )?(this|the) (job|position)/i,
  /the job you('|’)re looking for/i,
  /this job (is )?(no longer|not) available/i,
  /posting (is )?closed/i,
  /stellenanzeige ist nicht mehr verfügbar|offre (n'est plus|expirée)|oferta (ya no|expirada)/i,
];

type Row = { id: string; source_id: string; apply_url: string | null; source_url: string | null; closing_at: string | null; posted_at: string | null; first_seen_at: string; status: string; verify_fail_count: number; last_verified_at: string | null; last_seen_at: string };

interface Outcome {
  status?: "active" | "unverified" | "expired";
  reason: string;
  verified?: boolean;
  fail?: boolean;
}

async function checkOne(j: Row, maxAgeDays: number): Promise<Outcome> {
  const now = Date.now();
  if (j.closing_at && new Date(j.closing_at).getTime() < now) return { status: "expired", reason: "Closing date has passed" };
  const posted = new Date(j.posted_at ?? j.first_seen_at).getTime();
  if (now - posted > maxAgeDays * 86400e3) return { status: "expired", reason: `Older than ${maxAgeDays} days` };
  const url = j.apply_url ?? j.source_url;
  if (!url) return { status: "unverified", reason: "No original link" };

  let res: Response;
  try {
    res = await http(url, { retries: 1, timeoutMs: 20000, headers: { Accept: "text/html,application/xhtml+xml" } });
  } catch (e) {
    return { reason: `Could not reach site (${(e as Error).name === "AbortError" ? "timeout" : (e as Error).message.slice(0, 60)})` };
  }
  if (res.status === 404 || res.status === 410) {
    await res.body?.cancel().catch(() => {});
    return j.verify_fail_count >= 1 ? { status: "expired", reason: `Original link returns HTTP ${res.status}`, fail: true } : { reason: `HTTP ${res.status} (will re-check)`, fail: true };
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    // Some boards block page checks (403/429). If the source's own feed listed the job in the
    // last 48 hours, that listing is our verification.
    if ([401, 403, 429].includes(res.status) && now - new Date(j.last_seen_at).getTime() < 48 * 3600e3)
      return { status: "active", reason: `Still listed by ${j.source_id} (site blocks direct checks)`, verified: true };
    return { reason: `Site blocked automated check (HTTP ${res.status})` };
  }
  // Redirected to a generic page (home / search) usually means the ad was taken down
  try {
    const final = new URL(res.url);
    const orig = new URL(url);
    if (final.host === orig.host && orig.pathname.length > 1 && (final.pathname === "/" || /\/(jobs|search|careers)\/?$/.test(final.pathname)) && final.pathname !== orig.pathname && !/redirect|rd\/|land\//.test(orig.pathname)) {
      await res.body?.cancel().catch(() => {});
      return { status: "expired", reason: "Link redirects to a general jobs page" };
    }
  } catch { /* ignore */ }

  const type = res.headers.get("content-type") ?? "";
  if (!/html|xml|text/i.test(type)) {
    await res.body?.cancel().catch(() => {});
    return { status: "active", reason: "Original link is live", verified: true };
  }
  const body = (await res.text()).slice(0, 600_000);
  for (const jp of extractJobPostings(body)) {
    if (jp.validThrough && new Date(jp.validThrough).getTime() < now) return { status: "expired", reason: "Posting's validThrough date has passed" };
  }
  const visible = body.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").slice(0, 200_000);
  for (const re of CLOSED_PATTERNS) if (re.test(visible)) return { status: "expired", reason: "Page says the position is closed" };
  return { status: "active", reason: "Original link is live", verified: true };
}

export async function verify(opts: { limit?: number } = {}) {
  const limit = opts.limit ?? envInt("VERIFY_BATCH", 400);
  const maxAgeDays = envInt("MAX_JOB_AGE_DAYS", 45) + 15;
  const recentFeed = new Date(Date.now() - 20 * 3600e3).toISOString();
  // Oldest-checked first; skip jobs just confirmed by an employer feed.
  // Supabase returns at most 1000 rows per request, so load in pages.
  const rows: Row[] = [];
  for (let from = 0; from < limit; from += 1000) {
    const page = check(
      await db()
        .from("jobs")
        .select("id,source_id,apply_url,source_url,closing_at,posted_at,first_seen_at,status,verify_fail_count,last_verified_at,last_seen_at")
        .in("status", ["active", "unverified"])
        .is("duplicate_of", null)
        .or(`last_verified_at.is.null,last_verified_at.lt.${recentFeed}`)
        .order("last_checked_at", { ascending: true, nullsFirst: true })
        .order("id")
        .range(from, Math.min(from + 999, limit - 1)),
      "load jobs to verify",
    ) as Row[];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  log(`verifying ${rows.length} job(s)`);

  // Limit concurrency per host to be polite
  const byHost = new Map<string, Row[]>();
  for (const r of rows) {
    let host = "none";
    try { host = new URL(r.apply_url ?? r.source_url ?? "").host; } catch { /* none */ }
    if (!byHost.has(host)) byHost.set(host, []);
    byHost.get(host)!.push(r);
  }
  const stats = { checked: 0, active: 0, expired: 0, inconclusive: 0 };
  await pool(Array.from(byHost.values()), 8, async (group) => {
    for (const j of group) {
      const o = await checkOne(j, maxAgeDays);
      const now = new Date().toISOString();
      const patch: Record<string, any> = { last_checked_at: now, status_reason: o.reason };
      if (o.status) patch.status = o.status;
      if (o.verified) { patch.last_verified_at = now; patch.verify_fail_count = 0; }
      if (o.fail) patch.verify_fail_count = j.verify_fail_count + 1;
      const { error } = await db().from("jobs").update(patch).eq("id", j.id);
      if (error) log(`  update ${j.id}: ${error.message}`);
      stats.checked++;
      if (o.status === "active") stats.active++;
      else if (o.status === "expired") stats.expired++;
      else stats.inconclusive++;
    }
  });
  log(`verify: ${stats.active} active, ${stats.expired} expired, ${stats.inconclusive} inconclusive`);
  return stats;
}
