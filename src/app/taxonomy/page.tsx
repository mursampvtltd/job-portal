"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ErrorBox } from "@/components/ui";
import { invalidateCategories, useCategories, type CategoryRow } from "@/lib/options";
import { supabase } from "@/lib/supabase";

const split = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

function Editor({ cat, parents, onDone }: { cat: Partial<CategoryRow>; parents: CategoryRow[]; onDone: () => void }) {
  const isNew = !cat.slug;
  const [slug, setSlug] = useState(cat.slug ?? "");
  const [name, setName] = useState(cat.name ?? "");
  const [parent, setParent] = useState(cat.parent_slug ?? "");
  const [keywords, setKeywords] = useState((cat.keywords ?? []).join(", "));
  const [titles, setTitles] = useState((cat.titles ?? []).join(", "));
  const [skills, setSkills] = useState((cat.skills ?? []).join(", "));
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!/^[a-z0-9_]{2,40}$/.test(slug)) { setError("Slug: lowercase letters, numbers, underscore"); return; }
    const row = { slug, name, parent_slug: parent || null, keywords: split(keywords), titles: split(titles), skills: split(skills), sort: cat.sort ?? 1000 };
    const { error } = isNew ? await supabase().from("categories").insert(row) : await supabase().from("categories").update(row).eq("slug", slug);
    if (error) setError(error.message);
    else { invalidateCategories(); onDone(); }
  }

  return (
    <div className="card space-y-3 border-brand-300 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div><span className="label">Slug</span><input className="input" value={slug} disabled={!isNew} onChange={(e) => setSlug(e.target.value)} /></div>
        <div><span className="label">Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div>
          <span className="label">Parent (makes it a sub-category)</span>
          <select className="input" value={parent} onChange={(e) => setParent(e.target.value)}>
            <option value="">— none —</option>
            {parents.filter((p) => p.slug !== slug).map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
          </select>
        </div>
      </div>
      <div><span className="label">Classification keywords (comma separated, matched in titles)</span><textarea className="input h-20" value={keywords} onChange={(e) => setKeywords(e.target.value)} /></div>
      <div><span className="label">Typical job titles</span><textarea className="input h-16" value={titles} onChange={(e) => setTitles(e.target.value)} /></div>
      <div><span className="label">Skills</span><textarea className="input h-16" value={skills} onChange={(e) => setSkills(e.target.value)} /></div>
      <ErrorBox error={error} />
      <div className="flex gap-2"><button className="btn-primary" onClick={save}>Save</button><button className="btn-secondary" onClick={onDone}>Cancel</button></div>
      <p className="text-xs text-slate-500">New keywords apply to jobs discovered from now on.</p>
    </div>
  );
}

export default function Taxonomy() {
  const cats = useCategories();
  const [editing, setEditing] = useState<Partial<CategoryRow> | null>(null);
  const [, force] = useState(0);
  const top = cats.filter((c) => !c.parent_slug);
  const done = () => { setEditing(null); window.location.reload(); };

  async function remove(c: CategoryRow) {
    if (!confirm(`Delete “${c.name}”${cats.some((s) => s.parent_slug === c.slug) ? " and its sub-categories" : ""}?`)) return;
    await supabase().from("categories").delete().eq("slug", c.slug);
    invalidateCategories();
    force((n) => n + 1);
    window.location.reload();
  }

  const item = (c: CategoryRow, sub = false) =>
    editing?.slug === c.slug ? <Editor key={c.slug} cat={c} parents={top} onDone={done} /> : (
      <div key={c.slug} className={`flex items-start gap-3 p-3 ${sub ? "pl-8" : ""}`}>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{sub && "↳ "}{c.name} <span className="text-xs font-normal text-slate-400">{c.slug}</span></div>
          <div className="truncate text-xs text-slate-500">{c.keywords.join(", ") || "no keywords"}</div>
        </div>
        <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEditing({ parent_slug: c.slug })}>+ Sub</button>
        <button className="btn-secondary px-2 py-1 text-xs" onClick={() => setEditing(c)}>Edit</button>
        <button className="btn-ghost px-2 py-1" onClick={() => remove(c)} aria-label="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
    );

  return (
    <div>
      <div className="mb-4 flex items-center">
        <h1 className="mr-auto text-2xl font-semibold">Industries & categories</h1>
        <button className="btn-primary" onClick={() => setEditing({})}><Plus className="h-4 w-4" /> Add category</button>
      </div>
      <p className="mb-4 text-sm text-slate-500">Unlimited categories and sub-categories. Keywords decide how new jobs are classified; titles and skills power suggestions and filters.</p>
      {editing && !editing.slug && <div className="mb-4"><Editor cat={editing} parents={top} onDone={done} /></div>}
      <div className="card divide-y divide-slate-100 dark:divide-slate-800">
        {top.map((t) => (
          <div key={t.slug}>
            {item(t)}
            {cats.filter((s) => s.parent_slug === t.slug).map((s) => item(s, true))}
          </div>
        ))}
      </div>
    </div>
  );
}
