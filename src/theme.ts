import { createTheme } from "@mui/material/styles";
import { fonts, tokens } from "./tokens.ts";

// One MUI theme from the tokens (look-and-feel.md: components use the theme's semantic names, never
// raw hex). Checked against the installed @mui/material 9.6 types (llms.mui.com is blocked from cloud
// sessions).
export const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: tokens.primary, contrastText: tokens.ink },
    info: { main: tokens.skim },
    warning: { main: tokens.one },
    error: { main: tokens.look },
    background: { default: tokens.ground, paper: tokens.surface },
    text: { primary: tokens.body, secondary: tokens.muted },
    divider: tokens.line,
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: fonts.body,
    fontSize: 16,
    h1: { fontFamily: fonts.heading, fontWeight: 700, fontSize: "clamp(34px, 5vw, 60px)", lineHeight: 1.04, letterSpacing: "-0.03em", color: tokens.ink, textWrap: "balance" },
    h2: { fontFamily: fonts.heading, fontWeight: 700, fontSize: "20px", lineHeight: 1.25, letterSpacing: "-0.01em", color: tokens.ink, textWrap: "balance" },
    h3: { fontFamily: fonts.heading, fontWeight: 600, fontSize: "17px", lineHeight: 1.25, color: tokens.ink },
    body1: { fontSize: "16px", lineHeight: 1.5, textWrap: "pretty" },
    body2: { fontSize: "14px", lineHeight: 1.5, color: tokens.muted },
    button: { textTransform: "none", fontWeight: 600, fontSize: "15px" },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          minHeight: 44, paddingLeft: 18, paddingRight: 18, borderRadius: 10,
          // The primary blue fills a button; as text on the dark surfaces it would fall under 4.5:1, so
          // an outlined or text button uses the skim blue (look-and-feel.md, Contrast).
          "&.MuiButton-outlined.MuiButton-colorPrimary:not(.Mui-disabled)": { color: tokens.skim, borderColor: tokens.skim },
          "&.MuiButton-text.MuiButton-colorPrimary:not(.Mui-disabled)": { color: tokens.skim },
        },
      },
    },
    // MUI drops the outline for its own ripple; the look's 2px focus ring goes on every control instead.
    MuiButtonBase: {
      styleOverrides: { root: { "&.Mui-focusVisible": { outline: `2px solid ${tokens.skim}`, outlineOffset: 2 } } },
    },
    MuiDrawer: {
      styleOverrides: { paper: { backgroundColor: tokens.surface, backgroundImage: "none", borderColor: tokens.line } },
    },
    MuiLink: { defaultProps: { underline: "hover" }, styleOverrides: { root: { color: tokens.skim } } },
  },
});
