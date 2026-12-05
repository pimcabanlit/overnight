import { tokens } from "../tokens.ts";

/** The mark: a half sun rising over a horizon line (look-and-feel.md, Shapes). */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <path d="M5 18a9 9 0 0 1 18 0" fill="none" stroke={tokens.one} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="2" y1="18" x2="26" y2="18" stroke={tokens.skim} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="8" y1="22.5" x2="20" y2="22.5" stroke={tokens.skim} strokeWidth="2.2" strokeLinecap="round" opacity="0.5" />
    </svg>
  );
}
