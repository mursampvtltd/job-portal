# Deployment guide (Windows → GitHub + Supabase)

Total time: about 30–45 minutes. Everything below is free unless marked optional.

---

## 0. Decide: public or private repository

GitHub Pages can publish from a **private** repository only on a paid plan (GitHub Pro, Team or Enterprise). Choose one:

| Option | Cost | Notes |
|---|---|---|
| **A. Private repo + GitHub Pro** | ~US$4/month | Code and Actions logs are private. Actions: 3,000 min/month included. |
| **B. Public repo (free)** | free | Safe by design: the code contains **no secrets**, all data sits behind Supabase login + Row Level Security, and backups are encrypted. Note: the source code and the Actions run logs (job counts, source names, errors) are publicly visible. Unlimited Actions minutes. |

Either way, the portal itself only shows data after you sign in, and only to the owner account.

---

## 1. Install tools on Windows

1. **Node.js 22 LTS** — https://nodejs.org (tick “Add to PATH”). Check: `node -v`.
2. **Git for Windows** — https://git-scm.com/download/win. Check: `git --version`.
3. *(Recommended)* **GitHub CLI** — `winget install GitHub.cli`, then `gh auth login`. The setup wizard can then set all GitHub secrets for you.
4. *(Optional)* **Supabase CLI** — only if you prefer deploying the Edge Function from your PC: `npm i -g supabase`.

Then:

```powershell
cd "D:\Tax Folder\JobPortal"
npm install
```

---

## 2. Create the Supabase project (database + login)

1. Sign up at https://supabase.com → **New project**. Pick a region near you, set a strong **database password** (save it).
2. When it's ready, collect from **Project Settings**:
   - **API** → Project URL, `anon` public key, `service_role` key (secret!).
   - **Database → Connection string → Session pooler** → URI. Replace `[YOUR-PASSWORD]` with the database password.
3. **Authentication → Sign In / Providers → Email**: turn **off** “Allow new users to sign up” (single-user portal). You can leave “Confirm email” on; the wizard creates your account pre-confirmed.
4. *(Recommended)* **Authentication → Multi-Factor**: enable **TOTP**. You'll enrol your authenticator app later from the portal's Settings page; once enrolled, the database refuses sessions without the second factor.

---

## 3. Run the setup wizard

```powershell
npm run setup
```

It asks for the values above (secrets are not echoed) plus optional job-API keys, then:

- writes `.env.local` (git-ignored) including a random `BACKUP_PASSPHRASE` — **copy that passphrase to your password manager**;
- applies `supabase/migrations/*.sql` (tables, indexes, RLS policies, search function);
- seeds the default sources and the industry taxonomy;
- creates your owner account and locks the portal to it;
- sets GitHub secrets/variables automatically if the GitHub CLI is logged in, or prints the list.

> No connection string? The wizard tells you to paste `supabase/migrations/0001_init.sql` then `0002_search.sql` into **Supabase → SQL Editor** and run them.

Try it locally:

```powershell
npm run discover   # first fetch (sources without keys are skipped)
npm run dev        # open http://localhost:3000 and sign in
```

### Free API keys (optional but recommended)

| Source | Get a key | GitHub secret(s) |
|---|---|---|
| Adzuna | https://developer.adzuna.com/signup | `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` |
| Jooble | https://jooble.org/api/about | `JOOBLE_API_KEY` |
| USAJobs | https://developer.usajobs.gov/apirequest/ | `USAJOBS_API_KEY`, `USAJOBS_EMAIL` (the email you registered) |
| Google Jobs (paid, 100 free searches/month) | https://serpapi.com | `SERPAPI_KEY` — then enable the “Google Jobs” source |
| The Muse (raises rate limit) | https://www.themuse.com/developers/api/v2 | `THEMUSE_API_KEY` |

Remotive, Remote OK, We Work Remotely, Arbeitnow, Himalayas, Jobicy and all employer career systems need no key.

---

## 4. Create the GitHub repository and push

1. On https://github.com/new create a repository, e.g. `job-portal` — **Private** (option A) or **Public** (option B). Do not add a README.
2. Push the code:

```powershell
cd "D:\Tax Folder\JobPortal"
git remote add origin https://github.com/YOUR-USERNAME/job-portal.git
git push -u origin main
```

(Git Credential Manager opens a browser window to sign in the first time.)

---

## 5. Repository secrets and variables

Skip if the wizard set them via the GitHub CLI. Otherwise: **repo → Settings → Secrets and variables → Actions**.

**Secrets** (values in your `.env.local`):

| Name | Required | Used by |
|---|---|---|
| `SUPABASE_URL` | yes | worker |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | worker (bypasses RLS — never put it anywhere else) |
| `SUPABASE_DB_URL` | for automatic migrations | database workflow |
| `BACKUP_PASSPHRASE` | for backups | weekly backup |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `JOOBLE_API_KEY`, `USAJOBS_API_KEY`, `USAJOBS_EMAIL`, `SERPAPI_KEY`, `THEMUSE_API_KEY` | optional | job sources |
| `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` | optional | deploys the Edge Function (step 8) |
| `GH_DISPATCH_TOKEN` | optional | lets the portal's buttons start workflows (step 8) |
| `ANTHROPIC_API_KEY` | optional | Claude-powered smart search (step 8) |

**Variables** (tab “Variables”) — these are public by design:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the **anon** key (safe to expose; RLS protects the data) |
| `MAX_JOB_AGE_DAYS` *(optional)* | ignore postings older than this (default 45) |
| `VERIFY_BATCH` *(optional)* | jobs re-checked per verify run (default 400) |
| `PURGE_EXPIRED_DAYS` *(optional)* | delete expired jobs after N days (default 120; saved jobs kept) |
| `AI_MODEL` *(optional)* | Claude model for smart search (default `claude-opus-5-5`; `claude-haiku-5-5` is far cheaper) |

---

## 6. Enable GitHub Pages and deploy

1. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. **Actions** tab → *Deploy portal* → **Run workflow** (it also runs on every push to `main`).
3. Your portal is at `https://YOUR-USERNAME.github.io/job-portal/`.
4. In Supabase → **Authentication → URL Configuration** set **Site URL** to that address (used for password-reset links).

---

## 7. Turn on the automation

- **Actions** tab → enable workflows if GitHub asks (“I understand my workflows…”).
- **Job automation** runs on its own: discover every 6 h, verify daily 02:45 UTC, maintenance daily 04:30 UTC, backup Sundays 05:00 UTC. Change the `cron:` lines in `.github/workflows/jobs.yml` to adjust (GitHub may delay scheduled runs by a few minutes; schedules pause after 60 days without repository activity — any commit or a manual run re-enables them).
- Run anything manually: **Actions → Job automation → Run workflow** (choose task, optional live-search keywords/country/sources).
- **Database & Edge Function** runs when migrations change, applying them automatically if `SUPABASE_DB_URL` is set.

Logs: every run is listed in the portal under **Sources & automation** (with a link to the GitHub run) and in the Actions tab.

---

## 8. (Optional) Edge Function: portal buttons + AI search

Without this, everything works except the portal's **Run discovery now / Live search** buttons (use the Actions tab instead) and Claude parsing (the free built-in parser is used).

1. Create a **fine-grained GitHub token**: GitHub → Settings → Developer settings → Fine-grained tokens → *Only select repositories: job-portal* → Repository permissions → **Actions: Read and write**. Add it as secret `GH_DISPATCH_TOKEN`.
2. Create a **Supabase access token** (https://supabase.com/dashboard/account/tokens) → secret `SUPABASE_ACCESS_TOKEN`. Your **project ref** is the `xxxx` in `https://xxxx.supabase.co` → secret `SUPABASE_PROJECT_REF`.
3. *(Optional AI)* Anthropic API key from https://console.anthropic.com → secret `ANTHROPIC_API_KEY`.
4. **Actions → Database & Edge Function → Run workflow.** It deploys `portal-api` and sets its secrets (`GH_REPO`, `GH_REF`, `GH_DISPATCH_TOKEN`, `ANTHROPIC_API_KEY`).
5. In the portal: **Settings** shows whether the function is deployed; tick “Use Claude for smart search” to use AI parsing.

Alternative from your PC: `supabase functions deploy portal-api --project-ref xxxx` and `supabase secrets set GH_REPO=you/job-portal GH_DISPATCH_TOKEN=... --project-ref xxxx`.

To restrict the function to your site, also set function secret `ALLOWED_ORIGIN=https://YOUR-USERNAME.github.io`.

---

## 9. (Optional) Custom domain

1. Settings → Pages → **Custom domain** → e.g. `jobs.example.com`, then add a `CNAME` DNS record pointing to `YOUR-USERNAME.github.io`. Tick **Enforce HTTPS** once available.
2. Re-run *Deploy portal* (the base path becomes `/` automatically).
3. Update Supabase **Site URL** and `ALLOWED_ORIGIN`.

---

## 10. Testing

```powershell
npm run typecheck
npm test            # parsers, classifier, connectors, and the real SQL (RLS, 2FA, search_jobs) on embedded Postgres
npm run build       # static export smoke test
```

CI runs the same on every push (`.github/workflows/ci.yml`).

---

## 11. Backups and recovery

- **Automatic**: weekly encrypted backup (AES-256-GCM, key from `BACKUP_PASSPHRASE`) stored as an Actions artifact for 90 days (Actions → Job automation → a backup run → Artifacts).
- **Manual**: `npm run backup` (writes `backups\jobportal-YYYY-MM-DD.bak`) or run the workflow with task `backup`.
- **Restore** (into the same or a fresh Supabase project after running migrations):

```powershell
npm run restore -- "C:\path\to\jobportal-2026-11-29.bak"
```

- Supabase paid plans also keep daily point-in-time backups.
- Your data is also exportable anytime as Excel/CSV from the Search and Saved pages.

---

## 12. Adding sources

Portal → **Sources & automation → Add source**. Pick a connector and edit its JSON config, for example:

```json
{ "boards": ["gitlab", "cloudflare", { "id": "notion", "name": "Notion" }] }          // Greenhouse
{ "companies": ["palantir"] }                                                       // Lever
{ "pages": [{ "url": "https://careers.example.com/jobs", "company": "Example" }] }   // any schema.org career site
{ "feeds": [{ "url": "https://example.com/jobs.rss", "location": "Dubai" }] }        // RSS
{ "searches": [{ "keywords": "tax manager", "location": "Qatar" }], "maxRequests": 20 } // Jooble
```

Add as many sources as you like; each one runs on the next schedule (or press ▶). Priority decides which copy wins when the same job appears on several sources (employer feeds default to 100). To write a new connector type, add a file in `worker/sources/` implementing `Connector` and register it in `worker/sources/index.ts`. See [SOURCES.md](SOURCES.md) for terms of use.

---

## 13. Troubleshooting

| Symptom | Fix |
|---|---|
| PowerShell: “npm.ps1 cannot be loaded because running scripts is disabled” | Use `npm.cmd` instead of `npm` (e.g. `npm.cmd run setup`), or run the command in Command Prompt. |
| Portal says “Portal not configured” | Add the `NEXT_PUBLIC_SUPABASE_*` **variables** (not secrets) and re-run *Deploy portal*. |
| Blank page / 404 on GitHub Pages | Pages source must be **GitHub Actions**; open the URL with the trailing repo name (`/job-portal/`). |
| “Access denied — not the portal owner” | Run `npm run setup` again with the same email; it re-links the owner. |
| Login works but no data, with 2FA enrolled | Enter the authenticator code; sessions without 2FA are blocked by design. |
| Job automation fails at “Decide task” | `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` secrets missing. |
| A source shows “skipped” | Its API key secret is missing — add it or disable the source. |
| A source shows “error … HTTP 401/403” | Wrong/expired API key, or the site now blocks automated requests (disable it). |
| `relation "jobs" does not exist` | Migrations not applied — run `npm run db:migrate` or paste the SQL files in the SQL Editor. |
| “Could not understand the keyword expression” | Check quotes/brackets in Boolean queries. |
| Scheduled runs stopped | GitHub pauses schedules after 60 days of no repo activity; push any commit or run manually. |
| Live search button errors | Edge Function not deployed or `GH_DISPATCH_TOKEN` missing (step 8); use the Actions tab meanwhile. |
| Too many Actions minutes (private repo) | Change discover cron to every 12 h, lower `VERIFY_BATCH`. |
