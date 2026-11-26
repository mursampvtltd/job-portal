"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Bookmark, Briefcase, Compass, Database, History, LayoutDashboard, LogOut, Menu, Search, Settings, Tags, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { isConfigured, supabase } from "@/lib/supabase";
import { Login } from "./Login";
import { Spinner } from "./ui";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/search/", label: "Search jobs", icon: Search },
  { href: "/browse/", label: "Browse", icon: Compass },
  { href: "/saved/", label: "Saved jobs", icon: Bookmark },
  { href: "/searches/", label: "Searches & history", icon: History },
  { href: "/sources/", label: "Sources & automation", icon: Database },
  { href: "/taxonomy/", label: "Categories", icon: Tags },
  { href: "/settings/", label: "Settings", icon: Settings },
];

function NotConfigured() {
  return (
    <div className="mx-auto mt-24 max-w-lg card p-8">
      <h1 className="text-xl font-semibold">Portal not configured</h1>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
        <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> were not set when this site was built.
        Add them as GitHub repository <em>variables</em> (Settings → Secrets and variables → Actions → Variables) and re-run the
        “Deploy portal” workflow, or run <code>npm run setup</code> locally. See <code>docs/DEPLOYMENT.md</code>.
      </p>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { session, loading, isOwner, signOut } = useAuth();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [needsMfa, setNeedsMfa] = useState(false);

  useEffect(() => {
    if (isOwner !== false) return;
    supabase().auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => setNeedsMfa(Boolean(data && data.nextLevel === "aal2" && data.currentLevel !== "aal2")));
  }, [isOwner]);

  if (!isConfigured) return <NotConfigured />;
  if (loading) return <div className="flex h-screen items-center justify-center"><Spinner /></div>;
  if (!session) return <Login />;
  if (isOwner === false && needsMfa) return <Login mfaOnly />;
  if (isOwner === false)
    return (
      <div className="mx-auto mt-24 max-w-md card p-8 text-center">
        <h1 className="text-lg font-semibold">Access denied</h1>
        <p className="mt-2 text-sm text-slate-500">This account is not the portal owner.</p>
        <button className="btn-secondary mt-4" onClick={signOut}>Sign out</button>
      </div>
    );

  const isActive = (href: string) => (href === "/" ? path === "/" : path?.startsWith(href.replace(/\/$/, "")));

  return (
    <div className="flex min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 transform border-r border-slate-200 bg-white transition dark:border-slate-800 dark:bg-slate-900 lg:static lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-16 items-center gap-2 border-b border-slate-200 px-5 dark:border-slate-800">
          <Briefcase className="h-6 w-6 text-brand-600" />
          <span className="font-semibold">Global Job Portal</span>
          <button className="ml-auto lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
        </div>
        <nav className="space-y-1 p-3">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} onClick={() => setOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive(href) ? "bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-100" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
              <Icon className="h-4 w-4" /> {label}
            </Link>
          ))}
        </nav>
        <div className="absolute bottom-0 w-full border-t border-slate-200 p-3 dark:border-slate-800">
          <div className="truncate px-3 pb-2 text-xs text-slate-500">{session.user.email}</div>
          <button className="btn-ghost w-full justify-start" onClick={signOut}><LogOut className="h-4 w-4" /> Sign out</button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 lg:hidden">
          <button onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <span className="font-semibold">Global Job Portal</span>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
