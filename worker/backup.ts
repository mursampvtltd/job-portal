// Encrypted backups (AES-256-GCM, key derived from BACKUP_PASSPHRASE with scrypt).
// Backups are uploaded as GitHub Actions artifacts — encryption keeps them private even if the repo is public.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { db, fetchAll } from "./db";
import { env } from "./env";
import { log } from "./log";

const TABLES = ["sources", "categories", "fx_rates", "jobs", "saved_jobs", "saved_searches", "search_history"] as const;
const MAGIC = Buffer.from("GJPBK1");

function key(salt: Buffer) {
  const pass = env("BACKUP_PASSPHRASE", true)!;
  if (pass.length < 12) throw new Error("BACKUP_PASSPHRASE must be at least 12 characters");
  return scryptSync(pass, salt, 32);
}

export async function backup(dir = "backups") {
  const dump: Record<string, unknown[]> = {};
  for (const t of TABLES) {
    // Active/unverified jobs only — expired ones are re-discoverable and would bloat the file
    dump[t] = await fetchAll(
      (from, to) => (t === "jobs" ? db().from(t).select("*").neq("status", "expired").range(from, to) : db().from(t).select("*").range(from, to)),
      `backup ${t}`,
    );
    log(`backup: ${t} ${dump[t].length} rows`);
  }
  // also keep expired jobs that are saved
  const savedIds = new Set((dump.saved_jobs as any[]).map((s) => s.job_id));
  const have = new Set((dump.jobs as any[]).map((j) => j.id));
  const missing = [...savedIds].filter((id) => !have.has(id));
  for (let i = 0; i < missing.length; i += 200) {
    const { data } = await db().from("jobs").select("*").in("id", missing.slice(i, i + 200));
    (dump.jobs as any[]).push(...(data ?? []));
  }
  for (const j of dump.jobs as any[]) { delete j.search_vector; delete j.raw; }

  const plain = gzipSync(Buffer.from(JSON.stringify({ version: 1, created_at: new Date().toISOString(), tables: dump })));
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(salt), iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const out = Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), enc]);
  mkdirSync(dir, { recursive: true });
  const file = `${dir}/jobportal-${new Date().toISOString().slice(0, 10)}.bak`;
  writeFileSync(file, out);
  log(`backup written: ${file} (${(out.length / 1024).toFixed(0)} KB, encrypted)`);
  return { file, bytes: out.length };
}

export async function restore(file: string) {
  const buf = readFileSync(file);
  if (!buf.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Not a portal backup file");
  let o = MAGIC.length;
  const salt = buf.subarray(o, (o += 16));
  const iv = buf.subarray(o, (o += 12));
  const tag = buf.subarray(o, (o += 16));
  const decipher = createDecipheriv("aes-256-gcm", key(salt), iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(buf.subarray(o)), decipher.final()]);
  const data = JSON.parse(gunzipSync(plain).toString("utf8"));
  const conflict: Record<string, string> = { sources: "id", categories: "slug", fx_rates: "currency", jobs: "id", saved_jobs: "job_id", saved_searches: "id", search_history: "id" };
  for (const t of TABLES) {
    let rows = (data.tables[t] ?? []) as any[];
    if (t === "categories") rows = [...rows.filter((r) => !r.parent_slug), ...rows.filter((r) => r.parent_slug)];
    if (t === "jobs") rows = [...rows.filter((r) => !r.duplicate_of), ...rows.filter((r) => r.duplicate_of)];
    if (t === "search_history") rows = rows.map(({ id: _id, ...r }) => r);
    for (let i = 0; i < rows.length; i += 300) {
      const { error } = t === "search_history"
        ? await db().from(t).insert(rows.slice(i, i + 300))
        : await db().from(t).upsert(rows.slice(i, i + 300), { onConflict: conflict[t] });
      if (error) throw new Error(`restore ${t}: ${error.message}`);
    }
    log(`restore: ${t} ${rows.length} rows`);
  }
  return { restoredFrom: file, created_at: data.created_at };
}
