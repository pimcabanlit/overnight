// Spike 5 (throwaway): a scheduled function (30-second limit) hands the work to a background
// function. 22:00 UTC is 6 AM Manila. On a Deploy Preview it runs only with "Run now".
// Logs which base URLs it can see, then calls the background function and logs the answer.
import type { Config, Context } from "@netlify/functions";

export default async (req: Request, context: Context) => {
  const started = Date.now();
  let nextRun: unknown = null;
  try {
    nextRun = (await req.json()).next_run;
  } catch {
    // "Run now" may send no body
  }
  const candidates = {
    reqOrigin: safeOrigin(req.url),
    deployUrl: Netlify.env.get("DEPLOY_URL") ?? null,
    deployPrimeUrl: Netlify.env.get("DEPLOY_PRIME_URL") ?? null,
    url: Netlify.env.get("URL") ?? null,
    siteUrl: context.site.url ?? null,
  };
  console.log(`spike-collect start next_run=${nextRun} deploy=${context.deploy.context} candidates=${JSON.stringify(candidates)}`);
  const base = candidates.deployPrimeUrl ?? candidates.deployUrl ?? candidates.reqOrigin ?? candidates.siteUrl;
  try {
    const res = await fetch(new URL("/api/spike/review", base ?? undefined), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handedOffAt: new Date().toISOString(), from: "spike-collect" }),
    });
    console.log(`spike-collect handoff to ${base} status=${res.status} after ${Date.now() - started}ms`);
  } catch (error) {
    console.error(`spike-collect handoff to ${base} failed`, error);
  }
};

function safeOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export const config: Config = { schedule: "0 22 * * *" };
