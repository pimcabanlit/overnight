import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { night, day, type Theme } from "../tokens.ts";

// The visitor's theme (look-and-feel.md, Day): Night Chart by default, Day once they pick it with the switch
// in the top bar. The choice lives in this browser only (localStorage), never on the server. public/theme.js
// sets `data-theme="light"` on <html> before the app draws, so a day page never flashes night; this reads it.
const KEY = "overnight:theme";

function initial(): Theme {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "light" ? "day" : "night";
}

const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({ theme: "night", toggle: () => {} });

export function ThemeModeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const toggle = useCallback(() => {
    setTheme((now) => {
      const next: Theme = now === "night" ? "day" : "night";
      const root = document.documentElement;
      if (next === "day") root.dataset.theme = "light";
      else delete root.dataset.theme;
      try {
        if (next === "day") localStorage.setItem(KEY, "light");
        else localStorage.removeItem(KEY);
      } catch {
        // Storage refused (a private window): the choice lasts for this page only.
      }
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", (next === "day" ? day : night).ground);
      return next;
    });
  }, []);
  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}

export const useThemeMode = () => useContext(ThemeContext);
