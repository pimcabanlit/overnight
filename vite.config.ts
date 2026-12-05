import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import netlify from "@netlify/vite-plugin";

// The Netlify Vite plugin runs the functions and the local database in `npm run dev`
// (the netlify-frameworks skill, references/vite.md).
export default defineConfig({
  plugins: [react(), netlify()],
  build: { sourcemap: false },
});
