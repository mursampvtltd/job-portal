# Global Job Portal (personal, single-user)

A private job-search portal that discovers, verifies and lets you search genuine, active vacancies worldwide across every industry. It is hosted entirely on **GitHub** (GitHub Pages + GitHub Actions) with a free **Supabase** Postgres database, so it runs whether or not your laptop is on.

```
 ┌──────────────── GitHub ────────────────┐        ┌──────────── Supabase ────────────┐
 │ GitHub Pages: static Next.js portal    │──────▶ │ Auth (single owner, optional 2FA)│
 │   (login, search, filters, dashboard)  │  RLS   │ Postgres: jobs, sources, saved…  │
 │                                        │        │   search_jobs() full-text + filters
 │ GitHub Actions (cron, your laptop off) │──────▶ │ Edge Function portal-api         │
 │   discover → enrich → dedupe → verify  │service │   (GitHub trigger, Claude parse) │
 │   maintain (FX, purge) · weekly backup │  role  └──────────────────────────────────┘
 └────────────────────────────────────────┘
            ▲ job APIs / feeds / employer career sites
```

## What it does

- **Sources** (unlimited, editable in the portal): Adzuna (19 countries), Jooble (70+ countries), USAJobs, Google Jobs via SerpApi (includes LinkedIn/Indeed/Glassdoor listings the authorised way), The Muse, Remotive, Remote OK, We Work Remotely, Arbeitnow, Himalayas, Jobicy, any RSS/Atom feed, and direct employer career systems: Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Recruitee and any career page that publishes schema.org `JobPosting` data (robots.txt respected).
- **Classification**: 50+ industries with expandable sub-categories, keywords, titles and skills; career level (intern → C-suite), employment type (13 types), work arrangement (10 types), experience years, salary (normalised to USD/month with daily FX), education, certifications (ACCA, CPA, CFA, …), languages, visa sponsorship, relocation, employer type (direct, agency, startup, MNC, outsourcing, government, NGO).
- **Search**: keyword + Boolean (`AND`/`OR`/`NOT`, `"phrases"`, `-exclude`), title-only, excluded keywords, 30+ multi-select filters (countries, regions, states, cities, “I live in” remote eligibility, salary range & currency & period, dates, closing date, status…), relevance/date/salary/closing/verified sorting, pagination, list/grid view, unlimited saved searches, search history, Excel/CSV export.
- **Smart search**: type a sentence — e.g. *“Find remote Senior Accountant jobs in Australia, UK, Canada and UAE accepting candidates from Pakistan, requiring 3–5 years of experience and paying at least USD 1,500 monthly”* — and it becomes filters. A built-in parser does this for free in the browser; Claude can optionally do it server-side. Related titles and categories are suggested.
- **Verification**: publication dates from the source, original Apply links, duplicate detection across sources (employer feeds win), closing dates, 404/410 checks, “position closed” wording, schema.org `validThrough`, employer-feed removals, age limits. Each job shows **Active / Unverified / Expired**, the reason and the last verification date. Nothing is invented: salaries the source estimated (e.g. Adzuna “predicted”) are not stored.
- **Security**: one owner account, public sign-up disabled, Row Level Security on every table (enforces 2FA when enrolled), secrets only in GitHub/Supabase secrets, the browser only has the public anon key.
- **Automation**: GitHub Actions on a schedule (discover every 6 h, verify daily, maintenance daily, encrypted backup weekly), manual runs from the portal or the Actions tab, retries, logs in the portal and in Actions.

Out of scope by design: CVs, candidate profiles, application tracking, recruitment management.

## Quick start (Windows)

```powershell
cd "D:\Tax Folder\JobPortal"
npm install
npm run setup        # wizard: Supabase keys → .env.local, migrations, owner account, GitHub secrets list
npm run discover     # fetch jobs once from your machine (optional)
npm run dev          # http://localhost:3000
```

Then follow **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** to put it on GitHub.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` | Portal dev server / static export to `out/` |
| `npm run setup` | Interactive setup wizard |
| `npm test` / `npm run typecheck` | Unit + database tests (real Postgres via PGlite) / TypeScript |
| `npm run worker -- discover [--source adzuna,remotive] [--query "tax manager"] [--country gb]` | Discover jobs |
| `npm run verify` · `npm run dedupe` · `npm run maintain` | Verify vacancies · regroup duplicates · FX/purge/trim |
| `npm run db:migrate` · `npm run worker -- seed` | Apply SQL migrations · add default sources/categories |
| `npm run backup` · `npm run restore -- file.bak` | Encrypted backup / restore |

## Project layout

```
src/                 Next.js portal (static export, client-side Supabase with RLS)
shared/              Code shared by portal and worker: taxonomy, countries, salary, classifier, Boolean & NL parsers
worker/              GitHub Actions worker: connectors (worker/sources), discover, verify, maintain, backup, migrate
supabase/migrations  Database schema, RLS policies, search_jobs() and helpers
supabase/functions   Edge Function portal-api (workflow trigger + optional Claude parsing)
.github/workflows    jobs.yml (automation) · deploy.yml (Pages) · database.yml · ci.yml
scripts/setup.ts     Setup wizard
tests/               Vitest unit tests + PGlite database tests
docs/                Deployment and source guides
```

## Costs

Everything fits free tiers for one user: GitHub Pages + Actions (public repo: unlimited Actions minutes; private repo: 2,000 min/month — the default schedule uses roughly 600–900), Supabase free tier (500 MB database ≈ 100k+ jobs). Optional paid extras: SerpApi (Google Jobs), Anthropic API (AI search), GitHub Pro if you want Pages on a private repository.
