import { useState } from "react";
import { useLocation } from "react-router";
import Dialog from "@mui/material/Dialog";
import IconButton from "@mui/material/IconButton";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import { BriefingSheet } from "./BriefingSheet.tsx";
import { useJson, type Briefing } from "../lib/api.ts";
import { paper, tokens } from "../tokens.ts";

// The morning briefing as the first thing a visitor sees (look-and-feel.md, Paper; Pim, Dec 6): a pop-up over
// whatever page they arrive on, once a visit (this tab's sessionStorage), never on /briefing itself and never
// on a quiet morning. It closes with its × button, Escape, a click outside, or by following any link in it,
// and stays closed for the rest of the visit.

export const SEEN_KEY = "overnight:briefing-seen";

function seen(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true; // Storage blocked: never trap a visitor in a pop-up they can't keep closed.
  }
}
function markSeen() {
  try {
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Nothing to keep; the pop-up closes all the same.
  }
}

export function BriefingPopup() {
  const { pathname } = useLocation();
  // Decided once, on arrival: later navigation never opens it.
  const [wanted] = useState(() => !seen() && !pathname.startsWith("/briefing"));
  const workspace = pathname.startsWith("/live") ? "live" : "demo";
  if (!wanted) return null;
  return <Popup workspace={workspace} />;
}

function Popup({ workspace }: { workspace: "demo" | "live" }) {
  const loaded = useJson<Briefing>(`/api/briefing?workspace=${workspace}`);
  const [open, setOpen] = useState(true);
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("sm"));
  const close = () => {
    markSeen();
    setOpen(false);
  };
  if (loaded.state !== "ok" || loaded.body.total === 0) return null;
  return (
    <Dialog
      open={open}
      onClose={close}
      scroll="body"
      fullWidth
      maxWidth="md"
      fullScreen={phone}
      aria-labelledby="briefing-popup-title"
      slotProps={{
        paper: { sx: { background: { xs: paper.paper, sm: "transparent" }, boxShadow: "none", m: { xs: 0, sm: "32px" }, borderRadius: { xs: 0, sm: "16px" } } },
        backdrop: { sx: { background: "rgba(18, 24, 31, 0.72)" } },
      }}
    >
      <BriefingSheet
        b={loaded.body}
        workspace={workspace}
        level={2}
        titleId="briefing-popup-title"
        onLeave={close}
        bandAction={
          <IconButton onClick={close} aria-label="Close the briefing" sx={{ ml: { xs: "auto", sm: "4px" }, color: tokens.ink, width: 44, height: 44, "&:hover": { background: tokens.raised } }}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
              <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </IconButton>
        }
      />
    </Dialog>
  );
}
