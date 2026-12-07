import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Button,
  Card,
  CardHeader,
  Divider,
  FormControlLabel,
  Grid,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import { api, can } from "../../utils/api";
import { CONSENT_METHODS, CONSENT_TYPES, consentMethodLabel, consentTypeLabel, fDay } from "../memberships/membershipUtils";

function RecordDialog({ open, type, memberId, onClose, onSaved }) {
  const [form, setForm] = useState({ type: "terms", granted: "yes", method: "paper", date: new Date(), note: "" });
  useEffect(() => {
    if (open) setForm({ type: type || "terms", granted: "yes", method: "paper", date: new Date(), note: "" });
  }, [open, type]);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const submit = async () => {
    if (!form.date || Number.isNaN(new Date(form.date).getTime())) throw new Error("Enter a valid date.");
    const { data } = await Axios.post(api(`/api/members/${memberId}/consents`), { ...form, granted: form.granted === "yes", note: form.note.trim() });
    onSaved(data, form.granted === "yes" ? "Consent recorded" : "Withdrawal recorded");
  };

  return (
    <FormDialog open={open} onClose={onClose} onSubmit={submit} title="Record consent" subtitle="Each record is kept as part of the member's consent history." submitLabel="Save">
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <TextField select label="Consent for" value={form.type} onChange={set("type")} fullWidth>
            {CONSENT_TYPES.map((t) => (
              <MenuItem key={t.value} value={t.value}>
                {t.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12}>
          <RadioGroup row value={form.granted} onChange={set("granted")}>
            <FormControlLabel value="yes" control={<Radio />} label="Given" />
            <FormControlLabel value="no" control={<Radio />} label="Refused / withdrawn" />
          </RadioGroup>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField select label="How" value={form.method} onChange={set("method")} fullWidth>
            {CONSENT_METHODS.map((m) => (
              <MenuItem key={m.value} value={m.value}>
                {m.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <DatePicker label="Date" value={form.date} disableFuture onChange={(date) => setForm({ ...form, date })} renderInput={(params) => <TextField {...params} fullWidth />} />
        </Grid>
        <Grid item xs={12}>
          <TextField label="Note" value={form.note} onChange={set("note")} fullWidth placeholder="e.g. signed form v2 kept in Documents" inputProps={{ maxLength: 500 }} />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

RecordDialog.propTypes = { open: PropTypes.bool, type: PropTypes.string, memberId: PropTypes.string, onClose: PropTypes.func, onSaved: PropTypes.func };

// Consent records: the current answer for each kind of consent and the full history
export default function ConsentPanel({ memberId, consents, onChange }) {
  const { enqueueSnackbar } = useSnackbar();
  const canEdit = can("members.edit");
  const [dialog, setDialog] = useState({ open: false, type: null });
  const history = [...(consents || [])].sort((a, b) => new Date(b.date) - new Date(a.date) || new Date(b.createdAt) - new Date(a.createdAt));
  const latest = (type) => history.find((c) => c.type === type);

  return (
    <Stack spacing={3}>
      <Card>
        <CardHeader
          title="Consent"
          subheader="The latest answer for each kind of consent"
          action={
            canEdit && (
              <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setDialog({ open: true, type: null })}>
                Record consent
              </Button>
            )
          }
        />
        <Stack divider={<Divider flexItem />} sx={{ mt: 2 }}>
          {CONSENT_TYPES.map((t) => {
            const c = latest(t.value);
            return (
              <Stack key={t.value} direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }} sx={{ px: 3, py: 1.5 }}>
                <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
                  {t.label}
                  {t.required && (
                    <Typography component="span" variant="caption" sx={{ color: "text.secondary", ml: 1 }}>
                      required
                    </Typography>
                  )}
                </Typography>
                {c ? (
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Label color={c.granted ? "success" : "error"}>{c.granted ? "Given" : "Withdrawn"}</Label>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {fDay(c.date)} · {consentMethodLabel(c.method)}
                    </Typography>
                  </Stack>
                ) : (
                  <Label color={t.required ? "warning" : "default"}>Not recorded</Label>
                )}
                {canEdit && (
                  <Button size="small" color="inherit" onClick={() => setDialog({ open: true, type: t.value })}>
                    Update
                  </Button>
                )}
              </Stack>
            );
          })}
        </Stack>
      </Card>

      <Card>
        <CardHeader title="History" subheader="Every consent given or withdrawn, newest first" />
        {history.length === 0 ? (
          <Typography variant="body2" sx={{ color: "text.secondary", p: 3 }}>
            No consent recorded yet.
          </Typography>
        ) : (
          <Table size="small" sx={{ mt: 2 }}>
            <TableHead>
              <TableRow>
                <TableCell>Date</TableCell>
                <TableCell>Consent for</TableCell>
                <TableCell>Answer</TableCell>
                <TableCell>How</TableCell>
                <TableCell>Recorded by</TableCell>
                <TableCell>Note</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {history.map((c) => (
                <TableRow key={c._id} hover>
                  <TableCell>{fDay(c.date)}</TableCell>
                  <TableCell>{consentTypeLabel(c.type)}</TableCell>
                  <TableCell>
                    <Label color={c.granted ? "success" : "error"}>{c.granted ? "Given" : "Withdrawn"}</Label>
                  </TableCell>
                  <TableCell>{consentMethodLabel(c.method)}</TableCell>
                  <TableCell>{c.recordedByName || "—"}</TableCell>
                  <TableCell>{c.note || ""}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <RecordDialog
        open={dialog.open}
        type={dialog.type}
        memberId={memberId}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(data, message) => {
          setDialog({ ...dialog, open: false });
          onChange(data);
          enqueueSnackbar(message, { variant: "success" });
        }}
      />
    </Stack>
  );
}

ConsentPanel.propTypes = { memberId: PropTypes.string.isRequired, consents: PropTypes.array, onChange: PropTypes.func.isRequired };
