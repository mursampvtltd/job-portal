"use client";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import type { Job } from "@shared/types";
import { JobList } from "@/components/JobCard";
import { Empty, Spinner } from "@/components/ui";
import { exportCsv, exportXlsx } from "@/lib/export";
import { useSavedJobs } from "@/lib/saved";
import { supabase } from "@/lib/supabase";

export default function Saved() {
  const { saved } = useSavedJobs();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [filter, setFilter] = useState<"all" | "active" | "expired">("all");

  useEffect(() => {
    supabase()
      .from("saved_jobs")
      .select("created_at, note, jobs(*)")
      .order("created_at", { ascending: false })
      .then(({ data }) => setJobs(((data ?? []) as any[]).map((r) => r.jobs).filter(Boolean)));
  }, []);

  if (!jobs) return <div className="flex justify-center py-16"><Spinner /></div>;
  const visible = jobs.filter((j) => saved.has(j.id)).filter((j) => filter === "all" || (filter === "expired" ? j.status === "expired" : j.status !== "expired"));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-2xl font-semibold">Saved jobs</h1>
        <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value as any)}>
          <option value="all">All</option><option value="active">Still open</option><option value="expired">Expired</option>
        </select>
        <button className="btn-secondary" onClick={() => exportXlsx(visible, "saved-jobs")}><Download className="h-4 w-4" /> Excel</button>
        <button className="btn-secondary" onClick={() => exportCsv(visible, "saved-jobs")}>CSV</button>
      </div>
      {visible.length ? <JobList jobs={visible as any} /> : <Empty title="No saved jobs">Use the bookmark icon on any job to save it here.</Empty>}
    </div>
  );
}
