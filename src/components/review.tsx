import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Panel } from "./bits.tsx";
import { fonts, tierTints, tokens } from "../tokens.ts";
import type { LineRef, ReviewStamp, Tier } from "../lib/api.ts";

// The pieces the morning, a run and "what we sent" share (look-and-feel.md). Untrusted text (file
// names, the claim, the diff) is always set as React text in the mono font, never as markup.

/** Read by screen readers, not shown. */
export const srOnly = { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" } as const;

export const Mono = ({ children }: { children: ReactNode }) => (
  <Box component="code" sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.body, overflowWrap: "anywhere" }}>
    {children}
  </Box>
);

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
      <Box component="dt" sx={{ fontSize: 12, color: tokens.muted, textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</Box>
      <Box component="dd" sx={{ m: 0, fontSize: 14, color: tokens.body, overflowWrap: "anywhere" }}>{children}</Box>
    </Box>
  );
}

export function FileList({ title, files, tone }: { title: string; files: string[]; tone?: string }) {
  if (!files.length) return null;
  return (
    <Box>
      <Typography variant="body2" sx={{ color: tone ?? tokens.muted, fontWeight: 600 }}>{title}</Typography>
      <Box component="ul" sx={{ m: "4px 0 0", pl: "18px" }}>
        {[...new Set(files)].map((f) => (
          <li key={f}><Mono>{f}</Mono></li>
        ))}
      </Box>
    </Box>
  );
}

export function Status({ children }: { children: ReactNode }) {
  return (
    <Box role="status" sx={{ border: `1px dashed ${tokens.line}`, borderRadius: "14px", p: "14px 16px", background: tokens.inset }}>
      <Typography variant="body2">{children}</Typography>
    </Box>
  );
}

export const credits = (n: number | null) => (n === null ? "–" : `${n.toFixed(4)} credits`);

/** "What this review read" (look-and-feel.md, Rule 5): beside every decision, and on "what we sent". */
export function StampPanel({ stamp, sentHref }: { stamp: ReviewStamp; sentHref?: string }) {
  return (
    <Panel label="What this review read">
      <Typography component="h2" sx={{ fontFamily: fonts.heading, fontWeight: 500, fontSize: 20, m: 0 }}>What this review read</Typography>
      <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "10px 18px" }}>
        <Fact label="Session">{stamp.session ? <Mono>#{stamp.session.n} · {stamp.session.netlifySessionId}</Mono> : "–"}</Fact>
        <Fact label="Diff">{stamp.diffHash ? <Mono>{stamp.diffHash.slice(0, 12)}</Mono> : stamp.session ? "No changes" : "None stored"}</Fact>
        <Fact label="Rules">{stamp.rulesVersion ? <Mono>version {stamp.rulesVersion}</Mono> : "–"}</Fact>
        <Fact label="Writer">{stamp.writer ? <Mono>{stamp.writer.provider} · {stamp.writer.model}</Mono> : "Not yet"}</Fact>
        <Fact label="Auditor">{stamp.auditor ? <Mono>{stamp.auditor.provider} · {stamp.auditor.model}</Mono> : "Not yet"}</Fact>
        <Fact label="Cost">{credits(stamp.credits)}</Fact>
      </Box>
      {/* A run with no diff stored (a failed run) has nothing over the size cap. */}
      {!stamp.fullyRead && stamp.diffHash && (
        <Box role="note" sx={{ border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, borderRadius: "8px", p: "8px 12px" }}>
          <Typography variant="body2" sx={{ color: tokens["one-text"] }}>Not fully read: some of this diff was over the size cap.</Typography>
        </Box>
      )}
      <FileList title="Read by the rules and the models" files={stamp.filesRead} />
      <FileList title="Read by the rules only (excluded paths and lock files)" files={stamp.filesNotSent} />
      <FileList title="Left out (over the size cap)" files={stamp.filesLeftOut} tone={tokens["one-text"]} />
      <Typography variant="body2" sx={{ color: tokens.muted, fontWeight: 600 }}>Not checked</Typography>
      <Box component="ul" sx={{ m: 0, pl: "18px", color: tokens.body, fontSize: 14 }}>
        {stamp.notChecked.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </Box>
      {sentHref && (
        <Typography variant="body2">
          <Link component={RouterLink} to={sentHref}>What was sent to each model, and what it cost</Link>
        </Typography>
      )}
    </Panel>
  );
}

export const TIER_INFO: Record<Tier, { name: string; hint: string; why: string; color: string; text: string; fill: string; line: string }> = {
  look_closely: { name: "Look closely", hint: "Read every flag", why: "A sign-in, payments, migration, CI, dependency or secret path; a claim the diff doesn't support; or something not fully read.", color: tokens.look, text: tokens["look-text"], fill: tierTints.lookFill, line: tierTints.lookLine },
  one_look: { name: "One look", hint: "A glance at each flag", why: "Flags on ordinary paths only, or the summary and audit not made yet.", color: tokens.one, text: tokens["one-text"], fill: tierTints.oneFill, line: tierTints.oneLine },
  skim: { name: "Skim", hint: "Approve in seconds", why: "No flag, the whole diff read, and nothing in the claim the diff contradicts.", color: tokens.skim, text: tokens.skim, fill: tierTints.skimFill, line: "rgba(97, 254, 195, 0.4)" },
};
export const TIER_ORDER: Tier[] = ["look_closely", "one_look", "skim"];

/** The tier as a word in its colour (look-and-feel.md, Rule 2: never colour alone). */
export function TierLabel({ tier }: { tier: Tier }) {
  const t = TIER_INFO[tier];
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", px: "10px", py: "2px", borderRadius: "999px", border: `1.5px solid ${t.color}`, fontWeight: 500, fontSize: 13, color: t.text, whiteSpace: "nowrap" }}>
      {t.name}
    </Box>
  );
}

const icon = (path: string) =>
  function Icon({ color }: { color: string }) {
    return (
      <Box component="svg" viewBox="0 0 24 24" aria-hidden="true" sx={{ width: 16, height: 16, flex: "none", fill: "none", stroke: color, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }}>
        <path d={path} />
      </Box>
    );
  };
export const Tick = icon("M5 12.5l4.5 4.5L19 7.5");
export const Cross = icon("M6 6l12 12M18 6L6 18");
export const Warn = icon("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5v6M12 16.5v.01");

/** A file and its lines in plain words: "tests/login.test.js, removed lines 1–40". */
export function lineText(l: LineRef): string {
  const span = l.start === l.end ? `line ${l.start}` : `lines ${l.start}–${l.end}`;
  return `${l.file}, ${l.side === "old" ? "removed " : ""}${span}`;
}

/** The query string that opens a run's diff at some lines. */
export const linesQuery = (l: LineRef, flagId?: string) =>
  `?${new URLSearchParams({ ...(flagId ? { flag: flagId } : {}), file: l.file, side: l.side, start: String(l.start), end: String(l.end) })}`;
