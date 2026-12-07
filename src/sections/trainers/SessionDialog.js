import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import Axios from "axios";
import { Alert, Autocomplete, Grid, MenuItem, TextField } from "@mui/material";
import FormDialog from "../../components/FormDialog";
import { api, fullName, getSettings } from "../../utils/api";
import { SESSION_KINDS, dayInput, minutesBetween, timeInput } from "./trainerUtils";

const DURATIONS = [30, 45, 60, 75, 90, 120];

// Book a training session, or move one (session given). member / trainer fix who it is for.
export default function SessionDialog({ open, onClose, onSaved, session, member, trainer, start: suggestedStart }) {
  const moving = Boolean(session);
  const [form, setForm] = useState({});
  const [members, setMembers] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [packages, setPackages] = useState([]);
  const [conflict, setConflict] = useState(null);

  useEffect(() => {
    if (!open) return;
    setConflict(null);
    const begin = session ? new Date(session.start) : suggestedStart || (() => {
      const d = new Date(Date.now() + 86400000);
      d.setHours(10, 0, 0, 0);
      return d;
    })();
    setForm({
      member: session?.member || member || null,
      trainer: session?.trainer?._id || trainer?._id || "",
      kind: session?.kind || "pt",
      date: dayInput(begin),
      time: timeInput(begin),
      minutes: session ? minutesBetween(session.start, session.end) : getSettings().sessionMinutes || 60,
      subscription: session?.subscription || "",
      location: session?.location || "",
      notes: session?.notes || "",
      reason: "",
    });
    Axios.get(api("/api/trainers"))
      .then(({ data }) => setTrainers(data.filter((t) => t.isActive || t._id === (session?.trainer?._id || trainer?._id))))
      .catch(() => setTrainers([]));
    if (!session && !member) {
      Axios.get(api("/api/members"))
        .then(({ data }) => setMembers((Array.isArray(data) ? data : data.members || []).filter((m) => m.status !== "blocked")))
        .catch(() => setMembers([]));
    }
  }, [open, session, member, trainer, suggestedStart]);

  // the member's session packages that still have sessions
  const memberId = form.member?._id;
  useEffect(() => {
    if (!open || moving || !memberId) {
      setPackages([]);
      return;
    }
    Axios.get(api(`/api/subscriptions?member=${memberId}`))
      .then(({ data }) => {
        const list = (Array.isArray(data) ? data : []).filter((s) => s.sessionsTotal && ["active", "upcoming"].includes(s.state) && (s.sessionsLeft ?? 1) > 0);
        setPackages(list);
        if (list.length === 1) setForm((f) => ({ ...f, subscription: list[0]._id, trainer: f.trainer || list[0].trainer?._id || list[0].trainer || "" }));
      })
      .catch(() => setPackages([]));
  }, [open, moving, memberId]);

  const set = (f) => (e) => {
    setConflict(null);
    setForm({ ...form, [f]: e.target.value });
  };
  const minutesOptions = useMemo(() => [...new Set([...DURATIONS, Number(form.minutes) || 60])].sort((a, b) => a - b), [form.minutes]);

  const submit = async () => {
    if (!form.member) throw new Error("Choose a member.");
    if (!form.trainer) throw new Error("Choose a trainer.");
    if (!form.date || !form.time) throw new Error("Choose the day and time.");
    const start = new Date(`${form.date}T${form.time}:00`);
    const body = { trainer: form.trainer, start: start.toISOString(), minutes: Number(form.minutes), kind: form.kind, location: form.location, notes: form.notes, force: Boolean(conflict) };
    try {
      if (moving) {
        await Axios.patch(api(`/api/sessions/${session._id}`), { ...body, reason: form.reason });
        onSaved("Session moved");
      } else {
        await Axios.post(api("/api/sessions"), { ...body, member: form.member._id, subscription: form.subscription || undefined });
        onSaved("Session booked");
      }
    } catch (err) {
      const data = err.response?.data;
      if (err.response?.status === 409 && data?.overridable) {
        setConflict(data.message);
        return;
      }
      throw err;
    }
  };

  const label = moving ? "Move session" : "Book session";
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={submit}
      title={moving ? "Reschedule session" : "Book a training session"}
      subtitle={form.member ? fullName(form.member) : "Personal training, assessments and consultations"}
      submitLabel={conflict ? "Book anyway" : label}
    >
      <Grid container spacing={2.5}>
        {conflict && (
          <Grid item xs={12}>
            <Alert severity="warning">{conflict}. Book it anyway?</Alert>
          </Grid>
        )}
        {!moving && !member && (
          <Grid item xs={12}>
            <Autocomplete
              options={members}
              value={form.member}
              onChange={(e, value) => setForm({ ...form, member: value, subscription: "" })}
              getOptionLabel={(m) => `${fullName(m)}${m.memberCode ? ` · ${m.memberCode}` : ""}`}
              isOptionEqualToValue={(a, b) => a._id === b._id}
              renderInput={(params) => <TextField {...params} label="Member" required />}
            />
          </Grid>
        )}
        <Grid item xs={12} sm={6}>
          <TextField select label="Trainer" value={form.trainer || ""} onChange={set("trainer")} fullWidth required>
            {trainers.map((t) => (
              <MenuItem key={t._id} value={t._id}>
                {fullName(t)}
                {t.stats?.onLeave ? " (on leave today)" : ""}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField select label="Type" value={form.kind || "pt"} onChange={set("kind")} fullWidth>
            {SESSION_KINDS.map((k) => (
              <MenuItem key={k.value} value={k.value}>
                {k.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={6} sm={4}>
          <TextField label="Day" type="date" value={form.date || ""} onChange={set("date")} fullWidth required InputLabelProps={{ shrink: true }} />
        </Grid>
        <Grid item xs={6} sm={4}>
          <TextField label="Time" type="time" value={form.time || ""} onChange={set("time")} fullWidth required InputLabelProps={{ shrink: true }} />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField select label="Length" value={form.minutes || 60} onChange={set("minutes")} fullWidth>
            {minutesOptions.map((m) => (
              <MenuItem key={m} value={m}>
                {m} min
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        {!moving && (
          <Grid item xs={12}>
            <TextField
              select
              label="Package"
              value={form.subscription || ""}
              onChange={set("subscription")}
              fullWidth
              helperText={
                form.member && !packages.length
                  ? "No session package with sessions left: the session is free or paid separately"
                  : "Completing the session uses one session of the package"
              }
            >
              <MenuItem value="">
                <em>No package</em>
              </MenuItem>
              {packages.map((p) => (
                <MenuItem key={p._id} value={p._id}>
                  {p.planSnapshot?.name || "Package"} · {p.sessionsLeft ?? "?"} of {p.sessionsTotal} left
                </MenuItem>
              ))}
            </TextField>
          </Grid>
        )}
        <Grid item xs={12} sm={5}>
          <TextField label="Where" value={form.location || ""} onChange={set("location")} fullWidth placeholder="e.g. Gym floor, Studio 2" />
        </Grid>
        <Grid item xs={12} sm={7}>
          <TextField label="Plan for the session" value={form.notes || ""} onChange={set("notes")} fullWidth placeholder="e.g. Upper body, technique" />
        </Grid>
        {moving && (
          <Grid item xs={12}>
            <TextField label="Why it moves" value={form.reason || ""} onChange={set("reason")} fullWidth placeholder="Recorded in the session history" />
          </Grid>
        )}
      </Grid>
    </FormDialog>
  );
}

SessionDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  session: PropTypes.object,
  member: PropTypes.object,
  trainer: PropTypes.object,
  start: PropTypes.instanceOf(Date),
};
