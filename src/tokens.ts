// The colour tokens of docs/look-and-feel.md: Night Chart (Dec 7), the default, and Day, its light theme (Dec 14).
// The single source for the MUI themes and the CSS custom properties on :root; test/tokens.test.mts holds them
// to the doc's tables.
export const night = {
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

export type TokenName = keyof typeof night;
type Palette = { readonly [K in TokenName]: string };

/**
 * Day: Night Chart's light theme (look-and-feel.md, Day; Pim, Dec 14), chosen with the switch in the top bar.
 * The same names and meanings; built from Daylight, the briefing sheet's palette, so the two read as one app.
 */
export const day: Palette = {
  ground: "#ECEAFE",
  dawn: "#F8F7FF",
  surface: "#FFFFFF",
  raised: "#E6E3FC",
  inset: "#F5F4FF",
  line: "#CFCAF0",
  ink: "#15123A",
  body: "#3D3A63",
  muted: "#4F4B78",
  faint: "#5E5A86",
  skim: "#02634A",
  primary: "#4B45C6",
  "first-light": "#006B60",
  look: "#A61E35",
  "look-text": "#951A2F",
  one: "#875100",
  "one-text": "#764600",
};

/** What components use: each token as its CSS custom property, which the chosen theme sets on :root (Frame). */
export const tokens = Object.fromEntries(Object.keys(night).map((k) => [k, `var(--${k})`])) as Palette;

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

/** Tier fills at 13 to 15% and borders at 40 to 45% (look-and-feel.md, Colour); in Day, the day's shades at 10% and 40%. */
const tintsOf = (skim: string, look: string, one: string, fill: [number, number, number]) => ({
  skimFill: `rgba(${skim}, ${fill[0]})`,
  skimLine: `rgba(${skim}, 0.4)`,
  lookFill: `rgba(${look}, ${fill[1]})`,
  lookLine: `rgba(${look}, 0.45)`,
  oneFill: `rgba(${one}, ${fill[2]})`,
  oneLine: `rgba(${one}, 0.4)`,
});
const tintValues = {
  night: tintsOf("97, 254, 195", "255, 116, 136", "255, 191, 115", [0.15, 0.14, 0.13]),
  day: tintsOf("2, 99, 74", "166, 30, 53", "135, 81, 0", [0.1, 0.1, 0.1]),
};
type TintName = keyof typeof tintValues.night;
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
export const tierTints = Object.fromEntries(Object.keys(tintValues.night).map((k) => [k, `var(--${kebab(k)})`])) as { readonly [K in TintName]: string };

/**
 * Each model family in its own colour, so a writer and an auditor read apart at a glance (look-and-feel.md,
 * AI Gateway): pastels at night, their darker shades by day (5.6:1 or more on every day surface).
 */
const modelValues = {
  night: { "model-gpt": "#8FD3FF", "model-claude": "#F4A6FF", "model-gemini": "#D2F59A" },
  day: { "model-gpt": "#0A5A8A", "model-claude": "#802A88", "model-gemini": "#43620A" },
};
export const modelColours = { gpt: "var(--model-gpt)", claude: "var(--model-claude)", gemini: "var(--model-gemini)" } as const;

export type Theme = "night" | "day";
const palettes = { night, day };

/** Every custom property of a theme, for :root (Frame). */
export function cssVars(theme: Theme): Record<string, string> {
  return Object.fromEntries([
    ...Object.entries(palettes[theme]).map(([name, value]) => [`--${name}`, value]),
    ...Object.entries(tintValues[theme]).map(([name, value]) => [`--${kebab(name)}`, value]),
    ...Object.entries(modelValues[theme]).map(([name, value]) => [`--${name}`, value]),
  ]);
}

export const fonts = {
  heading: "Outfit, system-ui, sans-serif",
  body: "Outfit, system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, monospace",
} as const;

/**
 * The ground between night and the lighter indigo before dawn (by day, between lavender and near white), for a
 * share of the morning cleared (0 to 1). Fed only by stored decisions (look-and-feel.md, Rule 1).
 */
export function groundAt(share: number, theme: Theme = "night"): string {
  const t = Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
  const from = hex(palettes[theme].ground);
  const to = hex(palettes[theme].dawn);
  const mix = from.map((c, i) => Math.round(c + (to[i]! - c) * t));
  return `#${mix.map((c) => c.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function hex(value: string): [number, number, number] {
  const n = Number.parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
