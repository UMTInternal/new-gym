import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { format } from "date-fns";
import {
  Chip,
  FormControlLabel,
  FormLabel,
  Grid,
  MenuItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import TimePicker from "@mui/lab/TimePicker";
import FormDialog from "../../components/FormDialog";
import { api, fullName } from "../../utils/api";
import { CLASS_CATEGORIES, CLASS_LEVELS } from "../classes/classUtils";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const at = (hours) => {
  const d = new Date();
  d.setHours(hours, 0, 0, 0);
  return d;
};

const parseTime = (hhmm, fallbackHours = 18) => {
  if (!hhmm) return at(fallbackHours);
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(Number.isFinite(h) ? h : fallbackHours, Number.isFinite(m) ? m : 0, 0, 0);
  return d;
};

// Combine the date part of `day` with the time part of `time`
const combine = (day, time) => {
  const d = new Date(day);
  d.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return d;
};

const resolveTime = (recurring, timeStr, isoStr, fallbackHours) => {
  if (recurring) return parseTime(timeStr, fallbackHours);
  if (isoStr) return new Date(isoStr);
  return at(fallbackHours);
};

const initialForm = (date, schedule, defaultRooms) => {
  if (schedule) {
    const recurring = Boolean(schedule.daysOfWeek?.length);
    const allDay = !recurring && /^\d{4}-\d{2}-\d{2}$/.test(schedule.start || "");
    return {
      title: schedule.title || "",
      category: schedule.category || "other",
      level: schedule.level || "all",
      room: schedule.room || defaultRooms[0] || "Main Floor",
      capacity: schedule.capacity ?? 20,
      waitlistEnabled: schedule.waitlistEnabled !== false,
      waitlistLimit: schedule.waitlistLimit ?? 10,
      description: schedule.description || "",
      trainer: schedule.trainer?._id || schedule.trainer || "",
      sportType: schedule.sportType?._id || schedule.sportType || "",
      repeat: recurring ? "weekly" : "once",
      date: schedule.start ? new Date(schedule.start) : date || new Date(),
      allDay,
      startTime: resolveTime(recurring, schedule.startTime, !allDay && schedule.start, 18),
      endTime: resolveTime(recurring, schedule.endTime, !allDay && schedule.end, 19),
      daysOfWeek: schedule.daysOfWeek || [],
    };
  }
  return {
    title: "",
    category: "other",
    level: "all",
    room: defaultRooms[0] || "Main Floor",
    capacity: 20,
    waitlistEnabled: true,
    waitlistLimit: 10,
    description: "",
    trainer: "",
    sportType: "",
    repeat: "once",
    date: date || new Date(),
    allDay: false,
    startTime: at(18),
    endTime: at(19),
    daysOfWeek: date ? [new Date(date).getDay()] : [],
  };
};

export default function ScheduleDialog({ open, onClose, onSaved, date, schedule, trainers, sports, rooms }) {
  const roomOptions = rooms?.length ? rooms : ["Studio A", "Studio B", "Spin Room", "CrossFit Box", "Main Floor"];
  const [form, setForm] = useState(() => initialForm(date, schedule, roomOptions));

  useEffect(() => {
    if (open) setForm(initialForm(date, schedule, roomOptions));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, date, schedule]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const valid = (d) => d && !Number.isNaN(new Date(d).getTime());

  const handleSubmit = async () => {
    if (!form.title.trim()) throw new Error("Give the class a title.");
    const cap = Number(form.capacity);
    if (!Number.isFinite(cap) || cap < 1) throw new Error("Capacity must be at least 1.");
    if (!form.allDay || form.repeat === "weekly") {
      if (!valid(form.startTime) || !valid(form.endTime)) throw new Error("Enter a start and end time.");
      if (form.endTime <= form.startTime) throw new Error("The class must end after it starts.");
    }

    const body = {
      title: form.title.trim(),
      category: form.category || "other",
      level: form.level || "all",
      room: (form.room || "Main Floor").trim(),
      capacity: cap,
      waitlistEnabled: Boolean(form.waitlistEnabled),
      waitlistLimit: Math.max(0, Number(form.waitlistLimit) || 0),
      description: (form.description || "").trim(),
      trainer: form.trainer || undefined,
      sportType: form.sportType || undefined,
      start: "",
      end: "",
      startTime: "",
      endTime: "",
      daysOfWeek: [],
    };
    if (form.repeat === "weekly") {
      if (form.daysOfWeek.length === 0) throw new Error("Pick at least one day of the week.");
      body.daysOfWeek = [...form.daysOfWeek].sort();
      body.startTime = format(form.startTime, "HH:mm:ss");
      body.endTime = format(form.endTime, "HH:mm:ss");
    } else {
      if (!valid(form.date)) throw new Error("Enter a valid date.");
      if (form.allDay) {
        body.start = format(form.date, "yyyy-MM-dd");
      } else {
        body.start = combine(form.date, form.startTime).toISOString();
        body.end = combine(form.date, form.endTime).toISOString();
      }
    }

    if (schedule?._id) {
      await Axios.patch(api(`/api/schedule/${schedule._id}`), body);
      onSaved("Class updated");
    } else {
      await Axios.post(api("/api/schedule"), body);
      onSaved("Class added to the calendar");
    }
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={schedule?._id ? "Edit class" : "New class"}
      subtitle="Schedule a one-time session or a recurring weekly group class."
      submitLabel={schedule?._id ? "Save changes" : "Add to calendar"}
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12} sm={8}>
          <TextField
            label="Title"
            placeholder="e.g. Morning Vinyasa Yoga"
            value={form.title}
            onChange={set("title")}
            required
            fullWidth
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField select label="Category" value={form.category} onChange={set("category")} fullWidth>
            {CLASS_CATEGORIES.map((c) => (
              <MenuItem key={c.value} value={c.value}>
                {c.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField select label="Trainer" value={form.trainer} onChange={set("trainer")} fullWidth>
            <MenuItem value="">
              <em>None</em>
            </MenuItem>
            {trainers.map((t) => (
              <MenuItem key={t._id} value={t._id}>
                {fullName(t)}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField select label="Sport" value={form.sportType} onChange={set("sportType")} fullWidth>
            <MenuItem value="">
              <em>None</em>
            </MenuItem>
            {sports.map((s) => (
              <MenuItem key={s._id} value={s._id}>
                {s.name}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField select label="Room / studio" value={form.room} onChange={set("room")} fullWidth>
            {!roomOptions.includes(form.room) && form.room && <MenuItem value={form.room}>{form.room}</MenuItem>}
            {roomOptions.map((r) => (
              <MenuItem key={r} value={r}>
                {r}
              </MenuItem>
            ))}
          </TextField>
        </Grid>
        <Grid item xs={6} sm={4}>
          <TextField
            label="Capacity"
            type="number"
            value={form.capacity}
            onChange={set("capacity")}
            fullWidth
            InputProps={{ inputProps: { min: 1, max: 500 } }}
          />
        </Grid>
        <Grid item xs={6} sm={4}>
          <TextField select label="Level" value={form.level} onChange={set("level")} fullWidth>
            {CLASS_LEVELS.map((l) => (
              <MenuItem key={l.value} value={l.value}>
                {l.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>

        <Grid item xs={12}>
          <ToggleButtonGroup
            exclusive
            color="primary"
            size="small"
            value={form.repeat}
            onChange={(e, value) => value && setForm({ ...form, repeat: value })}
            aria-label="Repeat"
          >
            <ToggleButton value="once">One time</ToggleButton>
            <ToggleButton value="weekly">Every week</ToggleButton>
          </ToggleButtonGroup>
        </Grid>

        {form.repeat === "weekly" ? (
          <Grid item xs={12}>
            <FormLabel sx={{ display: "block", mb: 1, typography: "body2" }}>Days</FormLabel>
            <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
              {DAYS.map((day, index) => {
                const on = form.daysOfWeek.includes(index);
                return (
                  <Chip
                    key={day}
                    label={day}
                    clickable
                    color={on ? "primary" : "default"}
                    variant={on ? "filled" : "outlined"}
                    onClick={() =>
                      setForm({
                        ...form,
                        daysOfWeek: on ? form.daysOfWeek.filter((d) => d !== index) : [...form.daysOfWeek, index],
                      })
                    }
                  />
                );
              })}
            </Stack>
          </Grid>
        ) : (
          <>
            <Grid item xs={12} sm={6}>
              <DatePicker
                label="Date"
                value={form.date}
                onChange={(value) => setForm({ ...form, date: value })}
                renderInput={(params) => <TextField {...params} fullWidth required />}
              />
            </Grid>
            <Grid item xs={12} sm={6} sx={{ display: "flex", alignItems: "center" }}>
              <FormControlLabel
                control={<Switch checked={form.allDay} onChange={(e) => setForm({ ...form, allDay: e.target.checked })} />}
                label="All day"
              />
            </Grid>
          </>
        )}

        {(form.repeat === "weekly" || !form.allDay) && (
          <>
            <Grid item xs={6}>
              <TimePicker
                label="Starts"
                value={form.startTime}
                onChange={(value) => setForm({ ...form, startTime: value })}
                renderInput={(params) => <TextField {...params} fullWidth required />}
              />
            </Grid>
            <Grid item xs={6}>
              <TimePicker
                label="Ends"
                value={form.endTime}
                onChange={(value) => setForm({ ...form, endTime: value })}
                renderInput={(params) => <TextField {...params} fullWidth required />}
              />
            </Grid>
          </>
        )}

        <Grid item xs={12} sm={6} sx={{ display: "flex", alignItems: "center" }}>
          <FormControlLabel
            control={<Switch checked={form.waitlistEnabled} onChange={(e) => setForm({ ...form, waitlistEnabled: e.target.checked })} />}
            label="Enable waitlist when full"
          />
        </Grid>
        {form.waitlistEnabled && (
          <Grid item xs={12} sm={6}>
            <TextField
              label="Waitlist limit (0 = unlimited)"
              type="number"
              value={form.waitlistLimit}
              onChange={set("waitlistLimit")}
              fullWidth
              InputProps={{ inputProps: { min: 0, max: 100 } }}
            />
          </Grid>
        )}
        <Grid item xs={12}>
          <TextField label="Description (optional)" value={form.description} onChange={set("description")} multiline minRows={2} fullWidth />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

ScheduleDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  date: PropTypes.instanceOf(Date),
  schedule: PropTypes.object,
  trainers: PropTypes.array,
  sports: PropTypes.array,
  rooms: PropTypes.array,
};

ScheduleDialog.defaultProps = { date: null, schedule: null, trainers: [], sports: [], rooms: [] };
