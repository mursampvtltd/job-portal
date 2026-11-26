"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Play, Plus, Trash2, XCircle } from "lucide-react";
import connectors from "@/generated/connectors.json";
import { ErrorBox, Section, Spinner, Toggle } from "@/components/ui";
import { dispatchWorkflow, type Task } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { supabase } from "@/lib/supabase";

interface Source { id: string; name: string; type: string; enabled: boolean; priority: number; config: any; last_run_at: string | null; last_status: string | null; last_error: string | null; last_found: number | null }
interface Run { id: number; task: string; trigger: string | null; status: string; started_at: string; finished_at: string | null; stats: any; log: string | null; github_run_url: string | null }
interface Conn { type: string; label: string; description: string; requiredEnv: string[]; supportsQuery: boolean; exampleConfig: any }

const CATALOG = connectors as Conn[];
const REPO = process.env.NEXT_PUBLIC_GITHUB_REPO ?? "";

function SourceEditor({ src, onSaved, onCancel }: { src: Partial<Source>; onSaved: () => void; onCancel: () => void }) {
  const isNew = !src.id;
  const [id, setId] = useState(src.id ?? "");
  const [name, setName] = useState(src.name ?? "");
  const [type, setType] = useState(src.type ?? CATALOG[0].type);
  const [priority, setPriority] = useState(src.priority ?? 50);
  const [config, setConfig] = useState(JSON.stringify(src.config ?? CATALOG.find((c) => c.type === (src.type ?? CATALOG[0].type))?.exampleConfig ?? {}, null, 2));
  const [error, setError] = useState<string | null>(null);
  const conn = CATALOG.find((c) => c.type === type);

  async function save() {
    setError(null);
    let cfg: unknown;
    try { cfg = JSON.parse(config); } catch { setError("Config is not valid JSON"); return; }
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id)) { setError("ID: lowercase letters, numbers and dashes"); return; }
    const row = { id, name: name || conn?.label || id, type, priority, config: cfg };
    const { error } = isNew ? await supabase().from("sources").insert({ ...row, enabled: true }) : await supabase().from("sources").update(row).eq("id", id);
    if (error) setError(error.message); else onSaved();
  }

  return (
    <div className="card space-y-3 border-brand-300 p-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <div><span className="label">ID</span><input className="input" value={id} disabled={!isNew} onChange={(e) => setId(e.target.value)} placeholder="e.g. greenhouse-fintech" /></div>
        <div><span className="label">Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div>
          <span className="label">Connector</span>
          <select className="input" value={type} disabled={!isNew} onChange={(e) => { setType(e.target.value); setConfig(JSON.stringify(CATALOG.find((c) => c.type === e.target.value)?.exampleConfig ?? {}, null, 2)); }}>
            {CATALOG.map((c) => <option key={c.type} value={c.type}>{c.label}</option>)}
          </select>
        </div>
        <div><span className="label">Priority (dedupe)</span><input className="input" type="number" value={priority} onChange={(e) => setPriority(Number(e.target.value))} /></div>
      </div>
      {conn && <p className="text-xs text-slate-500">{conn.description}{conn.requiredEnv.length ? <> Requires GitHub secrets: <code>{conn.requiredEnv.join(", ")}</code>.</> : " No API key needed."}</p>}
      <div><span className="label">Config (JSON — never put API keys here)</span><textarea className="input h-48 font-mono text-xs" value={config} onChange={(e) => setConfig(e.target.value)} /></div>
      <ErrorBox error={error} />
      <div className="flex gap-2"><button className="btn-primary" onClick={save}>Save</button><button className="btn-secondary" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

export default function Sources() {
  const [sources, setSources] = useState<Source[] | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [editing, setEditing] = useState<Partial<Source> | null>(null);
  const [openLog, setOpenLog] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    supabase().from("sources").select("*").order("priority", { ascending: false }).then(({ data }) => setSources((data ?? []) as Source[]));
    supabase().from("runs").select("*").order("started_at", { ascending: false }).limit(30).then(({ data }) => setRuns((data ?? []) as Run[]));
  };
  useEffect(load, []);

  async function trigger(task: Task, sources?: string) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await dispatchWorkflow(task, { sources });
      setMsg(r.message);
      setTimeout(load, 8000);
    } catch (e) {
      setMsg(`${(e as Error).message}${REPO ? " — you can also run it from GitHub → Actions." : ""}`);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(s: Source, enabled: boolean) {
    await supabase().from("sources").update({ enabled }).eq("id", s.id);
    load();
  }
  async function remove(s: Source) {
    if (!confirm(`Delete source “${s.name}” and all its jobs?`)) return;
    await supabase().from("sources").delete().eq("id", s.id);
    load();
  }

  if (!sources) return <div className="flex justify-center py-16"><Spinner /></div>;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold">Sources & automation</h1>
        <button className="btn-primary" disabled={busy} onClick={() => trigger("discover")}><Play className="h-4 w-4" /> Run discovery now</button>
        <button className="btn-secondary" disabled={busy} onClick={() => trigger("verify")}>Verify vacancies</button>
        <button className="btn-secondary" disabled={busy} onClick={() => trigger("maintain")}>Maintenance</button>
        <button className="btn-secondary" disabled={busy} onClick={() => trigger("backup")}>Backup</button>
        {REPO && <a className="btn-ghost" href={`https://github.com/${REPO}/actions`} target="_blank" rel="noopener noreferrer">GitHub Actions <ExternalLink className="h-3.5 w-3.5" /></a>}
      </div>
      <p className="mt-2 text-sm text-slate-500">
        Automation runs on GitHub Actions on a schedule (see <code>.github/workflows/jobs.yml</code>) — your computer can be off. API keys are GitHub secrets and never reach this page.
      </p>
      {msg && <div className="mt-3 rounded-lg bg-brand-50 p-3 text-sm text-brand-700 dark:bg-brand-900/40 dark:text-brand-100">{msg}</div>}

      <Section title={`Sources (${sources.length})`} action={<button className="btn-secondary" onClick={() => setEditing({})}><Plus className="h-4 w-4" /> Add source</button>}>
        {editing && !editing.id && <div className="mb-4"><SourceEditor src={editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} /></div>}
        <div className="space-y-2">
          {sources.map((s) => (
            editing?.id === s.id ? <SourceEditor key={s.id} src={s} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} /> : (
              <div key={s.id} className="card flex flex-wrap items-center gap-3 p-4">
                <Toggle checked={s.enabled} onChange={(v) => toggle(s, v)} label="" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{s.name} <span className="text-xs font-normal text-slate-500">({s.type} · priority {s.priority})</span></div>
                  <div className="text-xs text-slate-500">
                    {s.last_run_at ? <>Last run {timeAgo(s.last_run_at)} · {s.last_status === "ok" ? <span className="text-emerald-600">ok, {s.last_found ?? 0} jobs</span> : s.last_status === "skipped" ? <span className="text-amber-600">skipped</span> : s.last_status === "error" ? <span className="text-red-600">error</span> : <span>{s.last_status ?? "—"}</span>}</> : "Never run"}
                    {s.last_error && <span className="block text-red-600">{s.last_error}</span>}
                  </div>
                </div>
                <button className="btn-ghost" disabled={busy} onClick={() => trigger("discover", s.id)} title="Run only this source"><Play className="h-4 w-4" /></button>
                <button className="btn-secondary" onClick={() => setEditing(s)}>Edit</button>
                <button className="btn-ghost" onClick={() => remove(s)} aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
              </div>
            )
          ))}
        </div>
      </Section>

      <Section title="Recent automation runs" action={<button className="btn-ghost text-xs" onClick={load}>Refresh</button>}>
        <div className="card divide-y divide-slate-100 text-sm dark:divide-slate-800">
          {runs.length === 0 && <p className="p-4 text-slate-500">No runs yet.</p>}
          {runs.map((r) => (
            <div key={r.id} className="p-3">
              <div className="flex flex-wrap items-center gap-3">
                {r.status === "ok" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : r.status === "running" ? <Spinner className="h-4 w-4" /> : <XCircle className={`h-4 w-4 ${r.status === "partial" ? "text-amber-500" : "text-red-600"}`} />}
                <span className="font-medium">{r.task}</span>
                <span className="text-xs text-slate-500">{r.trigger} · {timeAgo(r.started_at)}{r.finished_at ? ` · ${Math.round((new Date(r.finished_at).getTime() - new Date(r.started_at).getTime()) / 1000)}s` : ""}</span>
                <span className="text-xs text-slate-500">
                  {r.stats?.upserted !== undefined && `${r.stats.upserted} saved`}{r.stats?.checked !== undefined && `${r.stats.checked} checked, ${r.stats.expired} expired`}
                </span>
                <span className="ml-auto flex gap-2">
                  {r.log && <button className="text-xs text-brand-600 hover:underline" onClick={() => setOpenLog(openLog === r.id ? null : r.id)}>{openLog === r.id ? "Hide log" : "Log"}</button>}
                  {r.github_run_url && <a className="text-xs text-brand-600 hover:underline" href={r.github_run_url} target="_blank" rel="noopener noreferrer">GitHub</a>}
                </span>
              </div>
              {openLog === r.id && <pre className="mt-2 max-h-96 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-200">{r.log}</pre>}
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
