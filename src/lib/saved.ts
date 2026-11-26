"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

let cache: Set<string> | null = null;
const listeners = new Set<(s: Set<string>) => void>();

async function load(): Promise<Set<string>> {
  if (cache) return cache;
  const { data } = await supabase().from("saved_jobs").select("job_id");
  cache = new Set((data ?? []).map((r: any) => r.job_id));
  return cache;
}

/** Shared saved-job state across all cards on the page. */
export function useSavedJobs() {
  const [saved, setSaved] = useState<Set<string>>(cache ?? new Set());
  useEffect(() => {
    load().then((s) => setSaved(new Set(s)));
    const l = (s: Set<string>) => setSaved(new Set(s));
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  const toggle = useCallback(async (id: string) => {
    const s = await load();
    if (s.has(id)) {
      s.delete(id);
      await supabase().from("saved_jobs").delete().eq("job_id", id);
    } else {
      s.add(id);
      await supabase().from("saved_jobs").upsert({ job_id: id });
    }
    listeners.forEach((l) => l(s));
  }, []);
  return { saved, toggle };
}
