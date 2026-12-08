import { useEffect } from "react";
import { Route, Routes, useLocation } from "react-router";
import { Frame } from "./components/Frame.tsx";
import { DawnProvider } from "./lib/dawn.tsx";
import { Home } from "./pages/Home.tsx";
import { Morning } from "./pages/Morning.tsx";
import { Run } from "./pages/Run.tsx";
import { Trends } from "./pages/Trends.tsx";
import { Sent } from "./pages/Sent.tsx";
import { SelfCheck } from "./pages/SelfCheck.tsx";
import { Try } from "./pages/Try.tsx";
import { Briefing } from "./pages/Briefing.tsx";
import { NotFound } from "./pages/NotFound.tsx";
import { warmDemo } from "./lib/api.ts";

// The paths of docs/architecture.md, Pages and their paths.
export function App() {
  // The demo's other pages are read ahead once the first one has drawn (the live workspace's aren't).
  const { pathname } = useLocation();
  useEffect(() => {
    if (!pathname.startsWith("/live")) warmDemo();
  }, [pathname]);
  return (
    <DawnProvider>
      <Frame>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/demo" element={<Morning workspace="demo" />} />
          <Route path="/demo/runs/:id" element={<Run workspace="demo" />} />
          <Route path="/live" element={<Morning workspace="live" />} />
          <Route path="/live/runs/:id" element={<Run workspace="live" />} />
          <Route path="/trends" element={<Trends />} />
          <Route path="/sent" element={<Sent />} />
          <Route path="/runs/:id/sent" element={<Sent />} />
          <Route path="/self-check" element={<SelfCheck />} />
          <Route path="/try" element={<Try />} />
          <Route path="/briefing" element={<Briefing />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Frame>
    </DawnProvider>
  );
}
