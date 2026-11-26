"use client";
import { useEffect, useState } from "react";
import { Briefcase, Lock } from "lucide-react";
import { supabase } from "@/lib/supabase";

export function Login({ mfaOnly = false }: { mfaOnly?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needMfa, setNeedMfa] = useState<{ factorId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Already signed in with a password but the account requires a second factor
  useEffect(() => {
    if (!mfaOnly) return;
    supabase().auth.mfa.listFactors().then(({ data }) => {
      const totp = data?.totp?.find((f) => f.status === "verified");
      if (totp) setNeedMfa({ factorId: totp.id });
    });
  }, [mfaOnly]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const sb = supabase();
      if (needMfa) {
        const { data: ch, error: ce } = await sb.auth.mfa.challenge({ factorId: needMfa.factorId });
        if (ce) throw ce;
        const { error: ve } = await sb.auth.mfa.verify({ factorId: needMfa.factorId, challengeId: ch.id, code });
        if (ve) throw ve;
        window.location.reload();
        return;
      }
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      // If two-factor is enabled, require the TOTP code before continuing
      const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        const { data: f } = await sb.auth.mfa.listFactors();
        const totp = f?.totp?.[0];
        if (totp) { setNeedMfa({ factorId: totp.id }); return; }
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-2">
          <Briefcase className="h-7 w-7 text-brand-600" />
          <div>
            <h1 className="text-lg font-semibold">Global Job Portal</h1>
            <p className="text-xs text-slate-500">Private — owner sign-in only</p>
          </div>
        </div>
        {!needMfa ? (
          <>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" className="input mb-4" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <label className="label" htmlFor="password">Password</label>
            <input id="password" className="input mb-6" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </>
        ) : (
          <>
            <label className="label" htmlFor="code">Authenticator code</label>
            <input id="code" className="input mb-6 tracking-widest" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
          </>
        )}
        {error && <p className="mb-4 rounded-lg bg-red-50 p-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}><Lock className="h-4 w-4" /> {busy ? "Signing in…" : needMfa ? "Verify" : "Sign in"}</button>
      </form>
    </div>
  );
}
