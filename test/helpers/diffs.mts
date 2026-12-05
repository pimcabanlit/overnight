// Builds small unified diffs for tests, with hunk headers counted correctly.
export function fileDiff(path: string, body: string[], opts: { status?: "added" | "deleted" | "modified"; oldStart?: number; newStart?: number; oldPath?: string } = {}): string {
  const status = opts.status ?? "modified";
  const oldCount = body.filter((l) => !l.startsWith("+")).length;
  const newCount = body.filter((l) => !l.startsWith("-")).length;
  const oldStart = status === "added" ? 0 : (opts.oldStart ?? 1);
  const newStart = status === "deleted" ? 0 : (opts.newStart ?? 1);
  const head = [`diff --git a/${opts.oldPath ?? path} b/${path}`];
  if (status === "added") head.push("new file mode 100644");
  if (status === "deleted") head.push("deleted file mode 100644");
  head.push(status === "added" ? "--- /dev/null" : `--- a/${opts.oldPath ?? path}`);
  head.push(status === "deleted" ? "+++ /dev/null" : `+++ b/${path}`);
  head.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
  return [...head, ...body].join("\n") + "\n";
}
