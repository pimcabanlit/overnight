import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Kicker, Panel, Placeholder, tiers } from "../components/bits.tsx";
import { fonts, tokens } from "../tokens.ts";

/** The morning (/demo, /live). Phase 4 fills it from the Database; until then it shows no numbers. */
export function Morning({ workspace }: { workspace: "demo" | "live" }) {
  return (
    <>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "28px", alignItems: "flex-end", justifyContent: "space-between" }}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: "14px", flex: "999 1 520px", minWidth: 0 }}>
          <Kicker>{workspace === "demo" ? "Demo workspace" : "Live workspace"}</Kicker>
          <Typography variant="h1">Good morning.</Typography>
          <Typography sx={{ fontSize: 18, maxWidth: 620 }}>
            Each run is flagged by rules, explained by one model and checked by another, then ranked by what it changes.
          </Typography>
        </Box>
        <Box sx={{ flex: "1 1 260px", maxWidth: 360 }}>
          <Panel label="What this morning read">
            <Typography variant="body2">No collection yet. The first one arrives with the seed runs.</Typography>
          </Panel>
        </Box>
      </Box>
      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: "12px" }}>
        {tiers.map((t) => (
          <Box
            key={t.id}
            component="button"
            type="button"
            disabled
            aria-pressed="false"
            sx={{ display: "flex", alignItems: "baseline", gap: "14px", textAlign: "left", p: "18px 20px", borderRadius: "14px", border: `1px solid ${tokens.line}`, background: tokens.surface, color: tokens.ink, font: "inherit", cursor: "not-allowed" }}
          >
            <Box component="span" aria-label="no count yet" sx={{ fontFamily: fonts.heading, fontWeight: 700, fontSize: 44, lineHeight: 1, color: t.color }}>
              –
            </Box>
            <Box component="span" sx={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              <Box component="b" sx={{ fontSize: 16, fontWeight: 600 }}>{t.name}</Box>
              <Box component="span" sx={{ fontSize: 13, color: tokens.muted }}>{t.hint}</Box>
            </Box>
          </Box>
        ))}
      </Box>
      <Placeholder phase="Phase 4">The count by tier, the progress of the morning and the cards come from stored runs, flags and decisions.</Placeholder>
    </>
  );
}
