import { createTheme } from "@mui/material/styles";
import { fonts, tokens } from "./tokens.ts";

// One MUI theme from the tokens (look-and-feel.md: components use the theme's semantic names, never
// raw hex). Checked against the installed @mui/material 9.6 types (llms.mui.com is blocked from cloud
// sessions).
export const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: tokens.primary, contrastText: tokens.ground },
    info: { main: tokens.skim },
    warning: { main: tokens.one },
    error: { main: tokens.look },
    background: { default: tokens.ground, paper: tokens.surface },
    text: { primary: tokens.body, secondary: tokens.muted },
    divider: tokens.line,
  },
  shape: { borderRadius: 14 },
  typography: {
    fontFamily: fonts.body,
    fontSize: 16,
    h1: { fontFamily: fonts.heading, fontWeight: 400, fontSize: "clamp(34px, 4.6vw, 56px)", lineHeight: 1.05, letterSpacing: "-0.025em", color: tokens.ink, textWrap: "balance" },
    h2: { fontFamily: fonts.heading, fontWeight: 500, fontSize: "22px", lineHeight: 1.2, letterSpacing: "-0.01em", color: tokens.ink, textWrap: "balance" },
    h3: { fontFamily: fonts.heading, fontWeight: 500, fontSize: "18px", lineHeight: 1.25, color: tokens.ink },
    body1: { fontSize: "16px", lineHeight: 1.5, textWrap: "pretty" },
    body2: { fontSize: "14px", lineHeight: 1.5, color: tokens.muted },
    button: { textTransform: "none", fontWeight: 500, fontSize: "16px" },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          minHeight: 44, paddingLeft: 22, paddingRight: 22, borderRadius: 999,
          // Periwinkle fills a button with night text; an outlined button keeps light text inside a
          // periwinkle edge, and a text button is periwinkle (5.1:1 or more on every surface; look-and-feel.md, Contrast).
          "&.MuiButton-outlined.MuiButton-colorPrimary:not(.Mui-disabled)": { color: tokens.ink, borderColor: tokens.primary, borderWidth: 1.5 },
          "&.MuiButton-text.MuiButton-colorPrimary:not(.Mui-disabled)": { color: tokens.primary },
        },
      },
    },
    // MUI drops the outline for its own ripple; the look's 2px focus ring goes on every control instead.
    MuiButtonBase: {
      styleOverrides: { root: { "&.Mui-focusVisible": { outline: `2px solid ${tokens.primary}`, outlineOffset: 2 } } },
    },
    MuiDrawer: {
      styleOverrides: { paper: { backgroundColor: tokens.surface, backgroundImage: "none", borderColor: tokens.line } },
    },
    MuiLink: { defaultProps: { underline: "hover" }, styleOverrides: { root: { color: tokens.primary } } },
  },
});
