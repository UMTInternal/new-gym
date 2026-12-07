import { useMemo, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Axios from "axios";
import { addDays, format, startOfWeek } from "date-fns";
import { useSnackbar } from "notistack";
import {
  Alert,
  Box,
  Button,
  Card,
  Container,
  Grid,
  IconButton,
  LinearProgress,
  MenuItem,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import Iconify from "../components/Iconify";
import Label from "../components/Label";
import EmptyState from "../components/EmptyState";
import EntityTable from "../components/EntityTable";
import ConfirmDialog from "../components/ConfirmDialog";
import ScheduleDialog from "../sections/schedule/ScheduleDialog";
import ClassRosterDialog from "../sections/classes/ClassRosterDialog";
import { CLASS_CATEGORIES, categoryInfo } from "../sections/classes/classUtils";
import useApiData from "../hooks/useApiData";
import { api, can, errorMessage, fullName } from "../utils/api";

const iso = (d) => format(d, "yyyy-MM-dd");
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function Classes() {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("classes.manage");
  const canBook = canManage || can("attendance.manage");

  const [tab, setTab] = useState("timetable");
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [category, setCategory] = useState("");
  const [room, setRoom] = useState("");
  const [trainer, setTrainer] = useState("");
  const [dialog, setDialog] = useState({ open: false, schedule: null });
  const [rosterSlot, setRosterSlot] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const from = iso(weekStart);
  const to = iso(addDays(weekStart, 6));
  const params = new URLSearchParams({ from, to });
  if (category) params.set("category", category);
  if (room) params.set("room", room);
  if (trainer) params.set("trainer", trainer);

  const { data: timetable, loading, error, reload } = useApiData(`/api/classes/timetable?${params.toString()}`, null);
  const { data: schedules, reload: reloadSchedules } = useApiData("/api/schedule");
  const { data: roomData } = useApiData("/api/classes/rooms", { rooms: [], rules: {} });
  const { data: trainers } = useApiData("/api/trainers");
  const { data: sports } = useApiData("/api/sportTypes");
  const { data: members } = useApiData("/api/members");

  const rooms = roomData?.rooms || [];
  const rules = roomData?.rules || {};

  const grouped = useMemo(() => {
    const list = timetable?.slots || [];
    const map = new Map();
    list.forEach((s) => {
      if (!map.has(s.date)) map.set(s.date, []);
      map.get(s.date).push(s);
    });
    return [...map.entries()];
  }, [timetable]);

  const refreshAll = () => {
    reload();
    reloadSchedules();
  };

  const cancelOccurrence = async (slot) => {
    try {
      await Axios.post(api(`/api/schedule/${slot.scheduleId}/cancel-occurrence`), { date: slot.date });
      enqueueSnackbar(`Cancelled ${slot.title} on ${slot.date}`, { variant: "success" });
      refreshAll();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const scheduleColumns = [
    { id: "title", label: "Class" },
    {
      id: "category",
      label: "Category",
      render: (s) => {
        const c = categoryInfo(s.category);
        return <Label color={c.color}>{c.label}</Label>;
      },
    },
    { id: "room", label: "Room", render: (s) => s.room || "Main Floor" },
    { id: "capacity", label: "Capacity", align: "right", render: (s) => s.capacity || 20 },
    { id: "trainer", label: "Trainer", render: (s) => (s.trainer ? fullName(s.trainer) : "Unassigned") },
    {
      id: "when",
      label: "Schedule",
      sortable: false,
      render: (s) =>
        s.daysOfWeek?.length
          ? `Every ${s.daysOfWeek.map((d) => DAYS[d]).join(", ")} · ${(s.startTime || "").slice(0, 5)}–${(s.endTime || "").slice(0, 5)}`
          : `${String(s.start || "").slice(0, 16).replace("T", " ")}`,
    },
  ];

  return (
    <Page title="Classes & Bookings | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Classes & slot booking"
          subtitle="Group class timetable, capacity, trainer & room assignments, waitlists, attendance lists and no-shows"
          actions={
            <Stack direction="row" spacing={1.5}>
              {can("reports.view") && (
                <Button component={RouterLink} to="/dashboard/reports?tab=classes" variant="outlined" color="inherit" startIcon={<Iconify icon="eva:bar-chart-2-outline" />}>
                  Occupancy report
                </Button>
              )}
              {canManage && (
                <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setDialog({ open: true, schedule: null })}>
                  New class
                </Button>
              )}
            </Stack>
          }
        />

        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        <Alert severity="info" sx={{ mb: 3 }}>
          Booking rules: up to <b>{rules.bookingWindowDays ?? 14}</b> days ahead · cancel at least <b>{rules.cancelHours ?? 4}h</b> before start · max{" "}
          <b>{rules.maxActiveBookings || "unlimited"}</b> active bookings ({rules.maxDailyBookings || "unlimited"}/day) · no-show limit{" "}
          <b>{rules.noShowLimit || "none"}</b> in {rules.noShowWindowDays ?? 30} days.
        </Alert>

        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 3 }}>
          <Tab value="timetable" label="Weekly timetable & bookings" />
          <Tab value="classes" label={`Class definitions (${schedules.length})`} />
        </Tabs>

        {tab === "timetable" && (
          <Stack spacing={3}>
            <Card sx={{ p: 2 }}>
              <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems={{ md: "center" }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                  <IconButton onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Previous week">
                    <Iconify icon="eva:arrow-ios-back-fill" />
                  </IconButton>
                  <Typography variant="subtitle1" sx={{ minWidth: 190, textAlign: "center" }}>
                    {format(weekStart, "d MMM")} – {format(addDays(weekStart, 6), "d MMM yyyy")}
                  </Typography>
                  <IconButton onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Next week">
                    <Iconify icon="eva:arrow-ios-forward-fill" />
                  </IconButton>
                  <Button size="small" color="inherit" onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}>
                    This week
                  </Button>
                </Stack>
                <Box sx={{ flexGrow: 1 }} />
                <TextField select size="small" label="Category" value={category} onChange={(e) => setCategory(e.target.value)} sx={{ minWidth: 150 }}>
                  <MenuItem value="">All categories</MenuItem>
                  {CLASS_CATEGORIES.map((c) => (
                    <MenuItem key={c.value} value={c.value}>
                      {c.label}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField select size="small" label="Room" value={room} onChange={(e) => setRoom(e.target.value)} sx={{ minWidth: 150 }}>
                  <MenuItem value="">All rooms</MenuItem>
                  {rooms.map((r) => (
                    <MenuItem key={r} value={r}>
                      {r}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField select size="small" label="Trainer" value={trainer} onChange={(e) => setTrainer(e.target.value)} sx={{ minWidth: 180 }}>
                  <MenuItem value="">All trainers</MenuItem>
                  {trainers.map((t) => (
                    <MenuItem key={t._id} value={t._id}>
                      {fullName(t)}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Card>

            {loading && <Skeleton variant="rectangular" height={280} sx={{ borderRadius: 2 }} />}
            {!loading && !grouped.length && (
              <Card>
                <EmptyState icon="eva:calendar-outline" title="No classes scheduled this week" description="Create a class or adjust your filters." />
              </Card>
            )}
            {!loading &&
              grouped.map(([date, daySlots]) => (
                <Box key={date}>
                  <Typography variant="h6" sx={{ mb: 1.5 }}>
                    {format(new Date(`${date}T12:00:00`), "EEEE, d MMM yyyy")}
                  </Typography>
                  <Grid container spacing={2.5}>
                    {daySlots.map((slot) => {
                      const cat = categoryInfo(slot.category);
                      const fillPct = slot.capacity > 0 ? Math.min(100, Math.round((slot.bookedCount / slot.capacity) * 100)) : 0;
                      return (
                        <Grid item xs={12} md={6} lg={4} key={`${slot.scheduleId}-${slot.date}`}>
                          <Card sx={{ p: 2.5, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                            <Box>
                              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1} sx={{ mb: 1 }}>
                                <Box>
                                  <Typography variant="subtitle1">{slot.title}</Typography>
                                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                                    {slot.startTime}–{slot.endTime} · {slot.room}
                                  </Typography>
                                </Box>
                                <Label color={cat.color}>{cat.label}</Label>
                              </Stack>
                              <Typography variant="body2" sx={{ color: "text.secondary", mb: 1.5 }}>
                                {slot.trainer ? `Trainer: ${fullName(slot.trainer)}` : "No trainer assigned"}
                                {slot.recurring ? " · Weekly" : " · One-time"}
                              </Typography>
                              <Box sx={{ mb: 1.5 }}>
                                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                                    Occupancy: {slot.bookedCount} / {slot.capacity}
                                  </Typography>
                                  <Typography variant="caption" sx={{ fontWeight: 600, color: slot.isFull ? "warning.dark" : "success.dark" }}>
                                    {slot.isFull
                                      ? `Full${slot.waitlistCount ? ` · ${slot.waitlistCount} waitlisted` : ""}`
                                      : `${slot.spotsLeft} spots left`}
                                  </Typography>
                                </Stack>
                                <LinearProgress variant="determinate" value={fillPct} color={slot.isFull ? "warning" : "primary"} sx={{ height: 6, borderRadius: 3 }} />
                              </Box>
                              {(slot.attendedCount > 0 || slot.noShowCount > 0) && (
                                <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
                                  {slot.attendedCount > 0 && <Label color="success">{slot.attendedCount} attended</Label>}
                                  {slot.noShowCount > 0 && <Label color="error">{slot.noShowCount} no-show</Label>}
                                </Stack>
                              )}
                            </Box>
                            <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="center">
                              {canBook && (
                                <Button variant="contained" size="small" onClick={() => setRosterSlot(slot)} startIcon={<Iconify icon="eva:people-outline" />}>
                                  Roster & book
                                </Button>
                              )}
                              {canManage && slot.recurring && (
                                <Button size="small" color="inherit" onClick={() => cancelOccurrence(slot)}>
                                  Cancel day
                                </Button>
                              )}
                            </Stack>
                          </Card>
                        </Grid>
                      );
                    })}
                  </Grid>
                </Box>
              ))}
          </Stack>
        )}

        {tab === "classes" && (
          <Card sx={{ p: 2 }}>
            <EntityTable
              columns={scheduleColumns}
              rows={schedules}
              searchPlaceholder="Search classes, rooms or trainers..."
              searchText={(s) => `${s.title} ${s.category || ""} ${s.room || ""} ${fullName(s.trainer)}`}
              renderActions={(s) =>
                canManage ? (
                  <Stack direction="row" spacing={1} justifyContent="flex-end">
                    <Button size="small" variant="outlined" color="inherit" onClick={() => setDialog({ open: true, schedule: s })}>
                      Edit
                    </Button>
                    <Button size="small" color="error" onClick={() => setConfirmDelete(s)}>
                      Remove
                    </Button>
                  </Stack>
                ) : null
              }
              emptyState={<EmptyState icon="eva:calendar-outline" title="No classes defined yet" compact />}
            />
          </Card>
        )}
      </Container>

      <ScheduleDialog
        open={dialog.open}
        schedule={dialog.schedule}
        trainers={trainers}
        sports={sports}
        rooms={rooms}
        onClose={() => setDialog({ open: false, schedule: null })}
        onSaved={(msg) => {
          setDialog({ open: false, schedule: null });
          enqueueSnackbar(msg, { variant: "success" });
          refreshAll();
        }}
      />

      <ClassRosterDialog
        open={Boolean(rosterSlot)}
        slot={rosterSlot}
        members={members}
        onClose={() => setRosterSlot(null)}
        onChanged={reload}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Remove "${confirmDelete?.title}"?`}
        message="This removes the class from the schedule and cancels its upcoming bookings."
        confirmLabel="Remove class"
        onConfirm={async () => {
          await Axios.delete(api(`/api/schedule/${confirmDelete._id}`));
          enqueueSnackbar("Class removed", { variant: "success" });
          refreshAll();
        }}
        onClose={() => setConfirmDelete(null)}
      />
    </Page>
  );
}
