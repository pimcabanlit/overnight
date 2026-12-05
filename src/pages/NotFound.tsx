import { Link as RouterLink } from "react-router";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";

export function NotFound() {
  return (
    <>
      <Typography variant="h1" sx={{ fontSize: "clamp(28px, 4vw, 44px)" }}>
        Nothing here
      </Typography>
      <Typography>
        That page doesn't exist. <Link component={RouterLink} to="/demo">Open this morning</Link>.
      </Typography>
    </>
  );
}
