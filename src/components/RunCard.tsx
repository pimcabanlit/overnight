import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Cross, linesQuery, Tick, TIER_INFO, TierChip, Warn } from "./review.tsx";
import { fonts, tokens } from "../tokens.ts";
import type { Card, CardFlag } from "../lib/api.ts";

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null);

/** The agent's claim as the audit marked it, or why it isn't marked (look-and-feel.md, The morning). */
export function ClaimPanel({ card }: { card: Card }) {
  const unsupported = card.claim.filter((s) => s.verdict === "unsupported");
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "6px", p: "12px 14px", borderRadius: "10px", background: tokens.inset }}>
      <Box sx={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", color: tokens.faint }}>The agent says</Box>
      {card.claim.length === 0 ? (
        <Typography variant="body2" sx={{ color: tokens.muted }}>The agent left no summary of its own.</Typography>
      ) : (
        <Typography component="p" sx={{ fontFamily: fonts.mono, fontSize: 13.5, lineHeight: 1.5, color: tokens.body, overflowWrap: "anywhere", m: 0 }}>
          {card.claim.map((s, i) => (
            <Box
              component={s.verdict === "unsupported" ? "del" : "span"}
              key={i}
              sx={s.verdict === "unsupported" ? { color: tokens["look-text"], textDecorationColor: tokens.look, textDecorationThickness: "2px" } : s.verdict === "unchecked" ? { color: tokens.muted } : undefined}
            >
              {s.text}{i < card.claim.length - 1 ? " " : ""}
            </Box>
          ))}
        </Typography>
      )}
      <AuditLine card={card} unsupported={unsupported.length} unchecked={card.claim.filter((s) => s.verdict === "unchecked").length} />
    </Box>
  );
}

function AuditLine({ card, unsupported, unchecked }: { card: Card; unsupported: number; unchecked: number }) {
  const row = (icon: ReactNode, color: string, text: string) => (
    <Box sx={{ display: "flex", gap: "6px", alignItems: "flex-start", fontSize: 13, lineHeight: 1.4, color }}>
      {icon}
      <span>{text}</span>
    </Box>
  );
  if (card.noChanges) return row(<Warn color={tokens.one} />, tokens["one-text"], "The agent made no changes.");
  if (card.audit.status === "unavailable") return row(<Warn color={tokens.look} />, tokens["look-text"], "Audit unavailable: the second model's answer didn't check out.");
  if (card.audit.status === "none") return row(<Warn color={tokens.one} />, tokens["one-text"], "Summary and audit tomorrow: not made yet (today's AI budget, or the gateway is off).");
  return (
    <>
      {unsupported > 0
        ? row(<Cross color={tokens.look} />, tokens["look-text"], `Audit: ${unsupported === 1 ? "a sentence" : `${unsupported} sentences`} not supported by the diff.`)
        : unchecked > 0
          ? row(<Tick color={tokens.skim} />, tokens.skim, `Audit: nothing the diff contradicts; ${unchecked === 1 ? "a sentence" : `${unchecked} sentences`} can't be checked from it.`)
          : row(<Tick color={tokens.skim} />, tokens.skim, "Audit: every sentence supported.")}
      {card.audit.mismatch && row(<Warn color={tokens.one} />, tokens["one-text"], card.audit.mismatch.text)}
    </>
  );
}

/** One chip per rule, linking to its first flag's lines. */
function byRule(list: CardFlag[]): { flag: CardFlag; count: number }[] {
  const out = new Map<string, { flag: CardFlag; count: number }>();
  for (const f of list) {
    const seen = out.get(f.ruleId);
    if (seen) seen.count++;
    else out.set(f.ruleId, { flag: f, count: 1 });
  }
  return [...out.values()];
}

/** One run on the morning (look-and-feel.md, The morning: the cards). */
export function RunCard({ card, base }: { card: Card; base: string }) {
  const href = `${base}/runs/${card.id}`;
  const cleared = card.status !== "open";
  const openFlags = card.flags.filter((f) => !f.cleared);
  const tier = card.tier ? TIER_INFO[card.tier] : null;
  return (
    <Box
      component="article"
      aria-labelledby={`run-${card.id}`}
      sx={{
        display: "flex", flexDirection: "column", gap: "14px", p: "20px", borderRadius: "10px", border: `1px solid ${tokens.line}`, background: tokens.surface, minWidth: 0,
        opacity: cleared ? 0.6 : 1, transition: "opacity 300ms ease, transform 180ms ease, border-color 180ms ease",
        "&:hover": { borderColor: tokens.muted, transform: "translateY(-2px)" },
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", fontSize: 13, color: tokens.muted }}>
        {card.tier && <TierChip tier={card.tier} />}
        {card.agent && <Box component="span" sx={{ fontFamily: fonts.mono }}>{card.agent}</Box>}
        {time(card.doneAt ?? card.createdAt) && <time dateTime={card.doneAt ?? card.createdAt ?? undefined}>{time(card.doneAt ?? card.createdAt)}</time>}
        {cleared && <Box component="span" sx={{ color: tokens.skim }}>{card.status === "approved" ? "Approved" : "Archived"}</Box>}
      </Box>
      <Typography component="h3" id={`run-${card.id}`} sx={{ fontFamily: fonts.heading, fontWeight: 600, fontSize: 19, lineHeight: 1.25, color: tokens.ink, m: 0, overflowWrap: "anywhere" }}>
        {card.title || "Untitled run"}
      </Typography>
      {card.kind === "reviewed" && card.state === "error" ? (
        <Typography variant="body2" sx={{ color: tokens["look-text"] }}>The run ended in an error. Look at it on Netlify before anything else.</Typography>
      ) : (
        <ClaimPanel card={card} />
      )}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "6px" }} aria-label="Flags">
        {openFlags.length === 0 ? (
          <Typography variant="body2">No flags</Typography>
        ) : (
          byRule(openFlags).map(({ flag: f, count }) => (
            <Box
              key={f.id}
              component={RouterLink}
              to={`${href}${f.lines ? linesQuery(f.lines, f.id) : `?flag=${f.id}`}`}
              aria-label={`${f.ruleId} flag${count > 1 ? `, ${count} places` : ""}: ${f.reason}. Open the diff at its lines`}
              sx={{
                display: "inline-flex", alignItems: "center", minHeight: 32, px: "9px", borderRadius: "6px", fontFamily: fonts.mono, fontSize: 12, textDecoration: "none",
                border: `1px solid ${f.severity === "person" ? TIER_INFO.look_closely.line : TIER_INFO.one_look.line}`,
                color: f.severity === "person" ? tokens["look-text"] : tokens["one-text"],
                "&:hover": { background: tokens.raised },
              }}
            >
              {f.ruleId}{count > 1 ? ` ×${count}` : ""}
            </Box>
          ))
        )}
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: "12px", mt: "auto", flexWrap: "wrap" }}>
        <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.muted }}>
          <Box component="span" sx={{ color: tokens.skim }}>+{card.added}</Box> <Box component="span" sx={{ color: tokens.look }}>−{card.removed}</Box> · {card.files} {card.files === 1 ? "file" : "files"}
          {!card.fullyRead && <Box component="span" sx={{ color: tokens["one-text"] }}> · not fully read</Box>}
        </Box>
        {card.previewUrl && (
          <Link href={card.previewUrl} target="_blank" rel="noopener noreferrer nofollow" sx={{ fontSize: 14 }}>
            Preview
          </Link>
        )}
        <Button component={RouterLink} to={href} variant={tier && card.tier !== "skim" ? "contained" : "outlined"} sx={{ ml: "auto" }} aria-label={`Review “${card.title || "this run"}”`}>
          Review
        </Button>
      </Box>
    </Box>
  );
}
