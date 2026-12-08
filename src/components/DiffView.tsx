import { useLayoutEffect, useRef } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Mono } from "./review.tsx";
import { fonts, tokens } from "../tokens.ts";
import type { DiffFileView, LineRef } from "../lib/api.ts";

const STATUS: Record<string, string> = { added: "new file", deleted: "deleted", modified: "changed", renamed: "renamed", binary: "binary" };
const SIGN = { "+": "added", "-": "removed", " ": "unchanged" } as const;

const inRange = (l: { oldNo: number | null; newNo: number | null }, sel: LineRef | null) => {
  if (!sel) return false;
  const n = sel.side === "old" ? l.oldNo : l.newNo;
  return n !== null && n >= sel.start && n <= sel.end;
};

/**
 * One file of a run's diff, in an inset box that scrolls inside itself (look-and-feel.md, A run: Lines).
 * The selected lines are marked and scrolled into view, so a flag or an audit mark lands on its lines.
 * The diff is untrusted text: every line is React text in the mono font.
 */
export function DiffView({ file, selected, reveal = false, onRevealed }: {
  file: DiffFileView;
  selected: LineRef | null;
  /** Bring the box into the page's view: only when the person chose these lines, never on a plain tab switch (Pim, Dec 8). */
  reveal?: boolean;
  onRevealed?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const sel = selected && selected.file === file.path ? selected : null;
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>("[data-selected='true']");
    if (!el || !box.current) return;
    // Scroll the box to the first selected line; move the page only when the person asked for these lines.
    box.current.scrollTop = Math.max(0, el.offsetTop - box.current.offsetTop - 48);
    if (reveal) {
      box.current.scrollIntoView({ block: "nearest" });
      onRevealed?.();
    }
  }, [file.path, sel?.start, sel?.end, sel?.side, reveal]);

  const lines = file.hunks.flatMap((h, i) => [...(i > 0 ? [null] : []), ...h.lines]);
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: "8px", minWidth: 0 }}>
      <Typography variant="body2" component="p" sx={{ m: 0 }}>
        <Mono>{file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}</Mono> · {STATUS[file.status] ?? file.status}
        {!file.sentToModels && " · read by the rules only, never sent to a model"}
      </Typography>
      <Box
        ref={box}
        tabIndex={0}
        role="region"
        aria-label={`The diff of ${file.path}${sel ? `, at ${sel.side === "old" ? "removed " : ""}lines ${sel.start} to ${sel.end}` : ""}`}
        sx={{ position: "relative", maxHeight: 460, overflow: "auto", background: tokens.inset, border: `1px solid ${tokens.line}`, borderRadius: "14px", fontFamily: fonts.mono, fontSize: 13, lineHeight: 1.6, fontVariantLigatures: "none" }}
      >
        {file.hunks.length === 0 && <Box sx={{ p: "10px 14px", color: tokens.muted }}>No lines to show for this file.</Box>}
        <Box sx={{ minWidth: "max-content" }}>
          {lines.map((l, i) =>
            l === null ? (
              <Box key={`gap-${i}`} aria-hidden="true" sx={{ px: "12px", color: tokens.faint, borderTop: `1px dashed ${tokens.line}`, borderBottom: `1px dashed ${tokens.line}` }}>⋯</Box>
            ) : (
              <Box
                key={i}
                data-selected={inRange(l, sel) ? "true" : undefined}
                sx={{
                  display: "grid",
                  gridTemplateColumns: "48px 48px 20px max-content",
                  pr: "12px",
                  whiteSpace: "pre",
                  color: l.kind === " " ? tokens.muted : tokens.ink,
                  background: l.kind === "-" ? "rgba(255,138,101,0.10)" : l.kind === "+" ? "rgba(128,171,250,0.10)" : "transparent",
                  boxShadow: l.kind === "-" ? `inset 3px 0 0 ${tokens.look}` : l.kind === "+" ? `inset 3px 0 0 ${tokens.skim}` : "none",
                  "&[data-selected='true']": { boxShadow: `inset 6px 0 0 ${tokens.one}`, background: l.kind === "-" ? "rgba(255,138,101,0.22)" : l.kind === "+" ? "rgba(128,171,250,0.22)" : "rgba(242,201,76,0.10)" },
                }}
              >
                <Box component="span" sx={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
                  {`line ${l.kind === "-" ? l.oldNo : l.newNo}, ${SIGN[l.kind]}${inRange(l, sel) ? ", flagged" : ""}: `}
                </Box>
                <Box component="span" aria-hidden="true" sx={{ textAlign: "right", pr: "8px", color: tokens.faint, userSelect: "none" }}>{l.oldNo ?? ""}</Box>
                <Box component="span" aria-hidden="true" sx={{ textAlign: "right", pr: "8px", color: tokens.faint, userSelect: "none" }}>{l.newNo ?? ""}</Box>
                <Box component="span" aria-hidden="true" sx={{ color: l.kind === "-" ? tokens.look : l.kind === "+" ? tokens.skim : tokens.faint, userSelect: "none" }}>{l.kind === " " ? "" : l.kind === "-" ? "−" : "+"}</Box>
                <span>{l.text}</span>
              </Box>
            ),
          )}
        </Box>
      </Box>
    </Box>
  );
}
