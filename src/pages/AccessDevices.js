import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { formatDistanceToNowStrict } from "date-fns";
import {
  Alert,
  Box,
  Button,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  MenuItem,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import FormDialog from "../components/FormDialog";
import RowMenu from "../components/RowMenu";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import useApiData from "../hooks/useApiData";
import { API_URL, api, errorMessage } from "../utils/api";

const KINDS = [
  { value: "turnstile", label: "Turnstile / gate" },
  { value: "door", label: "Door controller" },
  { value: "rfid_reader", label: "RFID card reader" },
  { value: "qr_reader", label: "QR code reader" },
  { value: "biometric", label: "Biometric (fingerprint / face)" },
  { value: "kiosk", label: "Self check-in kiosk" },
];
const DIRECTIONS = [
  { value: "in", label: "Entry only" },
  { value: "out", label: "Exit only" },
  { value: "both", label: "Entry and exit (scan again to leave)" },
];
const kindLabel = (v) => KINDS.find((k) => k.value === v)?.label || v;
const EMPTY = { name: "", kind: "turnstile", location: "", direction: "in", isActive: true };

function DeviceDialog({ open, device, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  useEffect(() => {
    if (open) setForm(device ? { ...EMPTY, ...device, location: device.location || "" } : EMPTY);
  }, [open, device]);
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value });
  const submit = async () => {
    if (!form.name.trim()) throw new Error("Give the device a name.");
    const body = { name: form.name.trim(), kind: form.kind, location: form.location.trim(), direction: form.direction, isActive: form.isActive };
    if (device) {
      await Axios.patch(api(`/api/access/devices/${device._id}`), body);
      onSaved("Device updated");
    } else {
      const { data } = await Axios.post(api("/api/access/devices"), body);
      onSaved("Device added", data);
    }
  };
  return (
    <FormDialog open={open} onClose={onClose} onSubmit={submit} title={device ? "Edit device" : "Add an access device"} submitLabel={device ? "Save changes" : "Add device"} maxWidth="sm">
      <Grid container spacing={2.5}>
        <Grid item xs={12} sm={7}>
          <TextField label="Name" value={form.name} onChange={set("name")} required fullWidth placeholder="e.g. Main turnstile" />
        </Grid>
        <Grid item xs={12} sm={5}>
          <TextField label="Location" value={form.location} onChange={set("location")} fullWidth placeholder="e.g. Ground floor" />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField select label="Type" value={form.kind} onChange={set("kind")} fullWidth>
            {KINDS.map((k) => (
              <MenuItem key={k.value} value={k.value}>
                {k.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField select label="Direction" value={form.direction} onChange={set("direction")} fullWidth>
            {DIRECTIONS.map((d) => (
              <MenuItem key={d.value} value={d.value}>
                {d.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        {device && (
          <Grid item xs={12}>
            <FormControlLabel control={<Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />} label="Enabled" />
          </Grid>
        )}
      </Grid>
    </FormDialog>
  );
}

DeviceDialog.propTypes = { open: PropTypes.bool.isRequired, device: PropTypes.object, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };

// Shown once after creating a device or a new key
function KeyDialog({ device, onClose }) {
  const { enqueueSnackbar } = useSnackbar();
  if (!device) return null;
  const base = API_URL || window.location.origin;
  const example = `curl -X POST ${base}/api/access/scan \\
  -H "X-Device-Key: ${device.key}" \\
  -H "Content-Type: application/json" \\
  -d '{"type": "rfid", "value": "04A1B2C3"}'`;
  const copy = (text) =>
    navigator.clipboard
      .writeText(text)
      .then(() => enqueueSnackbar("Copied", { variant: "success" }))
      .catch(() => enqueueSnackbar("Copy it by hand", { variant: "info" }));
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>Key for {device.name}</DialogTitle>
      <DialogContent>
        <Alert severity="warning" sx={{ mb: 2 }}>
          Copy this key into the device (or its controller software) now. It is not shown again; create a new key if it is lost.
        </Alert>
        <TextField label="Device key" value={device.key} fullWidth InputProps={{ readOnly: true, sx: { fontFamily: "monospace" } }} onFocus={(e) => e.target.select()} />
        <Button size="small" sx={{ mt: 1 }} startIcon={<Iconify icon="eva:copy-outline" />} onClick={() => copy(device.key)}>
          Copy key
        </Button>
        <Typography variant="subtitle2" sx={{ mt: 3, mb: 1 }}>
          How the device asks to open
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
          For each card, fingerprint or QR code, the device (or a small bridge program next to it) sends the credential. Open the gate only
          when the answer has <code>&quot;allow&quot;: true</code>. Type is <code>qr</code>, <code>rfid</code>, <code>biometric</code> or <code>code</code>{" "}
          (member ID); entry/exit devices may add <code>&quot;direction&quot;: &quot;in&quot;</code> or <code>&quot;out&quot;</code>.
        </Typography>
        <Box component="pre" sx={{ p: 2, borderRadius: 1, bgcolor: "grey.900", color: "grey.100", fontSize: 13, overflowX: "auto" }}>
          {example}
        </Box>
        <Box component="pre" sx={{ p: 2, borderRadius: 1, bgcolor: "background.neutral", fontSize: 13, overflowX: "auto" }}>
          {`{ "allow": true, "direction": "in", "message": "Welcome Asha", "member": { "name": "Asha Rao", "memberCode": "MBR-00042" } }
{ "allow": false, "code": "NO_VALID_MEMBERSHIP", "message": "Ravi Kumar has an expired membership" }`}
        </Box>
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          GET /api/access/ping with the same header checks the key and the connection.
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button variant="contained" onClick={onClose}>
          I have saved the key
        </Button>
      </DialogActions>
    </Dialog>
  );
}

KeyDialog.propTypes = { device: PropTypes.object, onClose: PropTypes.func.isRequired };

export default function AccessDevices() {
  const { enqueueSnackbar } = useSnackbar();
  const { data: devices, loading, error, reload } = useApiData("/api/access/devices");
  const [dialog, setDialog] = useState({ open: false, device: null });
  const [shownKey, setShownKey] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const newKey = async (d) => {
    try {
      const { data } = await Axios.post(api(`/api/access/devices/${d._id}/key`));
      setShownKey(data);
      reload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const columns = [
    {
      id: "name",
      label: "Device",
      render: (d) => (
        <Box>
          <Typography variant="subtitle2">{d.name}</Typography>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {[kindLabel(d.kind), d.location, DIRECTIONS.find((x) => x.value === d.direction)?.label].filter(Boolean).join(" · ")}
          </Typography>
        </Box>
      ),
    },
    {
      id: "lastSeenAt",
      label: "Last contact",
      sortValue: (d) => (d.lastSeenAt ? new Date(d.lastSeenAt).getTime() : 0),
      render: (d) => (d.lastSeenAt ? formatDistanceToNowStrict(new Date(d.lastSeenAt), { addSuffix: true }) : "Never"),
    },
    { id: "entries", label: "In today", align: "right", sortValue: (d) => d.today?.entries, render: (d) => d.today?.entries ?? 0 },
    { id: "exits", label: "Out today", align: "right", sortValue: (d) => d.today?.exits, render: (d) => d.today?.exits ?? 0 },
    {
      id: "refused",
      label: "Refused today",
      align: "right",
      sortValue: (d) => d.today?.refused,
      render: (d) => <Typography sx={{ color: d.today?.refused ? "error.main" : "text.primary" }} variant="body2">{d.today?.refused ?? 0}</Typography>,
    },
    { id: "keyHint", label: "Key", render: (d) => <Typography variant="body2" sx={{ fontFamily: "monospace" }}>…{d.keyHint}</Typography> },
    { id: "isActive", label: "Status", render: (d) => <Label color={d.isActive ? "success" : "default"}>{d.isActive ? "Enabled" : "Disabled"}</Label> },
  ];

  const addButton = (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setDialog({ open: true, device: null })}>
      Add device
    </Button>
  );

  return (
    <Page title="Access devices | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Access devices"
          subtitle="Turnstiles, doors, RFID, QR and biometric readers that check members against their membership and the entry rules"
          actions={addButton}
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <Alert severity="info" sx={{ mb: 3 }}>
          Every device decision is checked against the same rules as the desk (membership, plan hours, overdue dues, suspension) and
          recorded in the access log on the Attendance page. Enrol members&apos; RFID card numbers and biometric IDs on their profile.
        </Alert>
        <EntityTable
          columns={columns}
          rows={Array.isArray(devices) ? devices : []}
          loading={loading}
          defaultOrderBy="name"
          searchPlaceholder="Search devices..."
          searchText={(d) => `${d.name} ${d.location || ""} ${kindLabel(d.kind)}`}
          renderActions={(d) => (
            <RowMenu
              actions={[
                { label: "Edit", icon: "eva:edit-fill", onClick: () => setDialog({ open: true, device: d }) },
                { label: "New key", icon: "eva:refresh-outline", onClick: () => newKey(d) },
                { label: "Delete", icon: "eva:trash-2-outline", color: "error", onClick: () => setConfirm(d) },
              ]}
            />
          )}
          emptyState={
            <EmptyState
              icon="mdi:turnstile-outline"
              title="No access devices yet"
              description="Add a turnstile, door or reader to let it check members in by card, QR code or fingerprint. Without devices, the desk and the member app still work."
              action={addButton}
            />
          }
        />
      </Container>
      <DeviceDialog
        open={dialog.open}
        device={dialog.device}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message, created) => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant: "success" });
          if (created?.key) setShownKey(created);
          reload();
        }}
      />
      <KeyDialog device={shownKey} onClose={() => setShownKey(null)} />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete device?"
        message={confirm && `${confirm.name} will no longer be able to let anyone in. Its access log entries are kept.`}
        onConfirm={async () => {
          await Axios.delete(api(`/api/access/devices/${confirm._id}`));
          enqueueSnackbar("Device deleted", { variant: "success" });
          reload();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
