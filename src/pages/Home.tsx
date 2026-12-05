import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { Kicker } from "../components/bits.tsx";
import { TIER_INFO, TIER_ORDER } from "../components/review.tsx";
import { useJson, type Morning } from "../lib/api.ts";
import { fonts } from "../tokens.ts";

export function Home() {
  const loaded = useJson<Morning>("/api/morning?workspace=demo");
  const m = loaded.state === "ok" ? loaded.body : null;
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "14px", maxWidth: 760 }}>
      <Kicker>The morning review for AI coding agents</Kicker>
      <Typography variant="h1">It's 9 AM. Your agents opened previews overnight. Which ones can you trust?</Typography>
      <Typography sx={{ fontSize: 18, maxWidth: 620 }}>
        Overnight collects every Agent Runner run since last morning, flags the risky lines with plain rules, and has two models
        from two providers explain each change and check the agent's own claim against the diff. You decide.
      </Typography>
      {m && m.total > 0 && (
        <Typography aria-label="The demo morning">
          The demo morning:{" "}
          {TIER_ORDER.map((t, i) => (
            <Box component="span" key={t}>
              <Box component="b" sx={{ fontFamily: fonts.heading, color: TIER_INFO[t].color }}>{m.counts[t]}</Box> {TIER_INFO[t].name.toLowerCase()}
              {i < TIER_ORDER.length - 1 ? ", " : "."}
            </Box>
          ))}
        </Typography>
      )}
      {loaded.state === "failed" && <Typography variant="body2">The demo morning's count couldn't load; the morning itself may still open.</Typography>}
      <Box>
        <Button component={RouterLink} to="/demo" variant="contained">
          Open this morning
        </Button>
      </Box>
    </Box>
  );
}
