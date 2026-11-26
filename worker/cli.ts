// Worker entry point — used by GitHub Actions and locally:
//   npm run worker -- discover [--source adzuna,remotive] [--query "senior accountant"] [--country gb]
//   npm run worker -- verify [--limit 400]
//   npm run worker -- dedupe | maintain | seed | migrate | backup | restore <file> | all
import "./env";
import { backup, restore } from "./backup";
import { db } from "./db";
import { discover } from "./discover";
import { log, logText } from "./log";
import { maintain, refreshFx, seed } from "./maintain";
import { migrate } from "./migrate";
import { verify } from "./verify";

function args() {
  const [task = "help", ...rest] = process.argv.slice(2);
  const flags: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      flags[k] = v ?? (rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : "true");
    } else positional.push(a);
  }
  return { task, flags, positional };
}

const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;

async function logged<T>(task: string, trigger: string, fn: () => Promise<T>): Promise<T> {
  let runId: number | null = null;
  try {
    const { data } = await db().from("runs").insert({ task, trigger, github_run_url: runUrl }).select("id").single();
    runId = (data as any)?.id ?? null;
  } catch { /* logging is best-effort */ }
  try {
    const stats = await fn();
    const status = (stats as any)?.errors ? "partial" : "ok";
    if (runId) await db().from("runs").update({ status, finished_at: new Date().toISOString(), stats: stats ?? {}, log: logText() }).eq("id", runId);
    return stats;
  } catch (e) {
    log(`FAILED: ${(e as Error).message}`);
    if (runId) await db().from("runs").update({ status: "error", finished_at: new Date().toISOString(), log: logText() }).eq("id", runId);
    throw e;
  }
}

async function main() {
  const { task, flags, positional } = args();
  const trigger = flags.trigger ?? (process.env.GITHUB_EVENT_NAME === "schedule" ? "schedule" : "manual");
  const list = (s?: string) => (s && s !== "true" ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined);
  const query = flags.query && flags.query !== "true" ? flags.query : undefined;
  const country = flags.country && flags.country !== "true" ? flags.country : undefined;

  switch (task) {
    case "discover":
      console.log(await logged("discover", trigger, () => discover({ sources: list(flags.source), query, country })));
      break;
    case "verify":
      console.log(await logged("verify", trigger, () => verify({ limit: flags.limit ? Number(flags.limit) : undefined })));
      break;
    case "dedupe":
      console.log(await logged("dedupe", trigger, async () => ({ changed: (await db().rpc("recompute_duplicates")).data })));
      break;
    case "maintain":
      console.log(await logged("maintain", trigger, maintain));
      break;
    case "fx":
      await refreshFx();
      break;
    case "seed":
      console.log(await seed());
      break;
    case "migrate":
      await migrate();
      break;
    case "backup":
      console.log(await logged("backup", trigger, () => backup(flags.dir)));
      break;
    case "restore":
      if (!positional[0]) throw new Error("usage: restore <backup-file>");
      console.log(await restore(positional[0]));
      break;
    case "all":
      console.log(await logged("discover", trigger, () => discover({ sources: list(flags.source) })));
      console.log(await logged("verify", trigger, () => verify({})));
      console.log(await logged("maintain", trigger, maintain));
      break;
    default:
      console.log("tasks: discover | verify | dedupe | maintain | fx | seed | migrate | backup | restore <file> | all");
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
