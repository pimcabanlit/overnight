import { useMemo, useState } from "react";
import { Link as RouterLink, useParams, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { Panel } from "../components/bits.tsx";
import { FlagBox, type PersonAnswer } from "../components/FlagBox.tsx";
import { DiffView } from "../components/DiffView.tsx";
import { Decision } from "../components/Decision.tsx";
import { Cross, lineText, Mono, StampPanel, Status, Tick, TIER_INFO, TierLabel, Warn } from "../components/review.tsx";
import { act, useJson, useMine, type MyAnswer, type LineRef, type RunDetail } from "../lib/api.ts";
import { fonts, tierTints, tokens } from "../tokens.ts";

const h2 = { fontFamily: fonts.heading, fontWeight: 500, fontSize: 20, m: 0, color: tokens.ink } as const;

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
      sx={{ font: "inherit", fontFamily: fonts.mono, fontSize: 12, color: current ? tokens.ink : tokens.primary, background: current ? tokens.raised : "none", border: 0, borderRadius: "6px", p: "4px 6px", minHeight: 32, cursor: "pointer", textAlign: "left", overflowWrap: "anywhere", "&:hover": { textDecoration: "underline" } }}
    >
      {lineText(l)}
    </Box>
  );
}

/** The run's tabs (look-and-feel.md, A run; Pim, Dec 6): the agent's story, the summary, the diff, what the review read. */
type RunTab = "agent" | "summary" | "files" | "session";
const RUN_TABS: RunTab[] = ["agent", "summary", "files", "session"];
const TAB_NAMES: Record<RunTab, string> = { agent: "Agent", summary: "Summary", files: "Files", session: "Session" };
// "Files changed" in full from 600px; on a phone the four tabs fit only with "Files", so " changed" is read, not shown.
const phoneHidden = { position: { xs: "absolute", sm: "static" }, width: { xs: "1px", sm: "auto" }, height: { xs: "1px", sm: "auto" }, overflow: { xs: "hidden", sm: "visible" }, clip: { xs: "rect(0 0 0 0)", sm: "auto" }, whiteSpace: "nowrap" } as const;

const hidden = { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" } as const;

function TabLabel({ name, count, tone, what, more }: { name: string; count: number; tone?: string; what: string; more?: string }) {
  return (
    <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
      <span>
        {name}
        {more && <Box component="span" sx={phoneHidden}> {more}</Box>}
      </span>
      {count > 0 && (
        <Box component="span" sx={{ minWidth: 22, px: "7px", py: "1px", borderRadius: "999px", background: tokens.raised, color: tone ?? tokens.body, fontFamily: fonts.mono, fontSize: 12, lineHeight: "18px", textAlign: "center" }}>
          {count}
          <Box component="span" sx={hidden}> {what}</Box>
        </Box>
      )}
    </Box>
  );
}

const same = (a: LineRef | null, b: LineRef) => !!a && a.file === b.file && a.side === b.side && a.start === b.start && a.end === b.end;

/** One run (look-and-feel.md, A run): the story checked line by line, the lines, the flags, what this review read. */
export function Run({ workspace }: { workspace: "demo" | "live" }) {
  const { id = "" } = useParams();
  const loaded = useJson<RunDetail>(`/api/runs/${encodeURIComponent(id)}?workspace=${workspace}`);
  const [sel, flagId, selectLines] = useSelection();
  // A link to some lines (a flag from the morning) opens on the diff; otherwise on the agent's story.
  const [tab, setTab] = useState<RunTab>(sel ? "files" : "agent");
  // Choosing lines anywhere (a flag, an audit mark, a file) shows them in "Files changed".
  const select = (l: LineRef, id?: string) => {
    selectLines(l, id);
    setTab("files");
  };
  const run = loaded.state === "ok" ? loaded.body : null;
  const card = run?.card ?? null;
  const struck = card?.claim.filter((c) => c.verdict === "unsupported").length ?? 0;

  // With nothing chosen, the first flag's lines, else the first unsupported sentence's, else the first file.
  const firstRef = useMemo(() => {
    if (!card) return null;
    return card.flags.find((f) => f.lines)?.lines ?? card.claim.find((s) => s.verdict === "unsupported")?.lines[0] ?? null;
  }, [card]);
  const shown = sel ?? firstRef;
  const file = run?.diff?.files.find((f) => f.path === shown?.file) ?? run?.diff?.files.find((f) => card?.flags.some((x) => x.file === f.path)) ?? run?.diff?.files[0] ?? null;

  // The person's own answers (never cached), merged with what they answer here.
  const [refresh, setRefresh] = useState(0);
  const mine = useMine(`/api/mine?workspace=${workspace}&run=${encodeURIComponent(id)}`, refresh);
  const [local, setLocal] = useState<Record<string, MyAnswer>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const canAct = mine.state === "ok" && mine.body.canAct;
  // A demo visitor's replayed send-back whose checks passed clears its flags for them alone.
  const clearedForMe = new Set((mine.state === "ok" ? (mine.body.sendBacks ?? []) : []).filter((s) => s.checks?.passed).flatMap((s) => s.flagIds));
  const shownFlags = (card?.flags ?? []).map((f) => (clearedForMe.has(f.id) ? { ...f, cleared: true } : f));
  const openFlags = shownFlags.filter((f) => !f.cleared);
  const answered: Record<string, MyAnswer> = { ...Object.fromEntries((mine.state === "ok" ? (mine.body.answers ?? []) : []).map((a) => [a.flagId, a])), ...local };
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
              {card.tier && <TierLabel tier={card.tier} />}
              <Box component="span" sx={{ fontFamily: fonts.mono }}>{[card.agent, card.site, `${card.files} ${card.files === 1 ? "file" : "files"}`].filter(Boolean).join(" · ")}</Box>
              <Box component="span" sx={{ fontFamily: fonts.mono }}>
                <Box component="span" sx={{ color: tokens.skim }}>+{card.added}</Box> <Box component="span" sx={{ color: tokens.look }}>−{card.removed}</Box>
              </Box>
              {card.previewUrl && <Link href={card.previewUrl} target="_blank" rel="noopener noreferrer nofollow">Open the preview</Link>}
            </Box>
            <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)", overflowWrap: "anywhere" }}>{card.title || "Untitled run"}</Typography>
            {card.tier && <Typography variant="body2">{TIER_INFO[card.tier].why}</Typography>}
          </Box>

          {runStateLine(card) && (
            <Box role="note" sx={{ border: `1px solid ${card.state === "error" ? tierTints.lookLine : tokens.line}`, background: card.state === "error" ? tierTints.lookFill : tokens.surface, borderRadius: "14px", p: "10px 14px" }}>
              <Typography sx={{ color: card.state === "error" ? tokens["look-text"] : tokens.body }}>{runStateLine(card)}</Typography>
            </Box>
          )}
          {!card.fullyRead && (
            <Box role="note" sx={{ border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, borderRadius: "14px", p: "10px 14px" }}>
              <Typography sx={{ color: tokens["one-text"] }}>Not fully read: part of this diff was over the size cap{run.diff?.filesLeftOut.length ? `: ${run.diff.filesLeftOut.join(", ")}` : ""}.</Typography>
            </Box>
          )}
          {card.reasons?.raisedByAudit && (
            <Box role="note" sx={{ border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, borderRadius: "14px", p: "10px 14px", display: "flex", flexDirection: "column", gap: "4px" }}>
              <Typography sx={{ color: tokens["one-text"] }}>Raised a tier by the audit: {card.reasons.raisedByAudit.reason}</Typography>
              <Box>{card.reasons.raisedByAudit.lines.map((l, i) => <LinesButton key={i} l={l} onSelect={select} current={same(sel, l)} />)}</Box>
            </Box>
          )}

          <Story run={run} onSelect={select} />

          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1.6fr) minmax(300px, 1fr)" }, gap: "24px", alignItems: "start" }}>
            <Box sx={{ display: "flex", flexDirection: "column", gap: "18px", minWidth: 0 }}>
              <Tabs
                value={tab}
                onChange={(_, v: RunTab) => setTab(v)}
                variant="scrollable"
                scrollButtons={false}
                aria-label="This run"
                sx={{ minHeight: 44, borderBottom: `1px solid ${tokens.line}`, "& .MuiTabs-indicator": { background: tokens.primary, height: 2 } }}
              >
                {RUN_TABS.map((t) => (
                  <Tab
                    key={t}
                    value={t}
                    id={`tab-${t}`}
                    aria-controls={tab === t ? `panel-${t}` : undefined}
                    label={<TabLabel name={TAB_NAMES[t]} count={t === "agent" ? struck : t === "files" ? (run.diff?.files.length ?? 0) : 0} tone={t === "agent" ? tokens["look-text"] : undefined} what={t === "agent" ? "not supported" : "files"} more={t === "files" ? "changed" : undefined} />}
                    sx={{ minHeight: 44, minWidth: 0, px: { xs: "10px", sm: "14px" }, textTransform: "none", fontFamily: fonts.body, fontSize: 16, fontWeight: 400, color: tokens.muted, "&.Mui-selected": { color: tokens.ink, fontWeight: 500 }, "&:hover": { color: tokens.ink } }}
                  />
                ))}
              </Tabs>
              <Box role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} sx={{ minWidth: 0 }}>
                {tab === "agent" && (
              <Box sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  {card.audit.status === "unavailable" && <Typography sx={{ color: tokens["look-text"] }}>Audit unavailable: the second model's answer didn't check out, so this run is look closely.</Typography>}
                  {card.audit.status === "none" && !card.noChanges && card.kind === "reviewed" && card.state === "done" && <Typography variant="body2">{notAuditedLine(run.stamp?.aiStopped)}</Typography>}
                  {card.claim.length === 0 ? (
                    <Typography variant="body2">The agent left no summary of its own.</Typography>
                  ) : (
                    <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0, display: "flex", flexDirection: "column", gap: "12px" }}>
                      {card.claim.map((s, i) => (
                        <Box component="li" key={i} sx={{ display: "flex", gap: "12px", alignItems: "flex-start" }}>
                          <Box sx={{ flex: "none", display: "inline-flex", width: 26, height: 26, borderRadius: "50%", alignItems: "center", justifyContent: "center", background: s.verdict === "unsupported" ? tierTints.lookFill : s.verdict === "supported" ? tierTints.skimFill : tokens.raised }}>
                            {s.verdict === "unsupported" ? <Cross color={tokens.look} /> : s.verdict === "supported" ? <Tick color={tokens.skim} /> : <Warn color={tokens.muted} />}
                          </Box>
                          <Box sx={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
                            <Box component="span" sx={{ fontSize: 13, fontWeight: 600, color: s.verdict === "unsupported" ? tokens["look-text"] : s.verdict === "supported" ? tokens.skim : tokens.muted }}>
                              {s.verdict === "unsupported" ? "Not supported" : s.verdict === "supported" ? "Supported" : s.verdict === "unchecked" ? "Can't be checked from the diff" : "Not checked"}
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
                    <Box sx={{ display: "flex", gap: "10px", alignItems: "flex-start", p: "12px 14px", borderRadius: "14px", border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, color: tokens["one-text"] }}>
                      <Warn color={tokens.one} />
                      <Box sx={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                        <Box component="b" sx={{ fontSize: 14 }}>What the claim leaves out</Box>
                        <Typography sx={{ color: tokens["one-text"], fontSize: 15 }}>{card.audit.mismatch.text}</Typography>
                        <Box>{card.audit.mismatch.lines.map((l, j) => <LinesButton key={j} l={l} onSelect={select} current={same(sel, l)} />)}</Box>
                      </Box>
                    </Box>
                  )}
                </Box>
                )}
                {tab === "summary" && (
              <Box sx={{ display: "flex", flexDirection: "column", gap: "8px" }}>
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
                )}
                {tab === "files" && (
              <Box sx={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: 0 }}>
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
                )}
                {tab === "session" && (run.stamp ? <StampPanel stamp={run.stamp} sentHref={`/runs/${card.id}/sent?workspace=${workspace}`} /> : <Panel label="What this review read"><Typography variant="body2">Not reviewed yet.</Typography></Panel>)}
              </Box>
            </Box>

            <Box sx={{ display: "flex", flexDirection: "column", gap: "24px", minWidth: 0 }}>
              <Box component="section" aria-labelledby="flags" sx={{ display: "flex", flexDirection: "column", gap: "12px", p: { xs: "18px", sm: "22px" }, borderRadius: "20px", border: `1px solid ${tokens.line}`, background: tokens.surface }}>
                <Typography id="flags" component="h2" sx={h2}>Flags{unanswered.length ? ` (${unanswered.length} to answer)` : openFlags.length ? " (all answered)" : ""}</Typography>
                {card.flags.length === 0 && <Typography variant="body2">{card.kind === "reviewed" ? "No flags: the rules found nothing that needs a person." : "Not read yet: the rules read a run once it has finished."}</Typography>}
                {workspace === "live" && !canAct && card.flags.length > 0 && <Typography variant="body2">Read-only: only the signed-in reviewer can answer here.</Typography>}
                {workspace === "demo" && card.flags.length > 0 && <Typography variant="body2">Your answers are kept for you only, in this browser.</Typography>}
                {notice && <Box role="alert" sx={{ color: tokens["look-text"], fontSize: 14 }}>{notice}</Box>}
                {shownFlags.map((f) => (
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
              <Decision workspace={workspace} card={card} mine={mine.state === "ok" ? mine.body : null} unanswered={unanswered.length} onChanged={() => setRefresh((n) => n + 1)} />
            </Box>
          </Box>
        </>
      )}
    </>
  );
}



const stepCard = { display: "flex", flexDirection: "column", gap: "12px", p: { xs: "18px", sm: "22px" }, borderRadius: "20px", border: `1px solid ${tokens.line}`, background: tokens.surface, minWidth: 0 } as const;
const stepLabel = { m: 0, fontSize: 13, fontWeight: 400, letterSpacing: "0.14em", textTransform: "uppercase", color: tokens.one } as const;

/** The run's story in three steps (look-and-feel.md, A run): what the agent says, what the diff does, what the audit finds. */
function Story({ run, onSelect }: { run: RunDetail; onSelect: (l: LineRef) => void }) {
  const card = run.card;
  if (card.kind !== "reviewed") return null;
  const files = (run.diff?.files ?? []).map((f) => {
    const lines = f.hunks.flatMap((h) => h.lines);
    const add = lines.filter((l) => l.kind === "+").length;
    const del = lines.filter((l) => l.kind === "-").length;
    const first = lines.find((l) => l.kind !== " ") ?? lines[0];
    const at = (first?.kind === "-" ? first.oldNo : first?.newNo) ?? 1;
    return { path: f.path, add, del, ref: { file: f.path, side: first?.kind === "-" ? "old" : "new", start: at, end: at } as LineRef };
  });
  const most = Math.max(1, ...files.map((f) => f.add + f.del));
  const checked = card.claim.filter((c) => c.verdict === "supported" || c.verdict === "unsupported").length;
  const struck = card.claim.filter((c) => c.verdict === "unsupported").length;
  const who = run.stamp?.writer && run.stamp.auditor ? `Written by ${run.stamp.writer.provider}, checked by ${run.stamp.auditor.provider}: two providers through AI Gateway.` : null;
  return (
    <Box component="section" aria-label="Claim, diff and audit" sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: "18px" }}>
      <Box sx={stepCard}>
        <Typography component="h2" sx={stepLabel}>1 · The agent says</Typography>
        {card.claim.length ? (
          <Box component="p" sx={{ m: 0, fontSize: 18, lineHeight: 1.5, color: tokens.body, overflowWrap: "anywhere" }}>
            {card.claim.map((c, i) => (
              <span key={i}>
                {i > 0 && " "}
                {c.verdict === "unsupported" ? (
                  <Box component="s" sx={{ background: tierTints.lookFill, color: tokens["look-text"], px: "4px", borderRadius: "4px", textDecorationThickness: "2px", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>
                    <Box component="span" sx={hidden}>Not supported: </Box>
                    {c.text}
                  </Box>
                ) : c.text}
              </span>
            ))}
          </Box>
        ) : (
          <Typography sx={{ color: tokens.muted }}>The agent left no summary of its own.</Typography>
        )}
      </Box>
      <Box sx={stepCard}>
        <Typography component="h2" sx={stepLabel}>2 · The diff does</Typography>
        {files.length === 0 ? (
          <Typography sx={{ color: tokens.muted }}>{card.noChanges ? "Nothing: the agent made no changes." : "No diff stored for this run."}</Typography>
        ) : (
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "flex", flexDirection: "column", gap: "10px", fontFamily: fonts.mono, fontSize: 13 }}>
            {files.map((f) => (
              <Box component="li" key={f.path} sx={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "8px" }}>
                  <Box component="button" type="button" onClick={() => onSelect(f.ref)} sx={{ font: "inherit", p: 0, minHeight: 24, border: 0, background: "none", color: tokens.body, cursor: "pointer", textAlign: "left", overflowWrap: "anywhere", "&:hover": { color: tokens.primary, textDecoration: "underline" } }}>
                    {f.path}
                  </Box>
                  <Box component="span" sx={{ flex: "none" }}><Box component="span" sx={{ color: tokens.skim }}>+{f.add}</Box> <Box component="span" sx={{ color: tokens.look }}>−{f.del}</Box></Box>
                </Box>
                <Box aria-hidden="true" sx={{ display: "flex", gap: "3px", height: 8 }}>
                  {f.add > 0 && <Box component="span" sx={{ width: `${(100 * f.add) / most}%`, borderRadius: "999px", background: tokens.skim }} />}
                  {f.del > 0 && <Box component="span" sx={{ width: `${(100 * f.del) / most}%`, borderRadius: "999px", background: tokens.look }} />}
                </Box>
              </Box>
            ))}
          </Box>
        )}
      </Box>
      <Box sx={stepCard}>
        <Typography component="h2" sx={stepLabel}>3 · The audit finds</Typography>
        {card.audit.status === "ok" && checked > 0 ? (
          <Box sx={{ display: "flex", alignItems: "baseline", gap: "12px" }}>
            <Box component="span" sx={{ fontFamily: fonts.heading, fontSize: 72, fontWeight: 200, lineHeight: 0.9, letterSpacing: "-0.03em", color: struck ? tokens.look : tokens.skim }}>{struck}</Box>
            <Box component="span" sx={{ fontSize: 17, lineHeight: 1.35, color: tokens.muted }}>of {card.claim.length} {card.claim.length === 1 ? "sentence" : "sentences"} not supported by the diff</Box>
          </Box>
        ) : (
          <Typography sx={{ color: card.audit.status === "unavailable" ? tokens["look-text"] : tokens.muted }}>
            {card.audit.status === "unavailable" ? "Unavailable: the second model's answer didn't check out." : card.claim.length === 0 ? "No claim to check." : card.audit.status === "none" ? "Not audited yet." : "Nothing in the claim can be checked from the diff."}
          </Typography>
        )}
        {card.audit.mismatch && <Typography sx={{ fontSize: 15, color: tokens["one-text"] }}>It also leaves something out: {card.audit.mismatch.text}</Typography>}
        {who && <Typography variant="body2" sx={{ color: tokens.faint }}>{who}</Typography>}
      </Box>
    </Box>
  );
}

/** Why the claim isn't checked yet, as the run's stamp says (Phase 5, task 3). */
function notAuditedLine(why: "budget" | "off" | null | undefined): string {
  if (why === "budget") return "Not audited yet: today's AI budget is spent, so no model was asked. The next collection tries again; the sentences below aren't checked.";
  if (why === "off") return "Not audited: the AI Gateway is off here. The sentences below aren't checked.";
  return "Not audited yet: the call didn't go through. The next collection tries again; the sentences below aren't checked.";
}

/** What the run's own state means for this review (Phase 5, task 4): failed, stopped, or still working. */
function runStateLine(card: { kind: string; state: string }): string | null {
  if (card.kind === "reviewed" && card.state === "error") return "The run ended in an error. Look at it on Netlify before anything else; its flags below come from what it changed.";
  if (card.kind === "stopped") return "The run was cancelled before it finished, so it has no tier. Nothing here needs a decision.";
  if (card.kind === "waiting") return "Still working: this run is picked up by the next morning's collection, and reviewed then.";
  return null;
}
