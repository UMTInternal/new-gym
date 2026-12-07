import PropTypes from "prop-types";
import { useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Box, Button, Card, Stack, TextField, Typography } from "@mui/material";
import Label from "../../components/Label";
import Iconify from "../../components/Iconify";
import { api, errorMessage, fullName } from "../../utils/api";
import { useQrImage } from "./AccessCard";
import { membershipLabel } from "../attendance/attendanceUtils";
import { fDay } from "../memberships/membershipUtils";

// The member's digital membership card in the member app: QR code to scan at the entrance,
// and self check-in when the gym allows it
export default function DigitalCard({ member, membership, checkIn, gymName, onChanged }) {
  const { enqueueSnackbar } = useSnackbar();
  const { src } = useQrImage("/api/portal/card/qr");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const ms = membershipLabel(membership);

  const act = async (path, body, done) => {
    setBusy(true);
    try {
      await Axios.post(api(path), body);
      enqueueSnackbar(done, { variant: "success" });
      setCode("");
      onChanged();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card sx={{ p: 3, mb: 3, background: (t) => `linear-gradient(135deg, ${t.palette.primary.darker || t.palette.primary.dark}, ${t.palette.primary.main})`, color: "common.white" }}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={3} alignItems="center">
        <Box sx={{ width: 168, height: 168, p: 1, borderRadius: 1.5, bgcolor: "common.white", flexShrink: 0 }}>
          {src && <img src={src} alt="Your membership QR code" style={{ width: "100%", height: "100%" }} />}
        </Box>
        <Box sx={{ flexGrow: 1, minWidth: 0, textAlign: { xs: "center", sm: "left" } }}>
          <Typography variant="overline" sx={{ opacity: 0.8 }}>
            {gymName || "Membership card"}
          </Typography>
          <Typography variant="h4">{fullName(member)}</Typography>
          <Typography variant="body2" sx={{ opacity: 0.85 }}>
            {member.memberCode}
            {membership?.expires ? ` · ${membership.plan || "Membership"} ${membership.active || membership.frozen ? "until" : "ended"} ${fDay(membership.expires)}` : ""}
          </Typography>
          <Box sx={{ mt: 1 }}>
            <Label color={ms.color} variant="filled">
              {ms.text}
            </Label>
          </Box>
          <Typography variant="body2" sx={{ mt: 1.5, opacity: 0.85 }}>
            Show this code at the desk or the turnstile to get in.
          </Typography>
        </Box>
        {checkIn?.enabled && (
          <Box sx={{ p: 2, borderRadius: 1.5, bgcolor: "rgba(255,255,255,0.12)", minWidth: 220 }}>
            {checkIn.inside ? (
              <Stack spacing={1.5}>
                <Typography variant="subtitle2">You are checked in</Typography>
                <Button variant="contained" color="inherit" sx={{ color: "primary.dark" }} disabled={busy} onClick={() => act("/api/portal/check-out", {}, "Checked out. See you soon!")}>
                  Check out
                </Button>
              </Stack>
            ) : (
              <Stack spacing={1.5}>
                <Typography variant="subtitle2">At the gym?</Typography>
                {checkIn.needsCode && (
                  <TextField
                    size="small"
                    placeholder="Code shown at the desk"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    inputProps={{ "aria-label": "Desk check-in code" }}
                    sx={{ bgcolor: "common.white", borderRadius: 1 }}
                  />
                )}
                <Button
                  variant="contained"
                  color="inherit"
                  sx={{ color: "primary.dark" }}
                  startIcon={<Iconify icon="eva:log-in-outline" />}
                  disabled={busy || (checkIn.needsCode && !code.trim())}
                  onClick={() => act("/api/portal/check-in", { code }, "You're checked in. Have a great workout!")}
                >
                  Check in
                </Button>
              </Stack>
            )}
          </Box>
        )}
      </Stack>
    </Card>
  );
}

DigitalCard.propTypes = {
  member: PropTypes.object.isRequired,
  membership: PropTypes.object,
  checkIn: PropTypes.object,
  gymName: PropTypes.string,
  onChanged: PropTypes.func.isRequired,
};
