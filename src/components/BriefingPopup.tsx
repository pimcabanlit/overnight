import { useState } from "react";
import { useLocation } from "react-router";
import Dialog from "@mui/material/Dialog";
import IconButton from "@mui/material/IconButton";
import { BriefingSheet } from "./BriefingSheet.tsx";
import { useJson, type Briefing } from "../lib/api.ts";
import { daylight, tokens } from "../tokens.ts";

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
      maxWidth={false}
      aria-labelledby="briefing-popup-title"
      slotProps={{
        // Edge to edge on a phone (no gutters), a centred sheet from 600px up.
        paper: { sx: { background: { xs: daylight.day, sm: "transparent" }, boxShadow: { xs: "none", sm: "0 30px 80px rgba(0, 0, 0, 0.45)" }, m: { xs: 0, sm: "32px auto" }, width: { xs: "100%", sm: "calc(100% - 64px)" }, maxWidth: { xs: "100%", sm: 680 }, minHeight: { xs: "100%", sm: "auto" }, borderRadius: { xs: 0, sm: "24px" } } },
        // The night recedes so the sheet is all there is (Pim, Dec 8).
        backdrop: { sx: { background: "rgba(8, 6, 24, 0.85)", backdropFilter: "blur(6px)" } },
        // Focusing the sheet on open scrolls past its top margin; keep the dark gap above it (Pim, Dec 8).
        transition: { onEntering: (node: HTMLElement) => { node.scrollTop = 0; }, onEntered: (node: HTMLElement) => { node.scrollTop = 0; } },
      }}
    >
      <BriefingSheet
        b={loaded.body}
        workspace={workspace}
        level={2}
        titleId="briefing-popup-title"
        onLeave={close}
        bandAction={
          <IconButton onClick={close} aria-label="Close the briefing" sx={{ ml: { xs: "auto", sm: "4px" }, color: daylight["day-ink"], width: 44, height: 44, "&:hover": { background: daylight["day-line"] } }}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
              <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </IconButton>
        }
      />
    </Dialog>
  );
}
