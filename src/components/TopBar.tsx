import { Link as RouterLink, NavLink, useLocation } from "react-router";
import Box from "@mui/material/Box";
import { Mark } from "./Mark.tsx";
import { StartOver } from "./StartOver.tsx";
import { fonts, tokens } from "../tokens.ts";

const navItem = {
  display: "inline-flex",
  alignItems: "center",
  minHeight: 44,
  px: "14px",
  borderRadius: "8px",
  color: tokens.muted,
  textDecoration: "none",
  font: "inherit",
  fontSize: 14,
  fontWeight: 600,
  background: "none",
  border: 0,
  cursor: "pointer",
  "&:hover": { background: tokens.raised, color: tokens.ink },
  "&[aria-current='page']": { background: tokens.raised, color: tokens.ink },
} as const;

/** The top bar on every page (look-and-feel.md, The top bar). */
export function TopBar({ onHowItWorks }: { onHowItWorks: () => void }) {
  const { pathname } = useLocation();
  const live = pathname.startsWith("/live");
  return (
    <Box component="header" sx={{ borderBottom: `1px solid ${tokens.raised}` }}>
      <Box sx={{ maxWidth: 1200, mx: "auto", px: "20px", py: "14px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px 24px" }}>
        <Box
          component={RouterLink}
          to={live ? "/live" : "/demo"}
          sx={{ display: "flex", alignItems: "center", gap: "10px", color: tokens.ink, textDecoration: "none", fontFamily: fonts.heading, fontWeight: 500, fontSize: 20 }}
        >
          <Mark />
          Overnight
        </Box>
        <Box component="nav" aria-label="Main" sx={{ display: "flex", flexWrap: "wrap", gap: "4px", flex: "1 1 auto" }}>
          <Box component={NavLink} to={live ? "/live" : "/demo"} end={false} sx={navItem}>
            Morning
          </Box>
          <Box component={NavLink} to="/trends" sx={navItem}>
            Trends
          </Box>
          <Box component={NavLink} to="/sent" sx={navItem}>
            Gateway Log
          </Box>
          {/* The story's tabs first (morning, trends, the gateway's log), then the extras (Pim, Dec 8). */}
          <Box aria-hidden="true" sx={{ alignSelf: "center", width: "1px", height: 20, mx: "6px", background: tokens.line }} />
          <Box component={NavLink} to="/try" sx={navItem}>
            Try your diff
          </Box>
          <Box component={NavLink} to="/self-check" sx={navItem}>
            Self-check
          </Box>
          <Box component="button" type="button" aria-haspopup="dialog" onClick={onHowItWorks} sx={navItem}>
            How it works
          </Box>
        </Box>
        {/* Upper right, like the tabs (Pim, Dec 8): forgets this visitor's own demo clicks and reloads the morning. */}
        {!live && <StartOver sx={navItem} />}
      </Box>
    </Box>
  );
}
