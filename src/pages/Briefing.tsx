import { Link as RouterLink, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { Kicker, Panel } from "../components/bits.tsx";
import { Status } from "../components/review.tsx";
import { useJson, type Briefing as BriefingBody } from "../lib/api.ts";
import { fonts, tierTints, tokens } from "../tokens.ts";

// The morning briefing (look-and-feel.md, The morning briefing; build plan, Phase 6, task 5): a short daily
// digest of the morning, like a newsletter, from Pim's mockup. Also the email's "View online". Everything
// from an agent's run (titles, claims) is React text.

const TIERS = [
  { key: "look_closely", label: "Look closely", note: "Needs your review", color: tokens["look-text"], fill: tierTints.lookFill, line: tierTints.lookLine },
  { key: "one_look", label: "One look", note: "A quick check", color: tokens["one-text"], fill: tierTints.oneFill, line: tierTints.oneLine },
  { key: "skim", label: "Skim", note: "Likely safe to approve", color: tokens.skim, fill: tierTints.skimFill, line: "rgba(128, 171, 250, 0.4)" },
] as const;

const runs = (n: number) => `${n} run${n === 1 ? "" : "s"}`;
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function Briefing() {
  const [params] = useSearchParams();
  const workspace = params.get("workspace") === "live" ? "live" : "demo";
  const loaded = useJson<BriefingBody>(`/api/briefing?workspace=${workspace}`);
  const other = workspace === "demo" ? "live" : "demo";
  return (
    <>
      <Box sx={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: 760 }}>
        <Kicker>
          {loaded.state === "ok" && loaded.body.day ? `${dayLabel(loaded.body.day)} · ` : ""}Morning briefing · {workspace === "demo" ? "Demo workspace" : "Live workspace"}
        </Kicker>
        <Typography variant="h1" sx={{ fontSize: "clamp(30px, 4.5vw, 50px)" }}>
          {loaded.state === "ok" ? headline(loaded.body) : "The morning briefing"}
        </Typography>
        <Typography>
          What your AI agents changed overnight, and what to review first. Built from this morning's review, so nothing is read twice.{" "}
          <Link component={RouterLink} to={other === "demo" ? "/briefing" : "/briefing?workspace=live"}>
            The {other} workspace's briefing
          </Link>
        </Typography>
      </Box>

      {loaded.state === "loading" && <Status>Loading the briefing…</Status>}
      {loaded.state === "failed" && <Status>Couldn't load the briefing. Try again in a moment.</Status>}
      {loaded.state === "ok" && <Body b={loaded.body} workspace={workspace} />}
    </>
  );
}

function headline(b: BriefingBody): string {
  if (b.total === 0) return "A quiet night: nothing came in.";
  const close = b.counts.look_closely;
  return `${runs(b.total)} came in overnight. ${close === 0 ? "None needs" : close === 1 ? "1 needs" : `${close} need`} a closer look.`;
}

function Body({ b, workspace }: { b: BriefingBody; workspace: "demo" | "live" }) {
  const runHref = (id: string) => `/${workspace}/runs/${id}`;
  if (b.total === 0) return <Status>Nothing to review this morning. The next briefing comes after the next collection.</Status>;
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "24px", maxWidth: 900 }}>
      <Box component="ul" aria-label="Runs by tier" sx={{ m: 0, p: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "12px" }}>
        {TIERS.map((t) => (
          <Box component="li" key={t.key} sx={{ display: "flex", alignItems: "center", gap: "14px", p: "14px 18px", borderRadius: "12px", border: `1px solid ${t.line}`, background: t.fill }}>
            <Box component="span" sx={{ fontFamily: fonts.heading, fontWeight: 700, fontSize: 40, lineHeight: 1, color: t.color }}>{b.counts[t.key]}</Box>
            <Box sx={{ display: "flex", flexDirection: "column" }}>
              <Box component="span" sx={{ fontWeight: 700, color: tokens.ink }}>{t.label}</Box>
              <Box component="span" sx={{ fontSize: 14, color: tokens.body }}>{t.note}</Box>
            </Box>
          </Box>
        ))}
      </Box>

      {b.top && (
        <Box component="section" aria-labelledby="brief-top" sx={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <Typography variant="h2" component="h2" id="brief-top">The top item to review</Typography>
          <Panel label="The top item">
            <Typography variant="h3" component="h3" sx={{ fontFamily: fonts.heading, fontSize: 20, m: 0 }}>
              <Link component={RouterLink} to={runHref(b.top.runId)} sx={{ color: tokens.ink }}>{b.top.title}</Link>
            </Typography>
            {b.top.said.length > 0 && (
              <Typography variant="body2" sx={{ color: tokens.body }}>
                The agent said: <Box component="span" sx={{ color: tokens["look-text"], textDecoration: "line-through" }}>{b.top.said.join(" ")}</Box>
              </Typography>
            )}
            {b.top.found && <Typography variant="body2" sx={{ color: tokens.body }}>The audit found: {b.top.found}</Typography>}
            <Chips flags={b.top.flags} />
          </Panel>
        </Box>
      )}

      {b.notable.length > 0 && (
        <Box component="section" aria-labelledby="brief-notable" sx={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <Typography variant="h2" component="h2" id="brief-notable">Other notable changes</Typography>
          <Box component="ul" sx={{ m: 0, pl: "20px", display: "flex", flexDirection: "column", gap: "8px", "& li::marker": { color: tokens.skim } }}>
            {b.notable.map((n) => (
              <Box component="li" key={n.runId}>
                <Link component={RouterLink} to={runHref(n.runId)} sx={{ fontWeight: 700, color: tokens.ink }}>{n.title}</Link>
                <Box component="span" sx={{ color: tokens.body }}>{n.flags.length ? `: ${n.flags.slice(0, 2).join(", ")}.` : ": the audit questioned the claim."}</Box>
              </Box>
            ))}
          </Box>
        </Box>
      )}

      {b.bigPicture && (
        <Box component="section" aria-labelledby="brief-big" sx={{ p: "16px 20px", borderRadius: "12px", background: tokens.raised, display: "flex", flexDirection: "column", gap: "4px" }}>
          <Typography variant="h2" component="h2" id="brief-big" sx={{ fontSize: 18 }}>The bigger picture</Typography>
          <Typography sx={{ color: tokens.body }}>{b.bigPicture.text}</Typography>
          <Typography variant="body2">{b.bigPicture.source === "ai" ? "Written once this morning by the writer model, through AI Gateway, from the night's tiers and flags (no code)." : "Counted from the rules' flags: no model was asked this morning."}</Typography>
        </Box>
      )}

      <Box>
        <Button component={RouterLink} to={`/${workspace}`} variant="contained">Open Overnight</Button>
      </Box>
    </Box>
  );
}

function Chips({ flags }: { flags: string[] }) {
  if (flags.length === 0) return null;
  return (
    <Box component="ul" aria-label="Flags" sx={{ m: 0, p: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: "8px" }}>
      {flags.map((f) => (
        <Box component="li" key={f} sx={{ px: "10px", py: "4px", borderRadius: "999px", border: `1px solid ${tierTints.lookLine}`, background: tierTints.lookFill, color: tokens["look-text"], fontSize: 14 }}>{f}</Box>
      ))}
    </Box>
  );
}
