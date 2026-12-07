import { useState } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Status, TIER_INFO, TIER_ORDER } from "../components/review.tsx";
import { RunCard } from "../components/RunCard.tsx";
import { standing } from "../../netlify/lib/standing.mts";
import { SignIn } from "../components/SignIn.tsx";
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

  return (
    <>
      <Box sx={{ display: "flex", flexDirection: "column", gap: "14px", maxWidth: 980 }}>
        <Typography variant="h1">{headline(m, waiting.length, allCleared)}</Typography>
        <Typography sx={{ fontSize: 18, maxWidth: 640 }}>{intro(m)}</Typography>
      </Box>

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
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "12px" }} role="group" aria-label="Filter by tier">
            {TIER_ORDER.map((t) => {
              const info = TIER_INFO[t];
              const on = filter === t;
              return (
                <Box
                  key={t}
                  component="button"
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFilter(on ? null : t)}
                  sx={{ display: "flex", alignItems: "center", gap: "16px", textAlign: "left", p: "16px 20px", borderRadius: "14px", border: `1px solid ${on ? info.color : tokens.line}`, background: on ? info.fill : tokens.surface, color: tokens.ink, font: "inherit", cursor: "pointer", transition: "background-color 180ms ease, border-color 180ms ease", "&:hover": { borderColor: tokens.muted } }}
                >
                  <Box component="span" sx={{ flex: "none", minWidth: "1.1ch", fontFamily: fonts.heading, fontWeight: 200, fontSize: 52, lineHeight: 0.95, letterSpacing: "-0.03em", textAlign: "center", color: info.color }}>{m.counts[t]}</Box>
                  <Box component="span" sx={{ display: "flex", flexDirection: "column", gap: "2px", lineHeight: 1.3 }}>
                    <Box component="b" sx={{ fontSize: 16, fontWeight: 600 }}>{info.name}</Box>
                    <Box component="span" sx={{ fontSize: 14, color: tokens.muted }}>{info.hint}</Box>
                  </Box>
                </Box>
              );
            })}
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
            <Box
              role="progressbar"
              aria-label="Runs cleared this morning"
              aria-valuemin={0}
              aria-valuemax={m.total}
              aria-valuenow={m.cleared}
              aria-valuetext={`${m.cleared} of ${m.total} cleared`}
              sx={{ flex: "1 1 300px", height: 6, borderRadius: "999px", background: tokens.raised, overflow: "hidden" }}
            >
              <Box sx={{ height: "100%", width: `${m.total ? (100 * m.cleared) / m.total : 0}%`, background: `linear-gradient(90deg, ${tokens.primary}, ${tokens.skim} 60%, ${tokens["first-light"]})`, borderRadius: "999px", transition: "width 600ms ease" }} />
            </Box>
            <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.muted }}>{m.cleared} of {m.total} cleared</Box>
          </Box>

          {TIER_ORDER.filter((t) => !filter || filter === t).map((t) => (
            <Group key={t} title={TIER_INFO[t].name} why={TIER_INFO[t].why} dot={TIER_INFO[t].color} cards={m.runs.filter((r) => r.tier === t)} base={base} />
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

function Group({ title, why, dot, cards, base, plain }: { title: string; why: string; dot: string; cards: Card[]; base: string; plain?: boolean }) {
  if (cards.length === 0) return null;
  return (
    <Box component="section" aria-label={title} sx={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
        <Box component="span" aria-hidden="true" sx={{ width: 10, height: 10, borderRadius: "50%", background: dot }} />
        <Typography variant="h2" component="h2">{title}</Typography>
        <Typography variant="body2" component="span">{why}</Typography>
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(340px, 100%), 1fr))", gap: "16px" }}>
        {cards.map((c) => (plain ? <PlainCard key={c.id} card={c} /> : <RunCard key={c.id} card={c} base={base} />))}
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
