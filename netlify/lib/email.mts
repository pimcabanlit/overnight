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

/** The time zone the email names the morning in when BRIEFING_TIME_ZONE isn't set: Pim's, the one reader. */
export const DEFAULT_TIME_ZONE = "Asia/Manila";
/** A time zone Intl knows, or the default. */
export function timeZoneOf(value: string | undefined): string {
  const tz = value?.trim();
  if (!tz) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}
/** The morning's date in the reader's time zone: from when its collection finished, else its UTC day. */
export function morningLabel(b: Pick<Briefing, "day" | "at">, timeZone = DEFAULT_TIME_ZONE): string | null {
  const opts = { weekday: "short", month: "short", day: "numeric", year: "numeric" } as const;
  if (b.at) return new Date(b.at).toLocaleDateString("en-US", { ...opts, timeZone });
  return b.day ? new Date(`${b.day}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" }) : null;
}

export function subjectOf(b: Briefing): string {
  const close = b.counts.look_closely;
  return `Overnight: ${b.total} run${b.total === 1 ? "" : "s"}, ${close} to look at closely`;
}

// Paper (look-and-feel.md, Paper): the briefing on white, from Pim's mockup of Dec 6. Mail apps don't read CSS
// custom properties, so the values are written here; test/email.test.mts holds them to src/tokens.ts.
export const MAIL = {
  paper: "#FFFFFF", wash: "#F5F6FB", tint: "#EEF0FB", line: "#E3E6EE", ink: "#11151C", body: "#3F4656", muted: "#5B6475",
  accent: "#262B78", skim: "#2E51ED", look: "#E0532E", lookText: "#9A3412", lookFill: "#FDE8E1", one: "#C47F00", band: "#0F0C2A", bandText: "#C9C7EE",
} as const;

/** The briefing as an email, HTML and plain text, from Pim's mockup. `site` is the site's own URL; its pictures are served from there. */
export function renderEmail(b: Briefing, site: string, opts: { timeZone?: string } = {}): { subject: string; html: string; text: string } {
  const base = site.replace(/\/+$/, "");
  const ws = b.workspace === "live" ? "?workspace=live" : "";
  const online = `${base}/briefing${ws}`;
  const open = `${base}/${b.workspace}`;
  const img = (name: string) => escapeHtml(`${base}/email/${name}.png`);
  const runUrl = (id: string) => `${base}/${b.workspace}/runs/${encodeURIComponent(id)}`;
  const e = (s: string) => escapeHtml(oneLine(s));
  const close = b.counts.look_closely;
  const label = morningLabel(b, timeZoneOf(opts.timeZone));
  const headline = `${b.total} run${b.total === 1 ? "" : "s"} came in overnight. ${close === 0 ? "None needs" : close === 1 ? "1 needs" : `${close} need`} a closer look.`;
  const tiers: [string, number, string, string][] = [
    ["Look closely", b.counts.look_closely, "Needs your review", MAIL.look],
    ["One look", b.counts.one_look, "A quick check", MAIL.one],
    ["Skim", b.counts.skim, "Likely safe to approve", MAIL.skim],
  ];
  const head = "font-family:Outfit,'Segoe UI',Helvetica,Arial,sans-serif;";
  const font = "font-family:Outfit,'Segoe UI',Helvetica,Arial,sans-serif;";
  const style = [
    "@media (max-width:520px){",
    ".tile{display:block!important;width:auto!important;padding:4px 0!important}",
    ".art{display:none!important}",
    ".h1{font-size:28px!important}",
    ".tag{display:none!important}",
    "}",
  ].join("");
  const html = [
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${e(subjectOf(b))}</title><style>${style}</style></head>`,
    `<body style="margin:0;padding:0;background:${MAIL.paper};${font}color:${MAIL.ink};">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${MAIL.paper};"><tr><td align="center" style="padding:20px 12px;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">`,
    // The band: the mark and the name, and the line.
    `<tr><td style="background:${MAIL.band};border-radius:12px;padding:16px 22px;">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>`,
    `<td style="vertical-align:middle;"><img src="${img("mark")}" width="32" height="32" alt="" style="vertical-align:middle;border:0;"> <span style="${head}font-size:24px;font-weight:700;color:#FFFFFF;vertical-align:middle;">Overnight</span></td>`,
    `<td class="tag" align="right" style="vertical-align:middle;font-size:14px;color:${MAIL.bandText};">The daily review for your AI agents</td>`,
    `</tr></table></td></tr>`,
    `<tr><td style="padding:24px 8px 0;">`,
    `<p style="margin:0 0 10px;font-size:13px;letter-spacing:.06em;color:${MAIL.muted};">${label ? `${e(label).toUpperCase()} &nbsp;·&nbsp; ` : ""}<span style="color:${MAIL.accent};font-weight:800;">MORNING BRIEFING</span></p>`,
    `<h1 class="h1" style="${head}margin:0 0 12px;font-size:36px;line-height:1.12;font-weight:700;color:${MAIL.ink};">${e(headline)}</h1>`,
    `<p style="margin:0 0 22px;font-size:16px;line-height:1.5;color:${MAIL.body};">What your AI agents changed overnight, and what to review first this morning.</p>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${tiers
      .map(([name, n, note, color]) => `<td class="tile" width="33%" style="padding:0 5px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${MAIL.wash};border-radius:12px;"><tr><td width="44" style="padding:14px 0 14px 16px;${head}font-size:40px;line-height:1;font-weight:700;color:${color};">${n}</td><td style="padding:14px 12px 14px 8px;"><span style="${head}font-size:16px;font-weight:700;color:${MAIL.ink};">${name}</span><br><span style="font-size:13px;color:${MAIL.muted};">${note}</span></td></tr></table></td>`)
      .join("")}</tr></table>`,
    b.top
      ? [
          `<h2 style="${head}margin:30px 0 12px;font-size:20px;font-weight:700;color:${MAIL.ink};">The top item to review</h2>`,
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${MAIL.line};border-radius:12px;"><tr>`,
          `<td class="art" width="168" style="padding:16px 0 16px 16px;vertical-align:top;"><img src="${img("top-item")}" width="168" height="112" alt="" style="display:block;border:0;border-radius:10px;"></td>`,
          `<td style="padding:16px 18px;vertical-align:top;">`,
          `<p style="${head}margin:0 0 8px;font-size:18px;line-height:1.3;font-weight:700;"><a href="${escapeHtml(runUrl(b.top.runId))}" style="color:${MAIL.ink};text-decoration:none;">${e(b.top.title)}</a></p>`,
          b.top.said.length ? `<p style="margin:0 0 6px;font-size:14px;line-height:1.5;color:${MAIL.body};">The agent said: <s style="color:${MAIL.lookText};">${e(b.top.said.join(" "))}</s></p>` : "",
          b.top.found ? `<p style="margin:0 0 10px;font-size:14px;line-height:1.5;color:${MAIL.body};">The audit found: ${e(b.top.found)}</p>` : "",
          b.top.flags.map((f) => `<span style="display:inline-block;margin:2px 6px 2px 0;padding:4px 12px;border-radius:999px;background:${MAIL.lookFill};color:${MAIL.lookText};font-size:13px;">${e(f)}</span>`).join(""),
          `</td></tr></table>`,
        ].join("")
      : "",
    b.notable.length
      ? `<h2 style="${head}margin:30px 0 10px;font-size:20px;font-weight:700;color:${MAIL.ink};">Other notable changes</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${b.notable
          .map((n) => `<tr><td width="22" style="padding:7px 0;vertical-align:top;"><span style="display:inline-block;width:8px;height:8px;margin-top:7px;background:${MAIL.accent};border-radius:2px;"></span></td><td style="padding:5px 0;font-size:15px;line-height:1.5;color:${MAIL.body};"><a href="${escapeHtml(runUrl(n.runId))}" style="color:${MAIL.ink};font-weight:800;text-decoration:none;">${e(n.title)}</a>${n.flags.length ? ` – ${e(n.flags.slice(0, 2).join(", "))}.` : " – the audit questioned the claim."}</td></tr>`)
          .join("")}</table>`
      : "",
    b.bigPicture
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 0;background:${MAIL.tint};border-radius:12px;"><tr><td width="44" style="padding:16px 0 16px 18px;vertical-align:top;"><img src="${img("chart")}" width="28" height="28" alt="" style="display:block;border:0;"></td><td style="padding:14px 18px 14px 10px;"><span style="${head}font-size:17px;font-weight:700;color:${MAIL.ink};">The bigger picture</span><p style="margin:4px 0 0;font-size:15px;line-height:1.5;color:${MAIL.body};">${e(b.bigPicture.text)}</p></td></tr></table>`
      : "",
    `<p style="margin:28px 0 0;text-align:center;"><a href="${escapeHtml(open)}" style="display:inline-block;background:${MAIL.accent};color:#FFFFFF;text-decoration:none;${head}font-size:17px;font-weight:700;padding:14px 44px;border-radius:12px;">Open Overnight &rarr;</a></p>`,
    `</td></tr>`,
    `<tr><td style="padding:28px 8px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${MAIL.line};"><tr>`,
    `<td style="padding:16px 12px 16px 0;vertical-align:middle;white-space:nowrap;"><img src="${img("mark")}" width="24" height="24" alt="" style="vertical-align:middle;border:0;"> <span style="${head}font-size:15px;font-weight:700;color:${MAIL.ink};vertical-align:middle;">Overnight</span></td>`,
    `<td align="right" style="padding:16px 0;vertical-align:middle;font-size:13px;color:${MAIL.muted};">Sent to you alone, as set on the site. &nbsp;<a href="${escapeHtml(online)}" style="color:${MAIL.accent};">View online</a></td>`,
    `</tr></table></td></tr>`,
    `</table></td></tr></table></body></html>`,
  ].join("");
  const text = [
    `${label ? `${label} · ` : ""}Morning briefing`,
    "",
    headline,
    "",
    tiers.map(([name, n]) => `${name}: ${n}`).join(" · "),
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
  const { subject, html, text } = renderEmail(b, site, { timeZone: env.get("BRIEFING_TIME_ZONE") });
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
