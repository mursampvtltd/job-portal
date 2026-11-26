// Applies supabase/migrations/*.sql in order using a direct Postgres connection (SUPABASE_DB_URL).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { env } from "./env";
import { log } from "./log";

export async function migrate(dir = "supabase/migrations") {
  const url = env("SUPABASE_DB_URL", true)!;
  const client = new pg.Client({ connectionString: url, ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query("create table if not exists schema_migrations (filename text primary key, applied_at timestamptz not null default now())");
    await client.query("alter table schema_migrations enable row level security");
    const done = new Set((await client.query("select filename from schema_migrations")).rows.map((r) => r.filename));
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    let applied = 0;
    for (const f of files) {
      if (done.has(f)) continue;
      log(`applying ${f}`);
      const sql = readFileSync(path.join(dir, f), "utf8");
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into schema_migrations(filename) values ($1)", [f]);
        await client.query("commit");
        applied++;
      } catch (e) {
        await client.query("rollback");
        throw new Error(`${f}: ${(e as Error).message}`);
      }
    }
    log(applied ? `applied ${applied} migration(s)` : "database is up to date");
    return { applied };
  } finally {
    await client.end();
  }
}
