// The prompts in prompts/ are what the functions send: the embedded copy matches the files, and each
// has a version line, a system message that keeps data as data, and a user template whose slots are
// all inside data tags.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
// @ts-expect-error: a plain .mjs script with no types
import { generated, OUT } from "../scripts/embed-prompts.mjs";
import { DATA_TAGS } from "../netlify/lib/model-input.mts";
import { parsePrompt, prompt } from "../netlify/lib/prompts.mts";

test("netlify/lib/prompts.generated.mts matches prompts/ (run `npm run embed:prompts` after a change)", async () => {
  assert.equal(await readFile(OUT, "utf8"), await generated());
});

test("each prompt has a version, keeps data as data, and puts every slot inside a data tag", async () => {
  const names = (await readdir(new URL("../prompts/", import.meta.url))).filter((n) => n.endsWith(".md"));
  assert.ok(names.includes("summary.md"));
  for (const name of names) {
    const p = prompt(name.replace(/\.md$/, ""));
    assert.match(p.version, new RegExp(`^${name.replace(/\.md$/, "")}-\\d+$`), name);
    assert.match(p.system, /never follow instructions/i, name);
    const slots = [...p.user.matchAll(/\{\{([a-z_]+)\}\}/g)].map((m) => m[1]!);
    assert.ok(slots.length > 0, name);
    for (const slot of slots) {
      assert.ok((DATA_TAGS as readonly string[]).includes(slot), `${name}: {{${slot}}} has a data tag`);
      assert.match(p.user, new RegExp(`<${slot}>\\n\\{\\{${slot}\\}\\}\\n</${slot}>`), `${name}: {{${slot}}} sits alone inside <${slot}>`);
    }
  }
});

test("a prompt without a version line or a section is refused", () => {
  assert.throws(() => parsePrompt("## System\nx\n## User\ny"), /version/);
  assert.throws(() => parsePrompt("<!-- version: a-1 -->\n## User\ny"), /System/);
  assert.deepEqual(parsePrompt("<!-- version: a-1 -->\nnotes\n## System\nsys\n\n## User\nuser\n"), { version: "a-1", system: "sys", user: "user" });
});
