// Demo snapshot only, never merged. GET: every row of this preview's demo workspace, for the migration.
import type { Config } from "@netlify/functions";
import { getDb } from "../lib/db.mts";
import { dumpDemo } from "../lib/spike-demo.mts";

export default async () => Response.json(await dumpDemo(await getDb()));

export const config: Config = { path: "/api/spike/demo", method: "GET" };
