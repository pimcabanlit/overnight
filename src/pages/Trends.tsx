import { useEffect, useState, type ReactNode } from "react";
import { Link as RouterLink, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { lead, NextStep } from "../components/bits.tsx";
import { Status, TIER_INFO, TIER_ORDER } from "../components/review.tsx";
import { useJson, type Trends as TrendsBody } from "../lib/api.ts";
import { fonts, tokens } from "../tokens.ts";

// Trends (look-and-feel.md, Trends): what the mornings teach, every number a count of stored rows
// (Rule 1). The shared trends come from /api/trends (cached); in the demo, a visitor's own answers and
// decisions come from /api/mine/trends (never cached), and the page says whose rows it counts.

/** The answers, in the order a rule's bar shows them, each with its colour (look-and-feel.md, Trends). */
const ANSWERS = [
  { key: "fixed", label: "Fixed", color: tokens.skim },
  { key: "intentional", label: "Intentional", color: tokens.muted },
  { key: "doesntMatter", label: "Doesn't matter", color: tokens.one },
  { key: "wrong", label: "Wrong", color: tokens.look },
] as const;
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString([], { day: "numeric", month: "short" });

export function Trends() {
  const [params, setParams] = useSearchParams();
  const workspace = params.get("workspace") === "live" ? "live" : "demo";
  const range = params.get("range") === "7" ? 7 : 14;
  const shared = useJson<TrendsBody>(`/api/trends?workspace=${workspace}&range=${range}`);
  const mine = useMyTrends(workspace, range);
  const t = mine ?? (shared.state === "ok" ? shared.body : null);
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  return (
    <>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "20px", alignItems: "flex-end", justifyContent: "space-between" }}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: "12px", flex: "999 1 520px", minWidth: 0 }}>
          <Typography variant="h1">What the mornings are teaching you</Typography>
          <Typography sx={lead}>Every decision and every answer to a flag is a row in Netlify Database. These are those rows, counted.</Typography>
          {t && <Typography variant="body2" sx={{ maxWidth: 680 }}>{scopeLine(t)}</Typography>}
        </Box>
        <Box sx={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <Toggle label="Workspace" options={[["demo", "Demo"], ["live", "Live"]]} value={workspace} onChange={(v) => set("workspace", v === "demo" ? null : v)} />
          {t && t.morningsAvailable > 7 && <Toggle label="Range" options={[["7", "7 mornings"], ["14", "14 mornings"]]} value={String(range)} onChange={(v) => set("range", v === "14" ? null : v)} />}
        </Box>
      </Box>

      {shared.state === "loading" && !t && <Status>Loading the trends…</Status>}
      {shared.state === "failed" && !t && <Status>Couldn't load the trends. Try again in a moment.</Status>}
      {t && <Body t={t} workspace={workspace} />}
      {t && (
        <NextStep action={<Button component={RouterLink} to={workspace === "live" ? "/sent?workspace=live" : "/sent"} variant="outlined">Open the Gateway Log →</Button>}>
          Every summary, audit and note behind these numbers was an AI Gateway call. See each one, and what it cost.
        </NextStep>
      )}
    </>
  );
}

/** The demo visitor's own trends (never cached), or null before they have acted or in the live workspace. */
function useMyTrends(workspace: string, range: number): TrendsBody | null {
  const [mine, setMine] = useState<TrendsBody | null>(null);
  useEffect(() => {
    setMine(null);
    if (workspace !== "demo") return;
    let live = true;
    fetch(`/api/mine/trends?workspace=demo&range=${range}`, { headers: { accept: "application/json" }, cache: "no-store", credentials: "same-origin" })
      .then(async (res) => (res.ok && (res.headers.get("content-type") ?? "").includes("application/json") ? ((await res.json()) as { trends: TrendsBody | null }) : { trends: null }))
      .then((body) => live && setMine(body.trends))
      // Without them the page shows everyone's trends, and says it counts nobody's decisions.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [workspace, range]);
  return mine;
}

function scopeLine(t: TrendsBody): string {
  const mornings = t.mornings.length === 0 ? "No morning has been collected yet." : `${plural(t.mornings.length, "morning")} counted.`;
  if (t.actor === "visitor") return `${mornings} In the demo the trends count the demo's runs and your own answers and decisions, nobody else's.`;
  if (t.actor === "reviewer") return `${mornings} The live workspace counts its reviewer's answers and decisions.`;
  return `${mornings} In the demo the trends count the demo's runs and your own answers and decisions; you haven't made any yet, so those panels are empty until you do.`;
}

function Toggle({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <Box role="group" aria-label={label} sx={{ display: "inline-flex", border: `1px solid ${tokens.line}`, borderRadius: "14px", overflow: "hidden" }}>
      {options.map(([v, text]) => (
        <Box
          key={v}
          component="button"
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          sx={{ minHeight: 44, px: "16px", border: 0, font: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", color: v === value ? tokens.ink : tokens.muted, background: v === value ? tokens.raised : tokens.surface, transition: "background-color 180ms ease", "&:focus-visible": { outline: `2px solid ${tokens.skim}`, outlineOffset: "-2px" } }}
        >
          {text}
        </Box>
      ))}
    </Box>
  );
}

function Body({ t, workspace }: { t: TrendsBody; workspace: string }) {
  const kpis: [string, string, string][] = [
    ["Runs reviewed", t.totals.runsReviewed.toLocaleString(), `over ${plural(t.mornings.length, "morning")}`],
    ["Send-backs", t.totals.sendBacks.toLocaleString(), `${t.totals.convergedFirstRound.toLocaleString()} converged in one round`],
    ["Flags answered", t.totals.flagsAnswered.toLocaleString(), "by a person, or fixed by a send-back"],
    ["Audit catches", t.totals.auditCatches.toLocaleString(), "runs whose claim the diff didn't support"],
  ];
  return (
    <>
      <Box component="section" aria-label="Totals" sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "12px" }}>
        {kpis.map(([label, value, note]) => (
          <Box key={label} sx={{ display: "flex", flexDirection: "column", gap: "4px", p: "16px 18px", border: `1px solid ${tokens.line}`, borderRadius: "14px", background: tokens.surface }}>
            <Typography variant="body2">{label}</Typography>
            <Box sx={{ fontFamily: fonts.heading, fontWeight: 200, fontSize: 44, lineHeight: 1, letterSpacing: "-0.03em", color: tokens.ink }}>{value}</Box>
            <Typography variant="body2">{note}</Typography>
          </Box>
        ))}
      </Box>
      <Typography variant="body2">
        Attention saved: {plural(t.attention.skimCleared, "skim run")} cleared, about {plural(t.attention.minutes, "minute")}, if a full read of a run's diff takes {t.attention.minutesPerRun} minutes (an assumption, not a measurement).
      </Typography>

      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))", gap: "16px" }}>
        <TierPanel t={t} />
        <PathsPanel t={t} workspace={workspace} />
        <RulesPanel t={t} />
        <AgentsPanel t={t} />
      </Box>
    </>
  );
}

function Box2({ id, title, hint, children }: { id: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <Box component="section" aria-labelledby={id} sx={{ display: "flex", flexDirection: "column", gap: "14px", p: "18px 20px", border: `1px solid ${tokens.line}`, borderRadius: "14px", background: tokens.surface, minWidth: 0 }}>
      <Box>
        <Typography variant="h2" component="h2" id={id}>{title}</Typography>
        {hint && <Typography variant="body2">{hint}</Typography>}
      </Box>
      {children}
    </Box>
  );
}

const Empty = ({ children }: { children: ReactNode }) => (
  <Box sx={{ border: `1px dashed ${tokens.line}`, borderRadius: "14px", p: "12px 14px", background: tokens.inset }}>
    <Typography variant="body2">{children}</Typography>
  </Box>
);

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <Box component="ul" aria-label="Legend" sx={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", m: 0, p: 0, listStyle: "none" }}>
      {items.map((i) => (
        <Box component="li" key={i.label} sx={{ display: "flex", alignItems: "center", gap: "6px", fontSize: 13, color: tokens.muted }}>
          <Box component="span" aria-hidden="true" sx={{ width: 10, height: 10, borderRadius: "3px", background: i.color }} />
          {i.label}
        </Box>
      ))}
    </Box>
  );
}

function TierPanel({ t }: { t: TrendsBody }) {
  const max = Math.max(1, ...t.mornings.map((m) => m.total));
  const tiers = [...TIER_ORDER];
  return (
    <Box2 id="trend-tiers" title="Runs by tier, each morning">
      {t.mornings.length === 1 && <Empty>Not enough mornings yet: this chart starts at two. The one morning so far is in the table below.</Empty>}
      {t.mornings.length >= 2 && (
        <>
          <Box role="img" aria-label={`Runs by tier over ${plural(t.mornings.length, "morning")}; the table below has the numbers`} sx={{ display: "flex", alignItems: "flex-end", gap: "6px", height: 150 }}>
            {t.mornings.map((m) => (
              <Box key={m.day} title={`${dayLabel(m.day)}: ${tiers.map((k) => `${m.counts[k]} ${TIER_INFO[k].name.toLowerCase()}`).join(", ")}`} sx={{ flex: "1 1 0", minWidth: 8, maxWidth: 56, display: "flex", flexDirection: "column", gap: "2px", height: `${(100 * m.total) / max}%` }}>
                {tiers.filter((k) => m.counts[k] > 0).map((k, i) => (
                  <Box key={k} sx={{ flex: `${m.counts[k]} 1 0`, background: TIER_INFO[k].color, borderRadius: i === 0 ? "4px 4px 0 0" : 0 }} />
                ))}
              </Box>
            ))}
          </Box>
          <Legend items={tiers.map((k) => ({ label: TIER_INFO[k].name, color: TIER_INFO[k].color }))} />
        </>
      )}
      {t.mornings.length > 0 && (
        <Box component="table" sx={{ borderCollapse: "collapse", fontSize: 13, "& th, & td": { textAlign: "right", p: "4px 8px", borderBottom: `1px solid ${tokens.line}`, color: tokens.body }, "& tbody th, & thead th:first-of-type": { textAlign: "left" }, "& th": { color: tokens.muted, fontWeight: 600 } }}>
          <caption style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Runs by tier, each morning</caption>
          <thead>
            <tr><th scope="col">Morning</th>{tiers.map((k) => <th key={k} scope="col">{TIER_INFO[k].name}</th>)}</tr>
          </thead>
          <tbody>
            {[...t.mornings].reverse().slice(0, 7).map((m) => (
              <tr key={m.day}><th scope="row" style={{ fontFamily: fonts.mono }}>{dayLabel(m.day)}</th>{tiers.map((k) => <td key={k} style={{ fontFamily: fonts.mono }}>{m.counts[k]}</td>)}</tr>
            ))}
          </tbody>
        </Box>
      )}
      {t.mornings.length === 0 && <Empty>No morning has been collected yet.</Empty>}
    </Box2>
  );
}

function HBar({ label, share, color, value, title }: { label: ReactNode; share: number; color: string; value: string; title: string }) {
  return (
    <Box title={title} sx={{ display: "grid", gridTemplateColumns: "minmax(0, 150px) 1fr auto", gap: "10px", alignItems: "center" }}>
      <Box sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.body, overflowWrap: "anywhere" }}>{label}</Box>
      <Box aria-hidden="true" sx={{ height: 10, borderRadius: "999px", background: tokens.raised, overflow: "hidden" }}>
        <Box sx={{ height: "100%", width: `${share > 0 ? Math.max(2, 100 * share) : 0}%`, background: color, borderRadius: "0 4px 4px 0" }} />
      </Box>
      <Box sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.body, whiteSpace: "nowrap" }}>{value}</Box>
    </Box>
  );
}

function PathsPanel({ t, workspace }: { t: TrendsBody; workspace: string }) {
  const max = Math.max(1, ...t.paths.map((p) => p.runs));
  return (
    <Box2 id="trend-paths" title="Paths that keep getting flagged" hint="Runs with a flag in each folder, and how many flags">
      {t.paths.length === 0 ? (
        <Empty>No flags in {t.mornings.length ? "these mornings" : "any morning yet"}.</Empty>
      ) : (
        t.paths.map((p) => (
          <HBar key={p.path} label={p.path} share={p.runs / max} color={tokens.look} value={`${plural(p.runs, "run")} · ${p.flags}`} title={`${p.path}: ${plural(p.runs, "run")}, ${plural(p.flags, "flag")}`} />
        ))
      )}
      <Typography variant="body2">
        Flags come from the rules, never a model. <Link component={RouterLink} to={`/${workspace}`}>Open the morning</Link>
      </Typography>
    </Box2>
  );
}

function RulesPanel({ t }: { t: TrendsBody }) {
  return (
    <Box2 id="trend-rules" title="Which rules are noise" hint={t.actor === "reviewer" ? "How the reviewer answered each rule's flags" : "How you answered each rule's flags"}>
      {t.rules.length === 0 ? (
        <Empty>{t.actor === "none" ? "No answers yet: answer a flag on a run and it's counted here." : "No flag answered in these mornings yet."}</Empty>
      ) : (
        <>
          {t.rules.map((r) => {
            const parts = ANSWERS.map((a) => ({ ...a, n: r[a.key] })).filter((a) => a.n > 0);
            const words = parts.map((a) => `${a.n} ${a.label.toLowerCase()}`).join(", ");
            return (
              <Box key={r.ruleId} sx={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                  <Box component="code" sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.body }}>{r.ruleId}</Box>
                  <Box component="span" sx={{ fontSize: 13, fontWeight: 600, color: r.noisy ? tokens["one-text"] : r.total < 2 ? tokens.muted : tokens.skim }}>
                    {r.noisy ? "Likely noise" : r.total < 2 ? "Too few answers to tell" : "Earning its keep"}
                  </Box>
                </Box>
                <Box role="img" aria-label={`${r.ruleId}: ${words}`} title={`${r.ruleId}: ${words}`} sx={{ display: "flex", gap: "2px", height: 10, borderRadius: "999px", overflow: "hidden", background: tokens.raised }}>
                  {parts.map((a) => <Box key={a.key} sx={{ flex: `${a.n} 1 0`, background: a.color }} />)}
                </Box>
                <Typography variant="body2" sx={{ fontFamily: fonts.mono, fontSize: 13 }}>{words}</Typography>
              </Box>
            );
          })}
          <Legend items={ANSWERS.map((a) => ({ label: a.label, color: a.color }))} />
          <Typography variant="body2">"Likely noise": at least two answers, and more than half "wrong" or "doesn't matter".</Typography>
        </>
      )}
    </Box2>
  );
}

function AgentsPanel({ t }: { t: TrendsBody }) {
  return (
    <Box2 id="trend-agents" title="Send-backs by agent" hint="Patterns, not a ranking: which runs needed a second pass">
      {t.agents.length === 0 ? (
        <Empty>No reviewed runs in these mornings yet.</Empty>
      ) : (
        t.agents.map((a) => (
          <Box key={a.agent} sx={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <HBar
              label={a.agent}
              share={a.runs ? a.sentBack / a.runs : 0}
              color={tokens.skim}
              value={`${a.sentBack} of ${plural(a.runs, "run")} sent back`}
              title={`${a.agent}: ${plural(a.sendBacks, "send-back")} on ${a.sentBack} of ${plural(a.runs, "run")}`}
            />
            <Typography variant="body2">
              {plural(a.sendBacks, "send-back")} · {a.approved ? `${plural(a.approved, "run")} approved, ${a.roundsToApprove === null ? "–" : a.roundsToApprove.toFixed(1)} rounds to approve on average` : "none approved yet"}
            </Typography>
          </Box>
        ))
      )}
    </Box2>
  );
}
