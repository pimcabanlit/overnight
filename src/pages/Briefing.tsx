import { Link as RouterLink, useSearchParams } from "react-router";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { BriefingSheet } from "../components/BriefingSheet.tsx";
import { Status } from "../components/review.tsx";
import { useJson, type Briefing as BriefingBody } from "../lib/api.ts";

// The morning briefing (look-and-feel.md, The morning briefing; build plan, Phase 6, task 5): a short daily
// digest of the morning on white, from Pim's mockup; the same sheet as the pop-up on arrival, and the email's
// "View online".

export function Briefing() {
  const [params] = useSearchParams();
  const workspace = params.get("workspace") === "live" ? "live" : "demo";
  const loaded = useJson<BriefingBody>(`/api/briefing?workspace=${workspace}`);
  const other = workspace === "demo" ? "live" : "demo";
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "16px", maxWidth: 860, width: "100%", mx: "auto" }}>
      {loaded.state !== "ok" && <Typography variant="h1" sx={{ fontSize: "clamp(30px, 4.5vw, 50px)" }}>The morning briefing</Typography>}
      {loaded.state === "loading" && <Status>Loading the briefing…</Status>}
      {loaded.state === "failed" && <Status>Couldn't load the briefing. Try again in a moment.</Status>}
      {loaded.state === "ok" && (
        <BriefingSheet
          b={loaded.body}
          workspace={workspace}
          level={1}
          footer={
            loaded.body.total === 0 ? (
              <Box component="p" sx={{ m: 0, textAlign: "center", fontSize: 15 }}>Nothing to review this morning. The next briefing comes after the next collection.</Box>
            ) : null
          }
        />
      )}
      <Typography variant="body2">
        Built from this morning's review, so nothing is read twice.{" "}
        <Link component={RouterLink} to={other === "demo" ? "/briefing" : "/briefing?workspace=live"}>
          The {other} workspace's briefing
        </Link>
      </Typography>
    </Box>
  );
}
