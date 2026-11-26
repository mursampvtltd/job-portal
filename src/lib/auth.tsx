"use client";
import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase, isConfigured } from "./supabase";

interface AuthState {
  session: Session | null;
  loading: boolean;
  isOwner: boolean | null;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState>({ session: null, loading: true, isOwner: null, signOut: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOwner, setIsOwner] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isConfigured) { setLoading(false); return; }
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setIsOwner(null); return; }
    supabase().rpc("is_owner").then(({ data, error }) => setIsOwner(error ? false : Boolean(data)));
  }, [session]);

  return (
    <Ctx.Provider value={{ session, loading, isOwner, signOut: async () => { await supabase().auth.signOut(); } }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
