import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
// Self-hosted fonts under the Open Font License, bundled by Vite (font-display: swap).
import "@fontsource/outfit/200.css";
import "@fontsource/outfit/300.css";
import "@fontsource/outfit/400.css";
import "@fontsource/outfit/500.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import { themes } from "./theme.ts";
import { ThemeModeProvider, useThemeMode } from "./lib/theme-mode.tsx";
import { App } from "./App.tsx";

function Themed() {
  const { theme } = useThemeMode();
  return (
    <ThemeProvider theme={themes[theme]}>
      <CssBaseline />
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ThemeProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeModeProvider>
      <Themed />
    </ThemeModeProvider>
  </StrictMode>,
);
