import { useMemo, useState } from "react";
import { useSnackbar } from "notistack";
import { addDays, format, startOfWeek } from "date-fns";
import { Alert, Box, Button, Card, Container, Grid, IconButton, MenuItem, Skeleton, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import Iconify from "../components/Iconify";
import useApiData from "../hooks/useApiData";
import { can, fullName } from "../utils/api";
import SessionList from "../sections/trainers/SessionList";
import SessionDialog from "../sections/trainers/SessionDialog";
import { SESSION_STATUS } from "../sections/trainers/trainerUtils";

const iso = (d) => format(d, "yyyy-MM-dd");

function Stat({ label, value, color }) {
  return (
    <Card sx={{ p: 2, textAlign: "center" }}>
      <Typography variant="h4" sx={{ color }}>
        {value}
      </Typography>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        {label}
      </Typography>
    </Card>
  );
}

// Personal-training sessions for a week: by trainer, with booking and the day-to-day actions
export default function Sessions() {
  const { enqueueSnackbar } = useSnackbar();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [trainer, setTrainer] = useState("");
  const [status, setStatus] = useState("active");
  const [booking, setBooking] = useState(false);
  const from = iso(weekStart);
  const to = iso(addDays(weekStart, 6));
  const query = `/api/sessions?from=${from}&to=${to}${trainer && trainer !== "mine" ? `&trainer=${trainer}` : ""}${trainer === "mine" ? "&mine=1" : ""}`;
  const { data: sessions, loading, error, reload } = useApiData(query);
  const { data: trainers } = useApiData("/api/trainers");

  const shown = useMemo(() => {
    const list = Array.isArray(sessions) ? sessions : [];
    if (status === "active") return list.filter((s) => s.status !== "cancelled");
    if (status === "all") return list;
    return list.filter((s) => s.status === status);
  }, [sessions, status]);
  const count = (st) => (Array.isArray(sessions) ? sessions.filter((s) => s.status === st).length : 0);

  const bookButton = can("sessions.manage") && (
    <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setBooking(true)}>
      Book session
    </Button>
  );

  return (
    <Page title="Training sessions | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader title="Training sessions" subtitle="Personal training, assessments and consultations booked with your trainers" actions={bookButton} />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems={{ md: "center" }} sx={{ mb: 3 }}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <IconButton aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))}>
              <Iconify icon="eva:arrow-ios-back-fill" />
            </IconButton>
            <Typography variant="subtitle1" sx={{ minWidth: 190, textAlign: "center" }}>
              {format(weekStart, "d MMM")} – {format(addDays(weekStart, 6), "d MMM yyyy")}
            </Typography>
            <IconButton aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))}>
              <Iconify icon="eva:arrow-ios-forward-fill" />
            </IconButton>
            <Button size="small" color="inherit" onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}>
              This week
            </Button>
          </Stack>
          <Box sx={{ flexGrow: 1 }} />
          <TextField select size="small" label="Trainer" value={trainer} onChange={(e) => setTrainer(e.target.value)} sx={{ minWidth: 220 }}>
            <MenuItem value="">All trainers</MenuItem>
            <MenuItem value="mine">My sessions</MenuItem>
            {(Array.isArray(trainers) ? trainers : []).map((t) => (
              <MenuItem key={t._id} value={t._id}>
                {fullName(t)}
              </MenuItem>
            ))}
          </TextField>
          <ToggleButtonGroup size="small" exclusive value={status} onChange={(e, v) => v && setStatus(v)}>
            <ToggleButton value="active">Booked</ToggleButton>
            <ToggleButton value="scheduled">To do</ToggleButton>
            <ToggleButton value="completed">Done</ToggleButton>
            <ToggleButton value="cancelled">Cancelled</ToggleButton>
            <ToggleButton value="all">All</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
        <Grid container spacing={2} sx={{ mb: 3 }}>
          {["scheduled", "completed", "cancelled", "no_show"].map((st) => (
            <Grid item xs={6} md={3} key={st}>
              <Stat label={SESSION_STATUS[st].label} value={count(st)} color={st === "no_show" && count(st) ? "error.main" : "text.primary"} />
            </Grid>
          ))}
        </Grid>
        {loading ? (
          <Skeleton variant="rectangular" height={260} sx={{ borderRadius: 2 }} />
        ) : (
          <SessionList sessions={shown} onChanged={reload} empty="No sessions this week" />
        )}
      </Container>
      <SessionDialog
        open={booking}
        trainer={trainer && trainer !== "mine" ? { _id: trainer } : null}
        onClose={() => setBooking(false)}
        onSaved={(message) => {
          setBooking(false);
          enqueueSnackbar(message, { variant: "success" });
          reload();
        }}
      />
    </Page>
  );
}
