// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 mothue

// Client for the e-Gov law API v2. e-Gov publishes no request limit, so this one is
// deliberately slow: one request at a time, a pause between them, and backoff on trouble.
import { log } from "../core/log.ts";

const API = "https://laws.e-gov.go.jp/api/2";
const PAUSE_MS = 500;
const BACKOFF_MS = [2_000, 4_000, 8_000];
/** A server asking for a longer wait than this is telling us to come back another time */
const MAX_WAIT_MS = 60_000;

interface Options {
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  sleep?: (ms: number) => Promise<unknown>;
}

export class EGov {
  private fetch: NonNullable<Options["fetch"]>;
  private sleep: NonNullable<Options["sleep"]>;
  private started = false;

  constructor(options: Options = {}) {
    this.fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.sleep = options.sleep ?? ((ms) => Bun.sleep(ms));
  }

  /**
   * GETs a path one call at a time; do not run calls in parallel.
   * `isComplete` rejects empty or truncated bodies, which e-Gov sometimes sends with status 200.
   */
  async get(path: string, isComplete: (body: string) => boolean): Promise<string> {
    if (this.started) await this.sleep(PAUSE_MS);
    this.started = true;

    for (let attempt = 0; ; attempt++) {
      let problem: string;
      let wait = BACKOFF_MS[attempt];
      try {
        const res = await this.fetch(`${API}/${path}`, { signal: AbortSignal.timeout(60_000) });
        const body = await res.text();
        if (res.ok && isComplete(body)) return body;
        problem = res.ok ? "empty or truncated response" : `HTTP ${res.status} ${body.slice(0, 200)}`;
        // Asking again does not fix a wrong ID
        if (!res.ok && res.status !== 429 && res.status < 500) wait = undefined;
        const asked = retryAfter(res.headers.get("Retry-After"));
        if (wait !== undefined && asked !== undefined) wait = asked > MAX_WAIT_MS ? undefined : Math.max(wait, asked);
      } catch (e) {
        problem = String(e);
      }
      if (wait === undefined) throw new Error(`${path}: ${problem}`);
      log("WARN", "law::egov", `${path}: ${problem} (retrying in ${wait / 1000}s)`);
      await this.sleep(wait);
    }
  }
}

/** Retry-After is either seconds or an HTTP date */
function retryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const ms = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isNaN(ms) ? undefined : Math.max(0, ms);
}
