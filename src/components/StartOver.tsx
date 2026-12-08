import { useState } from "react";
import Box from "@mui/material/Box";
import type { SxProps, Theme } from "@mui/material/styles";
import { act } from "../lib/api.ts";
import { SEEN_KEY } from "./BriefingPopup.tsx";
import { tokens } from "../tokens.ts";

/**
 * "Start the demo over" (Pim, Dec 8): forgets this visitor's own answers, approvals and send-backs (the server
 * expires their cookie; it is HttpOnly, so the page can't), lets the briefing pop-up show again, and reloads
 * the demo morning as a first-time visitor sees it. Nothing shared changes.
 */
export function StartOver({ label = "Start the demo over", sx }: { label?: string; sx?: SxProps<Theme> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setFailed(null);
    const res = await act<{ startedOver: true }>({ workspace: "demo", action: "start_over" });
    if (!res.ok) {
      setBusy(false);
      setFailed(res.message);
      return;
    }
    try {
      sessionStorage.removeItem(SEEN_KEY);
    } catch {
      // Storage blocked: the pop-up stays closed, and the demo still starts over.
    }
    window.location.assign("/demo");
  };
  return (
    <>
      <Box component="button" type="button" disabled={busy} onClick={go}
        sx={sx ?? { font: "inherit", fontSize: "inherit", color: tokens.primary, background: "none", border: 0, p: 0, minHeight: 24, cursor: busy ? "progress" : "pointer", textDecoration: "none", "&:hover": { textDecoration: "underline" } }}>
        {busy ? "Starting over…" : label}
      </Box>
      {failed && <Box component="span" role="alert" sx={{ color: tokens["look-text"], ml: "8px" }}>{failed}</Box>}
    </>
  );
}
