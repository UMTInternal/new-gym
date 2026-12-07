import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { format } from "date-fns";
import {
  Alert,
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import useMediaQuery from "@mui/material/useMediaQuery";
import Iconify from "../../components/Iconify";
import EmptyState from "../../components/EmptyState";
import { api, errorMessage, fullName } from "../../utils/api";
import { dayString, fDuration, fLastVisit, fTime, methodLabel, parseDay } from "./attendanceUtils";

const WEEKS = 12;
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

// 12 columns (weeks) x 7 rows (Sun..Sat), ending with the current week
function buildWeeks(visitedDays) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() - (WEEKS - 1) * 7);
  const todayStr = dayString(today);
  return Array.from({ length: WEEKS }, (_, w) =>
    Array.from({ length: 7 }, (__, d) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d);
      const day = dayString(date);
      return { day, date, future: day > todayStr, visited: visitedDays.has(day) };
    })
  );
}

function Stat({ label, value }) {
  return (
    <Box sx={{ textAlign: "center", p: 1.5, borderRadius: 1.5, bgcolor: "background.neutral" }}>
      <Typography variant="h5">{value}</Typography>
      <Typography variant="caption" sx={{ color: "text.secondary" }}>
        {label}
      </Typography>
    </Box>
  );
}

Stat.propTypes = { label: PropTypes.node.isRequired, value: PropTypes.node.isRequired };

export default function AttendanceHistoryDialog({ open, onClose, member }) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down("sm"));
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !member) return undefined;
    let cancelled = false;
    setData(null);
    setError("");
    Axios.get(api(`/api/attendance/member/${member._id}?days=${WEEKS * 7}`))
      .then((response) => !cancelled && setData(response.data))
      .catch((err) => !cancelled && setError(errorMessage(err, "Could not load attendance")));
    return () => {
      cancelled = true;
    };
  }, [open, member]);

  const visited = new Set((data?.records || []).map((r) => r.date));
  const weeks = buildWeeks(visited);

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" fullScreen={fullScreen}>
      <DialogTitle component="div" sx={{ pr: 7 }}>
        <Typography variant="h5" component="h2">
          Attendance history
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
          {member ? fullName(member) : ""}
        </Typography>
        <IconButton aria-label="Close" onClick={onClose} sx={{ position: "absolute", right: 16, top: 16 }}>
          <Iconify icon="eva:close-fill" width={22} height={22} />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ pt: 3 }}>
        {error && <Alert severity="error">{error}</Alert>}
        {!error && !data && (
          <Stack spacing={2}>
            <Skeleton variant="rectangular" height={64} sx={{ borderRadius: 1.5 }} />
            <Skeleton variant="rectangular" height={120} sx={{ borderRadius: 1.5 }} />
          </Stack>
        )}
        {data && (
          <Stack spacing={3}>
            <Grid container spacing={1.5}>
              <Grid item xs={6} sm={3}>
                <Stat label="This month" value={data.stats.thisMonth} />
              </Grid>
              <Grid item xs={6} sm={3}>
                <Stat label="Last 30 days" value={data.stats.last30} />
              </Grid>
              <Grid item xs={6} sm={3}>
                <Stat label="All time" value={data.stats.total} />
              </Grid>
              <Grid item xs={6} sm={3}>
                <Stat label="Last visit" value={<Box sx={{ fontSize: 16, lineHeight: "36px" }}>{fLastVisit(data.stats.lastVisit)}</Box>} />
              </Grid>
            </Grid>

            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
                Last {WEEKS} weeks
              </Typography>
              <Stack direction="row" spacing={0.5} sx={{ overflowX: "auto" }}>
                <Stack spacing={0.5} sx={{ pr: 0.5 }}>
                  {WEEKDAYS.map((d, i) => (
                    <Box key={`${d}${i}`} sx={{ height: 18, typography: "caption", color: "text.disabled", lineHeight: "18px" }}>
                      {i % 2 ? d : ""}
                    </Box>
                  ))}
                </Stack>
                {weeks.map((week) => (
                  <Stack key={week[0].day} spacing={0.5}>
                    {week.map((cell) => (
                      <Tooltip
                        key={cell.day}
                        title={cell.future ? "" : `${format(cell.date, "EEE d MMM")}: ${cell.visited ? "present" : "absent"}`}
                      >
                        <Box
                          sx={{
                            width: 18,
                            height: 18,
                            borderRadius: 0.5,
                            bgcolor: (t) => {
                              if (cell.future) return "transparent";
                              return cell.visited ? t.palette.primary.main : t.palette.grey[200];
                            },
                          }}
                        />
                      </Tooltip>
                    ))}
                  </Stack>
                ))}
              </Stack>
            </Box>

            <Divider />

            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Recent visits
              </Typography>
              {data.records.length === 0 ? (
                <EmptyState compact icon="eva:calendar-outline" title="No visits recorded yet" />
              ) : (
                <Stack divider={<Divider flexItem />}>
                  {data.records.slice(0, 10).map((r) => {
                    const ins = (r.events || []).filter((e) => e.type === "in").length;
                    const classes = (data.classes || []).filter((c) => c.date === r.date).map((c) => c.title);
                    return (
                      <Box key={r._id} sx={{ py: 1.25 }}>
                        <Stack direction="row" justifyContent="space-between">
                          <Typography variant="body2">{format(parseDay(r.date), "EEEE d MMMM yyyy")}</Typography>
                          <Typography variant="body2" sx={{ color: "text.secondary", textAlign: "right" }}>
                            {r.checkIn ? `${fTime(r.checkIn)}${r.checkOut ? ` – ${fTime(r.checkOut)} (${fDuration(r.checkIn, r.checkOut)})` : ""}` : "Present"}
                          </Typography>
                        </Stack>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          {[
                            methodLabel(r.method),
                            ins > 1 && `came in ${ins} times`,
                            r.override && "let in by override",
                            classes.length && `class: ${classes.join(", ")}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Typography>
                        {(r.events || []).length > 1 && (
                          <Typography variant="caption" component="div" sx={{ color: "text.disabled" }}>
                            {r.events.map((e) => `${e.type === "in" ? "In" : "Out"} ${fTime(e.at)}`).join(" → ")}
                          </Typography>
                        )}
                      </Box>
                    );
                  })}
                </Stack>
              )}
            </Box>
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
}

AttendanceHistoryDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  member: PropTypes.object,
};
