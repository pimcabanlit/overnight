import { useState, type ChangeEvent } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { lineText } from "./review.tsx";
import { fonts, tierTints, tokens } from "../tokens.ts";
import type { CardFlag, MyAnswer } from "../lib/api.ts";

export const ANSWER_LABELS = { fixed: "Fixed", wrong: "Wrong", intentional: "Intentional", doesnt_matter: "Doesn't matter" } as const;
export type PersonAnswer = "wrong" | "intentional" | "doesnt_matter";
const WORD_MAX = 80;

/**
 * One flag (look-and-feel.md, A run: Flags): a button that shows its lines, and under it the four
 * answers as toggles. "Fixed" stays disabled: only a send-back whose checks pass marks a flag fixed.
 */
export function FlagBox({
  flag, on, onSelect, mine, canAct, busy, onAnswer,
}: {
  flag: CardFlag;
  on: boolean;
  onSelect: () => void;
  mine: MyAnswer | undefined;
  canAct: boolean;
  busy: boolean;
  onAnswer: (answer: PersonAnswer, word: string) => void;
}) {
  const person = flag.severity === "person";
  const [word, setWord] = useState(mine?.word ?? "");
  const wordId = `word-${flag.id}`;
  const answerBtn = (value: keyof typeof ANSWER_LABELS) => {
    const pressed = flag.cleared ? value === "fixed" : mine?.answer === value;
    const disabled = value === "fixed" || flag.cleared || !canAct || busy;
    return (
      <Box
        key={value}
        component="button"
        type="button"
        aria-pressed={pressed}
        disabled={disabled}
        title={value === "fixed" && !flag.cleared ? "Only a send-back whose checks pass marks a flag fixed" : undefined}
        onClick={() => value !== "fixed" && onAnswer(value, word)}
        sx={{
          minHeight: 44, px: "12px", borderRadius: "8px", border: `1px solid ${pressed ? tokens.skim : tokens.line}`, background: pressed ? tierTints.skimFill : "transparent",
          color: pressed ? tokens.skim : tokens.body, font: "inherit", fontSize: 14, cursor: disabled ? "not-allowed" : "pointer",
          "&:disabled": { color: pressed ? tokens.skim : "#6B7580" }, "&:hover:not(:disabled)": { background: tokens.raised },
        }}
      >
        {ANSWER_LABELS[value]}
      </Box>
    );
  };
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "10px", p: "14px", borderRadius: "14px", border: `1px solid ${on ? (person ? tokens.look : tokens.one) : tokens.line}`, background: tokens.surface, opacity: flag.cleared ? 0.6 : 1 }}>
      <Box
        component="button"
        type="button"
        onClick={onSelect}
        disabled={!flag.lines}
        aria-pressed={on}
        sx={{ display: "flex", flexDirection: "column", gap: "4px", textAlign: "left", background: "none", border: 0, p: 0, color: tokens.body, font: "inherit", cursor: flag.lines ? "pointer" : "default", minHeight: 44 }}
      >
        <Box component="span" sx={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 13, color: person ? tokens["look-text"] : tokens["one-text"] }}>{flag.ruleId}</Box>
          <Box component="span" sx={{ fontSize: 12, color: tokens.muted }}>{person ? "a person" : "a look"}</Box>
          {flag.cleared && <Box component="span" sx={{ fontSize: 12, color: tokens.skim }}>Cleared by a send-back</Box>}
          {!flag.cleared && mine && <Box component="span" sx={{ fontSize: 12, color: tokens.skim }}>Answered</Box>}
        </Box>
        <Box component="span" sx={{ fontSize: 14 }}>{flag.reason}</Box>
        <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 12, color: tokens.primary, overflowWrap: "anywhere" }}>
          {flag.lines ? lineText(flag.lines) : flag.file === "*" ? "the whole diff" : `${flag.file} (the whole file)`}
        </Box>
      </Box>
      <Box role="group" aria-label={`Answer the ${flag.ruleId} flag`} sx={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
        {(["fixed", "wrong", "intentional", "doesnt_matter"] as const).map(answerBtn)}
      </Box>
      {!flag.cleared && canAct && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          <Box component="label" htmlFor={wordId} sx={{ fontSize: 13, color: tokens.muted }}>A word with your answer (optional)</Box>
          <Box
            component="input"
            id={wordId}
            value={word}
            maxLength={WORD_MAX}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setWord(e.target.value)}
            sx={{ minHeight: 40, px: "10px", borderRadius: "8px", border: `1px solid ${tokens.line}`, background: tokens.inset, color: tokens.ink, font: "inherit", fontSize: 14 }}
          />
          <Box component="span" sx={{ fontSize: 12, color: tokens.muted }}>Saved with the answer you press. {word.length} of {WORD_MAX}.</Box>
        </Box>
      )}
      {mine?.word && <Typography variant="body2">Your word: <Box component="span" sx={{ color: tokens.body }}>{mine.word}</Box></Typography>}
    </Box>
  );
}
