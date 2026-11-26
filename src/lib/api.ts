"use client";
// Calls to the optional Supabase Edge Function `portal-api`, which holds server-side secrets
// (GitHub token for triggering workflows, Anthropic key for AI query parsing).
import type { SearchParams } from "@shared/types";
import { supabase } from "./supabase";

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().functions.invoke("portal-api", { body });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as any).context;
      if (ctx?.json) msg = (await ctx.json()).error ?? msg;
    } catch { /* keep message */ }
    if (/Failed to send|not found|404/i.test(msg)) msg = "The portal-api Edge Function is not deployed yet (see docs/DEPLOYMENT.md → Edge Function).";
    throw new Error(msg);
  }
  return data as T;
}

export type Task = "discover" | "verify" | "maintain" | "backup" | "all";

export function dispatchWorkflow(task: Task, opts: { query?: string; country?: string; sources?: string } = {}) {
  return call<{ ok: boolean; message: string }>({ action: "dispatch", task, ...opts });
}

export function aiParse(text: string) {
  return call<{ params: SearchParams; notes: string[]; related?: string[] }>({ action: "ai-parse", text });
}

export function functionStatus() {
  return call<{ ok: boolean; github: boolean; ai: boolean }>({ action: "status" });
}
