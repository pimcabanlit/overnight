import { Link as RouterLink, useParams, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { credits, Fact, FileList, Mono, StampPanel, Status } from "../components/review.tsx";
import { useJson, type ReviewStamp } from "../lib/api.ts";
import { GatewayList, PURPOSES, type GatewayCall } from "../components/GatewayList.tsx";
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
    <Box component="article" aria-label={`${PURPOSES[call.purpose] ?? call.purpose} call`} sx={{ border: `1px solid ${tokens.line}`, borderRadius: "12px", background: tokens.surface, p: "16px 18px", display: "flex", flexDirection: "column", gap: "12px", minWidth: 0 }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "8px 14px" }}>
        <Typography component="h2" sx={{ fontFamily: fonts.heading, fontWeight: 600, fontSize: 20, m: 0 }}>{PURPOSES[call.purpose] ?? call.purpose}</Typography>
        <Box component="span" sx={{ fontSize: 13, color: call.outcome === "ok" ? tokens.skim : tokens["look-text"] }}>{OUTCOMES[call.outcome] ?? call.outcome}</Box>
        {call.shared && <Box component="span" sx={{ fontSize: 13, color: tokens.muted }}>Reused: made for another run with the same diff</Box>}
      </Box>
      {call.runTitle !== undefined && call.runId && (
        <Typography variant="body2">
          For <Link component={RouterLink} to={`/runs/${call.runId}/sent?workspace=${workspace}`}>{call.runTitle || "a run"}</Link>
        </Typography>
      )}
      <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(150px, 100%), 1fr))", gap: "10px 18px" }}>
        <Fact label="Model"><Mono>{call.provider} · {call.model}</Mono></Fact>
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
          <Box component="pre" tabIndex={0} aria-label="The data sent, exactly" sx={{ m: 0, p: "12px 14px", background: tokens.inset, border: `1px solid ${tokens.line}`, borderRadius: "8px", fontFamily: fonts.mono, fontSize: 12.5, lineHeight: 1.55, color: tokens.body, maxHeight: 420, overflow: "auto", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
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
      <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>
        {run ? `AI Gateway calls for “${run.run.title || "this run"}”` : id ? "AI Gateway calls for this run" : "AI Gateway"}
      </Typography>
      <Typography sx={{ maxWidth: 760 }}>
        {id
          ? "The exact data each model received, the model, the tokens and the credits, with secrets shown as redacted and excluded files never sent."
          : `Every call to AI Gateway in the ${workspace} workspace. Open a run to see exactly what each model received, with secrets redacted.`}
      </Typography>
      {id && (
        <Typography variant="body2">
          <Link component={RouterLink} to={workspace === "live" ? "/sent?workspace=live" : "/sent"}>← Every AI Gateway call</Link>
        </Typography>
      )}
      {loaded.state === "loading" && <Status>Loading what was sent…</Status>}
      {loaded.state === "failed" && <Status>{loaded.notFound ? "There's no such run in this workspace." : "Couldn't load what was sent. Try again in a moment."}</Status>}
      {run?.stamp && <StampPanel stamp={run.stamp} />}
      {loaded.state === "ok" && calls.length === 0 && <Status>No AI Gateway call has been made {id ? "for this run" : "in this workspace"} yet.</Status>}
      {id ? calls.map((c) => <CallCard key={c.id} call={c} withText workspace={workspace} />) : calls.length > 0 && <GatewayList calls={calls} workspace={workspace} />}
    </>
  );
}
