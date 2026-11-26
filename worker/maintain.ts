import { db } from "./db";
import { envInt } from "./env";
import { getJson } from "./http";
import { log } from "./log";
import { CATEGORY_SEED } from "../shared/taxonomy";
import { DEFAULT_FX } from "../shared/salary";
import { DEFAULT_SOURCES } from "./sources";

/** Refresh exchange rates (free, no key: open.er-api.com). Falls back to built-in table. */
export async function refreshFx() {
  try {
    const data = await getJson<any>("https://open.er-api.com/v6/latest/USD", { retries: 2 });
    const rates: Record<string, number> = data.rates ?? {};
    const rows = Object.keys(DEFAULT_FX).filter((c) => rates[c]).map((c) => ({ currency: c, per_usd: rates[c], updated_at: new Date().toISOString() }));
    if (rows.length) {
      const { error } = await db().from("fx_rates").upsert(rows, { onConflict: "currency" });
      if (error) throw new Error(error.message);
      log(`fx: updated ${rows.length} currencies`);
      return rows.length;
    }
  } catch (e) {
    log(`fx refresh failed (${(e as Error).message}); keeping previous rates`);
  }
  return 0;
}

export async function maintain() {
  const stats: Record<string, number> = {};
  stats.fx = await refreshFx();

  // Purge long-expired jobs (keep saved ones)
  const purgeDays = envInt("PURGE_EXPIRED_DAYS", 120);
  const cutoff = new Date(Date.now() - purgeDays * 86400e3).toISOString();
  const saved = ((await db().from("saved_jobs").select("job_id")).data ?? []).map((r: any) => r.job_id);
  let del = db().from("jobs").delete().eq("status", "expired").lt("last_seen_at", cutoff);
  if (saved.length) del = del.not("id", "in", `(${saved.join(",")})`);
  const purged = await del.select("id");
  stats.purged = purged.data?.length ?? 0;
  if (purged.error) log(`purge: ${purged.error.message}`);
  else log(`purged ${stats.purged} job(s) expired > ${purgeDays} days`);

  // Trim history/logs
  for (const [table, keep] of [["search_history", 5000], ["runs", 1500]] as const) {
    const { data } = await db().from(table).select("id").order("id", { ascending: false }).range(keep, keep);
    if (data?.length) {
      const { error } = await db().from(table).delete().lte("id", (data[0] as any).id);
      if (error) log(`trim ${table}: ${error.message}`);
    }
  }

  const dup = await db().rpc("recompute_duplicates");
  stats.duplicatesChanged = dup.data ?? 0;
  log(`dedupe: ${stats.duplicatesChanged} job(s) re-grouped`);
  return stats;
}

/** Insert default sources & categories that don't exist yet (never overwrites your edits). */
export async function seed() {
  const cats = CATEGORY_SEED.map((c, i) => ({ slug: c.slug, name: c.name, keywords: c.keywords, titles: c.titles ?? [], skills: c.skills ?? [], sort: i * 10 }));
  // parents first so the FK is satisfied
  const r1 = await db().from("categories").upsert(cats, { onConflict: "slug", ignoreDuplicates: true });
  if (r1.error) throw new Error(`seed categories: ${r1.error.message}`);
  for (const c of CATEGORY_SEED.filter((c) => c.parent)) await db().from("categories").update({ parent_slug: c.parent }).eq("slug", c.slug).is("parent_slug", null);
  const r2 = await db().from("sources").upsert(DEFAULT_SOURCES, { onConflict: "id", ignoreDuplicates: true });
  if (r2.error) throw new Error(`seed sources: ${r2.error.message}`);
  const fx = Object.entries(DEFAULT_FX).map(([currency, per_usd]) => ({ currency, per_usd }));
  await db().from("fx_rates").upsert(fx, { onConflict: "currency", ignoreDuplicates: true });
  log(`seeded ${cats.length} categories, ${DEFAULT_SOURCES.length} sources`);
  return { categories: cats.length, sources: DEFAULT_SOURCES.length };
}
