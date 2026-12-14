import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import type { Briefing } from "../lib/api.ts";
import { daylight as d, fonts, tokens } from "../tokens.ts";

// The morning briefing in daylight (look-and-feel.md, Daylight; Pim, Dec 8), from Pim's mockup of Dec 6: the same sheet in the
// pop-up on arrival and on /briefing, and the same layout as the email (netlify/lib/email.mts). Everything
// from an agent's run (titles, claims) is React text.

const TIERS = [
  { key: "look_closely", label: "Look closely", note: "Needs your review", bar: tokens.look, text: d["day-look-text"] },
  { key: "one_look", label: "One look", note: "A quick check", bar: tokens.one, text: d["day-one-text"] },
  { key: "skim", label: "Skim", note: "Likely safe to approve", bar: tokens.skim, text: d["day-skim-text"] },
] as const;

const runs = (n: number) => `${n} run${n === 1 ? "" : "s"}`;

export function briefingHeadline(b: Briefing): string {
  if (b.total === 0) return "A quiet night: nothing came in.";
  const close = b.counts.look_closely;
  return `${runs(b.total)} came in overnight. ${close === 0 ? "None needs" : close === 1 ? "1 needs" : `${close} need`} a closer look.`;
}

/** The morning's date in the visitor's own time zone: from when its collection finished, else its UTC day. */
export function briefingDay(b: Pick<Briefing, "day" | "at">): string | null {
  const opts = { weekday: "short", month: "short", day: "numeric", year: "numeric" } as const;
  if (b.at) return new Date(b.at).toLocaleDateString("en-US", opts);
  return b.day ? new Date(`${b.day}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" }) : null;
}

/** The mark on the sky band (look-and-feel.md, Daylight). */
function Band({ action }: { action?: ReactNode }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: "12px", px: { xs: "16px", sm: "20px" }, py: "12px", borderRadius: "16px", background: `linear-gradient(120deg, ${d["day-sky"]}, ${d.day})`, border: `1px solid ${d["day-line"]}` }}>
      <Box component="img" src="/email/mark.svg" alt="" width={28} height={28} />
      <Box component="span" sx={{ fontFamily: fonts.heading, fontWeight: 500, fontSize: 20, color: d["day-ink"] }}>Overnight</Box>
      <Box component="span" sx={{ ml: "auto", display: { xs: "none", sm: "inline" }, fontSize: 14, color: d["day-muted"] }}>The daily review for your AI agents</Box>
      {action}
    </Box>
  );
}

/**
 * The sheet. `level` is the headline's heading level: 1 on /briefing, 2 in the pop-up (the page under it
 * keeps its own h1). `onLeave` runs when a link inside is followed, so the pop-up can close.
 */
export function BriefingSheet({ b, workspace, level, titleId, onLeave, bandAction, footer }: {
  b: Briefing;
  workspace: "demo" | "live";
  level: 1 | 2;
  titleId?: string;
  onLeave?: () => void;
  bandAction?: ReactNode;
  footer?: ReactNode;
}) {
  const runHref = (id: string) => `/${workspace}/runs/${id}`;
  // The demo is a recorded morning, so its date would only say how old the recording is (Pim, Dec 14): the
  // kicker names the date for the live workspace only.
  const day = workspace === "live" ? briefingDay(b) : null;
  const sub = level === 1 ? "h2" : "h3";
  const heading = { fontFamily: fonts.heading, fontWeight: 500, color: d["day-ink"], m: 0 } as const;
  const runLink = { color: d["day-ink"], textDecoration: "none", "&:hover": { color: d["day-accent"], textDecoration: "underline" } } as const;
  const most = Math.max(1, b.counts.look_closely, b.counts.one_look, b.counts.skim);
  return (
    <Box sx={{ background: d.day, color: d["day-body"], borderRadius: "24px", p: { xs: "12px", sm: "16px" }, display: "flex", flexDirection: "column", gap: "24px", "& :focus-visible": { outline: `2px solid ${d["day-accent"]}`, outlineOffset: 2 } }}>
      <Band action={bandAction} />

      <Box sx={{ display: "flex", flexDirection: "column", gap: "10px", px: { xs: "6px", sm: "12px" } }}>
        <Box component="p" sx={{ m: 0, fontSize: 12, letterSpacing: "0.14em", color: d["day-muted"], textTransform: "uppercase" }}>
          {day ? `${day} · ` : ""}
          <Box component="span" sx={{ color: d["day-accent"], fontWeight: 600 }}>Morning briefing</Box>
          {workspace === "live" ? " · Live workspace" : ""}
        </Box>
        <Box component={level === 1 ? "h1" : "h2"} id={titleId} sx={{ ...heading, fontWeight: 400, fontSize: level === 1 ? "clamp(30px, 5vw, 46px)" : "clamp(26px, 4.2vw, 36px)", lineHeight: 1.1, letterSpacing: "-0.02em" }}>
          {briefingHeadline(b)}
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: 16, fontWeight: 300, lineHeight: 1.5 }}>What your AI agents changed overnight, and what to review first this morning.</Box>
      </Box>

      {b.total > 0 && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: "26px", px: { xs: "6px", sm: "12px" } }}>
          <Box component="ul" aria-label="Runs by tier" sx={{ m: 0, p: "18px 16px 14px", listStyle: "none", display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "12px", borderRadius: "20px", background: d["day-wash"], border: `1px solid ${d["day-line"]}` }}>
            {TIERS.map((t) => {
              const n = b.counts[t.key];
              return (
                <Box component="li" key={t.key} sx={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: 0 }}>
                  <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: "6px", width: "100%", height: 150 }}>
                    <Box component="span" sx={{ fontFamily: fonts.heading, fontWeight: 200, fontSize: 48, lineHeight: 0.9, letterSpacing: "-0.03em", color: d["day-ink"] }}>{n}</Box>
                    <Box
                      component="span"
                      aria-hidden="true"
                      sx={{
                        width: "100%", maxWidth: 84, height: n ? `${Math.max(12, Math.round((88 * n) / most))}px` : "4px", borderRadius: n ? "999px 999px 10px 10px" : "999px",
                        background: n ? `linear-gradient(180deg, ${t.bar}, ${d["day-wash"]})` : d["day-line"],
                        boxShadow: t.key === "look_closely" && n ? "0 6px 24px rgba(255, 116, 136, 0.45)" : "none",
                      }}
                    />
                  </Box>
                  <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", width: "100%", pt: "8px", borderTop: `1px solid ${d["day-line"]}`, textAlign: "center", lineHeight: 1.3 }}>
                    <Box component="span" sx={{ fontWeight: 600, fontSize: 15, color: t.text, whiteSpace: "nowrap" }}>{t.label}</Box>
                    <Box component="span" sx={{ fontSize: 13, color: d["day-muted"] }}>{t.note}</Box>
                  </Box>
                </Box>
              );
            })}
          </Box>

          {b.top && (
            <Box component="section" aria-label="The top item to review" sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <Box component={sub} sx={{ ...heading, fontSize: 20 }}>The top item to review</Box>
              <Box sx={{ display: "flex", flexDirection: "column", gap: "10px", p: "18px 20px", borderRadius: "20px", border: `1px solid ${d["day-line"]}`, background: d.day, boxShadow: "0 8px 24px rgba(21, 18, 58, 0.06)" }}>
                <Box component={level === 1 ? "h3" : "h4"} sx={{ ...heading, fontSize: 19, lineHeight: 1.3 }}>
                  <Link component={RouterLink} to={runHref(b.top.runId)} onClick={onLeave} sx={runLink}>{b.top.title}</Link>
                </Box>
                {b.top.said.length > 0 && (
                  <Box component="p" sx={{ m: 0, fontSize: 15, lineHeight: 1.5 }}>
                    The agent said:{" "}
                    <Box component="s" sx={{ color: d["day-look-text"], background: d["day-look-fill"], px: "4px", borderRadius: "4px", textDecorationThickness: "2px", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>{b.top.said.join(" ")}</Box>
                  </Box>
                )}
                {b.top.found && <Box component="p" sx={{ m: 0, fontSize: 15, lineHeight: 1.5 }}>The audit found: {b.top.found}</Box>}
                {b.top.flags.length > 0 && (
                  <Box component="ul" aria-label="Flags" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {b.top.flags.map((f) => (
                      <Box component="li" key={f} sx={{ px: "12px", py: "3px", borderRadius: "999px", border: `1.5px solid ${d["day-look-text"]}`, background: d["day-look-fill"], color: d["day-look-text"], fontSize: 14 }}>{f}</Box>
                    ))}
                  </Box>
                )}
              </Box>
            </Box>
          )}

          {b.notable.length > 0 && (
            <Box component="section" aria-label="Other notable changes" sx={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <Box component={sub} sx={{ ...heading, fontSize: 20 }}>Other notable changes</Box>
              <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "10px" }}>
                {b.notable.map((n) => (
                  <Box component="li" key={n.runId} sx={{ display: "flex", gap: "12px", fontSize: 15, lineHeight: 1.5 }}>
                    <Box component="span" aria-hidden="true" sx={{ flex: "none", width: 8, height: 8, mt: "8px", borderRadius: "50%", background: d["day-accent"] }} />
                    <span>
                      <Link component={RouterLink} to={runHref(n.runId)} onClick={onLeave} sx={{ ...runLink, fontWeight: 600 }}>{n.title}</Link>
                      {n.flags.length ? ` – ${n.flags.slice(0, 2).join(", ")}.` : " – the audit questioned the claim."}
                    </span>
                  </Box>
                ))}
              </Box>
            </Box>
          )}

          {b.bigPicture && (
            <Box component="section" aria-label="The bigger picture" sx={{ display: "flex", gap: "14px", p: "16px 20px", borderRadius: "20px", background: d["day-sky"] }}>
              <Box component="img" src="/email/chart.svg" alt="" width={28} height={28} sx={{ flex: "none", mt: "2px" }} />
              <Box sx={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <Box component={sub} sx={{ ...heading, fontSize: 17 }}>The bigger picture</Box>
                <Box component="p" sx={{ m: 0, fontSize: 15, lineHeight: 1.5 }}>{b.bigPicture.text}</Box>
                <Box component="p" sx={{ m: 0, fontSize: 13, color: d["day-muted"] }}>
                  {b.bigPicture.source === "ai" ? "Written once this morning by the writer model, through AI Gateway, from the night's tiers and flags (no code)." : "Counted from the rules' flags: no model was asked this morning."}
                </Box>
              </Box>
            </Box>
          )}
        </Box>
      )}

      {/* The first step of the judge's path (look-and-feel.md, The judge's path; Pim, Dec 8): straight to the
          riskiest run when there is one, with the whole morning a quiet link beside it. */}
      <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px", pt: "4px" }}>
        <Button
          component={RouterLink}
          to={b.top ? runHref(b.top.runId) : `/${workspace}`}
          onClick={onLeave}
          variant="contained"
          sx={{ background: tokens.primary, color: tokens.ground, fontFamily: fonts.heading, fontWeight: 500, fontSize: 17, px: { xs: "28px", sm: "40px" }, py: "12px", borderRadius: "999px", boxShadow: "none", "&:hover": { background: "#8A85FF", boxShadow: "none" } }}
        >
          {b.top ? "Start with the riskiest run →" : "Open Overnight →"}
        </Button>
        {b.top && (
          <Link component={RouterLink} to={`/${workspace}`} onClick={onLeave} sx={{ fontSize: 15, color: d["day-accent"], minHeight: 44, display: "inline-flex", alignItems: "center" }}>
            Or open the whole morning
          </Link>
        )}
      </Box>
      {footer}
    </Box>
  );
}
