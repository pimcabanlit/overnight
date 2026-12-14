import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { fonts, lightWeight, tokens } from "../tokens.ts";

/** The line under every page's h1 (look-and-feel.md, Type): one size, weight and colour on every tab. */
export const lead = { fontSize: 18, fontWeight: lightWeight, lineHeight: 1.5, color: tokens.muted, maxWidth: 680 } as const;

/**
 * A "next" hint after a key step of the demo (look-and-feel.md, The judge's path; Pim, Dec 8): one quiet panel
 * with a label, a line and where to go next, so a visitor never has to guess the story's next screen.
 */
export function NextStep({ label = "Next", children, action }: { label?: string; children: ReactNode; action: ReactNode }) {
  return (
    <Box role="note" aria-label={label === "Next" ? "Next step" : label} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 16px", p: "12px 16px", borderRadius: "14px", border: `1px solid ${tokens.line}`, background: tokens.surface }}>
      <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 12, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: tokens["first-light"] }}>{label}</Box>
      <Typography component="span" sx={{ flex: "1 1 220px", minWidth: 0, color: tokens.body, fontSize: 15, lineHeight: 1.5 }}>{children}</Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>{action}</Box>
    </Box>
  );
}

export function Kicker({ children }: { children: ReactNode }) {
  return (
    <Box component="p" sx={{ m: 0, fontFamily: fonts.mono, fontSize: 13, color: tokens.muted, letterSpacing: "0.04em", textTransform: "uppercase" }}>
      {children}
    </Box>
  );
}

export function Panel({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <Box component="section" aria-label={label} sx={{ border: `1px solid ${tokens.line}`, borderRadius: "14px", background: tokens.surface, p: "16px 18px", display: "flex", flexDirection: "column", gap: "8px" }}>
      {children}
    </Box>
  );
}

/** Says plainly that a screen is a placeholder until its phase builds it, so nothing looks real that isn't (REVIEW.md rule 10). */
export function Placeholder({ phase, children }: { phase: string; children: ReactNode }) {
  return (
    <Box role="note" sx={{ border: `1px dashed ${tokens.line}`, borderRadius: "14px", p: "14px 16px", background: tokens.inset }}>
      <Typography variant="body2">
        <Box component="strong" sx={{ color: tokens.body }}>Placeholder ({phase}).</Box> {children}
      </Typography>
    </Box>
  );
}

export const tiers = [
  { id: "look_closely", name: "Look closely", hint: "a person reads every flag", color: tokens.look },
  { id: "one_look", name: "One look", hint: "a glance at each flag", color: tokens.one },
  { id: "skim", name: "Skim", hint: "approve in a few seconds", color: tokens.skim },
] as const;
