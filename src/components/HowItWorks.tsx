import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Drawer from "@mui/material/Drawer";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import { tokens } from "../tokens.ts";

const sections = [
  {
    title: "Rules flag the lines",
    text: "Thirteen deterministic rules, no AI: deleted or skipped tests, sign-in and payment paths, migrations, CI, dependencies, secrets (redacted before anything is stored), and more. Each flag links to its lines.",
  },
  {
    title: "Two models, two providers: AI Gateway",
    text: "One model writes the plain-words summary. A model from a different provider checks that summary and the agent's own claim against the diff, sentence by sentence. Both go through Netlify AI Gateway, cached by the diff's hash, inside a daily credit budget.",
  },
  {
    title: "Every row: Netlify Database",
    text: "Runs, diffs, flags, summaries, audits, every answer and decision, and what was sent to each model. Trends are counts of those rows.",
  },
  {
    title: "Where the runs come from: Agent Runners",
    text: "A scheduled function collects each morning's Agent Runner runs through Netlify's API. It is the data source; nothing here starts a run by itself.",
  },
  {
    title: "For agents: an MCP endpoint",
    text: "Agents can read their reviews before they start: /mcp is an MCP server with four read-only tools (this morning's runs, one run's review, the team's rules, the review history). It reads what this site already shows, and spends nothing.",
  },
  {
    title: "What is fictional",
    text: "Pinecone & Parol, its people and products are made up. The runs are real agent runs on it, and some of their risks were planted on purpose. A send-back in the demo replays a recorded real session.",
  },
  {
    title: "Your data",
    text: "In the demo, a random ID in a cookie keeps your answers and decisions for you only, until Jan 31, 2027. Diffs, with secrets redacted and excluded files left out, go to the two models named under What we sent, through AI Gateway. The live workspace reads the sample site's runs with a token kept only on the server.",
  },
];

/** The "how it works" drawer: a side drawer, a bottom sheet at 375px (look-and-feel.md). */
export function HowItWorks({ open, onClose }: { open: boolean; onClose: () => void }) {
  const phone = useMediaQuery("(max-width: 600px)");
  return (
    <Drawer
      anchor={phone ? "bottom" : "right"}
      open={open}
      onClose={onClose}
      slotProps={{
        backdrop: { sx: { backgroundColor: "rgba(8, 11, 15, 0.6)" } },
        paper: {
          role: "dialog",
          "aria-labelledby": "how-title",
          sx: phone
            ? { height: "82vh", borderRadius: "16px 16px 0 0", borderTop: `1px solid ${tokens.line}` }
            : { width: "min(440px, 100%)", borderLeft: `1px solid ${tokens.line}` },
        },
      }}
    >
      <Box sx={{ p: 3, display: "flex", flexDirection: "column", gap: "18px" }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <Typography variant="h2" id="how-title">
            How it works
          </Typography>
          <Button onClick={onClose} sx={{ ml: "auto", color: tokens.muted }}>
            Close
          </Button>
        </Box>
        {sections.map((s) => (
          <Box component="section" key={s.title} sx={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <Typography variant="h3" component="h3" sx={{ fontSize: 16 }}>
              {s.title}
            </Typography>
            <Typography variant="body2">{s.text}</Typography>
          </Box>
        ))}
      </Box>
    </Drawer>
  );
}
