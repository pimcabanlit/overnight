import { Link as RouterLink, useParams, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import { lead, NextStep } from "../components/bits.tsx";
import { credits, Fact, FileList, Mono, Status } from "../components/review.tsx";
import { useJson, type ReviewStamp } from "../lib/api.ts";
import { GatewayList, ModelName, PURPOSES, type GatewayCall } from "../components/GatewayList.tsx";
import { fonts, tokens } from "../tokens.ts";

// The AI Gateway page (look-and-feel.md, AI Gateway): the workspace's calls as a list (GatewayList), and a
// run's own page with one card per call, exactly what it carried, and the run's review stamp (Phase 3, task 4). Every value comes from /api/runs/:id/sent or
// /api/sent, which read the gateway_calls rows; all text is shown through React, never as markup.

type Sent = { user?: string; refused?: true; diffHash?: string; filesSent?: string[]; filesLeftOut?: string[]; filesNotSent?: string[] };
type Call = GatewayCall & { sent: Sent };
type RunBody = { run: { id: string; title: string; state: string; tier: string | null }; stamp: ReviewStamp | null; calls: Call[] };
type MorningBody = { calls: Call[] };

const OUTCOMES: Record<string, string> = {
  ok: "Answered",
  schema_failed: "Answer didn't check out",
  timeout: "Timed out",
  error: "Error",
  refused_budget: "Not sent: today's AI budget was spent",
};




const tokensOf = (c: Call) => (c.inputTokens === null ? "–" : `${c.inputTokens.toLocaleString()} in, ${(c.outputTokens ?? 0).toLocaleString()} out`);


function CallCard({ call, withText, workspace }: { call: Call; withText: boolean; workspace: string }) {
  const refused = call.outcome === "refused_budget";
  return (
    <Box component="article" aria-label={`${PURPOSES[call.purpose] ?? call.purpose} call`} sx={{ border: `1px solid ${tokens.line}`, borderRadius: "20px", background: tokens.surface, p: "18px 20px", display: "flex", flexDirection: "column", gap: "12px", minWidth: 0 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "8px 14px" }}>
        <Typography component="h2" sx={{ fontFamily: fonts.heading, fontWeight: 500, fontSize: 20, m: 0 }}>{PURPOSES[call.purpose] ?? call.purpose}</Typography>
        <Box component="span" sx={{ display: "inline-flex", alignItems: "center", px: "10px", py: "2px", borderRadius: "999px", border: `1.5px solid ${call.outcome === "ok" ? tokens.skim : tokens.look}`, fontSize: 13, color: call.outcome === "ok" ? tokens.skim : tokens["look-text"] }}>{OUTCOMES[call.outcome] ?? call.outcome}</Box>
        {call.shared && <Box component="span" sx={{ fontSize: 13, color: tokens.muted }}>Reused: made for another run with the same diff</Box>}
      </Box>
      {call.runTitle !== undefined && call.runId && (
        <Typography variant="body2">
          For <Link component={RouterLink} to={`/runs/${call.runId}/sent?workspace=${workspace}`}>{call.runTitle || "a run"}</Link>
        </Typography>
      )}
      {/* Three even columns, so cards side by side line up row for row (Pim, Dec 8). */}
      <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(3, minmax(0, 1fr))" }, gap: "10px 18px", "& > :first-of-type": { gridColumn: "span 2" } }}>
        <Fact label="Model"><Mono>{call.provider} · <ModelName model={call.model} /></Mono></Fact>
        <Fact label="Prompt"><Mono>{call.promptVersion}</Mono></Fact>
        <Fact label="Tokens">{tokensOf(call)}</Fact>
        <Fact label="Cost">{credits(call.credits)}</Fact>
        <Fact label="Time">{call.ms === null ? "–" : `${(call.ms / 1000).toFixed(1)} s`}</Fact>
        <Fact label="When"><time dateTime={call.createdAt}>{new Date(call.createdAt).toLocaleString()}</time></Fact>
      </Box>
      {withText && (refused ? (
        <Typography variant="body2">Nothing was sent: the call would have passed today's AI budget.</Typography>
      ) : (
        <>
          <Box component="pre" tabIndex={0} aria-label="The data sent, exactly" sx={{ m: 0, p: "12px 14px", background: tokens.inset, border: `1px solid ${tokens.line}`, borderRadius: "8px", fontFamily: fonts.mono, fontSize: 12.5, lineHeight: 1.55, color: tokens.body, height: 420, overflow: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {call.sent.user ?? ""}
          </Box>
          <Typography variant="body2" sx={{ color: tokens.muted }}>
            Above, exactly the data the model received; the instructions around it are the prompt <Mono>{call.promptVersion}</Mono> in the repo's <Mono>prompts/</Mono>. Secrets show as <Mono>[redacted: secret]</Mono>.
          </Typography>
          <FileList title="Not sent (excluded paths and lock files)" files={call.sent.filesNotSent ?? []} />
          <FileList title="Left out (over the size cap)" files={call.sent.filesLeftOut ?? []} tone={tokens["one-text"]} />
        </>
      ))}
    </Box>
  );
}



const stepLabel = { fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", color: tokens.one } as const;
const stepCard = { background: tokens.surface, border: `1px solid ${tokens.line}`, borderRadius: "20px", p: "18px 20px", display: "flex", flexDirection: "column", gap: "10px", minWidth: 0 } as const;

/** One model's step: its model and prompt, tokens in and out as bars on the run's scale, and its credits. */
function ModelStep({ n, title, call, max }: { n: number; title: string; call: Call | undefined; max: number }) {
  const w = (v: number | null) => `${max > 0 ? Math.max(2, Math.round((100 * (v ?? 0)) / max)) : 0}%`;
  return (
    <Box component="li" sx={stepCard}>
      <Box sx={stepLabel}>{n} · {title}</Box>
      {call ? (
        <>
          <Mono><ModelName model={call.model} /> · {call.promptVersion}</Mono>
          <Box aria-hidden="true" sx={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <Box sx={{ height: 8, borderRadius: "999px", background: tokens.primary, width: w(call.inputTokens) }} />
            <Box sx={{ height: 8, borderRadius: "999px", background: tokens.skim, width: w(call.outputTokens) }} />
          </Box>
          <Typography variant="body2">{tokensOf(call)}</Typography>
          <Box sx={{ mt: "auto", fontFamily: fonts.heading, fontWeight: 200, fontSize: 34, lineHeight: 1, color: tokens.ink }}>
            {call.credits === null ? "–" : call.credits.toFixed(3)} <Box component="span" sx={{ fontSize: 15, fontWeight: 400, color: tokens.muted }}>credits</Box>
          </Box>
        </>
      ) : (
        <Typography variant="body2">No call yet.</Typography>
      )}
    </Box>
  );
}

/** "Where the diff went" (Night Chart): the files, the rules, the writer and the auditor, in four steps. */
function DiffFlow({ stamp, calls }: { stamp: ReviewStamp; calls: Call[] }) {
  const sent = [...new Set(stamp.filesRead)];
  const kept = [...new Set([...stamp.filesNotSent, ...stamp.filesLeftOut])];
  const writer = calls.find((c) => c.purpose === "summary" && c.outcome === "ok") ?? calls.find((c) => c.purpose === "summary");
  const auditor = calls.find((c) => c.purpose === "audit" && c.outcome === "ok") ?? calls.find((c) => c.purpose === "audit");
  const max = Math.max(0, ...[writer, auditor].flatMap((c) => (c ? [c.inputTokens ?? 0, c.outputTokens ?? 0] : [])));
  const fileDot = (on: boolean) => ({ width: 10, height: 10, flex: "none", borderRadius: "50%", boxSizing: "border-box", ...(on ? { background: tokens.skim } : { border: `1.5px solid ${tokens.faint}` }) }) as const;
  return (
    <Box component="section" aria-labelledby="flow-h" sx={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <Typography component="h2" id="flow-h" variant="h2">Where the diff went</Typography>
      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "14px" }}>
        <Box component="li" sx={stepCard}>
          <Box sx={stepLabel}>1 · The diff</Box>
          <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "6px" }}>
            {sent.map((f) => <Box component="li" key={f} sx={{ display: "flex", gap: "8px", alignItems: "center", minWidth: 0 }}><Box component="span" aria-hidden="true" sx={fileDot(true)} /><Mono>{f}</Mono></Box>)}
            {kept.map((f) => <Box component="li" key={f} sx={{ display: "flex", gap: "8px", alignItems: "center", minWidth: 0, "& code": { color: tokens.faint } }}><Box component="span" aria-hidden="true" sx={fileDot(false)} /><Mono>{f}</Mono><Box component="span" sx={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)" }}>(kept back)</Box></Box>)}
          </Box>
          <Typography variant="body2" sx={{ mt: "auto" }}>● sent · ○ kept back (excluded path, lock file or over the size cap)</Typography>
        </Box>
        <Box component="li" sx={stepCard}>
          <Box sx={stepLabel}>2 · The rules</Box>
          <Box sx={{ fontFamily: fonts.heading, fontWeight: 200, fontSize: 52, lineHeight: 0.95, color: tokens.ink }}>
            {sent.length + kept.length} <Box component="span" sx={{ fontSize: 18, fontWeight: 400, color: tokens.muted }}>{sent.length + kept.length === 1 ? "file read" : "files read"}</Box>
          </Box>
          <Typography variant="body2">{stamp.rulesVersion ? `Rules version ${stamp.rulesVersion}, ` : ""}no AI and no credits. Every file, sent or kept back, is read by the rules.</Typography>
        </Box>
        <ModelStep n={3} title="The writer" call={writer} max={max} />
        <ModelStep n={4} title="The auditor" call={auditor} max={max} />
      </Box>
    </Box>
  );
}

export function Sent() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const workspace = params.get("workspace") === "live" ? "live" : "demo";
  const url = id ? `/api/runs/${encodeURIComponent(id)}/sent?workspace=${workspace}` : `/api/sent?workspace=${workspace}`;
  const loaded = useJson<RunBody | MorningBody>(url);
  const run = loaded.state === "ok" && "run" in loaded.body ? (loaded.body as RunBody) : null;
  const calls = loaded.state === "ok" ? loaded.body.calls : [];
  return (
    <>
      <Box sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <Typography variant="h1">
        {run ? `AI Gateway calls for “${run.run.title || "this run"}”` : id ? "AI Gateway calls for this run" : "Gateway Log"}
      </Typography>
      <Typography sx={lead}>
        {id
          ? "The exact data each model received, the model, the tokens and the credits, with secrets shown as redacted and excluded files never sent."
          : `Every call to AI Gateway in the ${workspace} workspace. Open a run to see exactly what each model received, with secrets redacted.`}
      </Typography>
      </Box>
      {id && (
        <Typography variant="body2">
          <Link component={RouterLink} to={workspace === "live" ? "/sent?workspace=live" : "/sent"}>← Every AI Gateway call</Link>
        </Typography>
      )}
      {loaded.state === "loading" && <Status>Loading what was sent…</Status>}
      {loaded.state === "failed" && <Status>{loaded.notFound ? "There's no such run in this workspace." : "Couldn't load what was sent. Try again in a moment."}</Status>}
      {run?.stamp && <DiffFlow stamp={run.stamp} calls={calls as Call[]} />}
      {/* What the review read stays on the run's Session tab; here the diagram and the calls say it (Pim, Dec 8). */}
      {loaded.state === "ok" && calls.length === 0 && <Status>No AI Gateway call has been made {id ? "for this run" : "in this workspace"} yet.</Status>}
      {id ? (
        calls.length > 0 && (
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: "18px", alignItems: "stretch" }}>
            {calls.map((c) => <CallCard key={c.id} call={c} withText workspace={workspace} />)}
          </Box>
        )
      ) : calls.length > 0 && <GatewayList calls={calls} workspace={workspace} />}
      {!id && workspace === "demo" && calls.length > 0 && (
        <NextStep
          label="Extras"
          action={
            <>
              <Button component={RouterLink} to="/try" variant="outlined">Try your diff</Button>
              <Button component={RouterLink} to="/self-check" variant="outlined">Self-check</Button>
            </>
          }
        >
          That's the morning, from the first flag to the last call it cost. Paste a diff of your own, or see how the prompts score.
        </NextStep>
      )}
    </>
  );
}
