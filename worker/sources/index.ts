import { adzuna, googleJobs, jooble, themuse, usajobs } from "./aggregators";
import { arbeitnow, himalayas, jobicy, remoteok, remotive, rss, weworkremotely } from "./boards";
import { ashby, careerPages, greenhouse, lever, recruitee, smartrecruiters, workable } from "./ats";
import type { Connector } from "./types";

export const CONNECTORS: Record<string, Connector> = Object.fromEntries(
  [adzuna, jooble, usajobs, googleJobs, themuse, remotive, remoteok, weworkremotely, arbeitnow, himalayas, jobicy, rss, greenhouse, lever, ashby, smartrecruiters, workable, recruitee, careerPages].map((c) => [c.type, c]),
);

export interface SourceSeed {
  id: string;
  name: string;
  type: string;
  enabled: boolean;
  priority: number;
  config: Record<string, any>;
}

/** Sources created on first setup. Add more (unlimited) from the portal's Sources page. */
export const DEFAULT_SOURCES: SourceSeed[] = [
  { id: "adzuna", name: "Adzuna", type: "adzuna", enabled: true, priority: 40, config: adzuna.exampleConfig },
  { id: "jooble", name: "Jooble", type: "jooble", enabled: true, priority: 30, config: jooble.exampleConfig },
  { id: "usajobs", name: "USAJobs", type: "usajobs", enabled: true, priority: 90, config: usajobs.exampleConfig },
  { id: "google-jobs", name: "Google Jobs (SerpApi)", type: "google_jobs", enabled: false, priority: 35, config: googleJobs.exampleConfig },
  { id: "themuse", name: "The Muse", type: "themuse", enabled: false, priority: 55, config: themuse.exampleConfig },
  { id: "remotive", name: "Remotive", type: "remotive", enabled: true, priority: 60, config: remotive.exampleConfig },
  { id: "remoteok", name: "Remote OK", type: "remoteok", enabled: true, priority: 55, config: {} },
  { id: "weworkremotely", name: "We Work Remotely", type: "weworkremotely", enabled: true, priority: 60, config: weworkremotely.exampleConfig },
  { id: "arbeitnow", name: "Arbeitnow", type: "arbeitnow", enabled: true, priority: 50, config: { ...arbeitnow.exampleConfig, defaultCountry: "DE" } },
  { id: "himalayas", name: "Himalayas", type: "himalayas", enabled: true, priority: 60, config: himalayas.exampleConfig },
  { id: "jobicy", name: "Jobicy", type: "jobicy", enabled: true, priority: 55, config: { count: 100 } },
  { id: "greenhouse", name: "Greenhouse company boards", type: "greenhouse", enabled: true, priority: 100, config: { boards: ["gitlab", "cloudflare", "airbnb", "stripe", "dropbox"] } },
  { id: "lever", name: "Lever company sites", type: "lever", enabled: true, priority: 100, config: { companies: ["palantir"] } },
  { id: "ashby", name: "Ashby company boards", type: "ashby", enabled: false, priority: 100, config: ashby.exampleConfig },
  { id: "smartrecruiters", name: "SmartRecruiters company sites", type: "smartrecruiters", enabled: false, priority: 100, config: smartrecruiters.exampleConfig },
  { id: "workable", name: "Workable company pages", type: "workable", enabled: false, priority: 100, config: workable.exampleConfig },
  { id: "recruitee", name: "Recruitee company sites", type: "recruitee", enabled: false, priority: 100, config: recruitee.exampleConfig },
  { id: "career-pages", name: "Company career pages", type: "career_pages", enabled: false, priority: 95, config: careerPages.exampleConfig },
  { id: "rss", name: "Custom RSS feeds", type: "rss", enabled: false, priority: 45, config: rss.exampleConfig },
];

/** Connector catalogue for the portal (written to public/connectors.json at build time). */
export function connectorCatalog() {
  return Object.values(CONNECTORS).map((c) => ({
    type: c.type,
    label: c.label,
    description: c.description,
    requiredEnv: c.requiredEnv ?? [],
    supportsQuery: Boolean(c.supportsQuery),
    exampleConfig: c.exampleConfig,
  }));
}
