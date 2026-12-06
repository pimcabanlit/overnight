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

export function useJson<T>(url: string | null): Loaded<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ state: "loading" });
  useEffect(() => {
    if (!url) return;
    let live = true;
    setLoaded({ state: "loading" });
    fetch(url, { headers: { accept: "application/json" } })
      .then(async (res) => {
        const isJson = (res.headers.get("content-type") ?? "").includes("application/json");
        if (!res.ok || !isJson) throw Object.assign(new Error("failed"), { notFound: res.status === 404 });
        return (await res.json()) as T;
      })
      .then((body) => live && setLoaded({ state: "ok", body }))
      .catch((e: { notFound?: boolean }) => live && setLoaded({ state: "failed", notFound: !!e.notFound }));
    return () => {
      live = false;
    };
  }, [url]);
  return loaded;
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
