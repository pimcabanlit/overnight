import { useParams } from "react-router";
import Typography from "@mui/material/Typography";
import { Kicker, Placeholder } from "../components/bits.tsx";

export function Run({ workspace }: { workspace: "demo" | "live" }) {
  const { id = "" } = useParams();
  return (
    <>
      <Kicker>{workspace === "demo" ? "Demo workspace" : "Live workspace"} · run</Kicker>
      <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>
        A run
      </Typography>
      <Typography variant="body2">
        Run <code>{id}</code>
      </Typography>
      <Placeholder phase="Phases 3 and 4">The agent's story checked line by line, the flags with their lines, the decision and what this review read.</Placeholder>
    </>
  );
}
