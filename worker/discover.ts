import { check, db } from "./db";
import { env, envInt } from "./env";
import { log } from "./log";
import { CONNECTORS } from "./sources";
import { enrichJob, type CategoryDef } from "../shared/classify";
import { DEFAULT_FX } from "../shared/salary";

export interface DiscoverOptions {
  sources?: string[];
  query?: string;
  country?: string;
}

export async function loadCategories(): Promise<CategoryDef[]> {
  const rows = check(await db().from("categories").select("slug,parent_slug,keywords,skills"), "load categories") as CategoryDef[];
  if (rows.length) return rows;
  const { CATEGORY_SEED } = await import("../shared/taxonomy");
  return CATEGORY_SEED.map((c) => ({ slug: c.slug, parent_slug: c.parent ?? null, keywords: c.keywords, skills: c.skills }));
}

export async function loadFx(): Promise<Record<string, number>> {
  const rows = (await db().from("fx_rates").select("currency,per_usd")).data ?? [];
  const fx = { ...DEFAULT_FX };
  for (const r of rows as { currency: string; per_usd: number }[]) fx[r.currency] = Number(r.per_usd);
  return fx;
}

export async function discover(opts: DiscoverOptions = {}) {
  const runStart = new Date();
  const maxAgeDays = envInt("MAX_JOB_AGE_DAYS", 45);
  const cutoff = Date.now() - maxAgeDays * 86400e3;
  const [categories, fx] = await Promise.all([loadCategories(), loadFx()]);

  let q = db().from("sources").select("*").order("priority", { ascending: false });
  if (opts.sources?.length) q = q.in("id", opts.sources);
  else q = q.eq("enabled", true);
  const sources = check(await q, "load sources") as any[];

  const stats: Record<string, any> = { sources: {}, fetched: 0, upserted: 0, skippedOld: 0, closedByFeed: 0, errors: 0 };

  for (const src of sources) {
    const conn = CONNECTORS[src.type];
    const s: Record<string, any> = { fetched: 0, upserted: 0 };
    stats.sources[src.id] = s;
    if (!conn) {
      log(`✗ ${src.id}: unknown connector type "${src.type}"`);
      s.error = "unknown type";
      continue;
    }
    if (opts.query !== undefined && !conn.supportsQuery) {
      s.skipped = "no keyword search";
      continue;
    }
    const missing = (conn.requiredEnv ?? []).filter((k) => !env(k));
    if (missing.length) {
      log(`- ${src.id}: skipped (set GitHub secret ${missing.join(", ")} to enable)`);
      s.skipped = `missing ${missing.join(", ")}`;
      await db().from("sources").update({ last_run_at: new Date().toISOString(), last_status: "skipped", last_error: `Missing secret: ${missing.join(", ")}` }).eq("id", src.id);
      continue;
    }
    log(`→ ${src.id} (${conn.label})${opts.query !== undefined ? ` query="${opts.query}"` : ""}`);
    const t0 = Date.now();
    try {
      const res = await conn.run({ sourceId: src.id, config: src.config ?? {}, state: src.state ?? {}, query: opts.query, country: opts.country, log });
      s.fetched = res.jobs.length;
      s.requests = res.requests;
      stats.fetched += res.jobs.length;

      // Enrich, filter, de-duplicate inside the batch
      const now = new Date().toISOString();
      const rows = new Map<string, any>();
      for (const raw of res.jobs) {
        if (!raw.title || !raw.source_job_id) continue;
        // Boards that cover one country can declare it ("defaultCountry": "DE") for unrecognised city names
        const dc = typeof src.config?.defaultCountry === "string" ? src.config.defaultCountry.toUpperCase() : null;
        if (dc && !raw.countries?.length && !raw.remote) raw.countries = [dc];
        const e = enrichJob(raw, { sourceId: src.id, sourcePriority: src.priority ?? 50, categories, fx });
        if (e.posted_at && new Date(e.posted_at).getTime() < cutoff) { stats.skippedOld++; continue; }
        if (e.closing_at && new Date(e.closing_at).getTime() < Date.now()) continue;
        if (!e.apply_url) continue; // a job without an original link can't be verified or applied to
        const row: Record<string, any> = { ...e, last_seen_at: now };
        if (raw.authoritative) {
          // Seen in the employer's own feed right now → active and verified
          row.status = "active";
          row.status_reason = "Listed in employer feed";
          row.last_verified_at = now;
          row.last_checked_at = now;
          row.verify_fail_count = 0;
        }
        rows.set(e.source_job_id, row);
      }

      const list = Array.from(rows.values());
      for (let i = 0; i < list.length; i += 200) {
        const chunk = list.slice(i, i + 200);
        const { error } = await db().from("jobs").upsert(chunk, { onConflict: "source_id,source_job_id", defaultToNull: false });
        if (error) throw new Error(`upsert: ${error.message}`);
        s.upserted += chunk.length;
      }
      stats.upserted += s.upserted;

      // Close jobs that vanished from complete employer feeds
      for (const scope of res.completeScopes ?? []) {
        const { data, error } = await db()
          .from("jobs")
          .update({ status: "expired", status_reason: "Removed from employer career feed", last_checked_at: now })
          .eq("source_id", src.id)
          .like("source_job_id", `${scope.replace(/[%_]/g, "\\$&")}%`)
          .lt("last_seen_at", runStart.toISOString())
          .neq("status", "expired")
          .select("id");
        if (error) log(`  close-missing ${scope}: ${error.message}`);
        else if (data?.length) { stats.closedByFeed += data.length; s.closed = (s.closed ?? 0) + data.length; }
      }

      await db().from("sources").update({
        last_run_at: new Date().toISOString(),
        last_status: "ok",
        last_error: null,
        last_found: s.upserted,
        state: res.state ?? src.state ?? {},
      }).eq("id", src.id);
      log(`✓ ${src.id}: fetched ${s.fetched}, saved ${s.upserted}${s.closed ? `, closed ${s.closed}` : ""} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    } catch (e) {
      stats.errors++;
      s.error = (e as Error).message;
      log(`✗ ${src.id}: ${(e as Error).message}`);
      await db().from("sources").update({ last_run_at: new Date().toISOString(), last_status: "error", last_error: (e as Error).message.slice(0, 1000) }).eq("id", src.id);
    }
  }

  const dup = await db().rpc("recompute_duplicates");
  if (dup.error) log(`dedupe: ${dup.error.message}`);
  else { stats.duplicatesChanged = dup.data; log(`dedupe: ${dup.data} job(s) re-grouped`); }
  return stats;
}
