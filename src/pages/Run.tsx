import { useMemo, useState, type ReactNode } from "react";
import Button from "@mui/material/Button";
import { Link as RouterLink, useParams, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Kicker, Panel } from "../components/bits.tsx";
import { FlagBox, type PersonAnswer } from "../components/FlagBox.tsx";
import { DiffView } from "../components/DiffView.tsx";
import { Cross, lineText, Mono, StampPanel, Status, Tick, TIER_INFO, TierChip, Warn } from "../components/review.tsx";
import { act, useJson, useMine, type MyAnswer, type LineRef, type RunDetail } from "../lib/api.ts";
import { fonts, tierTints, tokens } from "../tokens.ts";

const h2 = { fontFamily: fonts.heading, fontWeight: 600, fontSize: 20, m: 0, color: tokens.ink } as const;

/** The selection from the address: ?flag=…&file=…&side=…&start=…&end=… (a flag or an audit mark's lines). */
function useSelection(): [LineRef | null, string | null, (l: LineRef, flagId?: string) => void] {
  const [params, setParams] = useSearchParams();
  const file = params.get("file");
  const side = params.get("side") === "old" ? "old" : "new";
  const start = Number(params.get("start"));
  const end = Number(params.get("end"));
  const sel = file && Number.isInteger(start) && Number.isInteger(end) && start > 0 ? { file, side, start, end: Math.max(start, end) } as LineRef : null;
  const select = (l: LineRef, flagId?: string) =>
    setParams(new URLSearchParams({ ...(flagId ? { flag: flagId } : {}), file: l.file, side: l.side, start: String(l.start), end: String(l.end) }), { replace: true });
  return [sel, params.get("flag"), select];
}

/** A button that opens the diff at some lines. */
function LinesButton({ l, onSelect, current }: { l: LineRef; onSelect: (l: LineRef) => void; current: boolean }) {
  return (
    <Box
      component="button"
      type="button"
      onClick={() => onSelect(l)}
      aria-pressed={current}
      sx={{ font: "inherit", fontFamily: fonts.mono, fontSize: 12, color: current ? tokens.ink : tokens.skim, background: current ? tokens.raised : "none", border: 0, borderRadius: "6px", p: "4px 6px", minHeight: 32, cursor: "pointer", textAlign: "left", overflowWrap: "anywhere", "&:hover": { textDecoration: "underline" } }}
    >
      {lineText(l)}
    </Box>
  );
}

const same = (a: LineRef | null, b: LineRef) => !!a && a.file === b.file && a.side === b.side && a.start === b.start && a.end === b.end;

/** One run (look-and-feel.md, A run): the story checked line by line, the lines, the flags, what this review read. */
export function Run({ workspace }: { workspace: "demo" | "live" }) {
  const { id = "" } = useParams();
  const loaded = useJson<RunDetail>(`/api/runs/${encodeURIComponent(id)}?workspace=${workspace}`);
  const [sel, flagId, select] = useSelection();
  const run = loaded.state === "ok" ? loaded.body : null;
  const card = run?.card ?? null;

  // With nothing chosen, the first flag's lines, else the first unsupported sentence's, else the first file.
  const firstRef = useMemo(() => {
    if (!card) return null;
    return card.flags.find((f) => f.lines)?.lines ?? card.claim.find((s) => s.verdict === "unsupported")?.lines[0] ?? null;
  }, [card]);
  const shown = sel ?? firstRef;
  const file = run?.diff?.files.find((f) => f.path === shown?.file) ?? run?.diff?.files.find((f) => card?.flags.some((x) => x.file === f.path)) ?? run?.diff?.files[0] ?? null;
  const openFlags = card?.flags.filter((f) => !f.cleared) ?? [];

  // The person's own answers (never cached), merged with what they answer here.
  const [refresh, setRefresh] = useState(0);
  const mine = useMine(`/api/mine?workspace=${workspace}&run=${encodeURIComponent(id)}`, refresh);
  const [local, setLocal] = useState<Record<string, MyAnswer>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const canAct = mine.state === "ok" && mine.body.canAct;
  const answered: Record<string, MyAnswer> = { ...Object.fromEntries((mine.state === "ok" ? mine.body.answers : []).map((a) => [a.flagId, a])), ...local };
  const unanswered = openFlags.filter((f) => !answered[f.id]);
  const answer = async (flagId: string, value: PersonAnswer, word: string) => {
    setBusy(true);
    setNotice(null);
    const res = await act<{ answer: MyAnswer; open: string[] }>({ workspace, action: "answer", flagId, answer: value, word: word.trim() || null });
    setBusy(false);
    if (res.ok) setLocal((l) => ({ ...l, [flagId]: res.body.answer }));
    else {
      setNotice(res.message);
      setRefresh((n) => n + 1);
    }
  };

  return (
    <>
      <Box>
        <Link component={RouterLink} to={`/${workspace}`} sx={{ fontSize: 14 }}>← This morning</Link>
      </Box>
      {loaded.state === "loading" && (
        <>
          <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>A run</Typography>
          <Status>Loading the run…</Status>
        </>
      )}
      {loaded.state === "failed" && (
        <>
          <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>A run</Typography>
          <Status>{loaded.notFound ? "There's no such run in this workspace." : "Couldn't load the run. Try again in a moment."}</Status>
        </>
      )}
      {run && card && (
        <>
          <Box sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", fontSize: 13, color: tokens.muted }}>
              {card.tier && <TierChip tier={card.tier} />}
              <Kicker>{[card.agent, card.site, `${card.files} ${card.files === 1 ? "file" : "files"}`].filter(Boolean).join(" · ")}</Kicker>
              <Box component="span" sx={{ fontFamily: fonts.mono }}>
                <Box component="span" sx={{ color: tokens.skim }}>+{card.added}</Box> <Box component="span" sx={{ color: tokens.look }}>−{card.removed}</Box>
              </Box>
              {card.previewUrl && <Link href={card.previewUrl} target="_blank" rel="noopener noreferrer nofollow">Open the preview</Link>}
            </Box>
            <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)", overflowWrap: "anywhere" }}>{card.title || "Untitled run"}</Typography>
            {card.tier && <Typography variant="body2">{TIER_INFO[card.tier].why}</Typography>}
          </Box>

          {!card.fullyRead && (
            <Box role="note" sx={{ border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, borderRadius: "10px", p: "10px 14px" }}>
              <Typography sx={{ color: tokens["one-text"] }}>Not fully read: part of this diff was over the size cap{run.diff?.filesLeftOut.length ? `: ${run.diff.filesLeftOut.join(", ")}` : ""}.</Typography>
            </Box>
          )}
          {card.reasons?.raisedByAudit && (
            <Box role="note" sx={{ border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, borderRadius: "10px", p: "10px 14px", display: "flex", flexDirection: "column", gap: "4px" }}>
              <Typography sx={{ color: tokens["one-text"] }}>Raised a tier by the audit: {card.reasons.raisedByAudit.reason}</Typography>
              <Box>{card.reasons.raisedByAudit.lines.map((l, i) => <LinesButton key={i} l={l} onSelect={select} current={same(sel, l)} />)}</Box>
            </Box>
          )}

          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1.6fr) minmax(300px, 1fr)" }, gap: "24px", alignItems: "start" }}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: "24px", minWidth: 0 }}>
              <Box component="section" aria-labelledby="story" sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <Typography id="story" component="h2" sx={h2}>The agent's story, checked line by line</Typography>
                {card.audit.status === "unavailable" && <Typography sx={{ color: tokens["look-text"] }}>Audit unavailable: the second model's answer didn't check out, so this run is look closely.</Typography>}
                {card.audit.status === "none" && !card.noChanges && <Typography variant="body2">Not audited yet: today's AI budget, or the gateway is off. The sentences below aren't checked.</Typography>}
                {card.claim.length === 0 ? (
                  <Typography variant="body2">The agent left no summary of its own.</Typography>
                ) : (
                  <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0, display: "flex", flexDirection: "column", gap: "12px" }}>
                    {card.claim.map((s, i) => (
                      <Box component="li" key={i} sx={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                        <Box sx={{ flex: "none", display: "inline-flex", width: 26, height: 26, borderRadius: "50%", alignItems: "center", justifyContent: "center", background: s.verdict === "unsupported" ? tierTints.lookFill : s.verdict ? tierTints.skimFill : tokens.raised }}>
                          {s.verdict === "unsupported" ? <Cross color={tokens.look} /> : s.verdict ? <Tick color={tokens.skim} /> : <Warn color={tokens.muted} />}
                        </Box>
                        <Box sx={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
                          <Box component="span" sx={{ fontSize: 13, fontWeight: 600, color: s.verdict === "unsupported" ? tokens["look-text"] : s.verdict ? tokens.skim : tokens.muted }}>
                            {s.verdict === "unsupported" ? "Not supported" : s.verdict ? "Supported" : "Not checked"}
                          </Box>
                          <Box component={s.verdict === "unsupported" ? "del" : "span"} sx={{ fontFamily: fonts.mono, fontSize: 14, overflowWrap: "anywhere", color: s.verdict === "unsupported" ? tokens["look-text"] : tokens.body, textDecorationColor: tokens.look, textDecorationThickness: "2px" }}>
                            {s.text}
                          </Box>
                          <Box>{s.lines.map((l, j) => <LinesButton key={j} l={l} onSelect={select} current={same(sel, l)} />)}</Box>
                        </Box>
                      </Box>
                    ))}
                  </Box>
                )}
                {card.audit.mismatch && (
                  <Box sx={{ display: "flex", gap: "10px", alignItems: "flex-start", p: "12px 14px", borderRadius: "10px", border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, color: tokens["one-text"] }}>
                    <Warn color={tokens.one} />
                    <Box sx={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                      <Box component="b" sx={{ fontSize: 14 }}>What the claim leaves out</Box>
                      <Typography sx={{ color: tokens["one-text"], fontSize: 15 }}>{card.audit.mismatch.text}</Typography>
                      <Box>{card.audit.mismatch.lines.map((l, j) => <LinesButton key={j} l={l} onSelect={select} current={same(sel, l)} />)}</Box>
                    </Box>
                  </Box>
                )}
              </Box>

              <Box component="section" aria-labelledby="plain" sx={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <Typography id="plain" component="h2" sx={h2}>In plain words</Typography>
                {card.summary?.status === "ok" ? (
                  <>
                    <Box component="ul" sx={{ m: 0, pl: "18px", display: "flex", flexDirection: "column", gap: "6px" }}>
                      {card.summary.sentences.map((s, i) => (
                        <li key={i}>
                          <Typography component="span">{s.text}</Typography>{" "}
                          <Typography component="span" variant="body2">({s.files.map((f, j) => <Mono key={j}>{j ? `, ${f}` : f}</Mono>)})</Typography>
                        </li>
                      ))}
                    </Box>
                    {card.summary.untouched && <Typography variant="body2">What it didn't touch: {card.summary.untouched}</Typography>}
                  </>
                ) : (
                  <Typography variant="body2">{card.summary ? "The summary's answer didn't check out." : card.noChanges ? "The agent made no changes." : "No summary yet."}</Typography>
                )}
              </Box>

              <Box component="section" aria-labelledby="lines" sx={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: 0 }}>
                <Typography id="lines" component="h2" sx={h2}>Lines</Typography>
                {file ? <DiffView file={file} selected={shown} /> : <Typography variant="body2">{card.noChanges ? "The agent made no changes." : "No diff stored for this run."}</Typography>}
                {run.diff && run.diff.files.length > 1 && (
                  <Box component="nav" aria-label="Files in this diff" sx={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                    {run.diff.files.map((f) => {
                      const first = f.hunks[0]?.lines.find((l) => l.kind !== " ") ?? f.hunks[0]?.lines[0];
                      const ref: LineRef = { file: f.path, side: first?.kind === "-" ? "old" : "new", start: (first?.kind === "-" ? first.oldNo : first?.newNo) ?? 1, end: (first?.kind === "-" ? first.oldNo : first?.newNo) ?? 1 };
                      return (
                        <Box key={f.path} component="button" type="button" onClick={() => select(ref)} aria-current={file?.path === f.path ? "true" : undefined}
                          sx={{ font: "inherit", fontFamily: fonts.mono, fontSize: 12, minHeight: 32, px: "8px", borderRadius: "6px", border: `1px solid ${tokens.line}`, background: file?.path === f.path ? tokens.raised : "none", color: tokens.body, cursor: "pointer", overflowWrap: "anywhere", textAlign: "left" }}>
                          {f.path}
                        </Box>
                      );
                    })}
                  </Box>
                )}
              </Box>
            </Box>

            <Box sx={{ display: "flex", flexDirection: "column", gap: "24px", minWidth: 0 }}>
              <Box component="section" aria-labelledby="flags" sx={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <Typography id="flags" component="h2" sx={h2}>Flags{unanswered.length ? ` (${unanswered.length} to answer)` : openFlags.length ? " (all answered)" : ""}</Typography>
                {card.flags.length === 0 && <Typography variant="body2">No flags: the rules found nothing that needs a person.</Typography>}
                {workspace === "live" && !canAct && card.flags.length > 0 && <Typography variant="body2">Read-only: only the signed-in reviewer can answer here.</Typography>}
                {workspace === "demo" && card.flags.length > 0 && <Typography variant="body2">Your answers are kept for you only, in this browser.</Typography>}
                {notice && <Box role="alert" sx={{ color: tokens["look-text"], fontSize: 14 }}>{notice}</Box>}
                {card.flags.map((f) => (
                  <FlagBox
                    key={f.id}
                    flag={f}
                    on={flagId === f.id}
                    onSelect={() => (f.lines ? select(f.lines, f.id) : undefined)}
                    mine={answered[f.id]}
                    canAct={canAct}
                    busy={busy}
                    onAnswer={(value, word) => answer(f.id, value, word)}
                  />
                ))}
              </Box>
              <Decision unanswered={unanswered.length} loading={mine.state === "loading"} />
              {run.stamp ? <StampPanel stamp={run.stamp} sentHref={`/runs/${card.id}/sent?workspace=${workspace}`} /> : <Panel label="What this review read"><Typography variant="body2">Not reviewed yet.</Typography></Panel>}
            </Box>
          </Box>
        </>
      )}
    </>
  );
}


/**
 * The decision (look-and-feel.md, A run: The decision). Approve stays disabled, with the reason beside it,
 * until every flag is answered. Approve, archive and send back are built by Phase 4, task 3; until then
 * the button says so rather than pretending.
 */
function Decision({ unanswered, loading }: { unanswered: number; loading: boolean }): ReactNode {
  const reason = loading ? "Checking your answers…" : unanswered > 0 ? `Answer every flag before approving (${unanswered} open).` : "Every flag is answered. Approving arrives with the next update (Phase 4, task 3).";
  return (
    <Box component="section" aria-labelledby="decision" sx={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <Typography id="decision" component="h2" sx={h2}>The decision</Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
        <Button variant="contained" disabled aria-describedby="approve-why">Approve</Button>
        <Typography id="approve-why" variant="body2">{reason}</Typography>
      </Box>
    </Box>
  );
}
