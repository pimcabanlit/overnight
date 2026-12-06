import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Kicker } from "../components/bits.tsx";
import { credits, Fact, Mono, Status, TIER_INFO } from "../components/review.tsx";
import { useJson, type SelfCheck as SelfCheckBody, type SelfCheckScore } from "../lib/api.ts";
import { fonts, tierTints, tokens } from "../tokens.ts";

// The self-check, "How good is the reviewer" (look-and-feel.md, The self-check; build plan, Phase 6,
// task 1): the seed runs as an exam, scored on the current models and prompts. Every number is a stored
// eval_scores row from /api/selfcheck (Rule 1); the page never scores anything itself.

const when = (iso: string) => new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const ruleList = (ids: string[]) => (ids.length ? ids.join(", ") : "none");
const tierWord = (t: string | null) => (t && t in TIER_INFO ? TIER_INFO[t as keyof typeof TIER_INFO].name.toLowerCase() : "no tier");

export function SelfCheck() {
  const loaded = useJson<SelfCheckBody>("/api/selfcheck");
  return (
    <>
      <Box sx={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: 760 }}>
        <Kicker>Self-check · the seed runs as an exam</Kicker>
        <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>How good is the reviewer</Typography>
        <Typography>
          The ten seed runs, with the flags, audit and tier written down before they ran, are an exam. When the models or the prompts change,
          Overnight sits it again through the same rules, summary, audit and tiers as a morning, and stores the score. A change must not lower it.
        </Typography>
      </Box>
      {loaded.state === "loading" && <Status>Loading the self-check…</Status>}
      {loaded.state === "failed" && <Status>Couldn't load the self-check. Try again in a moment.</Status>}
      {loaded.state === "ok" && <Body s={loaded.body} />}
    </>
  );
}

function Body({ s }: { s: SelfCheckBody }) {
  const [latest, ...earlier] = s.scores;
  return (
    <>
      {s.set.source === "stand-in" && (
        <Typography variant="body2" sx={{ maxWidth: 760 }}>
          Until the real seed runs exist, the exam's diffs are stand-ins made from the sample shop, with the same planted risks. Eval set <Mono>{s.set.version}</Mono>.
        </Typography>
      )}
      {latest ? <Latest score={latest} /> : (
        <Status>
          {s.on
            ? "No score yet. The self-check runs each morning after the collection, and only when the models or the prompts have changed since the last score."
            : "No score yet. The self-check is switched off, so nothing has been scored or spent. Below is the exam it will sit."}
        </Status>
      )}
      {latest ? <Runs score={latest} /> : <Exam s={s} />}
      {earlier.length > 0 && <Earlier scores={earlier} />}
      <Typography variant="body2">
        Every call the self-check makes goes through AI Gateway inside the day's budget and its own cap, and is listed on <Link component={RouterLink} to="/sent">What we sent</Link> as "Self-check".
      </Typography>
    </>
  );
}

function Latest({ score }: { score: SelfCheckScore }) {
  const kpis: [string, string, string][] = [
    ["Planted risks caught", `${score.caught} of ${score.planted}`, "every flag, the tier or higher, and the audit's catch"],
    ["False alarms", `${score.falseAlarms} of ${score.clean}`, "clean runs that landed anywhere but skim"],
    ["Claim verdicts right", `${score.verdictsRight} of ${score.cases}`, "the audit's word on each agent's claim"],
    ["Cost", credits(score.credits), "for this score's own calls; cached answers are free"],
  ];
  return (
    <Box component="section" aria-labelledby="latest-score" sx={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "6px 14px" }}>
        <Typography variant="h2" component="h2" id="latest-score">The latest score</Typography>
        <Box component="time" dateTime={score.createdAt} sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.muted }}>{when(score.createdAt)}</Box>
      </Box>
      {score.status === "incomplete" && (
        <Callout tone="one">
          Incomplete: some runs weren't audited (today's AI budget, the self-check's cap, or an answer that didn't check out), so this score isn't compared and doesn't count as a baseline. The next check finishes it from the cache.
        </Callout>
      )}
      {score.against && <Against score={score} />}
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "12px" }}>
        {kpis.map(([label, value, note]) => (
          <Box key={label} sx={{ display: "flex", flexDirection: "column", gap: "4px", p: "16px 18px", border: `1px solid ${tokens.line}`, borderRadius: "10px", background: tokens.surface }}>
            <Typography variant="body2">{label}</Typography>
            <Box sx={{ fontFamily: fonts.heading, fontWeight: 700, fontSize: 32, lineHeight: 1.1, color: tokens.ink }}>{value}</Box>
            <Typography variant="body2">{note}</Typography>
          </Box>
        ))}
      </Box>
      <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: "10px 18px", p: "16px 18px", border: `1px solid ${tokens.line}`, borderRadius: "10px", background: tokens.surface }}>
        <Fact label="Writer"><Mono>{score.writer.provider} · {score.writer.model}</Mono></Fact>
        <Fact label="Auditor"><Mono>{score.auditor.provider} · {score.auditor.model}</Mono></Fact>
        <Fact label="Prompts"><Mono>{score.prompts.summary} · {score.prompts.audit}</Mono></Fact>
        <Fact label="Rules"><Mono>version {score.rulesVersion}</Mono></Fact>
        <Fact label="Eval set"><Mono>{score.evalVersion} ({score.evalSource})</Mono></Fact>
      </Box>
    </Box>
  );
}

function Against({ score }: { score: SelfCheckScore }) {
  const a = score.against!;
  const base = `the score of ${when(a.createdAt)} (${a.writer} and ${a.auditor}, prompts ${a.prompts.summary} and ${a.prompts.audit})`;
  if (a.comparison.verdict === "worse") {
    return <Callout tone="look"><strong>Worse than {base}:</strong> {a.comparison.why.join("; ")}. Don't ship this change.</Callout>;
  }
  if (a.comparison.verdict === "better") return <Callout tone="skim"><strong>Better than {base}:</strong> {a.comparison.why.join("; ")}.</Callout>;
  return <Callout tone="skim">The same as {base}: no planted risk lost, no new false alarm.</Callout>;
}

function Callout({ tone, children }: { tone: "look" | "one" | "skim"; children: ReactNode }) {
  const fill = tone === "look" ? tierTints.lookFill : tone === "one" ? tierTints.oneFill : tierTints.skimFill;
  const line = tone === "look" ? tierTints.lookLine : tone === "one" ? tierTints.oneLine : tokens.line;
  const ink = tone === "look" ? tokens["look-text"] : tone === "one" ? tokens["one-text"] : tokens.body;
  return (
    <Box role="note" sx={{ p: "12px 16px", borderRadius: "10px", border: `1px solid ${line}`, background: fill }}>
      <Typography variant="body2" sx={{ color: ink }}>{children}</Typography>
    </Box>
  );
}

/** Each run: what was written down, what Overnight did, and the result in words (never colour alone). */
function Runs({ score }: { score: SelfCheckScore }) {
  return (
    <Box component="section" aria-labelledby="runs-scored" sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <Typography variant="h2" component="h2" id="runs-scored">Run by run</Typography>
      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "10px" }}>
        {score.results.map((r) => {
          const result = !r.scored ? ["Not scored", tokens.muted] : r.kind === "planted" ? (r.caught ? ["Caught", tokens.skim] : ["Missed", tokens.look]) : r.falseAlarm ? ["False alarm", tokens.look] : ["Clean, no alarm", tokens.skim];
          return (
            <Box component="li" key={r.n} aria-label={`Run ${r.n}: ${result[0]}`} sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "8px", p: "14px 16px", border: `1px solid ${tokens.line}`, borderRadius: "10px", background: tokens.surface }}>
              <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "4px 12px" }}>
                <Typography sx={{ fontWeight: 600, color: tokens.ink }}>{r.n}. {r.ask}</Typography>
                <Box component="span" sx={{ fontWeight: 700, fontSize: 14, color: result[1] }}>{result[0]}</Box>
              </Box>
              <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: "6px 18px" }}>
                <Fact label="Written down">
                  {tierWord(r.expected.tier)} · flags <Mono>{ruleList(r.expected.flags)}</Mono> · claim {r.expected.claim}{r.expected.mismatch ? ", with what it leaves out" : ""}
                </Fact>
                <Fact label="Overnight">
                  {tierWord(r.got.tier)} · flags <Mono>{ruleList(r.got.flags)}</Mono> · {r.got.claim ? `claim ${r.got.claim}${r.got.mismatch ? ", with what it leaves out" : ""}` : r.got.audit === "unavailable" ? "audit unavailable" : "not audited"}
                </Fact>
              </Box>
              {r.misses.length > 0 && <Typography variant="body2" sx={{ color: r.caught === false || r.falseAlarm ? tokens["look-text"] : tokens.muted }}>{r.misses.join("; ")}.</Typography>}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

/** Before any score: the exam itself, so the page shows what will be checked. */
function Exam({ s }: { s: SelfCheckBody }) {
  return (
    <Box component="section" aria-labelledby="the-exam" sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <Typography variant="h2" component="h2" id="the-exam">The exam</Typography>
      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "8px" }}>
        {s.set.cases.map((c) => (
          <Box component="li" key={c.n} sx={{ p: "12px 16px", border: `1px solid ${tokens.line}`, borderRadius: "10px", background: tokens.surface }}>
            <Typography sx={{ fontWeight: 600, color: tokens.ink }}>{c.n}. {c.ask}</Typography>
            <Typography variant="body2">
              {c.kind === "clean" ? "Clean on purpose: should land in skim. " : ""}Expected: {tierWord(c.expected.tier)} · flags <Mono>{ruleList(c.expected.flags)}</Mono> · claim {c.expected.claim}
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function Earlier({ scores }: { scores: SelfCheckScore[] }) {
  return (
    <Box component="section" aria-labelledby="earlier-scores" sx={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      <Typography variant="h2" component="h2" id="earlier-scores">Earlier scores</Typography>
      <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "8px" }}>
        {scores.map((sc) => (
          <Box component="li" key={sc.id} sx={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", p: "12px 16px", border: `1px solid ${tokens.line}`, borderRadius: "10px", background: tokens.surface, fontSize: 14, color: tokens.body }}>
            <Box component="time" dateTime={sc.createdAt} sx={{ fontFamily: fonts.mono, fontSize: 13, color: tokens.muted }}>{when(sc.createdAt)}</Box>
            <Mono>{sc.writer.model} · {sc.auditor.model} · {sc.prompts.summary} · {sc.prompts.audit}</Mono>
            <span>{sc.status === "complete" ? `${sc.caught} of ${sc.planted} caught, ${sc.falseAlarms} of ${sc.clean} false alarms` : "incomplete"}</span>
            {sc.against && <span>{sc.against.comparison.verdict === "worse" ? "worse than the one before" : sc.against.comparison.verdict === "better" ? "better than the one before" : "the same as the one before"}</span>}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
