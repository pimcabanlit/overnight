// The morning briefing by email (build plan, Phase 6, task 5). Done when: a test against a fake email
// service sends one message to the configured address and none when the setting is off. The live workspace's
// seed morning, reviewed end to end (fake API, fake gateway, real Postgres); Resend is a fake fetch. No
// network, key or credit.
import { test, after, before } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DEFAULT_TIME_ZONE, escapeHtml, MAIL, morningLabel, renderEmail, RESEND_URL, sendBriefingEmail, timeZoneOf } from "../netlify/lib/email.mts";
import { paper, tokens } from "../src/tokens.ts";
import { briefing } from "../netlify/lib/briefing.mts";
import { FakeGateway } from "./helpers/fake-gateway.mts";
import { testDb } from "./helpers/db.mts";
import { SEEDS, seedMorning } from "./helpers/seed-morning.mts";

const fake = new FakeGateway();
before(() => fake.start());
after(() => fake.stop());

const NOW = new Date("2026-12-10T00:30:00Z");
const ON: Record<string, string> = {
  BRIEFING_EMAIL_ON: "true",
  RESEND_API_KEY: "re_test_not_a_real_key",
  BRIEFING_EMAIL_TO: "pim@example.com",
  BRIEFING_EMAIL_FROM: "Overnight <briefing@example.com>",
  URL: "https://overnight.example",
};
const env = (vars: Record<string, string | undefined>) => ({ get: (k: string) => vars[k] });
function resend(reply: () => Response = () => new Response(JSON.stringify({ id: "email-1" }), { status: 200, headers: { "content-type": "application/json" } })) {
  const sent: Request[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(new Request(input, init));
    return reply();
  }) as typeof globalThis.fetch;
  return { sent, fetch };
}

test("done when: one message to the configured address, and none when the setting is off", async () => {
  const { db, collectionId } = await seedMorning(fake, "live");
  const off = resend();
  for (const v of [undefined, "false", "TRUE", "1"]) {
    assert.equal(await sendBriefingEmail(db, env({ ...ON, BRIEFING_EMAIL_ON: v }), "live", collectionId, { fetch: off.fetch, now: NOW }), "off");
  }
  assert.equal(off.sent.length, 0);

  const r = resend();
  assert.equal(await sendBriefingEmail(db, env(ON), "live", collectionId, { fetch: r.fetch, now: NOW }), "sent");
  assert.equal(r.sent.length, 1);
  const req = r.sent[0]!;
  assert.equal(req.url, RESEND_URL);
  assert.equal(req.method, "POST");
  assert.equal(req.headers.get("authorization"), "Bearer re_test_not_a_real_key");
  assert.equal(req.headers.get("idempotency-key"), "overnight-briefing-live-2026-12-10", "one per day, so a retry after a timeout is the same request");
  const body = await req.json();
  assert.deepEqual(body.to, ["pim@example.com"], "only the configured address");
  assert.equal(body.from, "Overnight <briefing@example.com>");
  assert.equal(body.subject, "Overnight: 10 runs, 5 to look at closely");
  assert.match(body.html, /10 runs came in overnight\. 5 need a closer look\./);
  assert.ok(body.html.includes(escapeHtml(SEEDS[1]!.ask)), "the top item");
  assert.ok(body.html.includes("https://overnight.example/briefing?workspace=live"), "View online");
  assert.match(body.text, /^Thu, Dec 10, 2026 · Morning briefing/);

  // Once a day: a second collection that day sends nothing.
  const again = resend();
  assert.equal(await sendBriefingEmail(db, env(ON), "live", collectionId, { fetch: again.fetch, now: NOW }), "already_sent");
  assert.equal(again.sent.length, 0);
});

test("nothing is sent without every setting, to a bad address, or on a quiet morning", async () => {
  const { db, collectionId } = await seedMorning(fake, "live");
  const r = resend();
  for (const missing of ["RESEND_API_KEY", "BRIEFING_EMAIL_TO", "BRIEFING_EMAIL_FROM", "URL"]) {
    assert.equal(await sendBriefingEmail(db, env({ ...ON, [missing]: undefined }), "live", collectionId, { fetch: r.fetch, now: NOW }), "not_configured", missing);
  }
  for (const to of ["pim@example.com, eve@example.com", "Pim <pim@example.com>", "no-at-sign", "pim@example.com\r\nBcc: eve@example.com"]) {
    assert.equal(await sendBriefingEmail(db, env({ ...ON, BRIEFING_EMAIL_TO: to }), "live", collectionId, { fetch: r.fetch, now: NOW }), "not_configured", to);
  }
  assert.equal(await sendBriefingEmail(db, env({ ...ON, URL: "http://overnight.example" }), "live", collectionId, { fetch: r.fetch, now: NOW }), "not_configured");
  const { db: quiet } = await testDb();
  assert.equal(await sendBriefingEmail(quiet, env(ON), "live", "00000000-0000-4000-8000-000000000000", { fetch: r.fetch, now: NOW }), "empty");
  assert.equal(r.sent.length, 0);
});

test("a refusal or a network failure is reported by its code, and the next collection tries again", async () => {
  const { db, collectionId } = await seedMorning(fake, "live");
  const limited = resend(() => new Response(JSON.stringify({ name: "rate_limit_exceeded", message: "Too many requests", statusCode: 429 }), { status: 429, headers: { "content-type": "application/json" } }));
  assert.equal(await sendBriefingEmail(db, env(ON), "live", collectionId, { fetch: limited.fetch, now: NOW }), "failed_rate_limit_exceeded");
  const down = resend(() => { throw new TypeError("fetch failed"); });
  assert.equal(await sendBriefingEmail(db, env(ON), "live", collectionId, { fetch: down.fetch, now: NOW }), "failed_network");
  const odd = resend(() => new Response("<html>oops</html>", { status: 500 }));
  assert.equal(await sendBriefingEmail(db, env(ON), "live", collectionId, { fetch: odd.fetch, now: NOW }), "failed_500");
  const ok = resend();
  assert.equal(await sendBriefingEmail(db, env(ON), "live", collectionId, { fetch: ok.fetch, now: NOW }), "sent", "the failed tries gave the day back");
});

test("an agent's text is escaped in the email, and its links are the site's own", async () => {
  const hostile = `<img src=x onerror="alert(1)"> Fix it & "go" <a href="https://evil.example">here</a>`;
  const { db } = await seedMorning(fake, "live", { tweak: (run, n) => { if (n === 1) run.title = hostile; } });
  const b = await briefing(db, "live");
  assert.equal(b.top?.title, hostile);
  const { html, text } = renderEmail(b, "https://overnight.example/");
  assert.ok(!html.includes("<img src=x") && !html.includes('href="https://evil.example"'), "no markup from a run");
  const srcs = [...html.matchAll(/src="([^"]+)"/g)].map((m) => m[1]!);
  assert.deepEqual([...new Set(srcs)].sort(), ["https://overnight.example/email/chart.png", "https://overnight.example/email/mark.png", "https://overnight.example/email/top-item.png"], "every picture is the site's own");
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; Fix it &amp; &quot;go&quot;"));
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(hrefs.length > 0 && hrefs.every((h) => h.startsWith("https://overnight.example/")), "every link is the site's");
  assert.ok(text.includes(hostile), "the plain text keeps it as text");
});

test("the key is read only by the email module, sent only to Resend, and never logged", async () => {
  const src = await readFile(new URL("../netlify/lib/email.mts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /console\.(log|error|warn|info)/, "the module logs nothing; its caller logs the outcome");
  assert.equal(RESEND_URL, "https://api.resend.com/emails");
  const handlers = await readFile(new URL("../netlify/lib/collect-handlers.mts", import.meta.url), "utf8");
  assert.match(handlers, /row\?\.workspaceId === "live"/, "only the live workspace's briefing is emailed");
});

test("the email names the morning's day in the reader's time zone, not UTC's", () => {
  // The demo's second morning finished at 22:01 UTC on Dec 6: 6:01 AM on Monday, Dec 7, in Manila.
  const b = { day: "2026-12-06", at: "2026-12-06T22:01:52.000Z" };
  assert.equal(morningLabel(b), "Mon, Dec 7, 2026");
  assert.equal(morningLabel(b, "America/Los_Angeles"), "Sun, Dec 6, 2026");
  assert.equal(morningLabel({ day: "2026-12-06", at: null }), "Sun, Dec 6, 2026", "with no finish time, the collection's day");
  assert.equal(morningLabel({ day: null, at: null }), null);
  assert.deepEqual([timeZoneOf(undefined), timeZoneOf(" "), timeZoneOf("Not/AZone"), timeZoneOf("Europe/Paris")], [DEFAULT_TIME_ZONE, DEFAULT_TIME_ZONE, DEFAULT_TIME_ZONE, "Europe/Paris"]);
});

test("the email's colours are the paper tokens of docs/look-and-feel.md", () => {
  assert.deepEqual(
    [MAIL.paper, MAIL.wash, MAIL.tint, MAIL.line, MAIL.ink, MAIL.body, MAIL.muted, MAIL.accent, MAIL.skim, MAIL.look, MAIL.lookText, MAIL.lookFill, MAIL.one, MAIL.band],
    [paper.paper, paper["paper-wash"], paper["paper-tint"], paper["paper-line"], paper["paper-ink"], paper["paper-body"], paper["paper-muted"], paper["paper-accent"], paper["paper-skim"], paper["paper-look"], paper["paper-look-text"], paper["paper-look-fill"], paper["paper-one"], tokens.ground],
  );
});
