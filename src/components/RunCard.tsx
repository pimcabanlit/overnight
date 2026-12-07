import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Cross, linesQuery, Tick, TierLabel, Warn } from "./review.tsx";
import { fonts, tokens } from "../tokens.ts";
import type { Card, CardFlag } from "../lib/api.ts";

const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null);

/** The audit in a few words, for the card; the sentences themselves are on the run's page. */
function auditVerdict(card: Card): { icon: ReactNode; color: string; text: string } {
  const unsupported = card.claim.filter((s) => s.verdict === "unsupported").length;
  const unchecked = card.claim.filter((s) => s.verdict === "unchecked").length;
  if (card.kind === "reviewed" && card.state === "error") return { icon: <Warn color={tokens.look} />, color: tokens["look-text"], text: "The run ended in an error" };
  if (card.noChanges) return { icon: <Warn color={tokens.one} />, color: tokens["one-text"], text: "No changes made" };
  if (card.audit.status === "unavailable") return { icon: <Warn color={tokens.look} />, color: tokens["look-text"], text: "Unavailable" };
  if (card.audit.status === "none") return { icon: <Warn color={tokens.one} />, color: tokens["one-text"], text: "Not made yet" };
  if (unsupported > 0) return { icon: <Cross color={tokens.look} />, color: tokens["look-text"], text: unsupported === 1 ? "A claim the diff doesn't support" : `${unsupported} claims the diff doesn't support` };
  if (card.audit.mismatch) return { icon: <Warn color={tokens.one} />, color: tokens["one-text"], text: "The claim leaves something out" };
  if (card.claim.length === 0) return { icon: null, color: tokens.muted, text: "No claim from the agent" };
  if (unchecked > 0) return { icon: <Tick color={tokens.skim} />, color: tokens.skim, text: "Nothing contradicted" };
  return { icon: <Tick color={tokens.skim} />, color: tokens.skim, text: "Every sentence supported" };
}

/** A label and its value, as one row of the card. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "16px", py: "10px", borderTop: `1px solid ${tokens.raised}` }}>
      <Box component="dt" sx={{ flex: "none", fontFamily: fonts.mono, fontSize: 12, letterSpacing: "0.06em", textTransform: "uppercase", color: tokens.muted }}>{label}</Box>
      <Box component="dd" sx={{ m: 0, minWidth: 0, display: "flex", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: "4px 12px", textAlign: "right", fontSize: 14, color: tokens.body }}>{children}</Box>
    </Box>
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

/** One run on the morning (look-and-feel.md, The morning: the cards): short, with the details one click away. */
export function RunCard({ card, base }: { card: Card; base: string }) {
  const href = `${base}/runs/${card.id}`;
  const cleared = card.status !== "open";
  const openFlags = card.flags.filter((f) => !f.cleared);
  const at = card.doneAt ?? card.createdAt;
  const audit = auditVerdict(card);
  return (
    <Box
      component="article"
      aria-labelledby={`run-${card.id}`}
      sx={{
        display: "flex", flexDirection: "column", gap: "12px", p: "20px", borderRadius: "14px", border: `1px solid ${tokens.line}`, background: tokens.surface, minWidth: 0,
        opacity: cleared ? 0.6 : 1, transition: "opacity 300ms ease, transform 180ms ease, border-color 180ms ease",
        "&:hover": { borderColor: tokens.muted, transform: "translateY(-2px)" },
      }}
    >
      <Box sx={{ display: "flex", alignItems: "baseline", gap: "6px 12px", flexWrap: "wrap", fontSize: 13, color: tokens.muted }}>
        {card.tier && <TierLabel tier={card.tier} />}
        <Box component="span" sx={{ ml: "auto", display: "inline-flex", gap: "10px" }}>
          {cleared && <Box component="span" sx={{ color: tokens.skim, fontWeight: 600 }}>{card.status === "approved" ? "Approved" : "Archived"}</Box>}
          {card.agent && <Box component="span" sx={{ fontFamily: fonts.mono }}>{card.agent}</Box>}
          {time(at) && <time dateTime={at ?? undefined}>{time(at)}</time>}
        </Box>
      </Box>
      <Typography
        component="h3"
        id={`run-${card.id}`}
        title={card.title || undefined}
        sx={{ fontFamily: fonts.heading, fontWeight: 500, fontSize: 19, lineHeight: 1.3, minHeight: "2.6em", color: tokens.ink, m: 0, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
      >
        {card.title || "Untitled run"}
      </Typography>
      <Box component="dl" sx={{ m: 0 }}>
        <Row label="Audit">
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: "6px", textAlign: "left", color: audit.color }}>
            {audit.icon}
            {audit.text}
          </Box>
        </Row>
        <Row label="Flags">
          {openFlags.length === 0 ? (
            "None"
          ) : (
            byRule(openFlags).map(({ flag: f, count }) => (
              <Box
                key={f.id}
                component={RouterLink}
                to={`${href}${f.lines ? linesQuery(f.lines, f.id) : `?flag=${f.id}`}`}
                aria-label={`${f.ruleId} flag${count > 1 ? `, ${count} places` : ""}: ${f.reason}. Open the diff at its lines`}
                sx={{
                  display: "inline-flex", alignItems: "center", minHeight: 28, fontFamily: fonts.mono, fontSize: 13, textDecoration: "underline", textDecorationColor: "transparent", textUnderlineOffset: "3px",
                  color: f.severity === "person" ? tokens["look-text"] : tokens["one-text"],
                  "&:hover": { textDecorationColor: "currentColor" },
                }}
              >
                {f.ruleId}{count > 1 ? ` ×${count}` : ""}
              </Box>
            ))
          )}
        </Row>
        <Row label="Changes">
          <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 13 }}>
            <Box component="span" sx={{ color: tokens.skim }}>+{card.added}</Box> <Box component="span" sx={{ color: tokens.look }}>−{card.removed}</Box> · {card.files} {card.files === 1 ? "file" : "files"}
            {!card.fullyRead && <Box component="span" sx={{ color: tokens["one-text"] }}> · not fully read</Box>}
          </Box>
        </Row>
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: "12px", mt: "auto", pt: "4px" }}>
        {card.previewUrl && (
          <Link href={card.previewUrl} target="_blank" rel="noopener noreferrer nofollow" sx={{ fontSize: 14 }}>
            Preview
          </Link>
        )}
        <Button component={RouterLink} to={href} variant={card.tier && card.tier !== "skim" ? "contained" : "outlined"} sx={{ ml: "auto" }} aria-label={`Review “${card.title || "this run"}”`}>
          Review
        </Button>
      </Box>
    </Box>
  );
}
