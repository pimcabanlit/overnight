// The morning briefing by email (build plan, Phase 6, task 5; docs/architecture.md, The morning briefing): after
// the live workspace's collection, the briefing goes to one configured address (Pim's), through Resend. Never to
// anyone else: Overnight collects no visitor's email address, and the address lives only in a setting. Off
// unless BRIEFING_EMAIL_ON is true and the key, the sender and the address are all set. Once a day at most
// (`usage_counters` key `briefing-email:<workspace>`, given back on a failure so the next collection retries),
// with Resend's Idempotency-Key on the workspace and day, so a retry after a timeout can't send it twice. Every value from an agent's run is escaped for HTML.
// The key is read only here, sent only to api.resend.com, and never logged.
import { and, eq, sql } from "drizzle-orm";
import { briefing, type Briefing } from "./briefing.mts";
import type { Db } from "./db.mts";
import type { Workspace } from "./read.mts";
import { usageCounters } from "./schema.mts";

export const RESEND_URL = "https://api.resend.com/emails";
export const EMAIL_TIMEOUT_MS = 10_000;
type Env = { get(name: string): string | undefined };

export type EmailOutcome = "sent" | "off" | "not_configured" | "already_sent" | "empty" | `failed_${string}`;

const ADDRESS = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[a-z]{2,24}$/i;
/** A sender as Resend takes it: an address, or a name and an address in angle brackets. */
const SENDER = /^(?:[^<>"\r\n]{1,80} <[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[a-z]{2,24}>|[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[a-z]{2,24})$/i;

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function subjectOf(b: Briefing): string {
  const close = b.counts.look_closely;
  return `Overnight: ${b.total} run${b.total === 1 ? "" : "s"}, ${close} to look at closely`;
}

/** The briefing as an email, HTML and plain text, from Pim's mockup. `site` is the site's own URL. */
export function renderEmail(b: Briefing, site: string): { subject: string; html: string; text: string } {
  const base = site.replace(/\/+$/, "");
  const ws = b.workspace === "live" ? "?workspace=live" : "";
  const online = `${base}/briefing${ws}`;
  const open = `${base}/${b.workspace}`;
  const runUrl = (id: string) => `${base}/${b.workspace}/runs/${encodeURIComponent(id)}`;
  const e = (s: string) => escapeHtml(oneLine(s));
  const close = b.counts.look_closely;
  const headline = `${b.total} run${b.total === 1 ? "" : "s"} came in overnight. ${close === 0 ? "None needs" : close === 1 ? "1 needs" : `${close} need`} a closer look.`;
  const tiers: [string, number, string, string][] = [
    ["Look closely", b.counts.look_closely, "Needs your review", "#C2410C"],
    ["One look", b.counts.one_look, "A quick check", "#A16207"],
    ["Skim", b.counts.skim, "Likely safe to approve", "#2E51ED"],
  ];
  const font = "font-family:Helvetica,Arial,sans-serif;";
  const html = [
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(subjectOf(b))}</title></head>`,
    `<body style="margin:0;padding:0;background:#F4F5F9;${font}color:#1F2430;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F5F9;"><tr><td align="center" style="padding:24px 12px;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:12px;">`,
    `<tr><td style="background:#151A21;border-radius:12px 12px 0 0;padding:18px 24px;color:#FFFFFF;font-size:22px;font-weight:700;">Overnight <span style="float:right;font-size:13px;font-weight:400;color:#C9CED8;line-height:30px;">The daily review for your AI agents</span></td></tr>`,
    `<tr><td style="padding:24px;">`,
    `<p style="margin:0 0 8px;font-size:12px;letter-spacing:.08em;color:#5B6475;">${b.day ? `${e(dayLabel(b.day)).toUpperCase()} · ` : ""}<span style="color:#2E51ED;font-weight:700;">MORNING BRIEFING</span></p>`,
    `<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15;color:#11151C;">${e(headline)}</h1>`,
    `<p style="margin:0 0 20px;font-size:15px;color:#4A5263;">What your AI agents changed overnight, and what to review first.</p>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${tiers
      .map(([label, n, note, color]) => `<td style="padding:4px;"><div style="background:#F6F7FB;border-radius:10px;padding:12px;"><span style="font-size:28px;font-weight:700;color:${color};">${n}</span> <b>${label}</b><br><span style="font-size:13px;color:#5B6475;">${note}</span></div></td>`)
      .join("")}</tr></table>`,
    b.top
      ? [
          `<h2 style="margin:24px 0 8px;font-size:18px;">The top item to review</h2>`,
          `<div style="border:1px solid #E3E6EE;border-radius:10px;padding:16px;">`,
          `<p style="margin:0 0 6px;font-size:17px;font-weight:700;"><a href="${escapeHtml(runUrl(b.top.runId))}" style="color:#11151C;">${e(b.top.title)}</a></p>`,
          b.top.said.length ? `<p style="margin:0 0 6px;font-size:14px;color:#4A5263;">The agent said: <s style="color:#C2410C;">${e(b.top.said.join(" "))}</s></p>` : "",
          b.top.found ? `<p style="margin:0 0 8px;font-size:14px;color:#4A5263;">The audit found: ${e(b.top.found)}</p>` : "",
          b.top.flags.map((f) => `<span style="display:inline-block;margin:2px 4px 2px 0;padding:3px 10px;border-radius:999px;background:#FDE7E1;color:#9A3412;font-size:13px;">${e(f)}</span>`).join(""),
          `</div>`,
        ].join("")
      : "",
    b.notable.length
      ? `<h2 style="margin:24px 0 8px;font-size:18px;">Other notable changes</h2><ul style="margin:0;padding-left:20px;font-size:15px;">${b.notable
          .map((n) => `<li style="margin:0 0 6px;"><a href="${escapeHtml(runUrl(n.runId))}" style="color:#11151C;font-weight:700;">${e(n.title)}</a>${n.flags.length ? `: ${e(n.flags.slice(0, 2).join(", "))}.` : ""}</li>`)
          .join("")}</ul>`
      : "",
    b.bigPicture
      ? `<div style="margin:24px 0 0;background:#F1F2FB;border-radius:10px;padding:14px 16px;"><b style="font-size:16px;">The bigger picture</b><p style="margin:4px 0 0;font-size:15px;color:#4A5263;">${e(b.bigPicture.text)}</p></div>`
      : "",
    `<p style="margin:24px 0 0;text-align:center;"><a href="${escapeHtml(open)}" style="display:inline-block;background:#2E51ED;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 28px;border-radius:10px;">Open Overnight</a></p>`,
    `</td></tr>`,
    `<tr><td style="border-top:1px solid #E3E6EE;padding:14px 24px;font-size:13px;color:#5B6475;">Overnight · Sent to you alone, as set on the site. <a href="${escapeHtml(online)}" style="color:#2E51ED;">View online</a></td></tr>`,
    `</table></td></tr></table></body></html>`,
  ].join("");
  const text = [
    `${b.day ? `${dayLabel(b.day)} · ` : ""}Morning briefing`,
    "",
    headline,
    "",
    tiers.map(([label, n]) => `${label}: ${n}`).join(" · "),
    ...(b.top ? ["", "The top item to review", oneLine(b.top.title), ...(b.top.said.length ? [`The agent said: ${oneLine(b.top.said.join(" "))}`] : []), ...(b.top.found ? [`The audit found: ${oneLine(b.top.found)}`] : []), ...(b.top.flags.length ? [`Flags: ${b.top.flags.join(", ")}`] : []), runUrl(b.top.runId)] : []),
    ...(b.notable.length ? ["", "Other notable changes", ...b.notable.map((n) => `- ${oneLine(n.title)}${n.flags.length ? `: ${n.flags.slice(0, 2).join(", ")}` : ""}`)] : []),
    ...(b.bigPicture ? ["", "The bigger picture", oneLine(b.bigPicture.text)] : []),
    "",
    `Open Overnight: ${open}`,
    `View online: ${online}`,
  ].join("\n");
  return { subject: subjectOf(b), html, text };
}

async function claim(db: Db, key: string, day: string): Promise<boolean> {
  const rows = await db
    .insert(usageCounters)
    .values({ key, day, count: 1 })
    .onConflictDoUpdate({ target: [usageCounters.key, usageCounters.day], set: { count: sql`${usageCounters.count} + 1` }, setWhere: sql`${usageCounters.count} < 1` })
    .returning({ count: usageCounters.count });
  return rows.length > 0;
}
async function giveBack(db: Db, key: string, day: string): Promise<void> {
  await db.update(usageCounters).set({ count: sql`greatest(${usageCounters.count} - 1, 0)` }).where(and(eq(usageCounters.key, key), eq(usageCounters.day, day)));
}

/**
 * Sends a workspace's briefing to the configured address, once for the day. Returns what happened, never
 * throws, and logs only the outcome (never the key, the address or a response body).
 */
export async function sendBriefingEmail(
  db: Db,
  env: Env,
  workspace: Workspace,
  collectionId: string,
  deps: { fetch: typeof fetch; now?: Date },
): Promise<EmailOutcome> {
  if (env.get("BRIEFING_EMAIL_ON") !== "true") return "off";
  const key = env.get("RESEND_API_KEY");
  const to = env.get("BRIEFING_EMAIL_TO")?.trim();
  const from = env.get("BRIEFING_EMAIL_FROM")?.trim();
  const site = env.get("URL");
  if (!key || !to || !ADDRESS.test(to) || !from || !SENDER.test(from) || !site || !/^https:\/\//.test(site)) return "not_configured";
  const b = await briefing(db, workspace);
  if (b.total === 0) return "empty";
  const day = (deps.now ?? new Date()).toISOString().slice(0, 10);
  const counter = `briefing-email:${workspace}`;
  if (!(await claim(db, counter, day))) return "already_sent";
  const { subject, html, text } = renderEmail(b, site);
  try {
    const res = await deps.fetch(RESEND_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", // Per workspace and day, not per collection: a retry after a timeout (when Resend may have sent it) is the same request.
        "idempotency-key": `overnight-briefing-${workspace}-${day}`, "user-agent": "overnight-briefing" },
      body: JSON.stringify({ from, to: [to], subject, html, text, tags: [{ name: "kind", value: "briefing" }] }),
      redirect: "error",
      signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
    });
    if (res.ok) return "sent";
    await giveBack(db, counter, day);
    let code = String(res.status);
    try {
      const name = ((await res.json()) as { name?: unknown }).name;
      if (typeof name === "string" && /^[a-z_]{1,40}$/.test(name)) code = name;
    } catch {
      // A body that isn't JSON: the status is enough.
    }
    return `failed_${code}`;
  } catch (error) {
    await giveBack(db, counter, day);
    return `failed_${(error as Error)?.name === "TimeoutError" ? "timeout" : "network"}`;
  }
}
