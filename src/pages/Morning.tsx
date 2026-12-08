import { useState } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import { lead, NextStep } from "../components/bits.tsx";
import { Status, TIER_INFO, TIER_ORDER } from "../components/review.tsx";
import { RunCard } from "../components/RunCard.tsx";
import { standing } from "../../netlify/lib/standing.mts";
import { SignIn } from "../components/SignIn.tsx";
import { StartOver } from "../components/StartOver.tsx";
import { useJson, useMine, type Card, type Morning as MorningBody, type Tier } from "../lib/api.ts";
import { useDawn } from "../lib/dawn.tsx";
import { fonts, tierTints, tokens } from "../tokens.ts";

const when = (iso: string) => new Date(iso).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** The morning (/demo, /live): the count by tier, the progress, then the cards by tier. Every number is a count of stored rows. */
export function Morning({ workspace }: { workspace: "demo" | "live" }) {
  const loaded = useJson<MorningBody>(`/api/morning?workspace=${workspace}`);
  const [filter, setFilter] = useState<Tier | null>(null);
  // The person's own decisions (never cached). In the demo they clear runs for this visitor only; the
  // live morning's statuses are the reviewer's already.
  const [refresh, setRefresh] = useState(0);
  const mine = useMine(`/api/mine?workspace=${workspace}`, refresh);
  const m = loaded.state === "ok" ? personal(loaded.body, workspace === "demo" && mine.state === "ok" ? mine.body.decisions : []) : null;
  useDawn(m?.cleared ?? 0, m?.total ?? 0);
  const base = `/${workspace}`;
  const newest = m?.runs.map((r) => r.doneAt ?? r.createdAt).filter((t): t is string => !!t).sort().at(-1) ?? null;
  const collectedAt = m?.collection?.finishedAt ?? m?.lastGoodAt ?? newest;
  const waiting = m?.runs.filter((r) => r.kind === "waiting") ?? [];
  const stopped = m?.runs.filter((r) => r.kind === "stopped") ?? [];
  const allCleared = !!m && m.total > 0 && m.cleared === m.total;
  // The cards' +/− bars share one scale: the run with the most changed lines this morning.
  const scale = Math.max(1, ...(m?.runs.map((r) => r.added + r.removed) ?? [1]));
  // The demo's first step for anyone who closed the briefing (the judge's path): the riskiest run, until it's decided.
  const riskiest = workspace === "demo" ? m?.runs.find((r) => r.tier === "look_closely") : undefined;

  return (
    <>
      <Box component="section" aria-label="This morning" sx={{ display: "flex", flexWrap: "wrap", gap: "32px 40px", alignItems: "stretch" }}>
        <Box sx={{ flex: "999 1 480px", minWidth: 0, display: "flex", flexDirection: "column", gap: "12px", justifyContent: "center" }}>
          <Typography variant="h1">{headline(m, waiting.length, allCleared)}</Typography>
          <Typography sx={lead}>{intro(m)}</Typography>
          {m && (
            <Box sx={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap", mt: "6px" }}>
              <Box
                role="progressbar"
                aria-label="Runs cleared this morning"
                aria-valuemin={0}
                aria-valuemax={m.total}
                aria-valuenow={m.cleared}
                aria-valuetext={`${m.cleared} of ${m.total} cleared`}
                sx={{ flex: "1 1 240px", maxWidth: 420, height: 8, borderRadius: "999px", background: tokens.raised, overflow: "hidden" }}
              >
                <Box sx={{ height: "100%", width: `${m.total ? (100 * m.cleared) / m.total : 0}%`, background: `linear-gradient(90deg, ${tokens.primary}, ${tokens.skim} 60%, ${tokens["first-light"]})`, borderRadius: "999px", transition: "width 600ms ease" }} />
              </Box>
              <Box component="span" sx={{ fontSize: 15, color: tokens.muted }}><Box component="b" sx={{ fontWeight: 500, color: tokens.body }}>{m.cleared}</Box> of {m.total} cleared</Box>
            </Box>
          )}
        </Box>
        {m && <TierChart m={m} filter={filter} setFilter={setFilter} />}
      </Box>

      {riskiest && riskiest.status === "open" && !filter && (
        <NextStep label="Start here" action={<Button component={RouterLink} to={`${base}/runs/${riskiest.id}`} variant="outlined">Open the riskiest run →</Button>}>
          {riskiest.claim.some((c) => c.verdict === "unsupported") ? "The top run's own summary didn't match its diff. See what the audit struck out." : "Begin with the run that most needs a person."}
        </NextStep>
      )}
      {workspace === "live" && <SignIn signedIn={mine.state === "ok" ? mine.body.canAct : null} onChange={() => setRefresh((n) => n + 1)} />}

      {m?.collection?.state === "failed" && (
        <Box role="alert" sx={{ border: `1px solid ${tierTints.lookLine}`, background: tierTints.lookFill, borderRadius: "14px", p: "12px 16px" }}>
          <Typography sx={{ color: tokens["look-text"] }}>
            Last night's collection failed: {m.collection.message ?? "something went wrong"}{" "}
            {m.lastGoodAt ? `Below is the last good morning, from ${when(m.lastGoodAt)}.` : ""}
          </Typography>
        </Box>
      )}
      {m && aiStoppedLines(m.aiStopped).map((line) => (
        <Box key={line} role="status" sx={{ border: `1px solid ${tierTints.oneLine}`, background: tierTints.oneFill, borderRadius: "14px", p: "12px 16px" }}>
          <Typography sx={{ color: tokens["one-text"] }}>{line}</Typography>
        </Box>
      ))}
      {loaded.state === "loading" && <Status>Loading this morning…</Status>}
      {loaded.state === "failed" && <Status>Couldn't load this morning. Try again in a moment.</Status>}

      {m && (
        <>
          {TIER_ORDER.filter((t) => !filter || filter === t).map((t) => (
            <Group key={t} title={TIER_INFO[t].name} why={TIER_INFO[t].why} dot={TIER_INFO[t].color} glow={t === "look_closely"} cards={m.runs.filter((r) => r.tier === t)} base={base} scale={scale} />
          ))}
          {!filter && waiting.length > 0 && (
            <Group title="Still working" why="Picked up at the next collection, when the agent is done." dot={tokens.muted} cards={waiting} base={base} plain />
          )}
          {!filter && stopped.length > 0 && (
            <Group title="Stopped" why="Cancelled before it changed anything: listed, never hidden." dot={tokens.muted} cards={stopped} base={base} plain />
          )}
          <Coverage m={m} workspace={workspace} collectedAt={collectedAt} />
        </>
      )}
    </>
  );
}

function headline(m: MorningBody | null, waiting: number, allCleared: boolean): string {
  if (!m) return "Good morning.";
  if (m.total === 0 && waiting === 0) return "Quiet night: nothing to review.";
  if (allCleared) return `All ${m.total} cleared. Have a good day.`;
  return "Good morning. Here's what your agents did overnight.";
}

function intro(m: MorningBody | null): string {
  if (!m || m.total === 0) return "Each run is flagged by rules, explained by one model and checked by another, then ranked by what it changes.";
  const count = `${m.total} ${m.total === 1 ? "run" : "runs"} finished while you were away`;
  // Said only when the models read every run: a spent budget or the gateway off has its own banner.
  if (m.aiStopped && (m.aiStopped.budget || m.aiStopped.off)) return `${count}, sorted by how closely each needs reading.`;
  return `${count}. Each one was flagged by rules, explained by one model and checked by another, so you know where to look first.`;
}

/** How the morning was read, in one quiet block under the cards (look-and-feel.md, The morning). */
function Coverage({ m, workspace, collectedAt }: { m: MorningBody; workspace: "demo" | "live"; collectedAt: string | null }) {
  const mono = { fontFamily: fonts.mono, fontSize: 13 } as const;
  return (
    <Box component="section" aria-label="How this morning was read" sx={{ display: "flex", flexDirection: "column", gap: "6px", pt: "18px", borderTop: `1px solid ${tokens.raised}`, color: tokens.muted, "& p": { color: tokens.muted } }}>
      <Typography variant="body2">
        {collectedAt ? `Collected ${when(collectedAt)}` : "Nothing collected yet"}
        {m.sites ? ` from ${m.sites} ${m.sites === 1 ? "site" : "sites"}` : ""}.{" "}
        {m.siteRules.map((r) => teamRulesLine(r)).join(" ")}
      </Typography>
      <Typography variant="body2">
        Rules version <Box component="span" sx={mono}>{m.rules.version}</Box> ({m.rules.count} rules, no AI).{" "}
        {m.models.writer.length && m.models.auditor.length
          ? <>Writer <Box component="span" sx={mono}>{m.models.writer.join(", ")}</Box> and auditor <Box component="span" sx={mono}>{m.models.auditor.join(", ")}</Box>, two providers, through AI Gateway.</>
          : "No summary or audit made yet."}
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "4px 20px" }}>
        <Typography variant="body2"><Link component={RouterLink} to={`/sent?workspace=${workspace}`}>AI Gateway: what we sent, and what it cost</Link></Typography>
        <Typography variant="body2"><Link component={RouterLink} to={workspace === "live" ? "/briefing?workspace=live" : "/briefing"}>This morning's briefing</Link></Typography>
        {workspace === "demo" && <Typography variant="body2" component="div"><StartOver /></Typography>}
      </Box>
    </Box>
  );
}

/** What the morning says when the AI was stopped: the budget spent, or the gateway off (Phase 5, task 3). */
function aiStoppedLines(a: MorningBody["aiStopped"] | undefined): string[] {
  if (!a) return [];
  const runs = (n: number) => `${n} ${n === 1 ? "run" : "runs"}`;
  const lines: string[] = [];
  if (a.budget) lines.push(`Today's AI budget is spent: ${runs(a.budget)} not explained or audited yet. Rules still flagged them; the next collection tries again.`);
  if (a.off) lines.push(`The AI Gateway is off here: ${runs(a.off)} flagged by rules only.`);
  return lines;
}

/** What a site's team rules file gave, in words (data-dictionary.md, Team rules). Never from a run's diff. */
function teamRulesLine(r: MorningBody["siteRules"][number]): string {
  const read = r.readAt ? `, read from production ${when(r.readAt)}` : "";
  const counts = `${r.sensitivePaths} sensitive ${r.sensitivePaths === 1 ? "path" : "paths"}, ${r.excludedPaths} excluded, ${r.notes} ${r.notes === 1 ? "note" : "notes"}`;
  switch (r.status) {
    case "missing": return `${r.name}: no ${r.path} on production, so no team rules${read}.`;
    case "too_large": return `${r.name}: ${r.path} is over 16 KB, so it is ignored${read}.`;
    case "no_sections": return `${r.name}: ${r.path} has no rules sections, so it is ignored${read}.`;
    case "unreachable": return `${r.name}: ${r.path} couldn't be read${r.readAt ? ` (tried ${when(r.readAt)})` : ""}; the rules read before are used (${counts}).`;
    default: return `${r.name}'s team rules (${r.path}${read}): ${counts}.`;
  }
}

/** The morning as this demo visitor has decided it: their approvals of the latest session and their archives clear runs. */
function personal(m: MorningBody, decisions: Parameters<typeof standing>[0]): MorningBody {
  if (decisions.length === 0) return m;
  const runs = m.runs.map((c) => {
    const s = standing(decisions, c.id, c.latestSessionId);
    return s === "approved" || s === "archived" ? { ...c, status: s } : c;
  });
  return { ...m, runs, cleared: runs.filter((c) => c.tier && c.status !== "open").length };
}

function Group({ title, why, dot, glow, cards, base, scale, plain }: { title: string; why: string; dot: string; glow?: boolean; cards: Card[]; base: string; scale?: number; plain?: boolean }) {
  if (cards.length === 0) return null;
  return (
    <Box component="section" aria-label={title} sx={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      <Box sx={{ display: "flex", alignItems: "baseline", gap: "6px 16px", flexWrap: "wrap", pb: "12px", borderBottom: `1px solid ${tokens.raised}` }}>
        <Typography variant="h2" component="h2" sx={{ display: "flex", alignItems: "center", gap: "12px", fontSize: { xs: 24, sm: 30 } }}>
          <Box component="span" aria-hidden="true" sx={{ flex: "none", width: 12, height: 12, borderRadius: "50%", background: dot, boxShadow: glow ? `0 0 14px ${dot}` : "none" }} />
          {title}
          <Box component="span" sx={{ fontWeight: 200, color: tokens.faint }}>{cards.length}</Box>
        </Typography>
        <Typography variant="body2" component="span" sx={{ fontSize: 15, fontWeight: 300, color: tokens.muted }}>{why}</Typography>
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(320px, 100%), 1fr))", gap: "18px" }}>
        {cards.map((c) => (plain ? <PlainCard key={c.id} card={c} /> : <RunCard key={c.id} card={c} base={base} scale={scale} />))}
      </Box>
    </Box>
  );
}

/** The count by tier as capsule bars on one scale, each a filter (look-and-feel.md, The morning). */
function TierChart({ m, filter, setFilter }: { m: MorningBody; filter: Tier | null; setFilter: (t: Tier | null) => void }) {
  const most = Math.max(1, ...TIER_ORDER.map((t) => m.counts[t]));
  return (
    <Box component="figure" aria-label="Runs by tier" sx={{ m: 0, flex: "1 1 340px", minWidth: 0, display: "flex", flexDirection: "column", gap: "10px", p: "20px", borderRadius: "20px", border: `1px solid ${tokens.line}`, background: tokens.inset }}>
      <Box role="group" aria-label="Filter by tier" sx={{ display: "flex", gap: "12px", alignItems: "stretch", minHeight: 250 }}>
        {TIER_ORDER.map((t) => {
          const info = TIER_INFO[t];
          const on = filter === t;
          const n = m.counts[t];
          return (
            <Box
              key={t}
              component="button"
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(on ? null : t)}
              sx={{
                flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: "8px", p: "8px 6px 10px",
                borderRadius: "16px", border: `1.5px solid ${on ? info.color : "transparent"}`, background: on ? info.fill : "transparent", color: tokens.ink, font: "inherit", cursor: "pointer",
                transition: "background-color 180ms ease, border-color 180ms ease", "&:hover": { background: tokens.surface },
              }}
            >
              <Box component="span" sx={{ fontFamily: fonts.heading, fontWeight: 200, fontSize: 56, lineHeight: 0.9, letterSpacing: "-0.03em", color: tokens.ink }}>{n}</Box>
              <Box
                component="span"
                aria-hidden="true"
                sx={{
                  width: "100%", maxWidth: 96, height: n ? `${Math.max(14, Math.round((120 * n) / most))}px` : "4px", borderRadius: n ? "999px 999px 10px 10px" : "999px",
                  background: n ? `linear-gradient(180deg, ${info.color}, ${info.fill})` : tokens.raised,
                  boxShadow: t === "look_closely" && n ? `0 0 30px ${info.line}` : "none", transition: "height 400ms ease",
                }}
              />
              <Box component="span" sx={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", gap: "2px", pt: "8px", borderTop: `1px solid ${tokens.line}`, width: "100%", minHeight: 76, lineHeight: 1.3 }}>
                <Box component="b" sx={{ fontSize: 15, fontWeight: 500, color: info.text, whiteSpace: "nowrap" }}>{info.name}</Box>
                <Box component="span" sx={{ fontSize: 13, color: tokens.muted, textAlign: "center" }}>{info.hint}</Box>
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

/** A run with no tier: still working, or cancelled. Shown with its state, muted. */
function PlainCard({ card }: { card: Card }) {
  return (
    <Box component="article" sx={{ display: "flex", flexDirection: "column", gap: "8px", p: "18px 20px", borderRadius: "14px", border: `1px dashed ${tokens.line}`, background: tokens.inset, minWidth: 0 }}>
      <Box sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.muted }}>{card.state}{card.agent ? ` · ${card.agent}` : ""}</Box>
      <Typography component="h3" sx={{ fontFamily: fonts.heading, fontWeight: 500, fontSize: 17, color: tokens.body, m: 0, overflowWrap: "anywhere" }}>{card.title || "Untitled run"}</Typography>
      <Typography variant="body2">{card.kind === "waiting" ? "Still working, picked up next morning." : "Stopped before it changed anything."}</Typography>
    </Box>
  );
}
