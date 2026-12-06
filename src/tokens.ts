// The colour tokens of docs/look-and-feel.md (First light, Indigo). The single source for the MUI
// theme and the CSS custom properties on :root; test/tokens.test.mts holds them to the doc's table.
export const tokens = {
  ground: "#12181F",
  dawn: "#262B78",
  surface: "#1E242C",
  raised: "#272F38",
  inset: "#171D24",
  line: "#3B434C",
  ink: "#FFFFFF",
  body: "#F0F0F0",
  muted: "#9DA7B2",
  faint: "#8A949F",
  skim: "#80ABFA",
  primary: "#2E51ED",
  "first-light": "#00FFD9",
  look: "#FF8A65",
  "look-text": "#FFB5A0",
  one: "#F2C94C",
  "one-text": "#F6DA85",
} as const;

export type TokenName = keyof typeof tokens;

/**
 * Paper: the morning briefing on white (look-and-feel.md, Paper), for the pop-up on arrival, /briefing and
 * the email, from Pim's mockup of Dec 6. The tier numbers in `paper-look` and `paper-one` are large text
 * only (24px bold and up); smaller coral text uses `paper-look-text`.
 */
export const paper = {
  "paper": "#FFFFFF",
  "paper-wash": "#F5F6FB",
  "paper-tint": "#EEF0FB",
  "paper-line": "#E3E6EE",
  "paper-ink": "#11151C",
  "paper-body": "#3F4656",
  "paper-muted": "#5B6475",
  "paper-accent": "#262B78",
  "paper-skim": "#2E51ED",
  "paper-look": "#E0532E",
  "paper-look-text": "#9A3412",
  "paper-look-fill": "#FDE8E1",
  "paper-one": "#C47F00",
} as const;

/** Tier fills at 13 to 15% and borders at 40 to 45% (look-and-feel.md, Colour). */
export const tierTints = {
  skimFill: "rgba(128, 171, 250, 0.15)",
  lookFill: "rgba(255, 138, 101, 0.14)",
  lookLine: "rgba(255, 138, 101, 0.45)",
  oneFill: "rgba(242, 201, 76, 0.13)",
  oneLine: "rgba(242, 201, 76, 0.4)",
} as const;

export const fonts = {
  heading: "Sora, system-ui, sans-serif",
  body: "Mulish, system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, monospace",
} as const;

/**
 * The ground between graphite and indigo, for a share of the morning cleared (0 to 1). Fed only by
 * stored decisions (look-and-feel.md, Rule 1); until Phase 4 the share is always 0.
 */
export function groundAt(share: number): string {
  const t = Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
  const from = hex(tokens.ground);
  const to = hex(tokens.dawn);
  const mix = from.map((c, i) => Math.round(c + (to[i]! - c) * t));
  return `#${mix.map((c) => c.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function hex(value: string): [number, number, number] {
  const n = Number.parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
