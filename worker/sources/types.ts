import type { RawJob } from "../../shared/types";

export interface ConnectorContext {
  sourceId: string;
  config: Record<string, any>;
  state: Record<string, any>;
  /** Manual search override (from the portal's "Run live search" or workflow input). */
  query?: string;
  country?: string;
  log: (...a: unknown[]) => void;
}

export interface ConnectorResult {
  jobs: RawJob[];
  state?: Record<string, any>;
  /**
   * Scopes (source_job_id prefixes, e.g. "stripe:") for which this run returned the
   * employer's COMPLETE list of open jobs. Jobs in those scopes that were not seen are closed.
   */
  completeScopes?: string[];
  requests?: number;
}

export interface Connector {
  type: string;
  label: string;
  description: string;
  /** Environment variables (GitHub secrets) the connector needs. */
  requiredEnv?: string[];
  /** Keyword connectors accept a live query override. */
  supportsQuery?: boolean;
  /** Example config shown in the Sources page. */
  exampleConfig: Record<string, any>;
  run(ctx: ConnectorContext): Promise<ConnectorResult>;
}

/** Rotate through a list of work items across runs so rate limits are respected. */
export function rotate<T>(items: T[], state: Record<string, any>, max: number, key = "cursor"): { batch: T[]; next: number } {
  if (!items.length) return { batch: [], next: 0 };
  const start = Number(state[key] ?? 0) % items.length;
  const batch: T[] = [];
  for (let i = 0; i < Math.min(max, items.length); i++) batch.push(items[(start + i) % items.length]);
  return { batch, next: (start + batch.length) % items.length };
}
