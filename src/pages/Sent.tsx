import { useParams } from "react-router";
import Typography from "@mui/material/Typography";
import { Kicker, Placeholder } from "../components/bits.tsx";

export function Sent() {
  const { id } = useParams();
  return (
    <>
      <Kicker>What we sent</Kicker>
      <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>
        Every AI Gateway call{id ? " for this run" : ""}
      </Typography>
      <Typography>The exact text, the model, the tokens and the credits, with secrets shown as redacted.</Typography>
      <Placeholder phase="Phase 3">No gateway call has been made yet.</Placeholder>
    </>
  );
}
