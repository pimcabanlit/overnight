// Where a run stands for one person, from their own decisions: a pure function with no imports, so the
// pages use the same rule as the server. An approval covers the session it was made on: once the run's
// latest session is another one, the approval no longer counts ("voided": look again).
export type Standing = "approved" | "archived" | "voided" | "open";

export function standing(list: { runId: string; sessionId: string | null; action: string; createdAt: string }[], runId: string, latestSessionId: string | null): Standing {
  const last = list
    .filter((d) => d.runId === runId && (d.action === "approve" || d.action === "archive"))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!last) return "open";
  if (last.action === "archive") return "archived";
  return last.sessionId === latestSessionId ? "approved" : "voided";
}
