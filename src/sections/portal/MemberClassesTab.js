import { useState } from "react";
import Axios from "axios";
import { format } from "date-fns";
import { useSnackbar } from "notistack";
import { Alert, Box, Button, Card, CardHeader, Grid, LinearProgress, MenuItem, Paper, Skeleton, Stack, TextField, Typography } from "@mui/material";
import EmptyState from "../../components/EmptyState";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import useApiData from "../../hooks/useApiData";
import { api, errorMessage, fullName } from "../../utils/api";
import { BOOKING_STATUS, CLASS_CATEGORIES, categoryInfo } from "../classes/classUtils";

export default function MemberClassesTab() {
  const { enqueueSnackbar } = useSnackbar();
  const [category, setCategory] = useState("");
  const [busyId, setBusyId] = useState("");
  const url = category ? `/api/portal/classes?category=${category}` : "/api/portal/classes";
  const { data, loading, error, reload } = useApiData(url, null);

  const book = async (slot) => {
    setBusyId(`${slot.scheduleId}-${slot.date}`);
    try {
      const res = await Axios.post(api("/api/portal/classes/book"), { schedule: slot.scheduleId, date: slot.date });
      const st = res.data?.status;
      enqueueSnackbar(
        st === "waitlisted" ? `Added to waitlist (#${res.data.waitlistPosition}) for ${slot.title}` : `Booked ${slot.title} on ${slot.date}`,
        { variant: st === "waitlisted" ? "info" : "success" }
      );
      reload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    } finally {
      setBusyId("");
    }
  };

  const cancel = async (bookingId, title) => {
    setBusyId(bookingId);
    try {
      await Axios.post(api(`/api/portal/classes/bookings/${bookingId}/cancel`), {});
      enqueueSnackbar(`Cancelled booking for ${title}`, { variant: "success" });
      reload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    } finally {
      setBusyId("");
    }
  };

  if (loading && !data) return <Skeleton variant="rectangular" height={320} sx={{ borderRadius: 2 }} />;
  if (error) return <Alert severity="error">{error}</Alert>;

  const slots = data?.slots || [];
  const myBookings = data?.myBookings || [];
  const rules = data?.rules || {};
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = myBookings.filter((b) => ["booked", "waitlisted"].includes(b.status) && b.date >= today);
  const past = myBookings.filter((b) => !upcoming.includes(b));

  return (
    <Stack spacing={3}>
      <Alert severity={rules.noShowLimit > 0 && rules.recentNoShows >= rules.noShowLimit ? "warning" : "info"}>
        Booking policy: book up to <b>{rules.bookingWindowDays ?? 14}</b> days ahead · max <b>{rules.maxActiveBookings || "unlimited"}</b> active bookings (
        <b>{rules.maxDailyBookings || "unlimited"}</b>/day) · free cancellation up to <b>{rules.cancelHours ?? 4}h</b> before class ·{" "}
        {rules.recentNoShows || 0} no-show{rules.recentNoShows === 1 ? "" : "s"} in the last {rules.noShowWindowDays ?? 30} days.
      </Alert>

      {/* My Upcoming Bookings */}
      <Card>
        <CardHeader title={`My upcoming classes (${upcoming.length})`} />
        <Box sx={{ p: 2.5 }}>
          {!upcoming.length ? (
            <EmptyState icon="eva:calendar-outline" title="No upcoming class bookings" description="Pick a class from the timetable below to reserve your spot." compact />
          ) : (
            <Grid container spacing={2}>
              {upcoming.map((b) => {
                const st = BOOKING_STATUS[b.status] || BOOKING_STATUS.booked;
                return (
                  <Grid item xs={12} md={6} key={b._id}>
                    <Paper variant="outlined" sx={{ p: 2 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography variant="subtitle2">{b.title || "Group class"}</Typography>
                            <Label color={st.color}>
                              {b.status === "waitlisted" ? `Waitlist #${b.waitlistPosition || 1}` : st.text}
                            </Label>
                          </Stack>
                          <Typography variant="body2" sx={{ color: "text.secondary" }}>
                            {[b.date, `${b.startTime || ""}${b.endTime ? `–${b.endTime}` : ""}`, b.room, b.trainer && `with ${fullName(b.trainer)}`]
                              .filter(Boolean)
                              .join(" · ")}
                          </Typography>
                        </Box>
                        <Button
                          size="small"
                          color="error"
                          variant="outlined"
                          disabled={busyId === b._id}
                          onClick={() => cancel(b._id, b.title || "class")}
                        >
                          Cancel
                        </Button>
                      </Stack>
                    </Paper>
                  </Grid>
                );
              })}
            </Grid>
          )}
        </Box>
      </Card>

      {/* Timetable */}
      <Card>
        <CardHeader
          title="Group class timetable"
          subheader="Yoga, Zumba, CrossFit, Spinning and more"
          action={
            <TextField select size="small" label="Category" value={category} onChange={(e) => setCategory(e.target.value)} sx={{ minWidth: 160 }}>
              <MenuItem value="">All classes</MenuItem>
              {CLASS_CATEGORIES.map((c) => (
                <MenuItem key={c.value} value={c.value}>
                  {c.label}
                </MenuItem>
              ))}
            </TextField>
          }
        />
        <Box sx={{ p: 2.5 }}>
          {!slots.length ? (
            <EmptyState icon="eva:calendar-outline" title="No upcoming classes found" compact />
          ) : (
            <Grid container spacing={2.5}>
              {slots.map((slot) => {
                const cat = categoryInfo(slot.category);
                const key = `${slot.scheduleId}-${slot.date}`;
                const mine = slot.myBooking;
                const activeMine = mine && ["booked", "waitlisted"].includes(mine.status);
                const pct = slot.capacity > 0 ? Math.min(100, Math.round((slot.bookedCount / slot.capacity) * 100)) : 0;

                let actionLabel = "Book spot";
                if (slot.isFull) actionLabel = slot.waitlistEnabled ? "Join waitlist" : "Full";
                return (
                  <Grid item xs={12} md={6} lg={4} key={key}>
                    <Paper variant="outlined" sx={{ p: 2, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                      <Box>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1} sx={{ mb: 1 }}>
                          <Box>
                            <Typography variant="subtitle1">{slot.title}</Typography>
                            <Typography variant="caption" sx={{ color: "text.secondary" }}>
                              {format(new Date(`${slot.date}T12:00:00`), "EEE, d MMM")} · {slot.startTime}–{slot.endTime}
                            </Typography>
                          </Box>
                          <Label color={cat.color}>{cat.label}</Label>
                        </Stack>
                        <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
                          {[slot.room, slot.trainer && `with ${fullName(slot.trainer)}`].filter(Boolean).join(" · ")}
                        </Typography>
                        <Box sx={{ mb: 1.5 }}>
                          <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                            <Typography variant="caption" sx={{ color: "text.secondary" }}>
                              {slot.bookedCount} / {slot.capacity} booked
                            </Typography>
                            <Typography variant="caption" sx={{ fontWeight: 600, color: slot.isFull ? "warning.dark" : "success.dark" }}>
                              {slot.isFull ? `Full (${slot.waitlistCount} waitlisted)` : `${slot.spotsLeft} spots left`}
                            </Typography>
                          </Stack>
                          <LinearProgress variant="determinate" value={pct} color={slot.isFull ? "warning" : "primary"} sx={{ height: 6, borderRadius: 3 }} />
                        </Box>
                      </Box>

                      <Box>
                        {activeMine ? (
                          <Stack direction="row" justifyContent="space-between" alignItems="center">
                            <Label color={mine.status === "waitlisted" ? "warning" : "success"}>
                              {mine.status === "waitlisted" ? `On waitlist (#${mine.waitlistPosition || 1})` : "Booked"}
                            </Label>
                            <Button
                              size="small"
                              color="error"
                              variant="outlined"
                              disabled={busyId === mine._id || !mine.canCancel}
                              onClick={() => cancel(mine._id, slot.title)}
                            >
                              {mine.canCancel ? "Cancel" : "Cancel closed"}
                            </Button>
                          </Stack>
                        ) : (
                          <Button
                            fullWidth
                            size="small"
                            variant={slot.isFull ? "outlined" : "contained"}
                            color={slot.isFull ? "warning" : "primary"}
                            disabled={busyId === key || (slot.isFull && !slot.waitlistEnabled)}
                            startIcon={<Iconify icon={slot.isFull ? "eva:clock-outline" : "eva:checkmark-circle-2-outline"} />}
                            onClick={() => book(slot)}
                          >
                            {actionLabel}
                          </Button>
                        )}
                      </Box>
                    </Paper>
                  </Grid>
                );
              })}
            </Grid>
          )}
        </Box>
      </Card>

      {past.length > 0 && (
        <Card>
          <CardHeader title="Past class activity" />
          <Box sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              {past.slice(0, 10).map((b) => {
                const st = BOOKING_STATUS[b.status] || BOOKING_STATUS.cancelled;
                return (
                  <Stack key={b._id} direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="body2">
                      {b.date} · {b.title || "Class"} ({b.startTime || ""})
                    </Typography>
                    <Label color={st.color}>{st.text}</Label>
                  </Stack>
                );
              })}
            </Stack>
          </Box>
        </Card>
      )}
    </Stack>
  );
}
