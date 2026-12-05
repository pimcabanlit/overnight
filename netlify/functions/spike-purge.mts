// Spike 3 (throwaway): purge the "demo" cache tag. Refuses on production, so a public site
// can't be purged by a visitor.
import type { Config, Context } from "@netlify/functions";
import { purgeCache } from "@netlify/cache";

export default async (req: Request, context: Context) => {
  if (context.deploy.context === "production") return new Response("Not found", { status: 404 });
  const started = Date.now();
  try {
    await purgeCache({ tags: ["demo"] });
    console.log(`spike-purge accepted in ${Date.now() - started}ms`);
    return Response.json({ purged: ["demo"], ms: Date.now() - started }, { status: 202 });
  } catch (error) {
    console.error("spike-purge failed", error);
    return Response.json({ error: String(error) }, { status: 500 });
  }
};

export const config: Config = { path: "/api/spike/purge", method: "POST" };
