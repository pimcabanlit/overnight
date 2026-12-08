import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { lead } from "../components/bits.tsx";
import { Fact, Mono, srOnly, Status, TIER_INFO } from "../components/review.tsx";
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
      <Box sx={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        <Typography variant="h1">How good is the reviewer</Typography>
        <Typography sx={lead}>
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
      {latest ? <Latest score={latest} before={latest.against ? s.scores.find((x) => x.id === latest.against!.id) ?? null : null} /> : (
        <Status>
          {s.on
            ? "No score yet. The self-check runs each morning after the collection, and only when the models or the prompts have changed since the last score."
            : "No score yet. The self-check is switched off, so nothing has been scored or spent. Below is the exam it will sit."}
        </Status>
      )}
      {latest ? <Runs score={latest} /> : <Exam s={s} />}
      {earlier.length > 0 && <Earlier scores={earlier} />}
      <Typography variant="body2">
        Every call the self-check makes goes through AI Gateway inside the day's budget and its own cap, and is listed on <Link component={RouterLink} to="/sent">AI Gateway</Link> as "Self-check".
      </Typography>
    </>
  );
}

const capsLabel = { fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", color: tokens.faint } as const;

/** One measure before and after the change, as two capsule bars on one scale (look-and-feel.md, The self-check). */
function Measure({ label, note, after, before, max, higherBetter, show }: { label: string; note: string; after: number; before: number | null; max: number; higherBetter: boolean; show: (n: number) => string }) {
  const worse = before !== null && (higherBetter ? after < before : after > before);
  const tone = worse ? tokens.look : tokens.skim;
  const h = (v: number) => `${Math.max(6, Math.round((110 * v) / Math.max(max, 1e-9)))}px`;
  const bar = (v: number, color: string, glow: boolean) => (
    <Box component="span" aria-hidden="true" sx={{ width: "100%", maxWidth: 72, height: h(v), borderRadius: "999px 999px 8px 8px", background: `linear-gradient(180deg, ${color}, rgba(15, 12, 42, 0.2))`, boxShadow: glow ? `0 0 22px ${tierTints.lookLine}` : "none" }} />
  );
  const big = before === null;
  const column = (v: number, color: string, glow: boolean, sr: string, word: string | null, ink: string) => (
    <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: "8px" }}>
      <Box sx={{ height: 170, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: "8px" }}>
        <Box component="span" sx={{ fontFamily: fonts.heading, fontSize: big ? 40 : 26, fontWeight: 300, lineHeight: 1, color: ink, whiteSpace: "nowrap" }}>
          {!big && <Box component="span" sx={srOnly}>{sr}: </Box>}<span>{show(v)}</span>
        </Box>
        {bar(v, color, glow)}
      </Box>
      {word && <Box component="span" aria-hidden="true" sx={{ fontSize: 12, lineHeight: 1, color: tokens.faint }}>{word}</Box>}
    </Box>
  );
  return (
    <Box component="figure" sx={{ m: 0, display: "flex", flexDirection: "column", gap: "12px", p: "20px", borderRadius: "20px", border: `1px solid ${tokens.line}`, background: tokens.surface, minWidth: 0 }}>
      <Box component="figcaption" sx={capsLabel}>{label}</Box>
      {/* One fixed chart area in every card: the bars stand on one baseline, the numbers sit on their bars in
          one size, and "before" and "now" share one line, so cards side by side line up (Pim, Dec 8). */}
      <Box sx={{ display: "flex", gap: "14px" }}>
        {before !== null && column(before, tokens.line, false, "Before", "before", tokens.muted)}
        {column(after, label === "Cost" ? tokens.primary : tone, worse, "Now", before !== null ? "now" : null, worse ? tokens["look-text"] : tokens.ink)}
      </Box>
      <Typography variant="body2">{note}</Typography>
    </Box>
  );
}

function Latest({ score, before }: { score: SelfCheckScore; before: SelfCheckScore | null }) {
  const of = (total: number) => (n: number) => `${n} of ${total}`;
  const changed = (now: string, was: string | undefined) => before !== null && was !== undefined && now !== was;
  const promptChip = (v: string, was: string | undefined) =>
    changed(v, was) ? <Box component="span" title={`was ${was}`} sx={{ background: tierTints.lookFill, color: tokens["look-text"], px: "5px", borderRadius: "4px" }}>{v}</Box> : v;
  return (
    <Box component="section" aria-labelledby="latest-score" sx={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: "6px 14px" }}>
        <Typography variant="h2" component="h2" id="latest-score">{before ? "Before and after the change" : "The latest score"}</Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", fontSize: 14, color: tokens.muted }}>
          {before && (
            <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <Box component="span" aria-hidden="true" sx={{ width: 10, height: 10, borderRadius: "50%", background: tokens.line }} />
              Before: <Box component="time" dateTime={before.createdAt} sx={{ fontFamily: fonts.mono, fontSize: 13 }}>{when(before.createdAt)}</Box>
            </Box>
          )}
          <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <Box component="span" aria-hidden="true" sx={{ width: 10, height: 10, borderRadius: "50%", background: tokens.primary }} />
            {before ? "Now: " : ""}<Box component="time" dateTime={score.createdAt} sx={{ fontFamily: fonts.mono, fontSize: 13 }}>{when(score.createdAt)}</Box>
          </Box>
        </Box>
      </Box>
      {score.status === "incomplete" && (
        <Callout tone="one">
          Incomplete: some runs weren't audited (today's AI budget, the self-check's cap, or an answer that didn't check out), so this score isn't compared and doesn't count as a baseline. The next check finishes it from the cache.
        </Callout>
      )}
      {score.against && <Against score={score} />}
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "18px" }}>
        <Measure label="Planted risks caught" note="every flag, the tier or higher, and the audit's catch" after={score.caught} before={before?.caught ?? null} max={score.planted} higherBetter show={of(score.planted)} />
        <Measure label="Claim verdicts right" note="the audit's word on each agent's claim" after={score.verdictsRight} before={before?.verdictsRight ?? null} max={score.cases} higherBetter show={of(score.cases)} />
        <Measure label="False alarms" note="clean runs that landed anywhere but skim; lower is better" after={score.falseAlarms} before={before?.falseAlarms ?? null} max={score.clean} higherBetter={false} show={of(score.clean)} />
        <Measure label="Cost" note="this score's own calls, in credits; cached answers are free" after={score.credits} before={before?.credits ?? null} max={Math.max(score.credits, before?.credits ?? 0)} higherBetter={false} show={(n) => n.toFixed(2)} />
      </Box>
      <Box component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: "12px 20px", p: "16px 20px", border: `1px solid ${tokens.line}`, borderRadius: "14px", background: tokens.inset }}>
        <Fact label="Writer"><Mono>{score.writer.provider} · {score.writer.model}</Mono></Fact>
        <Fact label="Auditor"><Mono>{score.auditor.provider} · {score.auditor.model}</Mono></Fact>
        <Fact label="Prompts">
          {changed(score.prompts.summary, before?.prompts.summary) || changed(score.prompts.audit, before?.prompts.audit)
            ? <Mono>{promptChip(score.prompts.summary, before?.prompts.summary)} · {promptChip(score.prompts.audit, before?.prompts.audit)}</Mono>
            : <Mono>{score.prompts.summary} · {score.prompts.audit}</Mono>}
        </Fact>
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
    <Box role="note" sx={{ p: "12px 16px", borderRadius: "14px", border: `1px solid ${line}`, background: fill }}>
      <Typography variant="body2" sx={{ color: ink }}>{children}</Typography>
    </Box>
  );
}

/** Each run: what was written down, what Overnight did, and the result in words (never colour alone). */
function Runs({ score }: { score: SelfCheckScore }) {
  const verdict = (r: SelfCheckScore["results"][number]): [string, string, boolean] =>
    !r.scored ? ["Not scored", tokens.muted, false] : r.kind === "planted" ? (r.caught ? ["Caught", tokens.skim, false] : ["Missed", tokens.look, true]) : r.falseAlarm ? ["False alarm", tokens.look, true] : ["Clean, no alarm", tokens.muted, false];
  const count = (name: string) => score.results.filter((r) => verdict(r)[0] === name).length;
  return (
    <Box component="section" aria-labelledby="runs-scored" sx={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "6px 14px" }}>
        <Typography variant="h2" component="h2" id="runs-scored">Run by run</Typography>
        <Box component="span" sx={{ fontSize: 15, color: tokens.muted }}>
          <Box component="b" sx={{ fontWeight: 500, color: tokens.skim }}>{count("Caught")}</Box> caught · <Box component="b" sx={{ fontWeight: 500, color: tokens["look-text"] }}>{count("Missed")}</Box> missed · <Box component="b" sx={{ fontWeight: 500, color: tokens.body }}>{count("Clean, no alarm")}</Box> clean, no alarm{count("False alarm") ? <> · <Box component="b" sx={{ fontWeight: 500, color: tokens["look-text"] }}>{count("False alarm")}</Box> false alarms</> : null}
        </Box>
      </Box>
      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(230px, 100%), 1fr))", gap: "14px" }}>
        {score.results.map((r) => {
          const [word, color, bad] = verdict(r);
          return (
            <Box component="li" key={r.n} aria-label={`Run ${r.n}: ${word}`} sx={{ display: "flex", flexDirection: "column", gap: "10px", p: "16px", borderRadius: "14px", border: `1px solid ${bad ? tokens.look : tokens.line}`, background: bad ? tierTints.lookFill : tokens.surface, minWidth: 0 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <Box component="span" aria-hidden="true" sx={{ fontFamily: fonts.heading, fontSize: 36, fontWeight: 200, lineHeight: 1, color: tokens.faint }}>{r.n}</Box>
                <Box component="span" sx={{ px: "10px", py: "2px", borderRadius: "999px", border: `1.5px solid ${color}`, color: color === tokens.look ? tokens["look-text"] : color, fontSize: 13, whiteSpace: "nowrap" }}>{word}</Box>
              </Box>
              <Typography component="h3" sx={{ m: 0, fontSize: 16, lineHeight: 1.3, fontWeight: 500, color: tokens.ink, overflowWrap: "anywhere" }}><Box component="span" sx={srOnly}>{r.n}. </Box>{r.ask}</Typography>
              <Box component="dl" sx={{ m: 0, display: "flex", flexDirection: "column", gap: "8px", fontSize: 13, lineHeight: 1.45 }}>
                <Box>
                  <Box component="dt" sx={{ ...capsLabel, fontSize: 11 }}>Expected</Box>
                  <Box component="dd" sx={{ m: 0, color: tokens.muted }}>{tierWord(r.expected.tier)} · <Mono>{ruleList(r.expected.flags)}</Mono> · claim {r.expected.claim}{r.expected.mismatch ? ", with what it leaves out" : ""}</Box>
                </Box>
                <Box>
                  <Box component="dt" sx={{ ...capsLabel, fontSize: 11 }}>Overnight said</Box>
                  <Box component="dd" sx={{ m: 0, color: tokens.muted }}>
                    {tierWord(r.got.tier)} · <Mono>{ruleList(r.got.flags)}</Mono> · {r.got.claim ? `claim ${r.got.claim}${r.got.mismatch ? ", with what it leaves out" : ""}` : r.got.audit === "unavailable" ? "audit unavailable" : "not audited"}
                  </Box>
                </Box>
              </Box>
              {r.misses.length > 0 && <Typography variant="body2" sx={{ fontSize: 13, color: bad ? tokens["look-text"] : tokens.muted }}>{r.misses.join("; ")}.</Typography>}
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
      <Box component="ol" sx={{ m: 0, p: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(230px, 100%), 1fr))", gap: "14px" }}>
        {s.set.cases.map((c) => (
          <Box component="li" key={c.n} sx={{ display: "flex", flexDirection: "column", gap: "8px", p: "16px", border: `1px solid ${tokens.line}`, borderRadius: "14px", background: tokens.surface }}>
            <Box component="span" aria-hidden="true" sx={{ fontFamily: fonts.heading, fontSize: 36, fontWeight: 200, lineHeight: 1, color: tokens.faint }}>{c.n}</Box>
            <Typography sx={{ fontWeight: 500, color: tokens.ink }}><Box component="span" sx={srOnly}>{c.n}. </Box>{c.ask}</Typography>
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
          <Box component="li" key={sc.id} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 16px", p: "12px 16px", borderRadius: "14px", background: tokens.surface, fontSize: 15, color: tokens.body }}>
            <Box component="span" aria-hidden="true" sx={{ flex: "none", width: 12, height: 12, borderRadius: "50%", background: sc.status !== "complete" ? tokens.one : sc.against?.comparison.verdict === "worse" ? tokens.look : tokens.skim, boxShadow: sc.against?.comparison.verdict === "worse" ? `0 0 10px ${tokens.look}` : "none" }} />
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
