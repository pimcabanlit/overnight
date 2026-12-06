import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import type { Briefing } from "../lib/api.ts";
import { fonts, paper, tokens } from "../tokens.ts";

// The morning briefing on white (look-and-feel.md, Paper), from Pim's mockup of Dec 6: the same sheet in the
// pop-up on arrival and on /briefing, and the same layout as the email (netlify/lib/email.mts). Everything
// from an agent's run (titles, claims) is React text.

const TIERS = [
  { key: "look_closely", label: "Look closely", note: "Needs your review", color: paper["paper-look"] },
  { key: "one_look", label: "One look", note: "A quick check", color: paper["paper-one"] },
  { key: "skim", label: "Skim", note: "Likely safe to approve", color: paper["paper-skim"] },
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

/** The mark on the dark band, as in the top bar (look-and-feel.md, Shapes). */
function Band({ action }: { action?: ReactNode }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: "12px", px: { xs: "16px", sm: "22px" }, py: "14px", borderRadius: "12px", background: tokens.ground }}>
      <Box component="img" src="/email/mark.svg" alt="" width={30} height={30} />
      <Box component="span" sx={{ fontFamily: fonts.heading, fontWeight: 700, fontSize: 22, color: tokens.ink }}>Overnight</Box>
      <Box component="span" sx={{ ml: "auto", display: { xs: "none", sm: "inline" }, fontSize: 14, color: tokens.body }}>The daily review for your AI agents</Box>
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
  const day = briefingDay(b);
  const sub = level === 1 ? "h2" : "h3";
  const heading = { fontFamily: fonts.heading, fontWeight: 700, color: paper["paper-ink"], m: 0 } as const;
  const runLink = { color: paper["paper-ink"], textDecoration: "none", "&:hover": { textDecoration: "underline" } } as const;
  return (
    <Box sx={{ background: paper.paper, color: paper["paper-body"], borderRadius: "16px", p: { xs: "12px", sm: "16px" }, display: "flex", flexDirection: "column", gap: "22px", "& :focus-visible": { outline: `2px solid ${paper["paper-skim"]}`, outlineOffset: 2 } }}>
      <Band action={bandAction} />

      <Box sx={{ display: "flex", flexDirection: "column", gap: "10px", px: { xs: "4px", sm: "10px" } }}>
        <Box component="p" sx={{ m: 0, fontSize: 13, letterSpacing: ".06em", color: paper["paper-muted"], textTransform: "uppercase" }}>
          {day ? `${day} · ` : ""}
          <Box component="span" sx={{ color: paper["paper-accent"], fontWeight: 800 }}>Morning briefing</Box>
          {workspace === "live" ? " · Live workspace" : ""}
        </Box>
        <Box component={level === 1 ? "h1" : "h2"} id={titleId} sx={{ ...heading, fontSize: level === 1 ? "clamp(30px, 5vw, 46px)" : "clamp(26px, 4.4vw, 40px)", lineHeight: 1.1 }}>
          {briefingHeadline(b)}
        </Box>
        <Box component="p" sx={{ m: 0, fontSize: 16, lineHeight: 1.5 }}>What your AI agents changed overnight, and what to review first this morning.</Box>
      </Box>

      {b.total > 0 && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: "26px", px: { xs: "4px", sm: "10px" } }}>
          <Box component="ul" aria-label="Runs by tier" sx={{ m: 0, p: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: "10px" }}>
            {TIERS.map((t) => (
              <Box component="li" key={t.key} sx={{ display: "flex", alignItems: "center", gap: "14px", p: "14px 16px", borderRadius: "12px", background: paper["paper-wash"] }}>
                <Box component="span" sx={{ fontFamily: fonts.heading, fontWeight: 700, fontSize: 42, lineHeight: 1, color: t.color }}>{b.counts[t.key]}</Box>
                <Box sx={{ display: "flex", flexDirection: "column" }}>
                  <Box component="span" sx={{ fontFamily: fonts.heading, fontWeight: 700, color: paper["paper-ink"] }}>{t.label}</Box>
                  <Box component="span" sx={{ fontSize: 14, color: paper["paper-muted"] }}>{t.note}</Box>
                </Box>
              </Box>
            ))}
          </Box>

          {b.top && (
            <Box component="section" aria-label="The top item to review" sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <Box component={sub} sx={{ ...heading, fontSize: 20 }}>The top item to review</Box>
              <Box sx={{ display: "flex", gap: "18px", p: "16px", borderRadius: "12px", border: `1px solid ${paper["paper-line"]}`, flexDirection: { xs: "column", sm: "row" } }}>
                <Box component="img" src="/email/top-item.svg" alt="" width={168} height={112} sx={{ flex: "none", display: { xs: "none", sm: "block" }, borderRadius: "10px" }} />
                <Box sx={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: 0 }}>
                  <Box component={level === 1 ? "h3" : "h4"} sx={{ ...heading, fontSize: 19, lineHeight: 1.3 }}>
                    <Link component={RouterLink} to={runHref(b.top.runId)} onClick={onLeave} sx={runLink}>{b.top.title}</Link>
                  </Box>
                  {b.top.said.length > 0 && (
                    <Box component="p" sx={{ m: 0, fontSize: 15, lineHeight: 1.5 }}>
                      The agent said: <Box component="s" sx={{ color: paper["paper-look-text"] }}>{b.top.said.join(" ")}</Box>
                    </Box>
                  )}
                  {b.top.found && <Box component="p" sx={{ m: 0, fontSize: 15, lineHeight: 1.5 }}>The audit found: {b.top.found}</Box>}
                  {b.top.flags.length > 0 && (
                    <Box component="ul" aria-label="Flags" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: "8px" }}>
                      {b.top.flags.map((f) => (
                        <Box component="li" key={f} sx={{ px: "12px", py: "4px", borderRadius: "999px", background: paper["paper-look-fill"], color: paper["paper-look-text"], fontSize: 14 }}>{f}</Box>
                      ))}
                    </Box>
                  )}
                </Box>
              </Box>
            </Box>
          )}

          {b.notable.length > 0 && (
            <Box component="section" aria-label="Other notable changes" sx={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <Box component={sub} sx={{ ...heading, fontSize: 20 }}>Other notable changes</Box>
              <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "10px" }}>
                {b.notable.map((n) => (
                  <Box component="li" key={n.runId} sx={{ display: "flex", gap: "12px", fontSize: 15, lineHeight: 1.5 }}>
                    <Box component="span" aria-hidden="true" sx={{ flex: "none", width: 8, height: 8, mt: "8px", borderRadius: "2px", background: paper["paper-accent"] }} />
                    <span>
                      <Link component={RouterLink} to={runHref(n.runId)} onClick={onLeave} sx={{ ...runLink, fontWeight: 800 }}>{n.title}</Link>
                      {n.flags.length ? ` – ${n.flags.slice(0, 2).join(", ")}.` : " – the audit questioned the claim."}
                    </span>
                  </Box>
                ))}
              </Box>
            </Box>
          )}

          {b.bigPicture && (
            <Box component="section" aria-label="The bigger picture" sx={{ display: "flex", gap: "14px", p: "16px 18px", borderRadius: "12px", background: paper["paper-tint"] }}>
              <Box component="img" src="/email/chart.svg" alt="" width={28} height={28} sx={{ flex: "none", mt: "2px" }} />
              <Box sx={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <Box component={sub} sx={{ ...heading, fontSize: 17 }}>The bigger picture</Box>
                <Box component="p" sx={{ m: 0, fontSize: 15, lineHeight: 1.5 }}>{b.bigPicture.text}</Box>
                <Box component="p" sx={{ m: 0, fontSize: 13, color: paper["paper-muted"] }}>
                  {b.bigPicture.source === "ai" ? "Written once this morning by the writer model, through AI Gateway, from the night's tiers and flags (no code)." : "Counted from the rules' flags: no model was asked this morning."}
                </Box>
              </Box>
            </Box>
          )}
        </Box>
      )}

      <Box sx={{ display: "flex", justifyContent: "center", pt: "4px" }}>
        <Button
          component={RouterLink}
          to={`/${workspace}`}
          onClick={onLeave}
          variant="contained"
          sx={{ background: paper["paper-accent"], color: "#FFFFFF", fontFamily: fonts.heading, fontWeight: 700, fontSize: 17, px: "44px", py: "12px", borderRadius: "12px", "&:hover": { background: tokens.primary } }}
        >
          Open Overnight →
        </Button>
      </Box>
      {footer}
    </Box>
  );
}
