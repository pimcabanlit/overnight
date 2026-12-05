// Spike 5 (throwaway): the background function (15 minutes). Waits 70 seconds, longer than a
// scheduled function may run, to show the handover outlives the 30-second limit.
import type { Config } from "@netlify/functions";

export default async (req: Request) => {
  const started = Date.now();
  const body = await req.text();
  console.log(`spike-review start body=${body.slice(0, 200)}`);
  await new Promise((resolve) => setTimeout(resolve, 70_000));
  console.log(`spike-review done after ${Date.now() - started}ms`);
};

export const config: Config = { path: "/api/spike/review", method: "POST", background: true };
