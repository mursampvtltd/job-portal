"use client";
import { CheckCircle2, CircleAlert, CircleHelp, Loader2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export function Spinner({ className = "" }: { className?: string }) {
  return <Loader2 className={`h-6 w-6 animate-spin text-brand-600 ${className}`} />;
}

export function StatusBadge({ status, verifiedAt }: { status: string; verifiedAt?: string | null }) {
  if (status === "active")
    return <span className="chip bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" title={verifiedAt ? `Verified ${new Date(verifiedAt).toLocaleString()}` : undefined}><CheckCircle2 className="h-3 w-3" /> Active</span>;
  if (status === "expired") return <span className="chip bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300"><CircleAlert className="h-3 w-3" /> Expired</span>;
  return <span className="chip bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"><CircleHelp className="h-3 w-3" /> Unverified</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card p-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error}</div>;
}

export function StatCard({ label, value, hint, href }: { label: string; value: ReactNode; hint?: string; href?: string }) {
  const body = (
    <div className="card p-4 transition hover:shadow-md">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 rounded border-slate-300 text-brand-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
