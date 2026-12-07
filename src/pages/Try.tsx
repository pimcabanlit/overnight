import { useState, type ChangeEvent, type ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Panel } from "../components/bits.tsx";
import { DiffView } from "../components/DiffView.tsx";
import { credits, Cross, lineText, Mono, Status, Tick, TierLabel, Warn } from "../components/review.tsx";
import { tryDiff, type LineRef, type TryResult } from "../lib/api.ts";
import { fonts, tierTints, tokens } from "../tokens.ts";

// "Try your own diff" (look-and-feel.md, Try your own diff; build plan, Phase 6, task 2): paste a unified
// diff and get the rules, the summary, the audit and the tier, live, from POST /api/ai/try. Everything the
// result holds is shown as React text; the diff is never markup.

const DIFF_MAX = 16 * 1024;
const FILES_MAX = 20;
// The shipped default of CAP_TRIES_PER_VISITOR_PER_DAY (data-dictionary.md); the answer's triesLeft is the truth once known.
const TRIES_A_DAY = 3;
const field = { width: "100%", boxSizing: "border-box", p: "10px 12px", borderRadius: "8px", border: `1px solid ${tokens.line}`, background: tokens.inset, color: tokens.ink, font: "inherit", fontSize: 14 } as const;
const label = { fontSize: 16, fontWeight: 500, color: tokens.ink } as const;
const aside = { fontWeight: 300, color: tokens.faint } as const;
const panel = { display: "flex", flexDirection: "column", gap: "14px", p: "22px", borderRadius: "20px", border: `1px solid ${tokens.line}`, background: tokens.surface, minWidth: 0 } as const;
const step = { m: 0, fontSize: 13, fontWeight: 400, letterSpacing: "0.14em", textTransform: "uppercase", color: tokens.one, fontFamily: fonts.body } as const;

export function Try() {
  const [diff, setDiff] = useState("");
  const [task, setTask] = useState("");
  const [claim, setClaim] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TryResult | null>(null);
  const bytes = new TextEncoder().encode(diff).length;
  const fileCount = (diff.match(/^diff --git /gm) ?? []).length;
  const [triesLeft, setTriesLeft] = useState<number | null>(null);

  async function review() {
    setBusy(true);
    setError(null);
    const r = await tryDiff({ diff, task, claim });
    setBusy(false);
    if (r.ok) {
      setResult(r.body.result);
      if (r.body.result.triesLeft !== null) setTriesLeft(r.body.result.triesLeft);
    }
    else {
      setResult(null);
      setError(r.message);
    }
  }

  return (
    <>
      <Box component="section" aria-label="Try your own diff" sx={{ display: "flex", flexWrap: "wrap", gap: "28px 40px", alignItems: "flex-end" }}>
        <Box sx={{ flex: "999 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: "14px" }}>
          <Box sx={{ fontSize: 13, letterSpacing: "0.14em", textTransform: "uppercase", color: tokens.faint }}>Try your own diff</Box>
          <Typography variant="h1">Review a diff of your own</Typography>
          <Typography sx={{ fontSize: 18, fontWeight: 300, color: tokens.muted, maxWidth: 640 }}>
            Paste a unified diff (the output of <Mono>git diff</Mono>), and what the agent says it did if you have it. Overnight runs the same rules, summary,
            audit and tier a morning does, live.
          </Typography>
        </Box>
        <Tries left={triesLeft} />
      </Box>

      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "24px", alignItems: "flex-start" }}>
        <Box component="form" aria-label="Your diff" onSubmit={(e) => { e.preventDefault(); void review(); }} sx={{ flex: "999 1 520px", minWidth: 0, display: "flex", flexDirection: "column", gap: "10px" }}>
          <Box component="label" htmlFor="try-diff" sx={label}>The diff <Box component="span" sx={aside}>(the output of git diff)</Box></Box>
          <Box
            component="textarea"
            id="try-diff"
            aria-describedby="try-diff-count"
            value={diff}
            rows={12}
            spellCheck={false}
            placeholder={"diff --git a/src/app.js b/src/app.js\n--- a/src/app.js\n+++ b/src/app.js\n@@ -1,3 +1,3 @@"}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setDiff(e.target.value)}
            sx={{ ...field, borderRadius: "14px", p: "14px", fontFamily: fonts.mono, fontSize: 13, lineHeight: 1.6, resize: "vertical" }}
          />
          <Box sx={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <Box aria-hidden="true" sx={{ flex: "1 1 160px", maxWidth: 320, height: 6, borderRadius: "999px", background: tokens.raised, overflow: "hidden" }}>
              <Box sx={{ height: "100%", width: `${Math.min(100, (100 * bytes) / DIFF_MAX)}%`, borderRadius: "999px", background: bytes > DIFF_MAX ? tokens.look : tokens.skim, transition: "width 200ms ease" }} />
            </Box>
            <Typography id="try-diff-count" variant="body2" sx={{ color: bytes > DIFF_MAX || fileCount > FILES_MAX ? tokens["look-text"] : tokens.muted }}>
              {(bytes / 1024).toFixed(1)} of {DIFF_MAX / 1024} KB · {fileCount} of {FILES_MAX} files{bytes > DIFF_MAX ? ": too large to review" : ""}.
            </Typography>
          </Box>
          <Box component="label" htmlFor="try-task" sx={{ ...label, mt: "8px" }}>The task the agent was given <Box component="span" sx={aside}>(optional)</Box></Box>
          <Box component="input" id="try-task" value={task} maxLength={500} onChange={(e: ChangeEvent<HTMLInputElement>) => setTask(e.target.value)} sx={{ ...field, minHeight: 44 }} />
          <Box component="label" htmlFor="try-claim" sx={{ ...label, mt: "8px" }}>What the agent says it did <Box component="span" sx={aside}>(optional)</Box></Box>
          <Box component="textarea" id="try-claim" value={claim} rows={3} maxLength={1000} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setClaim(e.target.value)} sx={{ ...field, resize: "vertical" }} />
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "14px", mt: "8px" }}>
            <Button type="submit" variant="contained" disabled={busy || !diff.trim() || bytes > DIFF_MAX}>{busy ? "Reviewing…" : "Review this diff"}</Button>
            <Typography variant="body2">Uses one of today's tries with AI; past them, the rules still run.</Typography>
          </Box>
        </Box>
        <Box component="aside" aria-labelledby="try-where" sx={{ ...panel, flex: "1 1 300px" }}>
          <Typography component="h2" id="try-where" sx={{ fontFamily: fonts.heading, fontWeight: 500, fontSize: 20, m: 0 }}>Where your paste goes</Typography>
          <Box component="ol" sx={{ m: 0, pl: "20px", display: "flex", flexDirection: "column", gap: "10px", fontSize: 15, lineHeight: 1.45, color: tokens.muted }}>
            <li>Anything that looks like a secret is redacted, on our side.</li>
            <li>The rules read it. No AI, no credits.</li>
            <li>Two models read it through Netlify's AI Gateway. The text sent is kept with the call on our side.</li>
            <li><Link component={RouterLink} to="/sent">AI Gateway</Link> lists the call and its cost, never your code or its file names.</li>
          </Box>
          <Typography sx={{ fontSize: 14, color: tokens["one-text"] }}>Don't paste code you can't share. At most {DIFF_MAX / 1024} KB and {FILES_MAX} files.</Typography>
        </Box>
      </Box>

      {busy && <Status>Reviewing: the rules first, then the writer and the auditor. This can take up to a minute.</Status>}
      {error && <Box role="alert" sx={{ p: "12px 16px", borderRadius: "14px", border: `1px solid ${tierTints.lookLine}`, background: tierTints.lookFill }}><Typography variant="body2" sx={{ color: tokens["look-text"] }}>{error}</Typography></Box>}
      {result && !busy && <Result r={result} />}
    </>
  );
}

/** Today's tries with AI as dots: filled for each one left (look-and-feel.md, Try your own diff). */
function Tries({ left }: { left: number | null }) {
  const total = Math.max(TRIES_A_DAY, left ?? 0);
  const have = left ?? total;
  return (
    <Box sx={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: "12px" }}>
      <Box aria-hidden="true" sx={{ display: "flex", gap: "10px" }}>
        {Array.from({ length: total }, (_, i) => {
          const used = i < total - have;
          return <Box key={i} component="span" sx={{ width: 40, height: 40, borderRadius: "50%", boxSizing: "border-box", background: used ? tokens.raised : tokens.primary, border: used ? `1.5px dashed ${tokens.line}` : "none", boxShadow: used ? "none" : "0 0 18px rgba(156, 152, 255, 0.45)" }} />;
        })}
      </Box>
      <Typography sx={{ fontSize: 16, lineHeight: 1.4, color: tokens.muted }}>
        {left === null
          ? <>Up to <Box component="b" sx={{ fontWeight: 500, color: tokens.body }}>{TRIES_A_DAY} tries</Box> with AI a day. Past them, the rules still run, for free.</>
          : <><Box component="b" sx={{ fontWeight: 500, color: tokens.body }}>{left} of {total}</Box> tries with AI left today. Past them, the rules still run, for free.</>}
      </Typography>
    </Box>
  );
}

function Result({ r }: { r: TryResult }) {
  const [selected, setSelected] = useState<LineRef | null>(null);
  const claimMarks = (r.audit?.marks ?? []).filter((m) => m.source === "claim");
  const go = (l: LineRef) => setSelected(l);
  return (
    <Box component="section" aria-labelledby="try-result" sx={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 16px", pb: "14px", borderBottom: `1px solid ${tokens.raised}` }}>
        <Typography variant="h2" component="h2" id="try-result" sx={{ fontSize: { xs: 26, sm: 32 } }}>The review</Typography>
        {r.tier && <TierLabel tier={r.tier} />}
        <Typography variant="body2">{r.models ? <>Writer <Mono>{r.models.writer}</Mono>, auditor <Mono>{r.models.auditor}</Mono>, {credits(r.credits)}.</> : "No model was asked."}{r.triesLeft !== null ? ` ${r.triesLeft} tries with AI left today.` : ""}</Typography>
      </Box>
      {r.aiMessage && (
        <Box role="note" sx={{ p: "12px 16px", borderRadius: "14px", border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill }}>
          <Typography variant="body2" sx={{ color: tokens["one-text"] }}>{r.aiMessage}</Typography>
        </Box>
      )}

      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: "20px", alignItems: "stretch" }}>
        <Box component="section" aria-label="Flags" sx={panel}>
          <Typography component="h3" sx={step}>Flags, from the rules</Typography>
          {r.flags.length === 0 ? <Typography variant="body2">No flags.</Typography> : (
            <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "8px" }}>
              {r.flags.map((f, i) => (
                <Box component="li" key={i} sx={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                  <Box sx={{ display: "flex", gap: "8px", alignItems: "baseline", flexWrap: "wrap" }}>
                    <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 13, px: "9px", py: "3px", borderRadius: "8px", background: tokens.inset, border: `1px solid ${tokens.line}`, color: tokens.body }}>{f.ruleId}</Box>
                    <Box component="span" sx={{ fontSize: 13, color: f.severity === "person" ? tokens["look-text"] : tokens["one-text"] }}>{f.severity === "person" ? "always a person" : "a look"}</Box>
                  </Box>
                  <Typography variant="body2">{f.reason}</Typography>
                  {f.lines ? <LineLink l={f.lines} onGo={go} /> : <Typography variant="body2"><Mono>{f.file}</Mono></Typography>}
                </Box>
              ))}
            </Box>
          )}
        </Box>

        <Box component="section" aria-label="The claim, audited" sx={panel}>
          <Typography component="h3" sx={step}>The claim, audited</Typography>
          {claimMarks.length === 0 ? (
            <Typography variant="body2">{r.audit?.status === "unavailable" ? "Audit unavailable: the second model's answer didn't check out. Nothing here is shown as clean." : r.audit ? "No claim was given; the audit checked the summary only." : "Not audited."}</Typography>
          ) : (
            claimMarks.map((m, i) => (
              <Box key={i} sx={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                <Box component="p" sx={{ m: 0, fontSize: 18, lineHeight: 1.4, overflowWrap: "anywhere" }}>
                  {m.verdict === "unsupported" ? (
                    <Box component="s" sx={{ background: tierTints.lookFill, color: tokens["look-text"], px: "4px", borderRadius: "4px", textDecorationThickness: "2px", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>{m.sentence}</Box>
                  ) : m.sentence}
                </Box>
                <Typography variant="body2" sx={{ display: "flex", gap: "8px", alignItems: "flex-start", color: m.verdict === "unsupported" ? tokens["look-text"] : m.verdict === "supported" ? tokens.skim : tokens.muted }}>
                  {m.verdict === "supported" ? <Tick color={tokens.skim} /> : m.verdict === "unchecked" ? <Warn color={tokens.muted} /> : <Cross color={tokens.look} />}
                  <span>
                  {m.verdict === "unchecked" ? "Can't be checked from the diff" : m.verdict === "supported" ? "Supported" : "Not supported"}
                  {m.lines.length > 0 && <> by {m.lines.map((l, j) => <LineLink key={j} l={l} onGo={go} inline />)}</>}
                  </span>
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
        </Box>

        <Box component="section" aria-label="The summary" sx={panel}>
          <Typography component="h3" sx={step}>In plain words</Typography>
          {r.summary?.status === "ok" ? (
            <>
              {r.summary.sentences.map((s, i) => {
                const mark = r.audit?.marks?.find((m) => m.source === "summary" && m.sentence === s.text);
                return (
                  <Box key={i} sx={{ display: "flex", gap: "8px", alignItems: "flex-start", fontSize: 16, lineHeight: 1.45, color: mark?.verdict === "unsupported" ? tokens["look-text"] : tokens.body }}>
                    <Box component="span" sx={{ flex: "none", mt: "3px", display: "inline-flex" }}>{mark?.verdict === "supported" ? <Tick color={tokens.skim} /> : mark?.verdict === "unsupported" ? <Cross color={tokens.look} /> : <Warn color={tokens.muted} />}</Box>
                    <span>{s.text} {mark && <Box component="span" sx={{ fontSize: 14, color: tokens.muted }}>({mark.verdict === "unchecked" ? "can't be checked from the diff" : mark.verdict === "supported" ? "supported" : "not supported"})</Box>}</span>
                  </Box>
                );
              })}
              {r.summary.untouched && <Typography variant="body2">Not touched: {r.summary.untouched}</Typography>}
              <Typography variant="body2" sx={{ mt: "auto", color: tokens.faint }}>Each sentence checked against the diff by the auditor.</Typography>
            </>
          ) : (
            <Typography variant="body2">{r.summary ? "The summary's answer didn't check out." : "No summary: no model was asked."}</Typography>
          )}
        </Box>
      </Box>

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
