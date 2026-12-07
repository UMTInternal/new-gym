import PropTypes from "prop-types";
import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Box, Button, Card, Skeleton, Stack, Typography } from "@mui/material";
import ConfirmDialog from "../../components/ConfirmDialog";
import Iconify from "../../components/Iconify";
import { api, can, errorMessage, openPdf } from "../../utils/api";
import { fDay } from "../memberships/membershipUtils";

// A QR code image the API sends (with the login token) as an object URL
export function useQrImage(path) {
  const [src, setSrc] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      const { data } = await Axios.get(api(path), { responseType: "blob" });
      setSrc((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(data);
      });
    } catch (err) {
      setError(errorMessage(err, "Could not load the QR code"));
    }
  }, [path]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => () => src && URL.revokeObjectURL(src), [src]);
  return { src, error, reload: load };
}

// "Access card" on the member profile: the QR code, RFID tag and biometric ID
export default function AccessCard({ member, onChanged }) {
  const { enqueueSnackbar } = useSnackbar();
  const { src, error, reload } = useQrImage(`/api/members/${member._id}/qr`);
  const [confirm, setConfirm] = useState(false);

  return (
    <Card sx={{ p: 3, height: "100%" }}>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
        <Iconify icon="mdi:qrcode" width={20} height={20} sx={{ color: "primary.main" }} />
        <Typography variant="subtitle1" sx={{ flexGrow: 1 }}>
          Access card
        </Typography>
      </Stack>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2.5} alignItems={{ sm: "center" }}>
        <Box sx={{ width: 132, height: 132, flexShrink: 0, borderRadius: 1, border: 1, borderColor: "divider", p: 0.5, bgcolor: "common.white" }}>
          {src ? (
            <img src={src} alt={`QR code of ${member.firstName}`} style={{ width: "100%", height: "100%" }} />
          ) : (
            <Skeleton variant="rectangular" width="100%" height="100%" />
          )}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          {error && (
            <Typography variant="body2" color="error">
              {error}
            </Typography>
          )}
          <Typography variant="body2">Scan this QR code at the desk or a turnstile. The member also has it in the member app.</Typography>
          <Typography variant="caption" component="div" sx={{ color: "text.secondary", mt: 1 }}>
            {member.cardIssuedAt ? `Issued ${fDay(member.cardIssuedAt)}` : "Issued when the member was added"}
            {" · "}RFID: {member.rfidTag || "none"} · Biometric ID: {member.biometricId || "none"}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ mt: 1.5, flexWrap: "wrap", gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={<Iconify icon="eva:printer-outline" />}
              onClick={() => openPdf(`/api/members/card/${member._id}`).catch((err) => enqueueSnackbar(errorMessage(err), { variant: "error" }))}
            >
              Print card
            </Button>
            {can("members.edit") && (
              <Button size="small" color="warning" startIcon={<Iconify icon="eva:refresh-outline" />} onClick={() => setConfirm(true)}>
                Reissue (lost card)
              </Button>
            )}
          </Stack>
        </Box>
      </Stack>
      <ConfirmDialog
        open={confirm}
        title="Reissue the QR code?"
        message="The old card, printouts and screenshots stop working at once. The member's app shows the new code."
        confirmLabel="Reissue"
        onConfirm={async () => {
          await Axios.post(api(`/api/members/${member._id}/card/reissue`));
          enqueueSnackbar("New QR code issued", { variant: "success" });
          reload();
          if (onChanged) onChanged();
        }}
        onClose={() => setConfirm(false)}
      />
    </Card>
  );
}

AccessCard.propTypes = { member: PropTypes.object.isRequired, onChanged: PropTypes.func };
