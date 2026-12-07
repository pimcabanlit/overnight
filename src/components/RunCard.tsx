import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Cross, linesQuery, srOnly, Tick, TierLabel, Warn } from "./review.tsx";
import { fonts, tierTints, tokens } from "../tokens.ts";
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
export function RunCard({ card, base, scale }: { card: Card; base: string; scale?: number }) {
  const href = `${base}/runs/${card.id}`;
  const cleared = card.status !== "open";
  const openFlags = card.flags.filter((f) => !f.cleared);
  const at = card.doneAt ?? card.createdAt;
  const audit = auditVerdict(card);
  const lines = card.added + card.removed;
  // The bar's length is on the morning's shared scale (square root, so a one-line fix still shows).
  const barWidth = `${Math.max(12, Math.round(Math.sqrt(lines / Math.max(1, scale ?? lines)) * 100))}%`;
  return (
    <Box
      component="article"
      aria-labelledby={`run-${card.id}`}
      sx={{
        display: "flex", flexDirection: "column", gap: "14px", p: "20px", borderRadius: "14px", border: `1px solid ${tokens.line}`, background: tokens.surface, minWidth: 0,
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
        sx={{ fontFamily: fonts.heading, fontWeight: 500, fontSize: 20, lineHeight: 1.25, minHeight: "2.5em", color: tokens.ink, m: 0, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
      >
        {card.title || "Untitled run"}
      </Typography>
      <Box sx={{ display: "flex", flexDirection: "column", gap: "8px", p: "14px", borderRadius: "10px", background: tokens.inset }}>
        <Box sx={{ fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", color: tokens.faint }}>The agent says</Box>
        {card.claim.length > 0 ? (
          <Box component="p" sx={{ m: 0, fontSize: 15, lineHeight: 1.5, color: tokens.body, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
            {card.claim.map((c, i) => (
              <span key={i}>
                {i > 0 && " "}
                {c.verdict === "unsupported" ? (
                  <Box component="s" sx={{ background: tierTints.lookFill, color: tokens["look-text"], px: "4px", borderRadius: "4px", textDecorationThickness: "2px", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>
                    <Box component="span" sx={srOnly}>Not supported: </Box>
                    {c.text}
                  </Box>
                ) : c.text}
              </span>
            ))}
          </Box>
        ) : (
          <Box component="p" sx={{ m: 0, fontSize: 15, color: tokens.muted }}>Nothing: the agent gave no summary.</Box>
        )}
        <Box sx={{ display: "flex", alignItems: "flex-start", gap: "8px", fontSize: 14, lineHeight: 1.4, color: audit.color }}>
          {audit.icon}
          <span><Box component="span" sx={srOnly}>Audit: </Box>{audit.text}</span>
        </Box>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" }} aria-label="Flags" role="group">
        {openFlags.length === 0 ? (
          <Box component="span" sx={{ fontSize: 14, color: tokens.faint }}>No open flags</Box>
        ) : (
          byRule(openFlags).map(({ flag: f, count }) => (
            <Box
              key={f.id}
              component={RouterLink}
              to={`${href}${f.lines ? linesQuery(f.lines, f.id) : `?flag=${f.id}`}`}
              aria-label={`${f.ruleId} flag${count > 1 ? `, ${count} places` : ""}: ${f.reason}. Open the diff at its lines`}
              sx={{
                display: "inline-flex", alignItems: "center", minHeight: 30, px: "9px", borderRadius: "8px", background: tokens.inset, fontFamily: fonts.mono, fontSize: 13, textDecoration: "none",
                border: `1px solid ${f.severity === "person" ? tierTints.lookLine : tierTints.oneLine}`,
                color: f.severity === "person" ? tokens["look-text"] : tokens["one-text"],
                "&:hover": { borderColor: "currentColor" },
              }}
            >
              {f.ruleId}{count > 1 ? ` ×${count}` : ""}
            </Box>
          ))
        )}
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: "12px", mt: "auto", pt: "4px" }}>
        <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "6px" }}>
          <Box aria-hidden="true" sx={{ display: "flex", height: 6, width: barWidth, borderRadius: "999px", overflow: "hidden", background: tokens.raised }}>
            {lines > 0 && <Box component="span" sx={{ width: `${(100 * card.added) / lines}%`, background: tokens.skim }} />}
            {card.removed > 0 && <Box component="span" sx={{ flex: 1, background: tokens.look }} />}
          </Box>
          <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.muted }}>
            <Box component="span" sx={{ color: tokens.skim }}>+{card.added}</Box> <Box component="span" sx={{ color: tokens.look }}>−{card.removed}</Box> · {card.files} {card.files === 1 ? "file" : "files"}
            {!card.fullyRead && <Box component="span" sx={{ color: tokens["one-text"] }}> · not fully read</Box>}
            {card.previewUrl && (
              <>
                {" · "}
                <Link href={card.previewUrl} target="_blank" rel="noopener noreferrer nofollow" sx={{ fontFamily: fonts.body }}>
                  Preview
                </Link>
              </>
            )}
          </Box>
        </Box>
        <Button component={RouterLink} to={href} variant={card.tier === "look_closely" ? "contained" : "outlined"} sx={{ flex: "none" }} aria-label={`Review “${card.title || "this run"}”`}>
          Review
        </Button>
      </Box>
    </Box>
  );
}
