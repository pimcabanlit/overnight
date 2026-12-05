import { useState, type ChangeEvent } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { standing } from "../../netlify/lib/standing.mts";
import { act, draftNote, type Card, type Decision as DecisionRow, type Mine, type Note, type SendBackDone } from "../lib/api.ts";
import { fonts, tierTints, tokens } from "../tokens.ts";

const h2 = { fontFamily: fonts.heading, fontWeight: 600, fontSize: 20, m: 0, color: tokens.ink } as const;
const NOTE_MAX = 2000;
const ROUNDS = 3;
const WHY_RULES: Record<string, string> = {
  off: "Drafted from the rules: the AI Gateway is off here.",
  cap: "Drafted from the rules: today's AI drafts for you are used.",
  unavailable: "Drafted from the rules: the model's draft didn't check out.",
};

/**
 * The decision (look-and-feel.md, A run: The decision, and Send back). Approve stays disabled, with the
 * reason beside it, until every flag is answered; Archive is a quiet text button; "Send back with a note"
 * opens the three steps: the note (drafted, then edited), the follow-up session, and the decision. Every
 * button is a person's click: nothing here acts on its own.
 */
export function Decision({
  workspace, card, mine, unanswered, onChanged,
}: {
  workspace: "demo" | "live";
  card: Card;
  mine: Mine | null;
  unanswered: number;
  onChanged: () => void;
}) {
  const [local, setLocal] = useState<DecisionRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [text, setText] = useState("");
  const [sent, setSent] = useState<SendBackDone | null>(null);
  const canAct = !!mine?.canAct;
  const decisions = [...local, ...(mine?.decisions ?? [])];
  const stand = standing(decisions, card.id, card.latestSessionId);
  const reviewed = card.kind === "reviewed" && card.state === "done" && !!card.tier;
  const rounds = workspace === "live" ? card.sendBacks : (mine?.sendBacks ?? []).filter((s) => s.state === "replayed").length + (sent ? 1 : 0);
  const roundsUsed = rounds >= ROUNDS;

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
      setText(res.body.note.text);
    } else setNotice(res.message);
  };
  const send = async () => {
    setBusy(true);
    setNotice(null);
    const res = await act<{ sendBack: SendBackDone }>({ workspace, action: "send_back", runId: card.id, note: text });
    setBusy(false);
    if (res.ok) {
      setSent(res.body.sendBack);
      setNote(null);
      onChanged();
    } else setNotice(res.message);
  };

  const approveWhy = !mine
    ? "Checking your answers…"
    : !canAct
      ? "Only the signed-in reviewer can decide here."
      : !reviewed
        ? "Only a finished, reviewed run can be approved."
        : unanswered > 0
          ? `Answer every flag before approving (${unanswered} open).`
          : "Overnight never merges or publishes. Approving records your decision.";

  return (
    <Box component="section" aria-labelledby="decision" sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <Typography id="decision" component="h2" sx={h2}>The decision</Typography>
      {stand === "voided" && (
        <Box role="note" sx={{ border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, borderRadius: "10px", p: "10px 14px" }}>
          <Typography sx={{ color: tokens["one-text"] }}>A new session arrived after your approval. Look again.</Typography>
        </Box>
      )}
      {stand === "approved" || stand === "archived" ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: "4px", p: "12px 14px", borderRadius: "10px", border: `1px solid ${tokens.line}`, background: tierTints.skimFill }}>
          <Typography sx={{ color: tokens.skim, fontWeight: 600 }}>{stand === "approved" ? "Approved." : "Archived."}</Typography>
          <Typography variant="body2">
            {stand === "approved" ? "Recorded with who, when and the session it covers. Overnight never merges or publishes." : "Recorded. It leaves the morning; nothing changes on Netlify."}
            {workspace === "demo" ? " Kept for you only." : ""}
          </Typography>
        </Box>
      ) : (
        <>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
            <Button variant="contained" disabled={!canAct || !reviewed || unanswered > 0 || busy} onClick={() => decide("approve")} aria-describedby="approve-why">Approve</Button>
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

      {canAct && reviewed && stand !== "archived" && (
        <Box component="section" aria-labelledby="send-back" sx={{ display: "flex", flexDirection: "column", gap: "10px", pt: "6px", borderTop: `1px solid ${tokens.line}` }}>
          <Typography id="send-back" component="h3" sx={{ ...h2, fontSize: 17 }}>Send back</Typography>
          <Box component="ol" aria-label="Steps" sx={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", m: 0, p: 0, listStyle: "none", fontSize: 13, color: tokens.muted }}>
            {["Draft the note", "Review the follow-up", "Decide"].map((s, i) => {
              const step = sent ? 1 : 0;
              return (
                <Box component="li" key={s} aria-current={i === step ? "step" : undefined} sx={{ color: i === step ? tokens.ink : i < step ? tokens.skim : tokens.muted, fontWeight: i === step ? 600 : 400 }}>
                  {i + 1}. {s}
                </Box>
              );
            })}
          </Box>

          {roundsUsed && !sent ? (
            <Typography sx={{ color: tokens["one-text"] }}>Three rounds: step back and rethink the approach.</Typography>
          ) : sent ? (
            <FollowUp sent={sent} workspace={workspace} />
          ) : note ? (
            <Box sx={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <Box component="label" htmlFor="note" sx={{ fontSize: 14, fontWeight: 600, color: tokens.ink }}>The note to the agent</Box>
              <Typography variant="body2" id="note-source">
                {note.source === "ai" ? `Drafted through AI Gateway from ${note.flagIds.length} open ${note.flagIds.length === 1 ? "flag" : "flags"}. Yours to edit.` : `${WHY_RULES[note.why ?? "off"]} Yours to edit.`}
              </Typography>
              <Box component="ul" aria-label="Flags it cites" sx={{ display: "flex", flexWrap: "wrap", gap: "6px", m: 0, p: 0, listStyle: "none" }}>
                {note.classes.map((c) => (
                  <Box component="li" key={c.ruleId} sx={{ fontFamily: fonts.mono, fontSize: 12, px: "8px", py: "3px", borderRadius: "999px", border: `1px solid ${tokens.line}`, color: tokens.body }}>
                    {c.ruleId}{c.refs.length > 1 ? ` ×${c.refs.length}` : ""}
                  </Box>
                ))}
              </Box>
              <Box
                component="textarea"
                id="note"
                aria-describedby="note-source note-count"
                value={text}
                maxLength={NOTE_MAX}
                rows={9}
                onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
                sx={{ width: "100%", boxSizing: "border-box", p: "10px 12px", borderRadius: "8px", border: `1px solid ${tokens.line}`, background: tokens.inset, color: tokens.ink, font: "inherit", fontFamily: fonts.mono, fontSize: 13, lineHeight: 1.5, resize: "vertical" }}
              />
              <Typography id="note-count" variant="body2">{text.length} of {NOTE_MAX.toLocaleString()} characters.</Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
                <Button variant="contained" disabled={busy || !text.trim() || (workspace === "live" && mine?.sendBacksOn === false)} onClick={send}>
                  Send back to {card.agent ? card.agent.charAt(0).toUpperCase() + card.agent.slice(1) : "the agent"}
                </Button>
                <Button variant="text" disabled={busy} onClick={() => setNote(null)}>Cancel</Button>
              </Box>
              <Typography variant="body2">
                {workspace === "demo"
                  ? "In the demo this plays a recorded real session. Nothing is billed."
                  : mine?.sendBacksOn === false
                    ? "Real send-backs are off in this workspace, so nothing can be sent."
                    : `Round ${rounds + 1} of ${ROUNDS}. ${mine?.sendBacksLeft ?? 0} ${mine?.sendBacksLeft === 1 ? "send-back" : "send-backs"} left today. This starts a real session, which bills credits.`}
              </Typography>
            </Box>
          ) : (
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
              <Button variant="outlined" disabled={busy} onClick={draft}>Send back with a note</Button>
              <Typography variant="body2">Drafts a note naming each open flag and its lines. Nothing is sent until you press Send back.</Typography>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}

function FollowUp({ sent, workspace }: { sent: SendBackDone; workspace: "demo" | "live" }) {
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
      <Typography variant="body2">
        {workspace === "demo" ? "A real session from the seeding, played back for you; nothing was started or billed. " : ""}
        Its three checks (fixed, no new flags, nothing else) arrive with the next update.
      </Typography>
    </Box>
  );
}
