import { useState, type ChangeEvent, type FormEvent } from "react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import { act } from "../lib/api.ts";
import { tokens } from "../tokens.ts";

/**
 * The reviewer's sign-in for the live workspace (docs/architecture.md, Workspaces and visitors): a
 * passphrase, checked on the server in constant time; five wrong tries lock it for 10 minutes. The
 * session is an HttpOnly cookie the page never reads. Everyone else reads the live morning only.
 */
export function SignIn({ signedIn, onChange }: { signedIn: boolean | null; onChange: () => void }) {
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  if (signedIn === null) return null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    const res = await act({ workspace: "live", action: signedIn ? "sign_out" : "sign_in", ...(signedIn ? {} : { passphrase }) });
    setBusy(false);
    setPassphrase("");
    if (res.ok) onChange();
    else setNotice(res.message);
  };
  return (
    <Box component="form" onSubmit={submit} aria-label="Reviewer sign-in" sx={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", p: "12px 16px", borderRadius: "14px", border: `1px solid ${tokens.line}`, background: tokens.surface }}>
      {signedIn ? (
        <>
          <Typography variant="body2" sx={{ flex: "1 1 240px" }}>Signed in as the reviewer: you can answer, decide and send back here.</Typography>
          <Button type="submit" variant="text" disabled={busy}>Sign out</Button>
        </>
      ) : (
        <>
          <Typography variant="body2" sx={{ flex: "1 1 100%" }}>Read-only. The reviewer signs in to act on the live workspace.</Typography>
          <Box component="label" htmlFor="passphrase" sx={{ fontSize: 14, color: tokens.muted }}>Passphrase</Box>
          <Box
            component="input"
            id="passphrase"
            type="password"
            autoComplete="current-password"
            value={passphrase}
            maxLength={200}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setPassphrase(e.target.value)}
            sx={{ flex: "1 1 200px", minHeight: 40, px: "10px", borderRadius: "8px", border: `1px solid ${tokens.line}`, background: tokens.inset, color: tokens.ink, font: "inherit", fontSize: 14 }}
          />
          <Button type="submit" variant="outlined" disabled={busy || !passphrase}>Sign in</Button>
        </>
      )}
      {notice && <Box role="alert" sx={{ flex: "1 1 100%", color: tokens["look-text"], fontSize: 14 }}>{notice}</Box>}
    </Box>
  );
}
