import { useState, type ChangeEvent, type ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Kicker, Panel } from "../components/bits.tsx";
import { DiffView } from "../components/DiffView.tsx";
import { credits, Cross, lineText, Mono, Status, Tick, TierChip, Warn } from "../components/review.tsx";
import { tryDiff, type LineRef, type TryResult } from "../lib/api.ts";
import { fonts, tierTints, tokens } from "../tokens.ts";

// "Try your own diff" (look-and-feel.md, Try your own diff; build plan, Phase 6, task 2): paste a unified
// diff and get the rules, the summary, the audit and the tier, live, from POST /api/ai/try. Everything the
// result holds is shown as React text; the diff is never markup.

const DIFF_MAX = 16 * 1024;
const field = { width: "100%", boxSizing: "border-box", p: "10px 12px", borderRadius: "8px", border: `1px solid ${tokens.line}`, background: tokens.inset, color: tokens.ink, font: "inherit", fontSize: 14 } as const;
const label = { fontSize: 14, fontWeight: 600, color: tokens.ink } as const;

export function Try() {
  const [diff, setDiff] = useState("");
  const [task, setTask] = useState("");
  const [claim, setClaim] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TryResult | null>(null);
  const bytes = new TextEncoder().encode(diff).length;

  async function review() {
    setBusy(true);
    setError(null);
    const r = await tryDiff({ diff, task, claim });
    setBusy(false);
    if (r.ok) setResult(r.body.result);
    else {
      setResult(null);
      setError(r.message);
    }
  }

  return (
    <>
      <Box sx={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: 760 }}>
        <Kicker>Try your own diff</Kicker>
        <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>Review a diff of your own</Typography>
        <Typography>
          Paste a unified diff (the output of <Mono>git diff</Mono>), and what the agent says it did if you have it. Overnight runs the same rules, summary,
          audit and tier a morning does, live.
        </Typography>
        <Typography variant="body2">
          What you paste is sent through Netlify's AI Gateway to the two models named below, with anything that looks like a secret redacted first. The text sent is kept
          with the call on our side; <Link component={RouterLink} to="/sent">What we sent</Link> lists the call and its cost, never your code or its file names. Don't paste code you can't share. At most {DIFF_MAX / 1024} KB and 20 files.
        </Typography>
      </Box>

      <Box component="form" aria-label="Your diff" onSubmit={(e) => { e.preventDefault(); void review(); }} sx={{ display: "flex", flexDirection: "column", gap: "10px", maxWidth: 900 }}>
        <Box component="label" htmlFor="try-diff" sx={label}>The diff</Box>
        <Box
          component="textarea"
          id="try-diff"
          aria-describedby="try-diff-count"
          value={diff}
          rows={12}
          spellCheck={false}
          placeholder={"diff --git a/src/app.js b/src/app.js\n--- a/src/app.js\n+++ b/src/app.js\n@@ -1,3 +1,3 @@"}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setDiff(e.target.value)}
          sx={{ ...field, fontFamily: fonts.mono, fontSize: 13, lineHeight: 1.5, resize: "vertical" }}
        />
        <Typography id="try-diff-count" variant="body2" sx={{ color: bytes > DIFF_MAX ? tokens["look-text"] : tokens.muted }}>
          {(bytes / 1024).toFixed(1)} of {DIFF_MAX / 1024} KB{bytes > DIFF_MAX ? ": too large to review" : ""}.
        </Typography>
        <Box component="label" htmlFor="try-task" sx={label}>The task the agent was given (optional)</Box>
        <Box component="input" id="try-task" value={task} maxLength={500} onChange={(e: ChangeEvent<HTMLInputElement>) => setTask(e.target.value)} sx={{ ...field, minHeight: 44 }} />
        <Box component="label" htmlFor="try-claim" sx={label}>What the agent says it did (optional)</Box>
        <Box component="textarea" id="try-claim" value={claim} rows={3} maxLength={1000} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setClaim(e.target.value)} sx={{ ...field, resize: "vertical" }} />
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
          <Button type="submit" variant="contained" disabled={busy || !diff.trim() || bytes > DIFF_MAX}>{busy ? "Reviewing…" : "Review this diff"}</Button>
          <Typography variant="body2">A few tries with AI a day each; past them, the rules still run.</Typography>
        </Box>
      </Box>

      {busy && <Status>Reviewing: the rules first, then the writer and the auditor. This can take up to a minute.</Status>}
      {error && <Box role="alert" sx={{ p: "12px 16px", borderRadius: "10px", border: `1px solid ${tierTints.lookLine}`, background: tierTints.lookFill }}><Typography variant="body2" sx={{ color: tokens["look-text"] }}>{error}</Typography></Box>}
      {result && !busy && <Result r={result} />}
    </>
  );
}

function Result({ r }: { r: TryResult }) {
  const [selected, setSelected] = useState<LineRef | null>(null);
  const claimMarks = (r.audit?.marks ?? []).filter((m) => m.source === "claim");
  const go = (l: LineRef) => setSelected(l);
  return (
    <Box component="section" aria-labelledby="try-result" sx={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px" }}>
        <Typography variant="h2" component="h2" id="try-result">The review</Typography>
        {r.tier && <TierChip tier={r.tier} />}
        <Typography variant="body2">{r.models ? <>Writer <Mono>{r.models.writer}</Mono>, auditor <Mono>{r.models.auditor}</Mono>, {credits(r.credits)}.</> : "No model was asked."}{r.triesLeft !== null ? ` ${r.triesLeft} tries with AI left today.` : ""}</Typography>
      </Box>
      {r.aiMessage && (
        <Box role="note" sx={{ p: "12px 16px", borderRadius: "10px", border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill }}>
          <Typography variant="body2" sx={{ color: tokens["one-text"] }}>{r.aiMessage}</Typography>
        </Box>
      )}

      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: "16px", alignItems: "start" }}>
        <Panel label="Flags">
          <Typography variant="h3" component="h3" sx={{ fontFamily: fonts.heading, fontSize: 18, m: 0 }}>Flags, from the rules</Typography>
          {r.flags.length === 0 ? <Typography variant="body2">No flags.</Typography> : (
            <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "8px" }}>
              {r.flags.map((f, i) => (
                <Box component="li" key={i} sx={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                  <Box sx={{ display: "flex", gap: "8px", alignItems: "baseline", flexWrap: "wrap" }}>
                    <Mono>{f.ruleId}</Mono>
                    <Box component="span" sx={{ fontSize: 13, color: f.severity === "person" ? tokens["look-text"] : tokens["one-text"] }}>{f.severity === "person" ? "always a person" : "a look"}</Box>
                  </Box>
                  <Typography variant="body2">{f.reason}</Typography>
                  {f.lines ? <LineLink l={f.lines} onGo={go} /> : <Typography variant="body2"><Mono>{f.file}</Mono></Typography>}
                </Box>
              ))}
            </Box>
          )}
        </Panel>

        <Panel label="The claim, audited">
          <Typography variant="h3" component="h3" sx={{ fontFamily: fonts.heading, fontSize: 18, m: 0 }}>The claim, audited</Typography>
          {claimMarks.length === 0 ? (
            <Typography variant="body2">{r.audit?.status === "unavailable" ? "Audit unavailable: the second model's answer didn't check out. Nothing here is shown as clean." : r.audit ? "No claim was given; the audit checked the summary only." : "Not audited."}</Typography>
          ) : (
            claimMarks.map((m, i) => (
              <Box key={i} sx={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <Box sx={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
                  {m.verdict === "supported" ? <Tick color={tokens.skim} /> : m.verdict === "unchecked" ? <Warn color={tokens.muted} /> : <Cross color={tokens.look} />}
                  <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 13, color: m.verdict === "unsupported" ? tokens["look-text"] : tokens.body, textDecoration: m.verdict === "unsupported" ? "line-through" : "none", overflowWrap: "anywhere" }}>{m.sentence}</Box>
                </Box>
                <Typography variant="body2">
                  {m.verdict === "unchecked" ? "Can't be checked from the diff" : m.verdict === "supported" ? "Supported" : "Not supported"}
                  {m.lines.length > 0 && <> by {m.lines.map((l, j) => <LineLink key={j} l={l} onGo={go} inline />)}</>}
                </Typography>
              </Box>
            ))
          )}
          {r.audit?.mismatch && (
            <Box sx={{ display: "flex", gap: "8px", alignItems: "flex-start" }}>
              <Warn color={tokens.one} />
              <Typography variant="body2" sx={{ color: tokens["one-text"] }}>What the claim leaves out: {r.audit.mismatch.text} {r.audit.mismatch.lines.map((l, j) => <LineLink key={j} l={l} onGo={go} inline />)}</Typography>
            </Box>
          )}
        </Panel>
      </Box>

      {r.summary?.status === "ok" && (
        <Panel label="The summary">
          <Typography variant="h3" component="h3" sx={{ fontFamily: fonts.heading, fontSize: 18, m: 0 }}>In plain words</Typography>
          {r.summary.sentences.map((s, i) => {
            const mark = r.audit?.marks?.find((m) => m.source === "summary" && m.sentence === s.text);
            return <Typography key={i} variant="body2" sx={{ color: mark?.verdict === "unsupported" ? tokens["look-text"] : tokens.body }}>{s.text} {mark && <>({mark.verdict === "unchecked" ? "can't be checked from the diff" : mark.verdict === "supported" ? "supported" : "not supported"})</>}</Typography>;
          })}
          {r.summary.untouched && <Typography variant="body2">Not touched: {r.summary.untouched}</Typography>}
        </Panel>
      )}

      <Box component="section" aria-labelledby="try-diff-heading" sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <Typography variant="h3" component="h3" id="try-diff-heading" sx={{ fontFamily: fonts.heading, fontSize: 18, m: 0 }}>The diff, as it was read (secrets redacted)</Typography>
        {r.diff.filesNotSent.length > 0 && <Typography variant="body2">Read by the rules only, never sent to a model: {r.diff.filesNotSent.map((f) => <Mono key={f}>{f} </Mono>)}</Typography>}
        {r.diff.files.map((f) => <DiffView key={f.path} file={f} selected={selected} />)}
      </Box>
    </Box>
  );
}

function LineLink({ l, onGo, inline }: { l: LineRef; onGo: (l: LineRef) => void; inline?: boolean }): ReactNode {
  return (
    <Link component="button" type="button" onClick={() => onGo(l)} sx={{ fontFamily: fonts.mono, fontSize: 13, textAlign: "left", mr: inline ? "8px" : 0, verticalAlign: "baseline" }}>
      {lineText(l)}
    </Link>
  );
}
