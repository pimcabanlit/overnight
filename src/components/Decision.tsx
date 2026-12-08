import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Typography from "@mui/material/Typography";
import { standing } from "../../netlify/lib/standing.mts";
import { NOTE_WHY_MESSAGES } from "../../netlify/lib/note-messages.mts";
import { act, draftNote, type Card, type Decision as DecisionRow, type Mine, type Note, type SendBackDone } from "../lib/api.ts";
import { Cross, Tick } from "./review.tsx";
import { NextStep } from "./bits.tsx";
import { fonts, tierTints, tokens } from "../tokens.ts";

const h2 = { fontFamily: fonts.heading, fontWeight: 500, fontSize: 20, m: 0, color: tokens.ink } as const;
const NOTE_MAX = 2000;
const SAVED_NOTE_MAX = 300;
const ROUNDS = 3;

/**
 * The decision (look-and-feel.md, A run: The decision, and Send back). Approve stays disabled, with the
 * reason beside it, until every flag is answered; Archive is a quiet text button; "Send back with a note"
 * opens the three steps: the note (drafted, then edited), the follow-up session, and the decision. Every
 * button is a person's click: nothing here acts on its own.
 */
export function Decision({
  workspace, card, mine, unanswered, draftRequest = 0, onChanged,
}: {
  workspace: "demo" | "live";
  card: Card;
  mine: Mine | null;
  unanswered: number;
  /** Bumped by "Send back with a note" at the top of the flags: draft the note now and bring it into view. */
  draftRequest?: number;
  onChanged: () => void;
}) {
  const [local, setLocal] = useState<DecisionRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [text, setText] = useState("");
  const [reason, setReason] = useState("");
  const [justSent, setSent] = useState<SendBackDone | null>(null);
  // The send-back in one pop-up through its three steps (Pim, Dec 8): the note, the follow-up, the decision.
  const [flowOpen, setFlowOpen] = useState(false);
  // The reason to save stays one quiet link until asked for, so the note leads (Pim, Dec 8).
  const [reasonOpen, setReasonOpen] = useState(false);
  const reasonRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (reasonOpen) reasonRef.current?.focus();
  }, [reasonOpen]);
  // The latest send-back this person made on the run, shown again when they come back to it.
  const earlier = (mine?.sendBacks ?? []).filter((s) => s.state !== "refused").at(-1);
  const sent: SendBackDone | null = justSent ?? (earlier ? { id: earlier.id, round: earlier.round, state: earlier.state === "replayed" ? "replayed" : "started", flagIds: earlier.flagIds, played: null, checks: earlier.checks } : null);
  const followUpDone = !!sent?.checks;
  const canAct = !!mine?.canAct;
  const decisions = [...local, ...(mine?.decisions ?? [])];
  const stand = standing(decisions, card.id, card.latestSessionId);
  const reviewed = card.kind === "reviewed" && card.state === "done" && !!card.tier;
  const rounds = workspace === "live" ? card.sendBacks : (mine?.sendBacks ?? []).filter((s) => s.state === "replayed").length + (justSent ? 1 : 0);
  const roundsUsed = rounds >= ROUNDS;
  // The follow-up came back clean and nothing is left open: the next step is Approve (the judge's path).
  const cleanFollowUp = !!sent?.checks?.passed && unanswered === 0;
  const approveRef = useRef<HTMLButtonElement>(null);
  const toApprove = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    approveRef.current?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    approveRef.current?.focus({ preventScroll: true });
  };
  const trendsHref = workspace === "live" ? "/trends?workspace=live" : "/trends";

  const decide = async (action: "approve" | "archive") => {
    setBusy(true);
    setNotice(null);
    const res = await act<{ decision: DecisionRow }>({ workspace, action, runId: card.id });
    setBusy(false);
    if (res.ok) {
      setLocal((l) => [res.body.decision, ...l]);
      onChanged();
    } else setNotice(res.message);
  };
  const draft = async () => {
    setBusy(true);
    setNotice(null);
    const res = await draftNote(workspace, card.id);
    setBusy(false);
    if (res.ok) {
      setNote(res.body.note);
      setFlowOpen(true);
      setText(res.body.note.text);
      setReason("");
    } else setNotice(res.message);
  };
  const send = async () => {
    setBusy(true);
    setNotice(null);
    const res = await act<{ sendBack: SendBackDone }>({ workspace, action: "send_back", runId: card.id, note: text, ...(reason.trim() ? { saveNote: reason.trim() } : {}) });
    setBusy(false);
    if (res.ok) {
      setSent(res.body.sendBack);
      setNote(null);
      onChanged();
    } else setNotice(res.message);
  };

  // "Send back with a note" at the top of the flags drafts at once; the note then opens in its pop-up (Pim, Dec 8).
  const noteRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (draftRequest === 0 || note || busy || roundsUsed) return;
    void draft();
    // Only a new request drafts: the note and busy state are read as they are now, not watched.
  }, [draftRequest]);
  // A note drafted again inside the open pop-up ("Send back again") gets the focus too.
  useEffect(() => {
    if (note && flowOpen) noteRef.current?.focus();
  }, [note]);
  const flowStep = note ? 0 : cleanFollowUp ? 2 : 1;
  const closeFlow = () => {
    if (busy) return;
    setFlowOpen(false);
    setNote(null);
    setReasonOpen(false);
  };
  const agentName = card.agent ? card.agent.charAt(0).toUpperCase() + card.agent.slice(1) : "the agent";

  const approveWhy = !mine
    ? "Checking your answers…"
    : !canAct
      ? "Only the signed-in reviewer can decide here."
      : !reviewed
        ? "Only a finished, reviewed run can be approved."
        : unanswered > 0
          ? `Answer every flag before approving (${unanswered} open).`
          : cleanFollowUp
            ? "The follow-up came back clean. Approve it to finish. Overnight never merges or publishes."
            : "Overnight never merges or publishes. Approving records your decision.";

  return (
    <Box component="section" aria-labelledby="decision" sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <Typography id="decision" component="h2" sx={h2}>The decision</Typography>
      {stand === "voided" && (
        <Box role="note" sx={{ border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, borderRadius: "14px", p: "10px 14px" }}>
          <Typography sx={{ color: tokens["one-text"] }}>A new session arrived after your approval. Look again.</Typography>
        </Box>
      )}
      {stand === "approved" || stand === "archived" ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: "4px", p: "12px 14px", borderRadius: "14px", border: `1px solid ${tokens.line}`, background: tierTints.skimFill }}>
          <Typography sx={{ color: tokens.skim, fontWeight: 600 }}>{stand === "approved" ? "Approved." : "Archived."}</Typography>
          <Typography variant="body2">
            {stand === "approved" ? "Recorded with who, when and the session it covers. Overnight never merges or publishes." : "Recorded. It leaves the morning; nothing changes on Netlify."}
            {workspace === "demo" ? " Kept for you only." : ""}
          </Typography>
        </Box>
      ) : (
        <>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
            <Button ref={approveRef} variant="contained" disabled={!canAct || !reviewed || unanswered > 0 || busy} onClick={() => decide("approve")} aria-describedby="approve-why">Approve</Button>
            <Typography id="approve-why" variant="body2">{approveWhy}</Typography>
          </Box>
          {canAct && (
            <Box>
              <Box component="button" type="button" disabled={busy} onClick={() => decide("archive")}
                sx={{ font: "inherit", fontSize: 14, color: tokens.muted, background: "none", border: 0, p: "6px 0", minHeight: 44, cursor: busy ? "not-allowed" : "pointer", textDecoration: "underline", "&:hover:not(:disabled)": { color: tokens.body } }}>
                Archive this run
              </Box>
            </Box>
          )}
        </>
      )}
      {notice && <Box role="alert" sx={{ color: tokens["look-text"], fontSize: 14 }}>{notice}</Box>}
      {stand === "approved" && (
        <NextStep action={<Button component={RouterLink} to={trendsHref} variant="outlined">Open Trends →</Button>}>
          Every decision is stored. Trends shows which agents get sent back and which areas keep getting flagged.
        </NextStep>
      )}

      {canAct && reviewed && stand !== "archived" && (
        <Box component="section" aria-labelledby="send-back" sx={{ display: "flex", flexDirection: "column", gap: "10px", pt: "6px", borderTop: `1px solid ${tokens.line}` }}>
          <Typography id="send-back" component="h3" sx={{ ...h2, fontSize: 17 }}>Send back</Typography>
          <Steps step={sent ? (followUpDone && unanswered === 0 ? 2 : 1) : 0} />

          {sent && !flowOpen && <FollowUp sent={sent} workspace={workspace} />}
          {sent && !flowOpen && cleanFollowUp && stand !== "approved" && (
            <NextStep action={<Button variant="outlined" onClick={toApprove}>Go to Approve ↑</Button>}>
              The flags are cleared and nothing new came up. Approve the run to finish.
            </NextStep>
          )}
          {roundsUsed && !note ? (
            <Typography sx={{ color: tokens["one-text"] }}>Three rounds: step back and rethink the approach.</Typography>
          ) : (sent && !sent.checks) || (sent?.checks?.passed && unanswered === 0 && !note) ? null : (
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
              <Button variant="outlined" disabled={busy} onClick={draft}>{sent ? "Send back again" : "Send back with a note"}</Button>
              <Typography variant="body2">Drafts a note naming each open flag and its lines. Nothing is sent until you press Send back.</Typography>
            </Box>
          )}
        </Box>
      )}

      <Dialog
        open={flowOpen}
        onClose={closeFlow}
        fullWidth
        maxWidth="sm"
        scroll="body"
        aria-labelledby="send-back-title"
        slotProps={{
          paper: { sx: { background: tokens.surface, backgroundImage: "none", border: `1px solid ${tokens.line}`, borderRadius: "20px", m: { xs: "12px", sm: "32px auto" }, width: { xs: "calc(100% - 24px)", sm: "calc(100% - 64px)" } } },
          backdrop: { sx: { background: "rgba(8, 6, 24, 0.8)", backdropFilter: "blur(4px)" } },
          transition: { onEntered: () => noteRef.current?.focus() },
        }}
      >
        <DialogTitle id="send-back-title" component="h2" sx={{ ...h2, p: { xs: "18px 18px 6px", sm: "22px 24px 6px" } }}>Send back to {agentName}</DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: "10px", p: { xs: "8px 18px", sm: "8px 24px" } }}>
          <Steps step={flowStep} />
          {note ? (
            <>
              <Box component="label" htmlFor="note" sx={{ fontSize: 14, fontWeight: 600, color: tokens.ink }}>The note to the agent</Box>
              {/* Said only when something kept the model from drafting (a cap, the budget, a draft that didn't check out). */}
              {note.source !== "ai" && note.why && note.why !== "off" && (
                <Typography variant="body2" id="note-source" sx={{ fontSize: 13 }}>{NOTE_WHY_MESSAGES[note.why]} Yours to edit.</Typography>
              )}
              <Box component="ul" aria-label="Flags it cites" sx={{ display: "flex", flexWrap: "wrap", gap: "6px", m: 0, p: 0, listStyle: "none" }}>
                {note.classes.map((c) => (
                  <Box component="li" key={c.ruleId} sx={{ fontFamily: fonts.mono, fontSize: 12, px: "8px", py: "3px", borderRadius: "999px", border: `1px solid ${tokens.line}`, color: tokens.body }}>
                    {c.ruleId}{c.refs.length > 1 ? ` ×${c.refs.length}` : ""}
                  </Box>
                ))}
              </Box>
              <Box
                component="textarea"
                ref={noteRef}
                id="note"
                aria-describedby={note.source !== "ai" && note.why && note.why !== "off" ? "note-source note-count" : "note-count"}
                value={text}
                maxLength={NOTE_MAX}
                rows={8}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
                sx={{ width: "100%", boxSizing: "border-box", p: "10px 12px", borderRadius: "10px", border: `1px solid ${tokens.line}`, background: tokens.inset, color: tokens.ink, font: "inherit", fontFamily: fonts.mono, fontSize: 13, lineHeight: 1.5, resize: "vertical" }}
              />
              <Typography id="note-count" variant="body2" sx={{ fontSize: 13, color: tokens.faint }}>
                {text.length.toLocaleString()} / {NOTE_MAX.toLocaleString()}
                {note.teamNotes.length > 0 && ` · plus ${note.teamNotes.length} team ${note.teamNotes.length === 1 ? "note" : "notes"} at the end, from the site's rules file${workspace === "demo" ? " and your saved reasons" : " and saved reasons"}`}
              </Typography>
              {reasonOpen ? (
                <Box sx={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <Box component="label" htmlFor="save-reason" sx={{ fontSize: 14, fontWeight: 600, color: tokens.ink }}>Save a reason for next time (optional)</Box>
                  <Box
                    component="input"
                    id="save-reason"
                    ref={reasonRef}
                    aria-describedby="save-reason-hint"
                    value={reason}
                    maxLength={SAVED_NOTE_MAX}
                    placeholder="Keep the session timeout at 30 minutes."
                    onChange={(e: ChangeEvent<HTMLInputElement>) => setReason(e.target.value)}
                    sx={{ width: "100%", boxSizing: "border-box", minHeight: 44, p: "8px 12px", borderRadius: "10px", border: `1px solid ${tokens.line}`, background: tokens.inset, color: tokens.ink, font: "inherit", fontSize: 14 }}
                  />
                  <Typography id="save-reason-hint" variant="body2" sx={{ fontSize: 13, color: tokens.faint }}>
                    {workspace === "demo" ? "Kept for you only" : "For the reviewer's notes"}, and added to the next notes on this site. Saved only if the note is sent.
                  </Typography>
                </Box>
              ) : (
                <Button variant="text" aria-expanded={false} onClick={() => setReasonOpen(true)} sx={{ alignSelf: "flex-start", px: 0, minWidth: 0 }}>+ Save a reason for next time</Button>
              )}
            </>
          ) : sent ? (
            sent.checks ? <FlowResult sent={sent} agentName={agentName} workspace={workspace} approved={stand === "approved"} /> : <FollowUp sent={sent} workspace={workspace} />
          ) : null}
          {notice && <Box role="alert" sx={{ color: tokens["look-text"], fontSize: 14 }}>{notice}</Box>}
        </DialogContent>
        <DialogActions sx={{ p: { xs: "10px 18px 18px", sm: "12px 24px 22px" }, gap: "10px", flexWrap: "wrap", justifyContent: "flex-start" }}>
          {note ? (
            <>
              <Button variant="contained" disabled={busy || !text.trim() || (workspace === "live" && mine?.sendBacksOn === false)} onClick={send}>
                Send back to {agentName}
              </Button>
              <Button variant="text" disabled={busy} onClick={closeFlow}>Cancel</Button>
              <Typography variant="body2" sx={{ flex: "1 1 200px", fontSize: 13, color: tokens.faint, textAlign: { sm: "right" } }}>
                {workspace === "demo"
                  ? "Demo: plays a recorded real session. Nothing is billed."
                  : mine?.sendBacksOn === false
                    ? "Real send-backs are off in this workspace, so nothing can be sent."
                    : `Round ${rounds + 1} of ${ROUNDS}, ${mine?.sendBacksLeft ?? 0} left today. Starts a real session, which bills credits.`}
              </Typography>
            </>
          ) : (
            <>
              {sent && cleanFollowUp && stand !== "approved" && (
                <Button variant="contained" disabled={!canAct || !reviewed || busy} onClick={() => decide("approve")}>Approve</Button>
              )}
              {stand === "approved" && sent?.checks && <Button component={RouterLink} to={trendsHref} variant="contained">Open Trends →</Button>}
              {sent?.checks && !sent.checks.passed && !roundsUsed && <Button variant="outlined" disabled={busy} onClick={draft}>Send back again</Button>}
              <Button variant="text" disabled={busy} onClick={closeFlow}>Close</Button>
            </>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  );
}

/** The send-back's three steps as pills: the current one filled, the done ones in mint, the rest outlined (Pim, Dec 8). */
function Steps({ step }: { step: number }) {
  return (
    <Box component="ol" aria-label="Steps" sx={{ display: "flex", flexWrap: "wrap", gap: "6px", m: 0, p: 0, listStyle: "none", fontSize: 13 }}>
      {["Draft the note", "Review the follow-up", "Decide"].map((s, i) => (
        <Box component="li" key={s} aria-current={i === step ? "step" : undefined}
          sx={{ position: "relative", display: "inline-flex", alignItems: "center", gap: "6px", px: "10px", py: "4px", borderRadius: "999px", whiteSpace: "nowrap",
            border: `1px solid ${i === step ? tokens.primary : i < step ? "transparent" : tokens.line}`,
            background: i === step ? tokens.raised : i < step ? tierTints.skimFill : "none",
            color: i === step ? tokens.ink : i < step ? tokens.skim : tokens.muted, fontWeight: i === step ? 600 : 400 }}>
          {i < step ? <Tick color={tokens.skim} /> : <Box component="span" aria-hidden="true">{i + 1}</Box>}
          <Box component="span" sx={visuallyHidden}>{i < step ? `Step ${i + 1}, done: ` : `Step ${i + 1}: `}</Box>
          {s}
        </Box>
      ))}
    </Box>
  );
}

function FollowUp({ sent, workspace }: { sent: SendBackDone; workspace: "demo" | "live" }) {
  if (sent.state === "started" && sent.checks) {
    return (
      <Box sx={{ display: "flex", flexDirection: "column", gap: "6px" }}>
        <Typography sx={{ fontWeight: 600 }}>Round {sent.round} of {ROUNDS}: the follow-up session, reviewed on its own diff.</Typography>
        <Checks checks={sent.checks} />
      </Box>
    );
  }
  if (sent.state === "started") {
    return (
      <Box sx={{ display: "flex", flexDirection: "column", gap: "4px" }}>
        <Typography sx={{ color: tokens.skim, fontWeight: 600 }}>Sent. Round {sent.round} of {ROUNDS} started.</Typography>
        <Typography variant="body2">The agent is working on it. The next collection reviews the new session on its own diff.</Typography>
      </Box>
    );
  }
  const p = sent.played;
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "6px" }}>
      <Box component="span" sx={{ alignSelf: "flex-start", fontSize: 12, fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", color: tokens.faint }}>Recorded replay</Box>
      {p && (
        <>
          <Typography>The follow-up session {p.n}: {p.files} {p.files === 1 ? "file" : "files"}, <Box component="span" sx={{ fontFamily: fonts.mono, color: tokens.skim }}>+{p.added}</Box> <Box component="span" sx={{ fontFamily: fonts.mono, color: tokens.look }}>−{p.removed}</Box>.</Typography>
          {p.claim && <Typography variant="body2">The agent says: <Box component="span" sx={{ fontFamily: fonts.mono, color: tokens.body }}>{p.claim}</Box></Typography>}
        </>
      )}
      {workspace === "demo" && <Typography variant="body2">A real session from the seeding, played back for you; nothing was started or billed.</Typography>}
      <Checks checks={sent.checks} />
    </Box>
  );
}

/**
 * The follow-up inside the send-back pop-up, kept to what decides the next click (Pim, Dec 8): one line on the
 * checks, the three as small ticks, the session in one muted line and the agent's own words as a quote. Once
 * approved, only the approval: the follow-up has done its job.
 */
function FlowResult({ sent, agentName, workspace, approved }: { sent: SendBackDone; agentName: string; workspace: "demo" | "live"; approved: boolean }) {
  const checks = sent.checks!;
  const p = sent.played;
  const ok = checks.passed;
  if (approved) {
    return (
      <Box sx={{ display: "flex", gap: "14px", alignItems: "flex-start", py: "6px" }}>
        <Badge ok />
        <Box sx={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
          <Typography component="h3" sx={{ fontFamily: fonts.heading, fontSize: 19, fontWeight: 500, color: tokens.skim, m: 0 }}>Approved.</Typography>
          <Typography variant="body2">Recorded with who, when and the session it covers. Overnight never merges or publishes.{workspace === "demo" ? " Kept for you only." : ""}</Typography>
          <Typography variant="body2" sx={{ color: tokens.faint, fontSize: 13, mt: "4px" }}>Next, Trends shows which agents get sent back and where flags keep landing.</Typography>
        </Box>
      </Box>
    );
  }
  const rows = [["Fixed", checks.fixed], ["No new flags", checks.noNewFlags], ["Nothing else changed", checks.nothingElse]] as const;
  const failed = rows.filter(([, part]) => !part.ok);
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <Box sx={{ display: "flex", gap: "14px", alignItems: "flex-start" }}>
        <Badge ok={ok} />
        <Box sx={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
          <Typography component="h3" sx={{ fontFamily: fonts.heading, fontSize: 19, fontWeight: 500, color: ok ? tokens.skim : tokens["look-text"], m: 0 }}>
            {ok ? `${agentName} fixed it.` : "Not fixed yet."}
          </Typography>
          <Typography variant="body2">{ok ? "All three checks pass, so the flags it was sent for are cleared." : "A check failed, so nothing was cleared and the card stays open."}</Typography>
        </Box>
      </Box>
      <Box component="ul" aria-label="The three checks" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: "6px" }}>
        {rows.map(([name, part]) => (
          <Box component="li" key={name} sx={{ position: "relative", display: "inline-flex", alignItems: "center", gap: "6px", px: "10px", py: "4px", borderRadius: "999px", fontSize: 13, background: part.ok ? tierTints.skimFill : tierTints.lookFill, color: part.ok ? tokens.skim : tokens["look-text"] }}>
            {part.ok ? <Tick color={tokens.skim} /> : <Cross color={tokens.look} />}
            {name}<Box component="span" sx={visuallyHidden}>{part.ok ? ": passed" : ": failed"}</Box>
          </Box>
        ))}
      </Box>
      {failed.map(([name, part]) => (
        <Typography key={name} variant="body2"><b>{name}</b> failed on <Box component="span" sx={{ fontFamily: fonts.mono, overflowWrap: "anywhere" }}>{part.failed.join(", ")}</Box>.</Typography>
      ))}
      {p?.claim && (
        <Box component="figure" sx={{ m: 0, pl: "12px", borderLeft: `2px solid ${tokens.line}` }}>
          <Typography component="figcaption" sx={{ fontSize: 12, fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", color: tokens.faint, mb: "2px" }}>{agentName} says</Typography>
          <Typography component="blockquote" variant="body2" sx={{ m: 0, color: tokens.body }}>{p.claim}</Typography>
        </Box>
      )}
      <Typography variant="body2" sx={{ fontSize: 13, color: tokens.faint }}>
        {[p ? `Session ${p.n}` : `Round ${sent.round} of ${ROUNDS}`, p ? `${p.files} ${p.files === 1 ? "file" : "files"}, +${p.added} −${p.removed}` : null, sent.state === "replayed" ? `Recorded replay${workspace === "demo" ? ", nothing billed" : ""}` : "Reviewed on its own diff"].filter(Boolean).join(" · ")}
      </Typography>
    </Box>
  );
}

/** A round tick or cross, the pop-up's one picture. */
function Badge({ ok }: { ok: boolean }) {
  return (
    <Box aria-hidden="true" sx={{ flex: "none", display: "inline-flex", width: 40, height: 40, borderRadius: "50%", alignItems: "center", justifyContent: "center", background: ok ? tierTints.skimFill : tierTints.lookFill, "& svg": { width: 22, height: 22 } }}>
      {ok ? <Tick color={tokens.skim} /> : <Cross color={tokens.look} />}
    </Box>
  );
}

const visuallyHidden = { position: "absolute", width: 1, height: 1, p: 0, m: "-1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", border: 0 } as const;

/** The three checks, each with a tick or a cross and what failed; then what they cleared. */
function Checks({ checks }: { checks: SendBackDone["checks"] }) {
  if (!checks) return <Typography variant="body2">Its own diff couldn't be checked: the run's diff after it wasn't read.</Typography>;
  const rows = [
    ["Fixed", "every flag it was sent for is gone", checks.fixed],
    ["No new flags", "the rules raise nothing new", checks.noNewFlags],
    ["Nothing else", "only the flagged files changed", checks.nothingElse],
  ] as const;
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "6px" }}>
      <Box component="ul" aria-label="The three checks" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "6px" }}>
        {rows.map(([name, hint, part]) => (
          <Box component="li" key={name} sx={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
            <Box sx={{ flex: "none", display: "inline-flex", width: 24, height: 24, borderRadius: "50%", alignItems: "center", justifyContent: "center", background: part.ok ? tierTints.skimFill : tierTints.lookFill }}>
              {part.ok ? <Tick color={tokens.skim} /> : <Cross color={tokens.look} />}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Box component="b" sx={{ fontSize: 14, color: part.ok ? tokens.skim : tokens["look-text"] }}>{name}</Box>
              <Typography variant="body2" component="span">: {part.ok ? hint : <Box component="span" sx={{ fontFamily: fonts.mono, overflowWrap: "anywhere" }}>{part.failed.join(", ")}</Box>}</Typography>
            </Box>
          </Box>
        ))}
      </Box>
      <Typography sx={{ color: checks.passed ? tokens.skim : tokens["look-text"], fontSize: 15 }}>
        {checks.passed ? "All three pass: the flags it was sent for are cleared." : "A check failed, so nothing was cleared and the card stays open."}
      </Typography>
    </Box>
  );
}
