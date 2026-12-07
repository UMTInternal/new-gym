import PropTypes from "prop-types";
import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { Alert, Autocomplete, Avatar, Box, Card, Chip, Grid, Skeleton, Stack, TextField, Typography } from "@mui/material";
import EmptyState from "../../components/EmptyState";
import Iconify from "../../components/Iconify";
import { api, errorMessage, fullName, imageSrc, initials } from "../../utils/api";

// Who attended each of the day's classes (from the class calendar)
export default function ClassesPanel({ date, rows }) {
  const { enqueueSnackbar } = useSnackbar();
  const [classes, setClasses] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const { data } = await Axios.get(api(`/api/attendance/classes?date=${date}`));
      setClasses(data.classes);
    } catch (err) {
      setError(errorMessage(err, "Could not load the classes"));
    }
  }, [date]);

  useEffect(() => {
    setClasses(null);
    load();
  }, [load]);

  const add = async (cls, row) => {
    try {
      await Axios.post(api("/api/attendance/classes"), { schedule: cls._id, member: row.member._id, date });
      enqueueSnackbar(`${fullName(row.member)} added to ${cls.title || "the class"}`, { variant: "success" });
      load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const remove = async (record) => {
    try {
      await Axios.delete(api(`/api/attendance/classes/${record._id}`));
      load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  if (error) return <Alert severity="error">{error}</Alert>;
  if (!classes) return <Skeleton variant="rectangular" height={160} sx={{ borderRadius: 2 }} />;
  if (!classes.length) {
    return (
      <Card>
        <EmptyState icon="eva:calendar-outline" title="No classes on this day" description="Classes come from the Calendar page (weekly or one-time)." />
      </Card>
    );
  }

  // members who checked in that day come first
  const options = [...rows].sort((a, b) => Number(Boolean(b.attendance)) - Number(Boolean(a.attendance)));

  return (
    <Grid container spacing={3}>
      {classes.map((cls) => {
        const taken = new Set(cls.attendees.map((a) => a.member._id));
        return (
          <Grid item xs={12} md={6} key={cls._id}>
            <Card sx={{ p: 2.5, height: 1 }}>
              <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ mb: 2 }}>
                <Iconify icon="eva:people-outline" width={24} height={24} sx={{ color: "primary.main", mt: 0.25 }} />
                <Box sx={{ flexGrow: 1 }}>
                  <Typography variant="subtitle1">{cls.title || "Class"}</Typography>
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    {[cls.time || "All day", cls.room, cls.sportType?.name, cls.trainer && `with ${fullName(cls.trainer)}`].filter(Boolean).join(" · ")}
                  </Typography>
                </Box>
                <Typography variant="h5">
                  {cls.attendees.length}
                  {cls.capacity ? `/${cls.capacity}` : ""}
                </Typography>
              </Stack>
              <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mb: 2 }}>
                {cls.attendees.map((a) => (
                  <Chip
                    key={a._id}
                    avatar={<Avatar src={imageSrc(a.member.profilePic)}>{initials(fullName(a.member))}</Avatar>}
                    label={fullName(a.member)}
                    onDelete={() => remove(a)}
                  />
                ))}
                {!cls.attendees.length && (
                  <Typography variant="body2" sx={{ color: "text.disabled" }}>
                    Nobody marked yet
                  </Typography>
                )}
              </Stack>
              <Autocomplete
                size="small"
                options={options.filter((r) => !taken.has(r.member._id))}
                value={null}
                onChange={(e, row) => row && add(cls, row)}
                getOptionLabel={(r) => `${fullName(r.member)}${r.member.memberCode ? ` · ${r.member.memberCode}` : ""}`}
                groupBy={(r) => (r.attendance ? "Checked in today" : "Other members")}
                isOptionEqualToValue={(a, b) => a.member._id === b.member._id}
                blurOnSelect
                renderInput={(params) => <TextField {...params} label={`Add to ${cls.title || "class"}`} />}
              />
            </Card>
          </Grid>
        );
      })}
    </Grid>
  );
}

ClassesPanel.propTypes = { date: PropTypes.string.isRequired, rows: PropTypes.array.isRequired };
