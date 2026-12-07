import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Avatar, Box, Button, FormControlLabel, Grid, Link, List, ListItem, MenuItem, Stack, Switch, TextField, Typography } from "@mui/material";
import FormDialog from "../../components/FormDialog";
import Label from "../../components/Label";
import RowMenu from "../../components/RowMenu";
import EmptyState from "../../components/EmptyState";
import { api, errorMessage, fullName, imageSrc, initials } from "../../utils/api";
import { LEAVE_STATUS, LEAVE_TYPES, dayInput, fSessionTime, leaveLabel } from "./trainerUtils";

const days = (l) => Math.round((new Date(`${l.to}T12:00:00`) - new Date(`${l.from}T12:00:00`)) / 86400000) + 1;

// Ask for leave (mine) or record it for a trainer (staff may approve at once)
export function LeaveDialog({ open, trainer, mine, onClose, onSaved }) {
  const [form, setForm] = useState({ from: "", to: "", type: "casual", reason: "", approve: true });
  useEffect(() => {
    if (open) setForm({ from: dayInput(), to: dayInput(), type: "casual", reason: "", approve: !mine });
  }, [open, mine]);
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value });
  const submit = async () => {
    if (!form.from || !form.to) throw new Error("Choose the first and last day.");
    if (form.to < form.from) throw new Error("The last day cannot be before the first day.");
    const path = mine ? "/api/me/trainer/leaves" : `/api/trainers/${trainer._id}/leaves`;
    const { data } = await Axios.post(api(path), { ...form, approve: !mine && form.approve });
    onSaved(mine ? "Leave requested" : "Leave recorded", data);
  };
  return (
    <FormDialog open={open} onClose={onClose} onSubmit={submit} title={mine ? "Ask for leave" : "Record leave"} subtitle={trainer ? fullName(trainer) : ""} submitLabel={mine ? "Send request" : "Save leave"}>
      <Grid container spacing={2.5}>
        <Grid item xs={6}>
          <TextField label="First day" type="date" value={form.from} onChange={set("from")} fullWidth required InputLabelProps={{ shrink: true }} />
        </Grid>
        <Grid item xs={6}>
          <TextField label="Last day" type="date" value={form.to} onChange={set("to")} fullWidth required InputLabelProps={{ shrink: true }} />
        </Grid>
        <Grid item xs={12} sm={5}>
          <TextField select label="Type" value={form.type} onChange={set("type")} fullWidth helperText={form.type === "unpaid" ? "Comes off a monthly salary" : " "}>
            {LEAVE_TYPES.map((t) => (
              <MenuItem key={t.value} value={t.value}>
                {t.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={7}>
          <TextField label="Reason" value={form.reason} onChange={set("reason")} fullWidth />
        </Grid>
        {!mine && (
          <Grid item xs={12}>
            <FormControlLabel control={<Switch checked={form.approve} onChange={(e) => setForm({ ...form, approve: e.target.checked })} />} label="Approved" />
          </Grid>
        )}
      </Grid>
    </FormDialog>
  );
}

LeaveDialog.propTypes = { open: PropTypes.bool.isRequired, trainer: PropTypes.object, mine: PropTypes.bool, onClose: PropTypes.func.isRequired, onSaved: PropTypes.func.isRequired };

// Sessions that fall in a leave: the trainer cannot take them
export function ClashAlert({ clashes }) {
  if (!clashes?.length) return null;
  return (
    <Alert severity="warning" sx={{ mt: 2 }}>
      {clashes.length} booked session{clashes.length === 1 ? "" : "s"} fall in this leave and need another trainer or time:{" "}
      {clashes
        .slice(0, 5)
        .map((s) => `${fSessionTime(s.start)} with ${fullName(s.member)}`)
        .join("; ")}
      {clashes.length > 5 ? "…" : ""}
    </Alert>
  );
}

ClashAlert.propTypes = { clashes: PropTypes.array };

// Leave requests and records, with approve / reject. showTrainer: list across trainers
export default function LeavePanel({ leaves, onChanged, showTrainer, mine, empty }) {
  const { enqueueSnackbar } = useSnackbar();
  const [clashes, setClashes] = useState(null);
  const decide = async (l, status) => {
    try {
      const { data } = await Axios.patch(api(`/api/trainers/leaves/${l._id}`), { status });
      enqueueSnackbar(status === "approved" ? "Leave approved" : status === "rejected" ? "Leave rejected" : "Leave reopened", { variant: "success" });
      setClashes(status === "approved" ? data.clashes : null);
      onChanged();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };
  const remove = async (l) => {
    try {
      await Axios.delete(api(mine ? `/api/me/trainer/leaves/${l._id}` : `/api/trainers/leaves/${l._id}`));
      enqueueSnackbar(mine ? "Request withdrawn" : "Leave deleted", { variant: "success" });
      onChanged();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };
  if (!leaves.length) return <EmptyState icon="eva:sun-outline" title={empty || "No leave"} compact />;
  return (
    <Box>
      <ClashAlert clashes={clashes} />
      <List disablePadding>
        {leaves.map((l) => {
          const actions = mine
            ? l.status === "pending"
              ? [{ label: "Withdraw", icon: "eva:undo-outline", color: "error", onClick: () => remove(l) }]
              : []
            : [
                ...(l.status !== "approved" ? [{ label: "Approve", icon: "eva:checkmark-outline", onClick: () => decide(l, "approved") }] : []),
                ...(l.status !== "rejected" ? [{ label: "Reject", icon: "eva:close-outline", onClick: () => decide(l, "rejected") }] : []),
                { label: "Delete", icon: "eva:trash-2-outline", color: "error", onClick: () => remove(l) },
              ];
          return (
            <ListItem key={l._id} divider sx={{ px: 0 }} secondaryAction={actions.length ? <RowMenu actions={actions} label="Leave actions" /> : null}>
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0, pr: 6, width: "100%" }}>
                {showTrainer && (
                  <Avatar src={imageSrc(l.trainer?.profilePic)} sx={{ width: 32, height: 32 }}>
                    {initials(fullName(l.trainer))}
                  </Avatar>
                )}
                <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                  {showTrainer && (
                    <Link component={RouterLink} to={`/dashboard/trainers/${l.trainer?._id}`} variant="subtitle2" color="text.primary" underline="hover">
                      {fullName(l.trainer)}
                    </Link>
                  )}
                  <Typography variant="body2">
                    {l.from === l.to ? l.from : `${l.from} → ${l.to}`} · {days(l)} day{days(l) === 1 ? "" : "s"} · {leaveLabel(l.type)}
                  </Typography>
                  {(l.reason || l.decisionNote) && (
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {[l.reason, l.decisionNote && `Note: ${l.decisionNote}`].filter(Boolean).join(" · ")}
                    </Typography>
                  )}
                </Box>
                <Label color={LEAVE_STATUS[l.status]}>{l.status}</Label>
                {!mine && l.status === "pending" && (
                  <Stack direction="row" spacing={0.5} sx={{ display: { xs: "none", sm: "flex" } }}>
                    <Button size="small" variant="contained" onClick={() => decide(l, "approved")}>
                      Approve
                    </Button>
                    <Button size="small" color="inherit" onClick={() => decide(l, "rejected")}>
                      Reject
                    </Button>
                  </Stack>
                )}
              </Stack>
            </ListItem>
          );
        })}
      </List>
    </Box>
  );
}

LeavePanel.propTypes = { leaves: PropTypes.array.isRequired, onChanged: PropTypes.func.isRequired, showTrainer: PropTypes.bool, mine: PropTypes.bool, empty: PropTypes.string };
