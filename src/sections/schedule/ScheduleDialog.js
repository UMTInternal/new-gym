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

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const at = (hours) => {
  const d = new Date();
  d.setHours(hours, 0, 0, 0);
  return d;
};

// Combine the date part of `day` with the time part of `time`
const combine = (day, time) => {
  const d = new Date(day);
  d.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return d;
};

const initialForm = (date) => ({
  title: "",
  trainer: "",
  sportType: "",
  repeat: "once",
  date: date || new Date(),
  allDay: false,
  startTime: at(18),
  endTime: at(19),
  daysOfWeek: date ? [new Date(date).getDay()] : [],
});

export default function ScheduleDialog({ open, onClose, onSaved, date, trainers, sports }) {
  const [form, setForm] = useState(() => initialForm());

  useEffect(() => {
    if (open) setForm(initialForm(date));
  }, [open, date]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const valid = (d) => d && !Number.isNaN(new Date(d).getTime());

  const handleSubmit = async () => {
    if (!form.title.trim()) throw new Error("Give the class a title.");
    if (!form.allDay || form.repeat === "weekly") {
      if (!valid(form.startTime) || !valid(form.endTime)) throw new Error("Enter a start and end time.");
      if (form.endTime <= form.startTime) throw new Error("The class must end after it starts.");
    }

    const body = {
      title: form.title.trim(),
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
    await Axios.post(api("/api/schedule"), body);
    onSaved("Class added to the calendar");
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title="New class"
      subtitle="Schedule a one-time session or a weekly class."
      submitLabel="Add to calendar"
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12}>
          <TextField
            label="Title"
            placeholder="e.g. Beginner boxing"
            value={form.title}
            onChange={set("title")}
            required
            fullWidth
           
          />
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
      </Grid>
    </FormDialog>
  );
}

ScheduleDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  date: PropTypes.instanceOf(Date),
  trainers: PropTypes.array,
  sports: PropTypes.array,
};

ScheduleDialog.defaultProps = { trainers: [], sports: [] };
