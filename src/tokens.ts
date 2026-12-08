// The colour tokens of docs/look-and-feel.md (Night Chart, Dec 7). The single source for the MUI
// theme and the CSS custom properties on :root; test/tokens.test.mts holds them to the doc's table.
export const tokens = {
  ground: "#0F0C2A",
  dawn: "#2F2A62",
  surface: "#221C52",
  raised: "#2F2A62",
  inset: "#171338",
  line: "#463CA3",
  ink: "#FFFFFF",
  body: "#F2F1FF",
  muted: "#C9C7EE",
  faint: "#A9A6D9",
  skim: "#61FEC3",
  primary: "#9C98FF",
  "first-light": "#00FFD9",
  look: "#FF7488",
  "look-text": "#FF8FA0",
  one: "#FFBF73",
  "one-text": "#FFD49E",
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

/**
 * Daylight: the briefing sheet in Night Chart's light theme (look-and-feel.md, Daylight; Pim, Dec 8), for the
 * pop-up on arrival and /briefing, so the briefing stands apart from the night pages under it. The tier
 * colours are the night's own for bars (graphics, always labelled); their text shades pass 4.5:1 on every
 * daylight surface. The email keeps Paper.
 */
export const daylight = {
  "day": "#FFFFFF",
  "day-wash": "#F7F6FF",
  "day-sky": "#EFEDFF",
  "day-line": "#E2DFF7",
  "day-ink": "#15123A",
  "day-body": "#3D3A63",
  "day-muted": "#5E5A86",
  "day-accent": "#4B45C6",
  "day-look-text": "#B4233A",
  "day-look-fill": "#FFE6EA",
  "day-one-text": "#8A5300",
  "day-skim-text": "#04775A",
} as const;

/** Tier fills at 13 to 15% and borders at 40 to 45% (look-and-feel.md, Colour). */
export const tierTints = {
  skimFill: "rgba(97, 254, 195, 0.15)",
  lookFill: "rgba(255, 116, 136, 0.14)",
  lookLine: "rgba(255, 116, 136, 0.45)",
  oneFill: "rgba(255, 191, 115, 0.13)",
  oneLine: "rgba(255, 191, 115, 0.4)",
} as const;

export const fonts = {
  heading: "Outfit, system-ui, sans-serif",
  body: "Outfit, system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, monospace",
} as const;

/**
 * The ground between night and the lighter indigo before dawn, for a share of the morning cleared (0 to 1). Fed only by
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
