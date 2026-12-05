import { useEffect, useState } from "react";

// The pages' reads. Every value comes from the read routes, which read the Database; a failed read says
// so on the page, never as an empty morning (REVIEW.md rule 9).
export type { Card, CardFlag, ClaimSentence, DiffFileView, Morning, RunDetail } from "../../netlify/lib/read.mts";
export type { LineRef } from "../../netlify/lib/schema.mts";
export type { ReviewStamp } from "../../netlify/lib/stamp.mts";
export type { TierReasons, Tier } from "../../netlify/lib/tiers.mts";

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
