import { useEffect, useState } from "react";

// The pages' reads. Every value comes from the read routes, which read the Database; a failed read says
// so on the page, never as an empty morning (REVIEW.md rule 9).
export type { Card, CardFlag, ClaimSentence, DiffFileView, Morning, RunDetail } from "../../netlify/lib/read.mts";
export type { LineRef } from "../../netlify/lib/schema.mts";
export type { ReviewStamp } from "../../netlify/lib/stamp.mts";
export type { TierReasons, Tier } from "../../netlify/lib/tiers.mts";
export type { Trends } from "../../netlify/lib/trends.mts";
export type { SelfCheck, ScoreView as SelfCheckScore } from "../../netlify/lib/selfcheck.mts";
export type { TryResult } from "../../netlify/lib/try.mts";
export type { Briefing } from "../../netlify/lib/briefing.mts";

export type Loaded<T> = { state: "loading" } | { state: "failed"; notFound: boolean } | { state: "ok"; body: T };

// The shared reads are the same for everyone and cached on the CDN, so the page keeps each one it has read
// for the visit: going back to a page shows it at once, and a read already under way isn't made twice.
// A page shown from memory still reads again quietly, so a live morning catches up.
const bodies = new Map<string, unknown>();
const inFlight = new Map<string, Promise<unknown>>();

function read<T>(url: string): Promise<T> {
  const pending = inFlight.get(url);
  if (pending) return pending as Promise<T>;
  const p = fetch(url, { headers: { accept: "application/json" } })
    .then(async (res) => {
      const isJson = (res.headers.get("content-type") ?? "").includes("application/json");
      if (!res.ok || !isJson) throw Object.assign(new Error("failed"), { notFound: res.status === 404 });
      const body = (await res.json()) as T;
      bodies.set(url, body);
      return body;
    })
    .finally(() => inFlight.delete(url));
  inFlight.set(url, p);
  return p;
}

/** Reads a shared route ahead of the visitor, so the page it belongs to opens without waiting. Errors are dropped: the page reads again. */
export const prefetch = (url: string): Promise<unknown> => (bodies.has(url) ? Promise.resolve(bodies.get(url)) : read(url).catch(() => undefined));

export function useJson<T>(url: string | null): Loaded<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>(() => (url && bodies.has(url) ? { state: "ok", body: bodies.get(url) as T } : { state: "loading" }));
  useEffect(() => {
    if (!url) return;
    let live = true;
    const known = bodies.has(url);
    setLoaded(known ? { state: "ok", body: bodies.get(url) as T } : { state: "loading" });
    read<T>(url)
      .then((body) => live && setLoaded({ state: "ok", body }))
      // A quiet read again that fails leaves the page as it was shown.
      .catch((e: { notFound?: boolean }) => live && !known && setLoaded({ state: "failed", notFound: !!e.notFound }));
    return () => {
      live = false;
    };
  }, [url]);
  return loaded;
}

const idle = (fn: () => void) => ("requestIdleCallback" in window ? window.requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 600));

/**
 * Once a visit, after the first page has drawn: reads every demo page's shared data, a few at a time, so
 * the next page a visitor opens is already here. Each read is one the visitor would make anyway, served
 * by the CDN; the first one after a deploy also fills the CDN for everyone else.
 */
let warmed = false;
export function warmDemo(): void {
  if (warmed) return;
  warmed = true;
  idle(async () => {
    const pages = ["/api/morning?workspace=demo", "/api/briefing?workspace=demo", "/api/trends?workspace=demo&range=14", "/api/sent?workspace=demo", "/api/selfcheck"];
    await Promise.all(pages.map(prefetch));
    const morning = bodies.get("/api/morning?workspace=demo") as { runs?: { id: string }[] } | undefined;
    const runs = (morning?.runs ?? []).flatMap((r) => [`/api/runs/${encodeURIComponent(r.id)}?workspace=demo`, `/api/runs/${encodeURIComponent(r.id)}/sent?workspace=demo`]);
    for (let i = 0; i < runs.length; i += 4) await Promise.all(runs.slice(i, i + 4).map(prefetch));
  });
}

export type { MyAnswer, MySendBack } from "../../netlify/lib/act.mts";
export type { Decision } from "../../netlify/lib/decide.mts";
export type { Note } from "../../netlify/lib/note.mts";
export type { SendBackDone } from "../../netlify/lib/sendback.mts";
/** The acting person's own rows (GET /api/mine). With no run: their decisions only. */
export type Mine = {
  canAct: boolean;
  answers?: import("../../netlify/lib/act.mts").MyAnswer[];
  open?: string[] | null;
  decisions: import("../../netlify/lib/decide.mts").Decision[];
  sendBacks?: import("../../netlify/lib/act.mts").MySendBack[];
  /** The live reviewer only: whether real send-backs are on, and how many are left today. */
  sendBacksOn?: boolean;
  sendBacksLeft?: number;
};

/** Never cached, with the visitor's or the reviewer's cookie (Path=/api). */
export function useMine(url: string, refresh: number): Loaded<Mine> {
  const [loaded, setLoaded] = useState<Loaded<Mine>>({ state: "loading" });
  useEffect(() => {
    let live = true;
    fetch(url, { headers: { accept: "application/json" }, cache: "no-store", credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok || !(res.headers.get("content-type") ?? "").includes("application/json")) throw Object.assign(new Error("failed"), { notFound: res.status === 404 });
        return (await res.json()) as Mine;
      })
      .then((body) => live && setLoaded({ state: "ok", body }))
      .catch((e: { notFound?: boolean }) => live && setLoaded({ state: "failed", notFound: !!e.notFound }));
    return () => {
      live = false;
    };
  }, [url, refresh]);
  return loaded;
}

/** POST /api/act: the answer, or the plain message of a refusal. */
export const act = <T,>(body: Record<string, unknown>) => post<T>("/api/act", body);

/** POST /api/ai/note: the drafted note for this person's next send-back on a run. */
export const draftNote = (workspace: string, runId: string) => post<{ note: import("../../netlify/lib/note.mts").Note }>("/api/ai/note", { workspace, runId });

/** POST /api/ai/try: a pasted diff reviewed live (rules, summary, audit, tier), or the plain message of a refusal. */
export const tryDiff = (body: { diff: string; task: string; claim: string }) => post<{ result: import("../../netlify/lib/try.mts").TryResult }>("/api/ai/try", body);

async function post<T>(url: string, body: Record<string, unknown>): Promise<{ ok: true; body: T } | { ok: false; message: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    const json = (res.headers.get("content-type") ?? "").includes("application/json") ? ((await res.json()) as T & { message?: string }) : null;
    if (res.ok && json) return { ok: true, body: json };
    // Overnight's own refusals carry a plain message (a cap, a busy agent); the site's rate limit doesn't.
    if (json?.message) return { ok: false, message: json.message };
    if (res.status === 429) return { ok: false, message: "Too many actions in a minute. Wait a moment and try again." };
    return { ok: false, message: "Overnight couldn't save that. Try again in a moment." };
  } catch {
    return { ok: false, message: "Overnight couldn't be reached. Check your connection and try again." };
  }
}
