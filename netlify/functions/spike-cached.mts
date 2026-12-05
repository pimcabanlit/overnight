// Spike 3 (throwaway): can a GET from a function be served from the CDN without re-invoking it,
// and does purgeCache by tag refresh it? Each invocation logs a line and returns a fresh id, so a
// cache hit shows as the same id with a Cache-Status hit.
import type { Config, Context } from "@netlify/functions";

export default async (req: Request, context: Context) => {
  const id = crypto.randomUUID();
  const generatedAt = new Date().toISOString();
  console.log(`spike-cached invoked id=${id} at=${generatedAt} deploy=${context.deploy.context}`);
  return Response.json(
    { id, generatedAt, deployContext: context.deploy.context },
    {
      headers: {
        "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=60",
        "Netlify-Cache-Tag": "demo",
        "Cache-Control": "public, max-age=0, must-revalidate",
      },
    },
  );
};

export const config: Config = { path: "/api/spike/cached", method: "GET" };
