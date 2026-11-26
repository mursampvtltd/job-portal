"use client";
import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import { useAiPreference } from "@/components/SearchBar";
import { ErrorBox, Section, Toggle } from "@/components/ui";
import { functionStatus } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

export default function Settings() {
  const { session } = useAuth();
  const [useAi, setUseAi] = useAiPreference();
  const [fn, setFn] = useState<{ github: boolean; ai: boolean } | null | "missing">(null);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mfa, setMfa] = useState<{ id: string; qr?: string; secret?: string; verified: boolean } | null>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    functionStatus().then((s) => setFn(s)).catch(() => setFn("missing"));
    supabase().auth.mfa.listFactors().then(({ data }) => {
      const f = data?.totp?.[0];
      if (f) setMfa({ id: f.id, verified: f.status === "verified" });
    });
  }, []);

  async function changePassword() {
    setErr(null); setMsg(null);
    if (pw.length < 12) { setErr("Use at least 12 characters."); return; }
    if (pw !== pw2) { setErr("Passwords don't match."); return; }
    const { error } = await supabase().auth.updateUser({ password: pw });
    if (error) setErr(error.message); else { setMsg("Password changed."); setPw(""); setPw2(""); }
  }

  async function enrollMfa() {
    setErr(null);
    const { data, error } = await supabase().auth.mfa.enroll({ factorType: "totp", friendlyName: "Job portal" });
    if (error) { setErr(error.message); return; }
    setMfa({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret, verified: false });
  }
  async function verifyMfa() {
    if (!mfa) return;
    const { data: ch, error: ce } = await supabase().auth.mfa.challenge({ factorId: mfa.id });
    if (ce) { setErr(ce.message); return; }
    const { error } = await supabase().auth.mfa.verify({ factorId: mfa.id, challengeId: ch.id, code });
    if (error) setErr(error.message); else { setMfa({ ...mfa, verified: true, qr: undefined, secret: undefined }); setMsg("Two-factor authentication enabled."); }
  }
  async function removeMfa() {
    if (!mfa || !confirm("Disable two-factor authentication?")) return;
    const { error } = await supabase().auth.mfa.unenroll({ factorId: mfa.id });
    if (error) setErr(error.message); else setMfa(null);
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold">Settings</h1>
      {msg && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">{msg}</p>}
      <div className="mt-4"><ErrorBox error={err} /></div>

      <Section title="Account">
        <div className="card space-y-3 p-5">
          <p className="text-sm">Signed in as <strong>{session?.user.email}</strong>. Public sign-up is disabled — this portal has a single owner.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><span className="label">New password</span><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
            <div><span className="label">Repeat</span><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
          </div>
          <button className="btn-secondary" onClick={changePassword}><KeyRound className="h-4 w-4" /> Change password</button>
        </div>
      </Section>

      <Section title="Two-factor authentication">
        <div className="card space-y-3 p-5 text-sm">
          {mfa?.verified ? (
            <><p className="flex items-center gap-2 text-emerald-700"><ShieldCheck className="h-4 w-4" /> Enabled — an authenticator code is required at sign-in.</p><button className="btn-secondary" onClick={removeMfa}>Disable</button></>
          ) : mfa?.qr ? (
            <>
              <p>Scan with Google Authenticator / Microsoft Authenticator / 1Password, then enter the 6-digit code.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mfa.qr} alt="TOTP QR code" className="h-44 w-44 rounded bg-white p-2" />
              <p className="text-xs text-slate-500">Secret: <code>{mfa.secret}</code></p>
              <div className="flex gap-2"><input className="input w-40" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn-primary" onClick={verifyMfa}>Verify</button></div>
            </>
          ) : (
            <><p>Add a second factor so a leaked password alone cannot open the portal. (Enable “TOTP” under Supabase → Authentication → Multi-factor first.)</p><button className="btn-secondary" onClick={enrollMfa}>Set up authenticator app</button></>
          )}
        </div>
      </Section>

      <Section title="AI-powered search">
        <div className="card space-y-3 p-5 text-sm">
          <p>The built-in parser converts sentences into filters for free, in your browser. Optionally, Claude can do it on the server (more flexible wording, suggestions).</p>
          <Toggle checked={useAi} onChange={setUseAi} label={<span className="inline-flex items-center gap-1"><Sparkles className="h-4 w-4" /> Use Claude for smart search</span>} />
          <p className="text-xs text-slate-500">
            Edge Function: {fn === null ? "checking…" : fn === "missing" ? "not deployed (optional) — see docs/DEPLOYMENT.md" : `deployed · GitHub trigger ${fn.github ? "configured" : "not configured"} · AI ${fn.ai ? "configured" : "not configured (set ANTHROPIC_API_KEY)"}`}
          </p>
        </div>
      </Section>

      <Section title="Backups & data">
        <div className="card space-y-2 p-5 text-sm">
          <p>A weekly GitHub Actions job writes an <strong>encrypted</strong> backup (AES-256, passphrase = <code>BACKUP_PASSPHRASE</code> secret) and stores it as a workflow artifact for 90 days. Supabase also keeps its own daily backups on paid plans.</p>
          <p>Restore: download the artifact, then run <code>npm run restore -- path\to\file.bak</code> with your Supabase keys in <code>.env.local</code>.</p>
          <p>Export any search or your saved jobs to Excel/CSV from the Search and Saved pages.</p>
        </div>
      </Section>
    </div>
  );
}
