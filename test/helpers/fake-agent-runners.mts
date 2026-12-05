// A fake of Netlify's Agent Runners API, shaped like the OpenAPI spec (v2.65.0): the paths, the query
// parameters, page and per_page, `from` and `to` as Unix seconds, 404 for a diff with no changes, and
// errors as { code, message, error_code }. Tests hand its `fetch` to the module; nothing reaches the
// network, so no token or credit is ever used.
import type { ApiRun, ApiSession } from "../../netlify/lib/agent-runners.mts";

export type FakeRun = ApiRun & { site_id: string; account_id: string; created_at: string; diff?: string | null; sessions: ApiSession[] };
export type Injected = { status: number; error_code?: string; times?: number; body?: string };

export class FakeAgentRunners {
  runs: FakeRun[] = [];
  calls: { method: string; path: string; query: Record<string, string>; auth: string | null; body: string | null }[] = [];
  /** Responses to inject, keyed by "METHOD /path" (path without /api/v1); used before the real answer. */
  inject = new Map<string, Injected>();
  /** Answer the next N requests to any path with this. */
  injectAll: Injected | null = null;
  readonly token: string;

  constructor(token = "fake-token-for-tests") {
    this.token = token;
  }

  addRun(run: Partial<FakeRun> & { id: string; site_id: string; account_id: string }): FakeRun {
    const full: FakeRun = { state: "done", title: run.id, created_at: new Date().toISOString(), sessions: [], ...run };
    this.runs.push(full);
    return full;
  }

  fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const path = u.pathname.replace(/^\/api\/v1/, "");
    const headers = new Headers(init?.headers);
    const query = Object.fromEntries(u.searchParams);
    this.calls.push({ method, path, query, auth: headers.get("authorization"), body: typeof init?.body === "string" ? init.body : null });

    if (u.origin !== "https://api.netlify.com") return json({ code: 404, message: "Not Found" }, 404);
    if (headers.get("authorization") !== `Bearer ${this.token}`) return json({ code: 401, message: "Access Denied" }, 401);

    const injected = this.injectAll ?? this.inject.get(`${method} ${path}`);
    if (injected && (injected.times ?? 1) > 0) {
      injected.times = (injected.times ?? 1) - 1;
      if (injected.body !== undefined) return new Response(injected.body, { status: injected.status });
      return json({ code: injected.status, message: "injected", error_code: injected.error_code }, injected.status);
    }

    const page = Number(query.page ?? 1);
    const perPage = Number(query.per_page ?? 100);
    const pageOf = <T,>(items: T[]) => items.slice((page - 1) * perPage, page * perPage);

    if (method === "GET" && path === "/agent_runners") {
      if (!query.site_id || !query.account_id) return json({ code: 422, message: "site_id and account_id are required" }, 422);
      const from = query.from ? Number(query.from) * 1000 : -Infinity;
      const to = query.to ? Number(query.to) * 1000 : Infinity;
      const list = this.runs
        .filter((r) => r.site_id === query.site_id && r.account_id === query.account_id && r.state !== "archived")
        .filter((r) => Date.parse(r.created_at) >= from && Date.parse(r.created_at) < to)
        .map(publicRun);
      return json(pageOf(list));
    }
    const m = path.match(/^\/agent_runners\/([^/]+)(\/sessions|\/diff)?$/);
    const run = m ? this.runs.find((r) => r.id === decodeURIComponent(m[1]!)) : undefined;
    if (!m || !run) return json({ code: 404, message: "Not Found" }, 404);
    if (method === "GET" && !m[2]) return json(publicRun(run));
    if (method === "GET" && m[2] === "/sessions") {
      const list = query.order_by === "desc" ? [...run.sessions].reverse() : run.sessions;
      return json(pageOf(list));
    }
    if (method === "GET" && m[2] === "/diff") {
      if (!run.diff) return new Response("Not Found", { status: 404 });
      return new Response(run.diff, { headers: { "content-type": "text/plain" } });
    }
    if (method === "POST" && m[2] === "/sessions") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { prompt?: string };
      if (!body.prompt) return json({ code: 400, message: "prompt required", error_code: "prompt_required" }, 400);
      if (run.sessions.some((s) => s.state === "running" || s.state === "new")) {
        return json({ code: 409, message: "busy", error_code: "active_session_exists" }, 409);
      }
      const session: ApiSession = { id: `${run.id}-s${run.sessions.length + 1}`, agent_runner_id: run.id, state: "new", prompt: body.prompt };
      run.sessions.push(session);
      return json(session);
    }
    return json({ code: 405, message: "Method Not Allowed" }, 405);
  };
}

function publicRun(r: FakeRun): ApiRun {
  const { diff, sessions, account_id, ...rest } = r;
  void sessions;
  void account_id;
  return { ...rest, has_result_diff: Boolean(diff) };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export const noSleep = async () => {};
