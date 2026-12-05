import { useEffect, useState, type ReactNode } from "react";
import { Link as RouterLink, useParams, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Kicker, Panel } from "../components/bits.tsx";
import { fonts, tierTints, tokens } from "../tokens.ts";

// "What we sent" (look-and-feel.md, What we sent): one card per AI Gateway call, with exactly what it
// carried, and the run's review stamp (Phase 3, task 4). Every value comes from /api/runs/:id/sent or
// /api/sent, which read the gateway_calls rows; all text is shown through React, never as markup.

type Sent = { user?: string; refused?: true; diffHash?: string; filesSent?: string[]; filesLeftOut?: string[]; filesNotSent?: string[] };
type Call = {
  id: string;
  purpose: string;
  provider: string;
  model: string;
  promptVersion: string;
  inputTokens: number | null;
  outputTokens: number | null;
  credits: number | null;
  ms: number | null;
  outcome: string;
  createdAt: string;
  shared: boolean;
  runId: string | null;
  runTitle?: string | null;
  sent: Sent;
};
type Stamp = {
  reviewedAt: string;
  session: { netlifySessionId: string; n: number } | null;
  diffHash: string | null;
  rulesVersion: string | null;
  fullyRead: boolean;
  filesRead: string[];
  filesLeftOut: string[];
  filesNotSent: string[];
  writer: { provider: string; model: string } | null;
  auditor: { provider: string; model: string } | null;
  credits: number;
  notChecked: string[];
};
type RunBody = { run: { id: string; title: string; state: string; tier: string | null }; stamp: Stamp | null; calls: Call[] };
type MorningBody = { calls: Call[] };
type Loaded<T> = { state: "loading" } | { state: "failed"; notFound: boolean } | { state: "ok"; body: T };

const OUTCOMES: Record<string, string> = {
  ok: "Answered",
  schema_failed: "Answer didn't check out",
  timeout: "Timed out",
  error: "Error",
  refused_budget: "Not sent: today's AI budget was spent",
};
const PURPOSES: Record<string, string> = { summary: "Summary", audit: "Audit", note: "Send-back note", selfcheck: "Self-check", try: "Try your own diff" };

function useJson<T>(url: string): Loaded<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ state: "loading" });
  useEffect(() => {
    let live = true;
    setLoaded({ state: "loading" });
    fetch(url, { headers: { accept: "application/json" } })
      .then(async (res) => {
        const isJson = (res.headers.get("content-type") ?? "").includes("application/json");
        if (!res.ok || !isJson) throw Object.assign(new Error("failed"), { notFound: res.status === 404 });
        return (await res.json()) as T;
      })
      .then((body) => live && setLoaded({ state: "ok", body }))
      .catch((e: { notFound?: boolean }) => live && setLoaded({ state: "failed", notFound: !!e.notFound }));
    return () => {
      live = false;
    };
  }, [url]);
  return loaded;
}

const Mono = ({ children }: { children: ReactNode }) => (
  <Box component="code" sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.body, overflowWrap: "anywhere" }}>
    {children}
  </Box>
);

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
      <Box component="dt" sx={{ fontSize: 12, color: tokens.muted, textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</Box>
      <Box component="dd" sx={{ m: 0, fontSize: 14, color: tokens.body, overflowWrap: "anywhere" }}>{children}</Box>
    </Box>
  );
}

const credits = (n: number | null) => (n === null ? "–" : `${n.toFixed(4)} credits`);
const tokensOf = (c: Call) => (c.inputTokens === null ? "–" : `${c.inputTokens.toLocaleString()} in, ${(c.outputTokens ?? 0).toLocaleString()} out`);

function FileList({ title, files, tone }: { title: string; files: string[]; tone?: string }) {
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

function StampPanel({ stamp }: { stamp: Stamp }) {
  return (
    <Panel label="What this review read">
      <Typography component="h2" sx={{ fontFamily: fonts.heading, fontWeight: 600, fontSize: 20, m: 0 }}>What this review read</Typography>
      <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "10px 18px" }}>
        <Fact label="Session">{stamp.session ? <Mono>#{stamp.session.n} · {stamp.session.netlifySessionId}</Mono> : "–"}</Fact>
        <Fact label="Diff">{stamp.diffHash ? <Mono>{stamp.diffHash.slice(0, 12)}</Mono> : "No changes"}</Fact>
        <Fact label="Rules">{stamp.rulesVersion ? <Mono>version {stamp.rulesVersion}</Mono> : "–"}</Fact>
        <Fact label="Writer">{stamp.writer ? <Mono>{stamp.writer.provider} · {stamp.writer.model}</Mono> : "Not yet"}</Fact>
        <Fact label="Auditor">{stamp.auditor ? <Mono>{stamp.auditor.provider} · {stamp.auditor.model}</Mono> : "Not yet"}</Fact>
        <Fact label="Cost">{credits(stamp.credits)}</Fact>
      </Box>
      {!stamp.fullyRead && (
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
    </Panel>
  );
}

function Status({ children }: { children: ReactNode }) {
  return (
    <Box role="status" sx={{ border: `1px dashed ${tokens.line}`, borderRadius: "10px", p: "14px 16px", background: tokens.inset }}>
      <Typography variant="body2">{children}</Typography>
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
      <Kicker>What we sent · {workspace === "demo" ? "demo workspace" : "live workspace"}</Kicker>
      <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>
        {run ? `Every AI Gateway call for “${run.run.title || "this run"}”` : `Every AI Gateway call${id ? " for this run" : ""}`}
      </Typography>
      <Typography>The exact data each model received, the model, the tokens and the credits, with secrets shown as redacted and excluded files never sent.</Typography>
      {loaded.state === "loading" && <Status>Loading what was sent…</Status>}
      {loaded.state === "failed" && <Status>{loaded.notFound ? "There's no such run in this workspace." : "Couldn't load what was sent. Try again in a moment."}</Status>}
      {run?.stamp && <StampPanel stamp={run.stamp} />}
      {loaded.state === "ok" && calls.length === 0 && <Status>No AI Gateway call has been made {id ? "for this run" : "in this workspace"} yet.</Status>}
      {calls.map((c) => (
        <CallCard key={c.id} call={c} withText={!!id} workspace={workspace} />
      ))}
    </>
  );
}
