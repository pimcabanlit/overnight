import { defineConfig } from "drizzle-kit";

// `npm run db:generate` writes migrations where Netlify applies them on deploy. Never run
// `drizzle-kit push` or `drizzle-kit migrate` against a Netlify database (CLAUDE.md, Database rules).
export default defineConfig({
  dialect: "postgresql",
  schema: "./netlify/lib/schema.mts",
  out: "netlify/database/migrations",
});
