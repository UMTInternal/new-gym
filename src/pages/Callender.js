import { useMemo, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import { alpha, styled } from "@mui/material/styles";
import { Alert, Box, Button, Card, Container } from "@mui/material";
import useMediaQuery from "@mui/material/useMediaQuery";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import ConfirmDialog from "../components/ConfirmDialog";
import Iconify from "../components/Iconify";
import ScheduleDialog from "../sections/schedule/ScheduleDialog";
import useApiData from "../hooks/useApiData";
import { api, fullName } from "../utils/api";

// Restyle FullCalendar with the app theme
const CalendarStyle = styled(Box)(({ theme }) => ({
  "& .fc": {
    "--fc-border-color": theme.palette.divider,
    "--fc-today-bg-color": alpha(theme.palette.primary.main, 0.08),
    "--fc-event-bg-color": theme.palette.primary.main,
    "--fc-event-border-color": theme.palette.primary.main,
    "--fc-page-bg-color": theme.palette.background.paper,
    fontFamily: theme.typography.fontFamily,
  },
  "& .fc .fc-toolbar": { flexWrap: "wrap", gap: theme.spacing(1.5) },
  "& .fc .fc-toolbar-title": { ...theme.typography.h5 },
  "& .fc .fc-button": {
    ...theme.typography.button,
    textTransform: "capitalize",
    padding: theme.spacing(0.75, 1.75),
    boxShadow: "none !important",
    borderRadius: theme.shape.borderRadius,
    color: theme.palette.text.primary,
    backgroundColor: theme.palette.background.paper,
    borderColor: theme.palette.grey[500_32],
  },
  "& .fc .fc-button:hover": { backgroundColor: theme.palette.action.hover },
  "& .fc .fc-button-primary:not(:disabled).fc-button-active, & .fc .fc-button-primary:not(:disabled):active": {
    color: theme.palette.common.white,
    backgroundColor: theme.palette.primary.main,
    borderColor: theme.palette.primary.main,
  },
  "& .fc .fc-button-primary:disabled": {
    opacity: 1,
    color: theme.palette.text.disabled,
    backgroundColor: theme.palette.background.paper,
    borderColor: theme.palette.grey[500_32],
  },
  "& .fc .fc-col-header-cell-cushion": { ...theme.typography.subtitle2, padding: theme.spacing(1, 0) },
  "& .fc .fc-daygrid-day-number": { ...theme.typography.body2, padding: theme.spacing(1) },
  "& .fc a": { color: "inherit", textDecoration: "none" },
  "& .fc .fc-event": { borderRadius: 6, padding: "1px 4px", cursor: "pointer", fontSize: 12 },
  "& .fc .fc-daygrid-event-dot": { borderColor: theme.palette.primary.main },
  [theme.breakpoints.down("sm")]: {
    "& .fc .fc-toolbar": { flexDirection: "column", alignItems: "stretch" },
    "& .fc .fc-toolbar-chunk": { display: "flex", justifyContent: "center" },
  },
}));

// Turn a stored schedule entry into a FullCalendar event (recurring or one-off)
function toCalendarEvent(entry) {
  const base = {
    id: entry._id,
    title: entry.title || "Class",
    extendedProps: { entry },
  };
  if (entry.daysOfWeek && entry.daysOfWeek.length > 0) {
    return {
      ...base,
      daysOfWeek: entry.daysOfWeek,
      ...(entry.startTime ? { startTime: entry.startTime } : {}),
      ...(entry.endTime ? { endTime: entry.endTime } : {}),
    };
  }
  if (!entry.start) return null;
  const allDay = /^\d{4}-\d{2}-\d{2}$/.test(entry.start);
  return { ...base, start: entry.start, ...(entry.end ? { end: entry.end } : {}), allDay };
}

export default function Callender() {
  const { enqueueSnackbar } = useSnackbar();
  const isMobile = useMediaQuery((theme) => theme.breakpoints.down("sm"));
  const { data: schedule, error, reload } = useApiData("/api/schedule");
  const { data: trainers } = useApiData("/api/trainers");
  const { data: sports } = useApiData("/api/sportTypes");
  const { data: roomData } = useApiData("/api/classes/rooms", { rooms: [] });
  const [dialog, setDialog] = useState({ open: false, date: null });
  const [selected, setSelected] = useState(null); // schedule entry clicked

  const events = useMemo(() => schedule.map(toCalendarEvent).filter(Boolean), [schedule]);

  const describe = (entry) => {
    const parts = [];
    if (entry.sportType?.name) parts.push(entry.sportType.name);
    if (entry.trainer) parts.push(`with ${fullName(entry.trainer)}`);
    if (entry.daysOfWeek?.length) parts.push("(repeats weekly)");
    return parts.join(" ");
  };

  return (
    <Page title="Calendar | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Calendar"
          subtitle="Classes and sessions. Click a day to add one, click a class to remove it."
          actions={
            <Button
              variant="contained"
              startIcon={<Iconify icon="eva:plus-fill" />}
              onClick={() => setDialog({ open: true, date: null })}
            >
              New class
            </Button>
          }
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <Card sx={{ p: { xs: 1.5, md: 3 } }}>
          <CalendarStyle>
            <FullCalendar
              plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
              headerToolbar={
                isMobile
                  ? { left: "prev,next", center: "title", right: "today" }
                  : { left: "prev,next today", center: "title", right: "dayGridMonth,timeGridWeek,timeGridDay" }
              }
              initialView={isMobile ? "timeGridDay" : "dayGridMonth"}
              buttonText={{ today: "Today", month: "Month", week: "Week", day: "Day" }}
              height="auto"
              editable={false}
              selectable
              dayMaxEvents
              events={events}
              eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
              select={(info) => {
                info.view.calendar.unselect();
                setDialog({ open: true, date: info.start });
              }}
              eventClick={(info) => setSelected(info.event.extendedProps.entry)}
            />
          </CalendarStyle>
        </Card>
      </Container>

      <ScheduleDialog
        open={dialog.open}
        date={dialog.date}
        trainers={trainers}
        sports={sports}
        rooms={roomData?.rooms}
        onClose={() => setDialog({ ...dialog, open: false })}
        onSaved={(message) => {
          setDialog({ ...dialog, open: false });
          enqueueSnackbar(message, { variant: "success" });
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(selected)}
        title={selected ? `Remove "${selected.title}"?` : ""}
        message={selected && `${describe(selected) || "This class"} will be removed from the calendar.`}
        confirmLabel="Remove class"
        onConfirm={async () => {
          await Axios.delete(api(`/api/schedule/${selected._id}`));
          enqueueSnackbar("Class removed", { variant: "success" });
          reload();
        }}
        onClose={() => setSelected(null)}
      />
    </Page>
  );
}
