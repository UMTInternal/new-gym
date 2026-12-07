import PropTypes from "prop-types";
import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Axios from "axios";
import { useSnackbar } from "notistack";
import { format, isToday, isTomorrow } from "date-fns";
import { Avatar, Box, Card, Link, Rating, Stack, Tooltip, Typography } from "@mui/material";
import Label from "../../components/Label";
import RowMenu from "../../components/RowMenu";
import EmptyState from "../../components/EmptyState";
import ConfirmDialog from "../../components/ConfirmDialog";
import { api, can, errorMessage, fullName, imageSrc, initials } from "../../utils/api";
import SessionDialog from "./SessionDialog";
import SessionActionDialog from "./SessionActionDialog";
import { SESSION_STATUS, fClock, kindLabel, minutesBetween } from "./trainerUtils";

const dayTitle = (d) => {
  const date = new Date(d);
  if (isToday(date)) return `Today, ${format(date, "EEEE d MMMM")}`;
  if (isTomorrow(date)) return `Tomorrow, ${format(date, "EEEE d MMMM")}`;
  return format(date, "EEEE d MMMM yyyy");
};

// Sessions grouped by day, each with its actions. show: which side to name ("member", "trainer" or both)
export default function SessionList({ sessions, onChanged, show, empty, groupByDay }) {
  const { enqueueSnackbar } = useSnackbar();
  const [action, setAction] = useState({ action: null, session: null });
  const [moving, setMoving] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const manage = can("sessions.manage");

  const call = async (path, message) => {
    try {
      await Axios.post(api(path));
      enqueueSnackbar(message, { variant: "success" });
      onChanged();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const actionsFor = (s) => {
    const started = new Date(s.start) <= new Date(Date.now() + 15 * 60000);
    const list = [];
    if (s.status === "scheduled") {
      if (started) list.push({ label: "Complete", icon: "eva:checkmark-circle-2-outline", onClick: () => setAction({ action: "complete", session: s }) });
      list.push({ label: "Reschedule", icon: "eva:calendar-outline", onClick: () => setMoving(s) });
      if (new Date(s.start) <= new Date()) list.push({ label: "No-show", icon: "eva:person-delete-outline", onClick: () => setAction({ action: "no_show", session: s }) });
      list.push({ label: "Cancel session", icon: "eva:close-circle-outline", onClick: () => setAction({ action: "cancel", session: s }) });
    }
    if (s.status === "completed") list.push({ label: s.feedback?.rating ? "Edit feedback" : "Add feedback", icon: "eva:star-outline", onClick: () => setAction({ action: "feedback", session: s }) });
    if (s.status !== "scheduled") list.push({ label: "Reopen", icon: "eva:undo-outline", onClick: () => call(`/api/sessions/${s._id}/reopen`, "Session reopened") });
    if (!s.packageSession) list.push({ label: "Delete", icon: "eva:trash-2-outline", color: "error", onClick: () => setConfirm(s) });
    return list;
  };

  if (!sessions.length) return <EmptyState icon="eva:calendar-outline" title={empty} compact />;

  const groups = [];
  sessions.forEach((s) => {
    const key = groupByDay ? format(new Date(s.start), "yyyy-MM-dd") : "all";
    const g = groups.find((x) => x.key === key);
    if (g) g.items.push(s);
    else groups.push({ key, title: groupByDay ? dayTitle(s.start) : "", items: [s] });
  });

  const person = (p, path) =>
    p ? (
      <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
        <Avatar src={imageSrc(p.profilePic)} sx={{ width: 28, height: 28, fontSize: 12 }}>
          {initials(fullName(p))}
        </Avatar>
        <Link component={RouterLink} to={`${path}/${p._id}`} underline="hover" color="text.primary" variant="subtitle2" noWrap>
          {fullName(p)}
        </Link>
      </Stack>
    ) : (
      <Typography variant="body2">—</Typography>
    );

  return (
    <Stack spacing={3}>
      {groups.map((g) => (
        <Box key={g.key}>
          {g.title && (
            <Typography variant="overline" sx={{ color: "text.secondary" }}>
              {g.title}
            </Typography>
          )}
          <Card variant="outlined" sx={{ mt: g.title ? 1 : 0 }}>
            {g.items.map((s, i) => {
              const st = SESSION_STATUS[s.status] || SESSION_STATUS.scheduled;
              const actions = manage ? actionsFor(s) : [];
              return (
                <Stack
                  key={s._id}
                  direction={{ xs: "column", md: "row" }}
                  spacing={{ xs: 1, md: 2 }}
                  alignItems={{ md: "center" }}
                  sx={{ px: 2, py: 1.5, borderTop: i ? 1 : 0, borderColor: "divider", opacity: s.status === "cancelled" ? 0.7 : 1 }}
                >
                  <Box sx={{ width: { md: 120 }, flexShrink: 0 }}>
                    <Typography variant="subtitle2">
                      {fClock(s.start)}–{fClock(s.end)}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {!groupByDay && `${format(new Date(s.start), "d MMM")} · `}
                      {minutesBetween(s.start, s.end)} min
                    </Typography>
                  </Box>
                  <Stack spacing={0.5} sx={{ width: { md: show === "both" ? 380 : 220 }, flexShrink: 0 }} direction={show === "both" ? { xs: "column", sm: "row" } : "column"}>
                    {show !== "trainer" && person(s.member, "/dashboard/members")}
                    {show !== "member" && person(s.trainer, "/dashboard/trainers")}
                  </Stack>
                  <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                    <Typography variant="body2" noWrap>
                      {kindLabel(s.kind)}
                      {s.package ? ` · ${s.package.name}` : ""}
                      {s.location ? ` · ${s.location}` : ""}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }} noWrap>
                      {s.status === "completed" && s.summary}
                      {s.status === "cancelled" && `${s.cancelledByMember ? "Cancelled by the member" : "Cancelled"}: ${s.cancelReason || ""}`}
                      {s.status === "scheduled" && s.notes}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
                    {s.feedback?.rating ? (
                      <Tooltip title={s.feedback.comment || (s.feedback.fromMember ? "Rated by the member" : "Rated by staff")}>
                        <span>
                          <Rating value={s.feedback.rating} readOnly size="small" />
                        </span>
                      </Tooltip>
                    ) : null}
                    {s.rescheduled > 0 && <Label color="warning">Moved{s.rescheduled > 1 ? ` ${s.rescheduled}×` : ""}</Label>}
                    {s.charged && <Label color="error">Charged</Label>}
                    <Label color={st.color}>{st.label}</Label>
                    {actions.length > 0 && <RowMenu actions={actions} label="Session actions" />}
                  </Stack>
                </Stack>
              );
            })}
          </Card>
        </Box>
      ))}
      <SessionActionDialog
        action={action.action}
        session={action.session}
        onClose={() => setAction({ action: null, session: null })}
        onDone={(message) => {
          setAction({ action: null, session: null });
          enqueueSnackbar(message, { variant: "success" });
          onChanged();
        }}
      />
      <SessionDialog
        open={Boolean(moving)}
        session={moving}
        onClose={() => setMoving(null)}
        onSaved={(message) => {
          setMoving(null);
          enqueueSnackbar(message, { variant: "success" });
          onChanged();
        }}
      />
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Delete session?"
        message="Only for a session booked by mistake; cancel it instead to keep it in the history."
        onConfirm={async () => {
          await Axios.delete(api(`/api/sessions/${confirm._id}`));
          enqueueSnackbar("Session deleted", { variant: "success" });
          onChanged();
        }}
        onClose={() => setConfirm(null)}
      />
    </Stack>
  );
}

SessionList.propTypes = {
  sessions: PropTypes.array.isRequired,
  onChanged: PropTypes.func.isRequired,
  show: PropTypes.oneOf(["member", "trainer", "both"]),
  empty: PropTypes.string,
  groupByDay: PropTypes.bool,
};

SessionList.defaultProps = { show: "both", empty: "No sessions", groupByDay: true };
