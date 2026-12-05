import { Link as RouterLink } from "react-router";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { Kicker, Placeholder } from "../components/bits.tsx";

export function Home() {
  return (
    <>
      <Box sx={{ display: "flex", flexDirection: "column", gap: "14px", maxWidth: 760 }}>
        <Kicker>The morning review for AI coding agents</Kicker>
        <Typography variant="h1">It's 9 AM. Your agents opened previews overnight. Which ones can you trust?</Typography>
        <Typography sx={{ fontSize: 18, maxWidth: 620 }}>
          Overnight collects every Agent Runner run since last morning, flags the risky lines with plain rules, and has two models
          from two providers explain each change and check the agent's own claim against the diff. You decide.
        </Typography>
        <Box>
          <Button component={RouterLink} to="/demo" variant="contained">
            Open this morning
          </Button>
        </Box>
      </Box>
      <Placeholder phase="Phase 4">The demo morning's count comes from the Database once the seed runs are collected.</Placeholder>
    </>
  );
}
