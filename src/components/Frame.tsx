import { useState, type ReactNode } from "react";
import Box from "@mui/material/Box";
import GlobalStyles from "@mui/material/GlobalStyles";
import { TopBar } from "./TopBar.tsx";
import { HowItWorks } from "./HowItWorks.tsx";
import { BriefingPopup } from "./BriefingPopup.tsx";
import { fonts, groundAt, tierTints, tokens } from "../tokens.ts";
import { useDawnShare } from "../lib/dawn.tsx";

const rootVars = Object.fromEntries([
  ...Object.entries(tokens).map(([name, value]) => [`--${name}`, value]),
  ...Object.entries(tierTints).map(([name, value]) => [`--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value]),
]);

/**
 * The dawn frame: the ground moves from night toward a lighter indigo as the morning is cleared: the share of
 * runs with a stored decision, set by the morning and run pages (look-and-feel.md, Rule 1).
 */
export function Frame({ children }: { children: ReactNode }) {
  const cleared = useDawnShare();
  const [howOpen, setHowOpen] = useState(false);
  return (
    <>
      <GlobalStyles
        styles={{
          ":root": rootVars,
          // The night sky: darkest at the top of the page, over the ground, which lightens as runs are cleared.
          body: { minHeight: "100vh", backgroundColor: groundAt(cleared), backgroundImage: `linear-gradient(180deg, ${tokens.ground} 0px, rgba(15, 12, 42, 0) 900px)`, backgroundRepeat: "no-repeat", transition: "background-color 700ms ease" },
          "h1, h2, h3": { textWrap: "balance" },
          "code, .mono": { fontFamily: fonts.mono },
          ":focus-visible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 },
          "@media (prefers-reduced-motion: reduce)": {
            "*, *::before, *::after": { transition: "none !important", animation: "none !important" },
          },
        }}
      />
      <Box
        component="a"
        href="#main"
        sx={{ position: "absolute", left: -999, top: 8, px: "14px", py: "10px", background: tokens.ink, color: tokens.ground, borderRadius: "8px", zIndex: 10, "&:focus": { left: 8 } }}
      >
        Skip to the content
      </Box>
      <TopBar onHowItWorks={() => setHowOpen(true)} />
      <Box sx={{ maxWidth: 1200, mx: "auto", px: "20px" }}>
        <Box component="main" id="main" tabIndex={-1} sx={{ py: "40px", pb: "80px", display: "flex", flexDirection: "column", gap: "36px", "&:focus": { outline: "none" } }}>
          {children}
        </Box>
      </Box>
      <HowItWorks open={howOpen} onClose={() => setHowOpen(false)} />
      <BriefingPopup />
    </>
  );
}
