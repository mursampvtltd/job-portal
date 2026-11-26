"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Public values only: the anon key is designed to be exposed; Row Level Security
// restricts every table to the single portal owner. No secret keys live in the browser.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL || "http://localhost", SUPABASE_ANON_KEY || "missing", {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "gjp-auth" },
    });
  }
  return client;
}
