import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { eachDayOfInterval, endOfMonth, format, isAfter } from "date-fns";
import { Alert, Box, Button, Card, CardHeader, Chip, Grid, MenuItem, Skeleton, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from "@mui/material";
import FormDialog from "../../components/FormDialog";
import Label from "../../components/Label";
import Iconify from "../../components/Iconify";
import useApiData from "../../hooks/useApiData";
import { api, errorMessage } from "../../utils/api";
import LeavePanel, { LeaveDialog } from "./LeavePanel";
import { fClock, leaveLabel, monthInput } from "./trainerUtils";

const STATUS = { present: { label: "Present", color: "success" }, half_day: { label: "Half day", color: "warning" }, absent: { label: "Absent", color: "error" } };

function DayDialog({ open, trainer, day, record, onClose, onSaved }) {
  const [form, setForm] = useState({ status: "present", checkIn: "", checkOut: "", note: "" });
  useEffect(() => {
    if (open) setForm({ status: record?.status || "present", checkIn: record?.checkIn ? fClock(record.checkIn) : "", checkOut: record?.checkOut ? fClock(record.checkOut) : "", note: record?.note || "" });
  }, [open, record]);
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value });
  const submit = async () => {
    await Axios.post(api(`/api/trainers/${trainer._id}/attendance`), { date: day, ...form });
    onSaved("Attendance saved");
  };
  return (
    <FormDialog open={open} onClose={onClose} onSubmit={submit} title="Attendance" subtitle={day ? format(new Date(`${day}T12:00:00`), "EEEE d MMMM yyyy") : ""} submitLabel="Save">
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <TextField select label="Status" value={form.status} onChange={set("status")} fullWidth>
            {Object.entries(STATUS).map(([v, s]) => (
              <MenuItem key={v} value={v}>
                {s.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        {form.status !== "absent" && (
          <>
            <Grid item xs={6}>
              <TextField label="In" type="time" value={form.checkIn} onChange={set("checkIn")} fullWidth InputLabelProps={{ shrink: true }} />
            </Grid>
            <Grid item xs={6}>
              <TextField label="Out" type="time" value={form.checkOut} onChange={set("checkOut")} fullWidth InputLabelProps={{ shrink: true }} />
            </Grid>
          </>
        )}
        <Grid item xs={12}>
          <TextField label="Note" value={form.note} onChange={set("note")} fullWidth />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

DayDialog.propTypes = { open: PropTypes.bool, trainer: PropTypes.object, day: PropTypes.string, record: PropTypes.object, onClose: PropTypes.func, onSaved: PropTypes.func };

// A trainer's month: every day with the shift, attendance and leave, plus their leave records
export default function AttendanceSheet({ trainer }) {
  const { enqueueSnackbar } = useSnackbar();
  const [month, setMonth] = useState(monthInput());
  const { data, loading, error, reload } = useApiData(`/api/trainers/${trainer._id}/attendance?month=${month}`, null);
  const { data: allLeaves, reload: reloadLeaves } = useApiData(`/api/trainers/leaves?trainer=${trainer._id}`);
  const [editing, setEditing] = useState(null);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const clock = async (action) => {
    try {
      await Axios.post(api(`/api/trainers/${trainer._id}/clock`), { action });
      enqueueSnackbar(action === "in" ? "Clocked in" : "Clocked out", { variant: "success" });
      reload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  if (error) return <Alert severity="error">{error}</Alert>;
  const start = new Date(`${month}-01T12:00:00`);
  const days = eachDayOfInterval({ start, end: endOfMonth(start) });
  const byDay = new Map((data?.records || []).map((r) => [r.date, r]));
  const leaveOn = (d) => (data?.leaves || []).find((l) => l.status === "approved" && l.from <= d && l.to >= d);
  const s = data?.summary;
  const todayKey = format(new Date(), "yyyy-MM-dd");
  const today = byDay.get(todayKey);

  return (
    <Grid container spacing={3}>
      <Grid item xs={12} lg={8}>
        <Card>
          <CardHeader
            title="Attendance sheet"
            subheader="Click a day to correct it"
            action={
              <Stack direction="row" spacing={1} alignItems="center">
                {month === monthInput() && !today?.checkIn && (
                  <Button size="small" variant="contained" startIcon={<Iconify icon="eva:log-in-outline" />} onClick={() => clock("in")}>
                    Clock in now
                  </Button>
                )}
                {month === monthInput() && today?.checkIn && !today?.checkOut && (
                  <Button size="small" variant="outlined" startIcon={<Iconify icon="eva:log-out-outline" />} onClick={() => clock("out")}>
                    Clock out now
                  </Button>
                )}
                <TextField size="small" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} inputProps={{ "aria-label": "Month" }} />
              </Stack>
            }
          />
          {s && (
            <Stack direction="row" spacing={1} sx={{ px: 3, pt: 2, flexWrap: "wrap", rowGap: 1 }}>
              <Chip label={`${s.present} present`} color="success" variant="outlined" size="small" />
              <Chip label={`${s.halfDays} half days`} size="small" variant="outlined" />
              <Chip label={`${s.absent} absent`} color={s.absent ? "error" : "default"} variant="outlined" size="small" />
              <Chip label={`${s.hours} h on the sheet`} size="small" variant="outlined" />
              <Chip label={`${s.leaveDays.paid} paid + ${s.leaveDays.unpaid} unpaid leave days`} size="small" variant="outlined" />
              <Chip label={`${s.sessions} sessions · ${s.classes} classes`} size="small" variant="outlined" />
            </Stack>
          )}
          <Box sx={{ p: 2, overflowX: "auto" }}>
            {loading || !data ? (
              <Skeleton variant="rectangular" height={300} />
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Day</TableCell>
                    <TableCell>Shift</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>In</TableCell>
                    <TableCell>Out</TableCell>
                    <TableCell align="right">Hours</TableCell>
                    <TableCell>Note</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {days.map((d) => {
                    const key = format(d, "yyyy-MM-dd");
                    const r = byDay.get(key);
                    const leave = leaveOn(key);
                    const shifts = (trainer.shifts || []).filter((x) => x.day === d.getDay());
                    const future = isAfter(d, new Date());
                    const hours = r?.checkIn && r?.checkOut ? Math.round(((new Date(r.checkOut) - new Date(r.checkIn)) / 3600000) * 10) / 10 : null;
                    return (
                      <TableRow
                        key={key}
                        hover={!future}
                        onClick={future ? undefined : () => setEditing(key)}
                        sx={{ cursor: future ? "default" : "pointer", bgcolor: key === todayKey ? "action.selected" : undefined, opacity: future ? 0.55 : 1 }}
                      >
                        <TableCell>{format(d, "EEE d")}</TableCell>
                        <TableCell sx={{ color: "text.secondary" }}>{shifts.map((x) => `${x.from}-${x.to}`).join(", ") || "Off"}</TableCell>
                        <TableCell>
                          {leave ? <Label color="info">{leaveLabel(leave.type)} leave</Label> : r ? <Label color={STATUS[r.status].color}>{STATUS[r.status].label}</Label> : shifts.length && !future ? <Typography variant="caption" sx={{ color: "text.disabled" }}>Not recorded</Typography> : null}
                        </TableCell>
                        <TableCell>{r?.checkIn ? fClock(r.checkIn) : ""}</TableCell>
                        <TableCell>{r?.checkOut ? fClock(r.checkOut) : ""}</TableCell>
                        <TableCell align="right">{hours ?? ""}</TableCell>
                        <TableCell sx={{ color: "text.secondary", maxWidth: 200 }}>{r?.note}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Box>
        </Card>
      </Grid>
      <Grid item xs={12} lg={4}>
        <Card>
          <CardHeader
            title="Leave"
            action={
              <Button size="small" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setLeaveOpen(true)}>
                Record leave
              </Button>
            }
          />
          <Box sx={{ px: 2, pb: 2 }}>
            <LeavePanel
              leaves={Array.isArray(allLeaves) ? allLeaves : []}
              onChanged={() => {
                reload();
                reloadLeaves();
              }}
              empty="No leave recorded"
            />
          </Box>
        </Card>
      </Grid>
      <DayDialog
        open={Boolean(editing)}
        trainer={trainer}
        day={editing}
        record={editing ? byDay.get(editing) : null}
        onClose={() => setEditing(null)}
        onSaved={(m) => {
          setEditing(null);
          enqueueSnackbar(m, { variant: "success" });
          reload();
        }}
      />
      <LeaveDialog
        open={leaveOpen}
        trainer={trainer}
        onClose={() => setLeaveOpen(false)}
        onSaved={(m, leave) => {
          setLeaveOpen(false);
          enqueueSnackbar(leave?.clashes?.length ? `${m}: ${leave.clashes.length} booked session(s) fall in it` : m, { variant: leave?.clashes?.length ? "warning" : "success" });
          reload();
          reloadLeaves();
        }}
      />
    </Grid>
  );
}

AttendanceSheet.propTypes = { trainer: PropTypes.object.isRequired };
