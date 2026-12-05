import Typography from "@mui/material/Typography";
import { Kicker, Placeholder } from "../components/bits.tsx";

export function Trends() {
  return (
    <>
      <Kicker>Trends</Kicker>
      <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>
        What the mornings are teaching you
      </Typography>
      <Typography>Every decision and answer is a row in Netlify Database, counted here.</Typography>
      <Placeholder phase="Phase 5">Not enough mornings yet: the charts draw only real rows.</Placeholder>
    </>
  );
}
