import { useMemo, type ChangeEvent, type ReactNode } from "react";
import { Link as RouterLink, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { Cross, Tick, Warn } from "./review.tsx";
import { fonts, tokens } from "../tokens.ts";

// The AI Gateway page as a list (look-and-feel.md, AI Gateway; Pim's mock of Dec 6): the morning's totals,
// then one row per run (its summary and audit together) or per call, with filters. Each run's row opens its
// own page of calls, which carries the exact text each model received. Titles are React text.

export type GatewayCall = {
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
};

export const PURPOSES: Record<string, string> = { summary: "Summary", audit: "Audit", note: "Send-back note", selfcheck: "Self-check", try: "Try your own diff", briefing: "Briefing" };
/** What a call with no run was for, as a row's title. */
const NO_RUN: Record<string, string> = { briefing: "This morning's briefing", try: "Try your own diff", selfcheck: "The self-check", note: "A send-back note" };

/** The order purposes are named in a run's row: what the writer made before what the auditor checked. */
const ORDER = ["summary", "audit", "note", "briefing", "selfcheck", "try"];

const sumOf = (cs: GatewayCall[], f: (c: GatewayCall) => number | null) => cs.reduce((s, c) => s + (f(c) ?? 0), 0);
const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const when = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const hidden = { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" } as const;

type Status = "ok" | "failed" | "refused";
/** A group is answered when each of its purposes got an answer; refused when nothing was sent at all. */
function statusOf(cs: GatewayCall[]): Status {
  if (cs.every((c) => c.outcome === "refused_budget")) return "refused";
  const purposes = [...new Set(cs.map((c) => c.purpose))];
  return purposes.every((p) => cs.some((c) => c.purpose === p && c.outcome === "ok")) ? "ok" : "failed";
}
const STATUS_WORDS: Record<Status, string> = { ok: "Answered", failed: "An answer didn't check out", refused: "Not sent: today's AI budget was spent" };
function StatusIcon({ status }: { status: Status }) {
  return (
    <Box sx={{ position: "relative", gridColumn: 1, gridRow: "1 / span 2", alignSelf: "start", mt: "3px", display: "inline-flex" }}>
      {status === "ok" ? <Tick color={tokens.skim} /> : status === "failed" ? <Cross color={tokens.look} /> : <Warn color={tokens.one} />}
      <Box component="span" sx={hidden}>{STATUS_WORDS[status]}</Box>
    </Box>
  );
}

type Group = { key: string; title: string; runId: string | null; calls: GatewayCall[] };
function groupsOf(calls: GatewayCall[]): Group[] {
  const out: Group[] = [];
  for (const c of calls) {
    const key = c.runId ?? `none:${c.purpose}`;
    let g = out.find((x) => x.key === key);
    if (!g) out.push((g = { key, title: c.runId ? c.runTitle || "Untitled run" : (NO_RUN[c.purpose] ?? PURPOSES[c.purpose] ?? c.purpose), runId: c.runId, calls: [] }));
    g.calls.push(c);
  }
  return out;
}

const COLS = { xs: "22px minmax(0, 1fr) auto", md: "22px minmax(0, 1fr) 150px 90px 64px" } as const;
const numSx = { gridRow: "1 / span 2", alignSelf: "center", textAlign: "right", fontFamily: fonts.mono, fontSize: 13, color: tokens.body } as const;
const wide = { display: { xs: "none", md: "block" } } as const;

function Purpose({ p }: { p: string }) {
  return <Box component="span" sx={{ mr: "6px", fontSize: 12, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: tokens.muted }}>{PURPOSES[p] ?? p}</Box>;
}

function Row({ status, title, href, meta, tokensIn, tokensOut, cost, last }: { status: Status; title: ReactNode; href: string | null; meta: ReactNode; tokensIn: number; tokensOut: number; cost: number; last: string }) {
  return (
    <Box component="li" sx={{ display: "grid", gridTemplateColumns: COLS, gap: "4px 16px", alignItems: "center", p: "12px 18px", borderTop: `1px solid ${tokens.raised}`, "&:first-of-type": { borderTop: 0 }, "&:hover": { background: tokens.raised } }}>
      <StatusIcon status={status} />
      <Box sx={{ gridColumn: 2, gridRow: 1, minWidth: 0, fontWeight: 600, color: status === "failed" ? tokens["look-text"] : tokens.ink, overflow: "hidden", textOverflow: { md: "ellipsis" }, whiteSpace: { md: "nowrap" }, overflowWrap: "anywhere" }}>
        {href ? <Box component={RouterLink} to={href} sx={{ color: "inherit", textDecoration: "none", "&:hover": { textDecoration: "underline" } }}>{title}</Box> : title}
      </Box>
      <Box sx={{ gridColumn: 2, gridRow: 2, display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "0 10px", fontSize: 13, color: tokens.muted }}>{meta}</Box>
      <Box sx={{ ...numSx, ...wide, gridColumn: 3 }}>{k(tokensIn)} → {k(tokensOut)}</Box>
      <Box sx={{ ...numSx, gridColumn: { xs: 3, md: 4 } }}>{cost.toFixed(3)}</Box>
      <Box sx={{ ...numSx, ...wide, gridColumn: 5 }}>{last}</Box>
    </Box>
  );
}

const Dot = () => <Box component="span" aria-hidden="true" sx={{ opacity: 0.5 }}>·</Box>;

function Filter({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <Box component="label" sx={{ position: "relative", display: "inline-flex", alignItems: "center", gap: "6px", fontSize: 14, color: tokens.muted }}>
      <Box component="span" sx={hidden}>{label}</Box>
      <Box
        component="select"
        value={value}
        onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
        sx={{ font: "inherit", fontSize: 14, color: value ? tokens.ink : tokens.muted, background: tokens.raised, border: `1px solid ${value ? tokens.line : "transparent"}`, borderRadius: "6px", minHeight: 32, maxWidth: 220, px: "6px", cursor: "pointer", "&:hover": { color: tokens.ink } }}
      >
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Box>
    </Box>
  );
}

export function GatewayList({ calls, workspace }: { calls: GatewayCall[]; workspace: "demo" | "live" }) {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "calls" ? "calls" : "runs";
  const purpose = params.get("purpose") ?? "";
  const model = params.get("model") ?? "";
  const run = params.get("run") ?? "";
  const sort = params.get("sort") ?? "newest";
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const modelOf = (c: GatewayCall) => `${c.provider} · ${c.model}`;
  const purposes = [...new Set(calls.map((c) => c.purpose))];
  const models = [...new Set(calls.map(modelOf))];
  const runs = groupsOf(calls).map((g) => [g.key, g.title] as [string, string]);
  const shown = useMemo(() => {
    const list = calls.filter((c) => (!purpose || c.purpose === purpose) && (!model || modelOf(c) === model) && (!run || (c.runId ?? `none:${c.purpose}`) === run));
    const at = (c: GatewayCall) => Date.parse(c.createdAt);
    return [...list].sort(sort === "oldest" ? (a, b) => at(a) - at(b) : sort === "credits" ? (a, b) => (b.credits ?? 0) - (a.credits ?? 0) : (a, b) => at(b) - at(a));
  }, [calls, purpose, model, run, sort]);
  const groups = groupsOf(shown);
  if (sort === "credits") groups.sort((a, b) => sumOf(b.calls, (c) => c.credits) - sumOf(a.calls, (c) => c.credits));

  const answered = calls.filter((c) => c.outcome === "ok").length;
  const notOk = calls.filter((c) => c.outcome !== "ok" && c.outcome !== "refused_budget").length;
  const refused = calls.filter((c) => c.outcome === "refused_budget").length;
  const providers = new Set(calls.filter((c) => c.outcome !== "refused_budget").map((c) => c.provider)).size;
  const runHref = (id: string) => `/runs/${id}/sent?workspace=${workspace}`;
  const total = (n: number, label: string) => (
    <Box component="span" sx={{ fontSize: 14, color: tokens.muted }}>
      <Box component="b" sx={{ mr: "6px", fontFamily: fonts.heading, fontSize: 18, fontWeight: 700, color: tokens.ink }}>{n.toLocaleString()}</Box>{label}
    </Box>
  );

  return (
    <>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "8px 28px" }}>
        {total(calls.length, calls.length === 1 ? "call" : "calls")}
        <Box component="span" sx={{ fontSize: 14, color: tokens.muted }}>
          <Box component="b" sx={{ mr: "6px", fontFamily: fonts.heading, fontSize: 18, fontWeight: 700, color: tokens.ink }}>{sumOf(calls, (c) => c.credits).toFixed(2)}</Box>credits
        </Box>
        <Box component="span" sx={{ fontSize: 14, color: tokens.muted }}>
          <Box component="b" sx={{ mr: "6px", fontFamily: fonts.heading, fontSize: 18, fontWeight: 700, color: tokens.ink }}>{k(sumOf(calls, (c) => c.inputTokens))} → {k(sumOf(calls, (c) => c.outputTokens))}</Box>tokens
        </Box>
        <Box component="span" sx={{ fontSize: 14, color: tokens.muted }}>
          <Box component="b" sx={{ mr: "6px", fontFamily: fonts.heading, fontSize: 18, fontWeight: 700, color: tokens.ink }}>{answered}</Box>
          answered{notOk ? `, ${notOk} didn't check out` : ""}{refused ? `, ${refused} not sent (budget)` : ""}
        </Box>
        {providers > 0 && total(providers, `${providers === 1 ? "provider" : "providers"}, through AI Gateway`)}
      </Box>

      <Box component="section" aria-label="AI Gateway calls" sx={{ border: `1px solid ${tokens.line}`, borderRadius: "12px", overflow: "hidden", background: tokens.surface }}>
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 22px", px: "18px", py: "4px", background: tokens.raised, borderBottom: `1px solid ${tokens.line}` }}>
          <Tabs
            value={view}
            onChange={(_, v: string) => set("view", v === "calls" ? "calls" : "")}
            aria-label="Show the calls"
            sx={{ minHeight: 44, "& .MuiTabs-indicator": { background: tokens.primary, height: 3 } }}
          >
            {(["runs", "calls"] as const).map((v) => (
              <Tab
                key={v}
                value={v}
                label={
                  <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                    {v === "runs" ? "By run" : "Every call"}
                    <Box component="span" sx={{ minWidth: 22, px: "7px", borderRadius: "999px", background: tokens.surface, fontFamily: fonts.mono, fontSize: 12, lineHeight: "20px", color: tokens.body }}>{v === "runs" ? groups.length : shown.length}</Box>
                  </Box>
                }
                sx={{ minHeight: 44, minWidth: 0, px: "4px", mr: "14px", textTransform: "none", fontFamily: fonts.body, fontSize: 14, fontWeight: 600, color: tokens.muted, "&.Mui-selected": { color: tokens.ink } }}
              />
            ))}
          </Tabs>
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 14px", pl: { md: "22px" }, borderLeft: { md: `1px solid ${tokens.line}` } }}>
            <Filter label="Purpose" value={purpose} onChange={(v) => set("purpose", v)} options={[["", "Purpose: all"], ...purposes.map((p) => [p, PURPOSES[p] ?? p] as [string, string])]} />
            <Filter label="Model" value={model} onChange={(v) => set("model", v)} options={[["", "Model: all"], ...models.map((m) => [m, m] as [string, string])]} />
            <Filter label="Run" value={run} onChange={(v) => set("run", v)} options={[["", "Run: all"], ...runs]} />
            <Filter label="Sort" value={sort === "newest" ? "" : sort} onChange={(v) => set("sort", v)} options={[["", "Newest"], ["oldest", "Oldest"], ["credits", "Most credits"]]} />
          </Box>
        </Box>
        <Box aria-hidden="true" sx={{ display: "grid", gridTemplateColumns: COLS, gap: "16px", px: "18px", py: "8px", borderBottom: `1px solid ${tokens.line}`, fontSize: 12, letterSpacing: "0.05em", textTransform: "uppercase", color: tokens.muted, "& span": { textAlign: "right" } }}>
          <span />
          <Box component="span" sx={{ textAlign: "left !important" }}>{view === "runs" ? "Run" : "Call"}</Box>
          <Box component="span" sx={wide}>Tokens in → out</Box>
          <span>Credits</span>
          <Box component="span" sx={wide}>{view === "runs" ? "Calls" : "Time"}</Box>
        </Box>
        {shown.length === 0 ? (
          <Typography variant="body2" sx={{ p: "16px 18px" }}>No call matches these filters.</Typography>
        ) : (
          <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none" }}>
            {view === "runs"
              ? groups.map((g) => {
                  const st = statusOf(g.calls);
                  const failed = g.calls.filter((c) => c.outcome !== "ok" && c.outcome !== "refused_budget").length;
                  const kinds = [...new Set(g.calls.map((c) => c.purpose))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((p) => [p, [...new Set(g.calls.filter((c) => c.purpose === p).map((c) => c.model))].join(", ")] as const);
                  return (
                    <Row
                      key={g.key}
                      status={st}
                      title={g.title}
                      href={g.runId ? runHref(g.runId) : null}
                      tokensIn={sumOf(g.calls, (c) => c.inputTokens)}
                      tokensOut={sumOf(g.calls, (c) => c.outputTokens)}
                      cost={sumOf(g.calls, (c) => c.credits)}
                      last={String(g.calls.length)}
                      meta={
                        <>
                          {kinds.map(([p, m], i) => (
                            <Box component="span" key={p} sx={{ display: "inline-flex", gap: "10px" }}>
                              {i > 0 && <Dot />}
                              <span><Purpose p={p} /><Box component="span" sx={{ fontFamily: fonts.mono }}>{m}</Box></span>
                            </Box>
                          ))}
                          <Dot />
                          <time dateTime={g.calls[0]!.createdAt}>{when(g.calls[0]!.createdAt)}</time>
                          {failed > 0 && st === "ok" && <><Dot /><Box component="span" sx={{ color: tokens["look-text"] }}>{failed === 1 ? "1 answer" : `${failed} answers`} didn't check out and {failed === 1 ? "was" : "were"} asked again</Box></>}
                          {st === "failed" && <><Dot /><Box component="span" sx={{ color: tokens["look-text"] }}>the answer didn't check out</Box></>}
                          {st === "refused" && <><Dot /><Box component="span" sx={{ color: tokens["one-text"] }}>not sent: today's AI budget was spent</Box></>}
                        </>
                      }
                    />
                  );
                })
              : shown.map((c) => {
                  const st: Status = c.outcome === "ok" ? "ok" : c.outcome === "refused_budget" ? "refused" : "failed";
                  return (
                    <Row
                      key={c.id}
                      status={st}
                      title={<><Purpose p={c.purpose} />{c.runId ? c.runTitle || "Untitled run" : (NO_RUN[c.purpose] ?? "No run")}</>}
                      href={c.runId ? runHref(c.runId) : null}
                      tokensIn={c.inputTokens ?? 0}
                      tokensOut={c.outputTokens ?? 0}
                      cost={c.credits ?? 0}
                      last={c.ms === null ? "–" : `${(c.ms / 1000).toFixed(1)} s`}
                      meta={
                        <>
                          <Box component="span" sx={{ fontFamily: fonts.mono }}>{c.provider} · {c.model}</Box>
                          <Dot />
                          <Box component="span" sx={{ fontFamily: fonts.mono }}>{c.promptVersion}</Box>
                          <Dot />
                          <time dateTime={c.createdAt}>{when(c.createdAt)}</time>
                          {c.shared && <><Dot /><span>reused from another run with the same diff</span></>}
                          {st !== "ok" && <><Dot /><Box component="span" sx={{ color: st === "refused" ? tokens["one-text"] : tokens["look-text"] }}>{STATUS_WORDS[st]}</Box></>}
                        </>
                      }
                    />
                  );
                })}
          </Box>
        )}
      </Box>
      <Typography variant="body2" sx={{ color: tokens.muted }}>
        Each run opens its own page of calls, with exactly the text each model received. An answer that didn't check out is still billed, and listed.
      </Typography>
    </>
  );
}
