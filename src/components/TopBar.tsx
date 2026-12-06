import { Link as RouterLink, NavLink, useLocation } from "react-router";
import Box from "@mui/material/Box";
import { Mark } from "./Mark.tsx";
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
          sx={{ display: "flex", alignItems: "center", gap: "10px", color: tokens.ink, textDecoration: "none", fontFamily: fonts.heading, fontWeight: 700, fontSize: 20 }}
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
            What we sent
          </Box>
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
        <Box
          component="span"
          sx={{ display: "inline-flex", alignItems: "center", gap: "8px", px: "12px", py: "8px", border: `1px solid ${tokens.line}`, borderRadius: "999px", fontSize: 13, color: tokens.muted }}
        >
          <Box component="span" aria-hidden="true" sx={{ width: 8, height: 8, borderRadius: "50%", background: tokens.skim, flex: "none" }} />
          {live ? "Live workspace" : "Demo workspace · Pinecone & Parol"}
        </Box>
      </Box>
    </Box>
  );
}
