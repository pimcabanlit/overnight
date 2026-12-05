// The Agent Runners module: the only code that calls api.netlify.com (REVIEW.md rule 8). It holds the
// token and never returns it, logs it or puts it in an error. Operations and fields are from Netlify's
// OpenAPI spec (v2.65.0, checked Dec 5): listAgentRunners, getAgentRunner, listAgentRunnerSessions,
// getAgentRunnerDiff, createAgentRunnerSession. docs/architecture.md, The Agent Runners module.
import {
  API_MAX_PAGES,
  API_PAGE_SIZE,
  API_RETRY_DELAYS_MS,
  API_TIMEOUT_MS,
  DIFF_DOWNLOAD_MAX_BYTES,
} from "./limits.mts";

const BASE_URL = "https://api.netlify.com/api/v1";

/** A run, as listAgentRunners and getAgentRunner return it (the fields Overnight reads). */
export type ApiRun = {
  id: string;
  site_id?: string;
  state?: string;
  title?: string;
  branch?: string | null;
  created_at?: string;
  updated_at?: string;
  done_at?: string | null;
  latest_session_deploy_url?: string | null;
  has_result_diff?: boolean;
};

/** A session, as listAgentRunnerSessions returns it. */
export type ApiSession = {
  id: string;
  agent_runner_id?: string;
  state?: string;
  created_at?: string;
  done_at?: string | null;
  prompt?: string;
  result?: string;
  result_diff?: string;
  deploy_url?: string | null;
  agent_config?: { agent?: string; model?: string } | null;
  usage?: { total_credits_cost?: number } | null;
};

export type ErrorCode =
  | "not_configured"
  | "token_expired"
  | "not_allowed"
  | "not_found"
  | "busy"
  | "no_follow_up"
  | "slots_full"
  | "credits"
  | "rate_limited"
  | "bad_request"
  | "timeout"
  | "network"
  | "api_error";

/** What the page says for each code (architecture.md, the error table). */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  not_configured: "Overnight has no Netlify token for this workspace.",
  token_expired: "Overnight can't read the runs: the token has expired.",
  not_allowed: "Netlify won't start a session on this plan right now.",
  not_found: "Netlify couldn't find that run.",
  busy: "The agent is still working on this run. Send back when it's done.",
  no_follow_up: "This run can't take a follow-up.",
  slots_full: "All 3 of the team's agent slots are busy. Try again in a few minutes.",
  credits: "The team's credit limit for agent runs is reached.",
  rate_limited: "Netlify's API is busy. Try again in a minute.",
  bad_request: "Netlify didn't accept the request.",
  timeout: "Netlify's API didn't answer in time.",
  network: "Overnight couldn't reach Netlify's API.",
  api_error: "Netlify's API answered with an error.",
};

export class AgentRunnersError extends Error {
  readonly code: ErrorCode;
  readonly status: number | null;
  readonly apiCode: string | null;
  constructor(code: ErrorCode, status: number | null, apiCode: string | null) {
    // The message carries the code and status only: never the token, a URL with it, or a response body.
    super(`agent_runners ${code}${status ? ` (${status})` : ""}${apiCode ? ` ${apiCode}` : ""}`);
    this.name = "AgentRunnersError";
    this.code = code;
    this.status = status;
    this.apiCode = apiCode;
  }
}

/** Maps a response to a code (architecture.md, The Agent Runners module). */
export function codeFor(status: number, apiCode: string | null): ErrorCode {
  if (status === 401) return "token_expired";
  if (status === 403) return "not_allowed";
  if (status === 404) return "not_found";
  if (status === 409) return apiCode === "active_session_exists" ? "busy" : "no_follow_up";
  if (status === 422) return apiCode === "deploy_zip_unavailable" ? "no_follow_up" : "bad_request";
  if (status === 429) {
    if (apiCode === "concurrency_limit_reached") return "slots_full";
    if (apiCode === "ai_credit_limit_exceeded" || apiCode === "ai_credit_limit_reached") return "credits";
    return "rate_limited";
  }
  if (status === 400) return "bad_request";
  return "api_error";
}

export type AgentRunnersDeps = {
  token: string | undefined;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  baseUrl?: string;
  timeoutMs?: number;
};

export type Diff = { text: string; bytesReceived: number; complete: boolean };

export type AgentRunners = ReturnType<typeof createAgentRunners>;

export function createAgentRunners(deps: AgentRunnersDeps) {
  const doFetch = deps.fetch ?? globalThis.fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const baseUrl = deps.baseUrl ?? BASE_URL;
  const timeoutMs = deps.timeoutMs ?? API_TIMEOUT_MS;

  function url(path: string, query: Record<string, string | number | boolean | undefined> = {}): string {
    const u = new URL(baseUrl + path);
    for (const [k, v] of Object.entries(query)) if (v !== undefined) u.searchParams.set(k, String(v));
    return u.toString();
  }

  async function once(target: string, init: RequestInit): Promise<Response> {
    if (!deps.token) throw new AgentRunnersError("not_configured", null, null);
    try {
      return await doFetch(target, {
        ...init,
        headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${deps.token}`, "user-agent": "overnight" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const name = (error as { name?: string } | null)?.name;
      throw new AgentRunnersError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network", null, null);
    }
  }

  async function failure(res: Response): Promise<AgentRunnersError> {
    let apiCode: string | null = null;
    try {
      const body = (await res.json()) as { error_code?: unknown };
      if (typeof body?.error_code === "string") apiCode = body.error_code.slice(0, 64);
    } catch {
      // The body isn't JSON (or is empty): the status alone sets the code.
    }
    return new AgentRunnersError(codeFor(res.status, apiCode), res.status, apiCode);
  }

  /** A read: retried on 429, 5xx, timeouts and network errors, at most API_RETRY_DELAYS_MS.length times. */
  async function read(target: string, accept: string, allow404 = false): Promise<Response | null> {
    for (let attempt = 0; ; attempt++) {
      let error: AgentRunnersError;
      try {
        const res = await once(target, { method: "GET", headers: { accept } });
        if (res.ok) return res;
        if (allow404 && res.status === 404) {
          await res.body?.cancel();
          return null;
        }
        error = await failure(res);
      } catch (e) {
        if (!(e instanceof AgentRunnersError)) throw e;
        error = e;
      }
      const retryable = error.code === "timeout" || error.code === "network" || error.status === 429 || (error.status !== null && error.status >= 500);
      const delay = API_RETRY_DELAYS_MS[attempt];
      if (!retryable || delay === undefined) throw error;
      await sleep(delay);
    }
  }

  async function readJson<T>(target: string): Promise<T> {
    const res = await read(target, "application/json");
    return (await res!.json()) as T;
  }

  async function readPages<T>(path: string, query: Record<string, string | number | undefined>): Promise<T[]> {
    const all: T[] = [];
    for (let page = 1; page <= API_MAX_PAGES; page++) {
      const items = await readJson<T[]>(url(path, { ...query, page, per_page: API_PAGE_SIZE }));
      if (!Array.isArray(items)) throw new AgentRunnersError("api_error", 200, "not_a_list");
      all.push(...items);
      if (items.length < API_PAGE_SIZE) break;
    }
    return all;
  }

  return {
    /** listAgentRunners: a site's runs created at or after `from` (and before `to`). Needs both IDs. */
    listRuns(q: { siteId: string; accountId: string; from: Date; to?: Date }): Promise<ApiRun[]> {
      return readPages<ApiRun>("/agent_runners", {
        site_id: q.siteId,
        account_id: q.accountId,
        from: Math.floor(q.from.getTime() / 1000),
        to: q.to ? Math.floor(q.to.getTime() / 1000) : undefined,
      });
    },

    /** getAgentRunner. */
    getRun(runId: string): Promise<ApiRun> {
      return readJson<ApiRun>(url(`/agent_runners/${encodeURIComponent(runId)}`));
    },

    /** listAgentRunnerSessions, oldest first. */
    listSessions(runId: string): Promise<ApiSession[]> {
      return readPages<ApiSession>(`/agent_runners/${encodeURIComponent(runId)}/sessions`, { order_by: "asc" });
    },

    /**
     * getAgentRunnerDiff with strip_binary=true. `null` when the run made no changes (404). Reads at most
     * DIFF_DOWNLOAD_MAX_BYTES; `complete` is false when the diff was longer.
     */
    async getDiff(runId: string): Promise<Diff | null> {
      const res = await read(url(`/agent_runners/${encodeURIComponent(runId)}/diff`, { strip_binary: true }), "text/plain", true);
      if (!res) return null;
      return readCapped(res, DIFF_DOWNLOAD_MAX_BYTES);
    },

    /**
     * createAgentRunnerSession: a follow-up session (a send-back, Phase 4). Never retried: a second
     * attempt could start a second billed session.
     */
    async startSession(runId: string, prompt: string): Promise<ApiSession> {
      const res = await once(url(`/agent_runners/${encodeURIComponent(runId)}/sessions`), {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ prompt }),
      });
      if (!res.ok) throw await failure(res);
      return (await res.json()) as ApiSession;
    },
  };
}

async function readCapped(res: Response, max: number): Promise<Diff> {
  if (!res.body) return { text: "", bytesReceived: 0, complete: true };
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let complete = true;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (bytes + value.byteLength > max) {
      chunks.push(value.subarray(0, max - bytes));
      bytes = max;
      complete = false;
      await reader.cancel();
      break;
    }
    chunks.push(value);
    bytes += value.byteLength;
  }
  const text = new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
  return { text, bytesReceived: bytes, complete };
}

/** The module with the token from the environment (Functions only; never a VITE_ variable). */
export function agentRunnersFromEnv(env: { get(name: string): string | undefined }): AgentRunners {
  return createAgentRunners({ token: env.get("OVERNIGHT_NETLIFY_TOKEN") || undefined });
}
