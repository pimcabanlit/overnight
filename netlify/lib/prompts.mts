// The prompts in prompts/, as the functions carry them (netlify/lib/prompts.generated.mts). Each file has
// a version line, a "## System" section and a "## User" template with {{slots}}.
import { PROMPT_FILES } from "./prompts.generated.mts";

export type Prompt = { version: string; system: string; user: string };

function section(text: string, name: string): string {
  const m = text.match(new RegExp(`^## ${name}\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m"));
  if (!m) throw new Error(`prompt has no ${name} section`);
  return m[1]!.trim();
}

export function parsePrompt(text: string): Prompt {
  const version = text.match(/^<!-- version: ([a-z]+-\d+) -->/)?.[1];
  if (!version) throw new Error("prompt has no version line");
  return { version, system: section(text, "System"), user: section(text, "User") };
}

export function prompt(name: string): Prompt {
  const text = PROMPT_FILES[name];
  if (text === undefined) throw new Error(`no prompt ${name}`);
  return parsePrompt(text);
}
