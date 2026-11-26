# Job sources — what is used and how

The portal only uses **official APIs, public feeds published for reuse, and employers' own career systems**. It does not scrape sites that forbid automated access and does not bypass logins or bot protection.

| Source | Type | Key | Coverage | Notes / terms |
|---|---|---|---|---|
| Adzuna | API | free | 19 countries | Description is a snippet; full ad via the Apply link. Model-estimated (“predicted”) salaries are discarded. |
| Jooble | API | free | 70+ countries | Aggregator; Apply goes via Jooble to the original ad. |
| USAJobs | API | free | US federal | Official closing dates and salary ranges. |
| Google Jobs (SerpApi) | API | paid | worldwide | Google for Jobs results — includes LinkedIn, Indeed, Glassdoor, company sites. The connector prefers the employer's own apply link. |
| The Muse | API | optional | US/UK/EU/remote | |
| Remotive | API | none | remote | Keep to ~4 requests/day; credit Remotive (source link shown on each job). |
| Remote OK | API | none | remote | Terms ask for attribution/link back — the portal shows the source link. |
| We Work Remotely | RSS | none | remote | |
| Arbeitnow | API | none | Europe | Many visa-sponsorship roles. |
| Himalayas | API | none | remote | Location restrictions provided. |
| Jobicy | API | none | remote | |
| Greenhouse / Lever / Ashby / SmartRecruiters / Workable / Recruitee | employer job-board APIs | none | any company using them | Complete list of a company's open roles; jobs removed from the feed are closed automatically. |
| Company career pages | schema.org `JobPosting` | none | any site that publishes it | robots.txt is checked before fetching. |
| RSS / Atom | feeds | none | anything | For boards or companies that publish job feeds. |

**LinkedIn and Indeed** do not offer public job-search APIs and prohibit scraping. Their listings reach the portal legitimately through Google Jobs (SerpApi) and aggregators such as Jooble. If you obtain official partner API access, add a connector in `worker/sources/`.

## Finding employer boards to add

- Greenhouse: the token is the part after `boards.greenhouse.io/` or `job-boards.greenhouse.io/`.
- Lever: the part after `jobs.lever.co/`.
- Ashby: the part after `jobs.ashbyhq.com/`.
- SmartRecruiters: the part after `jobs.smartrecruiters.com/`.
- Workable: the part after `apply.workable.com/`.
- Recruitee: the subdomain of `xxx.recruitee.com`.

## Data accuracy rules

- Fields are filled only from what the source states; unknown values stay empty (“Not stated”).
- Salaries are shown as stated, with an approximate USD/month conversion for filtering.
- Publication date comes from the source; if none is given, the portal shows “Not stated” and sorts by first-seen date.
- A job needs an original link to be stored.
