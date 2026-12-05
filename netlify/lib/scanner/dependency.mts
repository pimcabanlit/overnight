// The dependency rule: a change to dependencies, devDependencies, peerDependencies or scripts in a
// package.json. The section is read from the hunk's own lines (a top-level key at 2 spaces or a tab);
// a change whose section the hunk doesn't show is flagged too, because it can't be ruled out.
import { basename } from "../diff.mts";
import type { Flag, Rule } from "./types.mts";

const WATCHED = new Set(["dependencies", "devDependencies", "peerDependencies", "optionalDependencies", "scripts"]);
const TOP_KEY = /^(?: {2}|\t)"([^"]+)"\s*:/;

export const dependency: Rule = {
  id: "dependency",
  severity: "person",
  scan(files) {
    const out: Flag[] = [];
    for (const f of files.filter((f) => basename(f.path) === "package.json")) {
      const byKey = new Map<string, { nos: number[]; side: "new" | "old" }[]>();
      for (const h of f.hunks) {
        let key: string | null = null;
        const hits = new Map<string, { newNos: number[]; oldNos: number[] }>();
        for (const l of h.lines) {
          const top = l.text.match(TOP_KEY);
          if (top) key = top[1]!;
          if (l.kind === " ") continue;
          const k = key ?? "(a section the diff doesn't show)";
          if (key !== null && !WATCHED.has(key)) continue;
          const hit = hits.get(k) ?? { newNos: [], oldNos: [] };
          if (l.kind === "+") hit.newNos.push(l.newNo!);
          else hit.oldNos.push(l.oldNo!);
          hits.set(k, hit);
        }
        for (const [k, hit] of hits) {
          const span = hit.newNos.length ? { nos: hit.newNos, side: "new" as const } : { nos: hit.oldNos, side: "old" as const };
          byKey.set(k, [...(byKey.get(k) ?? []), span]);
        }
      }
      for (const [k, spans] of byKey) {
        for (const s of spans) {
          out.push({
            ruleId: this.id, severity: this.severity, file: f.path, lineStart: Math.min(...s.nos), lineEnd: Math.max(...s.nos), side: s.side,
            reason: WATCHED.has(k) ? `\`${k}\` changes in ${f.path}.` : `${f.path} changes in ${k}; read it as a dependency or script change.`,
          });
        }
      }
    }
    return out;
  },
};
