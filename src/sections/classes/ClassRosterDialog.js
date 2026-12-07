import PropTypes from "prop-types";
import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Alert,
  Autocomplete,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Paper,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import Label from "../../components/Label";
import Iconify from "../../components/Iconify";
import { api, can, errorMessage, fullName, imageSrc, initials } from "../../utils/api";
import { categoryInfo } from "./classUtils";

function MemberRow({ b, canManage, actions }) {
  return (
    <Paper variant="outlined" sx={{ p: 1.5 }}>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1}>
        <Stack direction="row" spacing={1.5} alignItems="center">
          <Avatar src={imageSrc(b.member?.profilePic)} sx={{ width: 34, height: 34 }}>
            {initials(fullName(b.member))}
          </Avatar>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="subtitle2">{fullName(b.member)}</Typography>
              {b.waitlistPosition && <Label color="warning">#{b.waitlistPosition} Waitlist</Label>}
              {b.promotedFromWaitlistAt && <Label color="info">Promoted</Label>}
              {b.recentNoShows > 0 && (
                <Label color="error">
                  {b.recentNoShows} no-show{b.recentNoShows > 1 ? "s" : ""} (30d)
                </Label>
              )}
            </Stack>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {[b.member?.memberCode, b.bookedVia === "member_portal" ? "Self-booked" : "Booked by staff"].filter(Boolean).join(" · ")}
            </Typography>
          </Box>
        </Stack>
        {canManage && (
          <Stack direction="row" spacing={1}>
            {actions}
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}

MemberRow.propTypes = {
  b: PropTypes.object.isRequired,
  canManage: PropTypes.bool,
  actions: PropTypes.node,
};

MemberRow.defaultProps = { canManage: false, actions: null };

export default function ClassRosterDialog({ open, slot, members, onClose, onChanged }) {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("classes.manage") || can("attendance.manage");
  const [roster, setRoster] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [overrideLimits, setOverrideLimits] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!slot) return;
    setLoading(true);
    setError("");
    try {
      const { data } = await Axios.get(api(`/api/classes/slot?schedule=${slot.scheduleId}&date=${slot.date}`));
      setRoster(data);
    } catch (err) {
      setError(errorMessage(err, "Could not load class roster"));
    } finally {
      setLoading(false);
    }
  }, [slot]);

  useEffect(() => {
    if (open && slot) load();
  }, [open, slot, load]);

  if (!slot) return null;

  const act = async (fn, msg) => {
    setBusy(true);
    try {
      await fn();
      if (msg) enqueueSnackbar(msg, { variant: "success" });
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const takenIds = new Set(
    [...(roster?.booked || []), ...(roster?.attended || []), ...(roster?.waitlisted || [])].map((b) => String(b.member?._id))
  );
  const availableMembers = (members || []).filter((m) => m.status !== "blocked" && !takenIds.has(String(m._id)));
  const cat = categoryInfo(slot.category);
  const activeCount = (roster?.booked?.length || 0) + (roster?.attended?.length || 0);
  const capacity = roster?.capacity || slot.capacity || 20;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <span>{slot.title}</span>
              <Label color={cat.color}>{cat.label}</Label>
            </Stack>
            <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 400 }}>
              {[slot.date, `${slot.startTime}${slot.endTime ? `–${slot.endTime}` : ""}`, slot.room, slot.trainer && `with ${fullName(slot.trainer)}`]
                .filter(Boolean)
                .join(" · ")}
            </Typography>
          </Box>
          <Chip color={activeCount >= capacity ? "warning" : "primary"} label={`${activeCount} / ${capacity} spots`} />
        </Stack>
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        {loading && !roster ? (
          <Skeleton variant="rectangular" height={240} />
        ) : (
          <Stack spacing={2.5}>
            {canManage && (
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
                  <Autocomplete
                    size="small"
                    sx={{ flexGrow: 1 }}
                    options={availableMembers}
                    value={null}
                    disabled={busy}
                    onChange={(e, m) =>
                      m &&
                      act(
                        () => Axios.post(api("/api/classes/book"), { schedule: slot.scheduleId, date: slot.date, member: m._id, overrideLimits }),
                        `${fullName(m)} ${activeCount >= capacity ? "added to waitlist" : "booked into class"}`
                      )
                    }
                    getOptionLabel={(m) => `${fullName(m)}${m.memberCode ? ` · ${m.memberCode}` : ""}`}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={activeCount >= capacity ? "Add member to waitlist" : "Book a member into this slot"}
                      />
                    )}
                  />
                  <FormControlLabel
                    control={<Switch checked={overrideLimits} onChange={(e) => setOverrideLimits(e.target.checked)} size="small" />}
                    label="Override overlap"
                  />
                </Stack>
              </Paper>
            )}

            {/* Booked (pending attendance) */}
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="subtitle2">Booked ({roster?.booked?.length || 0})</Typography>
                {canManage && (roster?.booked?.length || 0) > 0 && (
                  <Button
                    size="small"
                    color="error"
                    variant="outlined"
                    disabled={busy}
                    onClick={() =>
                      act(
                        () => Axios.post(api("/api/classes/slot/mark-no-shows"), { schedule: slot.scheduleId, date: slot.date }),
                        "Remaining booked members marked as no-show"
                      )
                    }
                  >
                    Mark remaining no-show
                  </Button>
                )}
              </Stack>
              <Stack spacing={1}>
                {(roster?.booked || []).map((b) => (
                  <MemberRow
                    key={b._id}
                    b={b}
                    canManage={canManage}
                    actions={
                      <>
                        <Button
                          size="small"
                          variant="contained"
                          color="success"
                          disabled={busy}
                          onClick={() => act(() => Axios.patch(api(`/api/classes/bookings/${b._id}/status`), { status: "attended" }), "Marked attended")}
                        >
                          Attended
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          disabled={busy}
                          onClick={() => act(() => Axios.patch(api(`/api/classes/bookings/${b._id}/status`), { status: "no_show" }), "Marked no-show")}
                        >
                          No-show
                        </Button>
                        <Button
                          size="small"
                          color="inherit"
                          disabled={busy}
                          onClick={() => act(() => Axios.post(api(`/api/classes/bookings/${b._id}/cancel`), { reason: "Cancelled by desk" }), "Booking cancelled")}
                        >
                          Cancel
                        </Button>
                      </>
                    }
                  />
                ))}
                {!(roster?.booked?.length) && (
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    No un-checked booked members.
                  </Typography>
                )}
              </Stack>
            </Box>

            {/* Waitlist */}
            {(roster?.waitlisted?.length || 0) > 0 && (
              <>
                <Divider />
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Waitlist ({roster.waitlisted.length})
                  </Typography>
                  <Stack spacing={1}>
                    {roster.waitlisted.map((b) => (
                      <MemberRow
                        key={b._id}
                        b={b}
                        canManage={canManage}
                        actions={
                          <>
                            <Button
                              size="small"
                              variant="outlined"
                              color="primary"
                              disabled={busy}
                              onClick={() => act(() => Axios.post(api(`/api/classes/bookings/${b._id}/promote`)), "Promoted to booked")}
                            >
                              Promote
                            </Button>
                            <Button
                              size="small"
                              color="inherit"
                              disabled={busy}
                              onClick={() => act(() => Axios.post(api(`/api/classes/bookings/${b._id}/cancel`), { reason: "Removed from waitlist" }), "Removed from waitlist")}
                            >
                              Remove
                            </Button>
                          </>
                        }
                      />
                    ))}
                  </Stack>
                </Box>
              </>
            )}

            {/* Attended */}
            {(roster?.attended?.length || 0) > 0 && (
              <>
                <Divider />
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1, color: "success.dark" }}>
                    Attended ({roster.attended.length})
                  </Typography>
                  <Stack spacing={1}>
                    {roster.attended.map((b) => (
                      <MemberRow
                        key={b._id}
                        b={b}
                        canManage={canManage}
                        actions={
                          <Button
                            size="small"
                            color="inherit"
                            disabled={busy}
                            onClick={() => act(() => Axios.patch(api(`/api/classes/bookings/${b._id}/status`), { status: "booked" }), "Reverted to booked")}
                          >
                            Undo
                          </Button>
                        }
                      />
                    ))}
                  </Stack>
                </Box>
              </>
            )}

            {/* No-shows */}
            {(roster?.noShow?.length || 0) > 0 && (
              <>
                <Divider />
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1, color: "error.main" }}>
                    No-shows ({roster.noShow.length})
                  </Typography>
                  <Stack spacing={1}>
                    {roster.noShow.map((b) => (
                      <MemberRow
                        key={b._id}
                        b={b}
                        canManage={canManage}
                        actions={
                          <Button
                            size="small"
                            color="inherit"
                            disabled={busy}
                            onClick={() => act(() => Axios.patch(api(`/api/classes/bookings/${b._id}/status`), { status: "attended" }), "Marked attended")}
                          >
                            Mark attended
                          </Button>
                        }
                      />
                    ))}
                  </Stack>
                </Box>
              </>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} startIcon={<Iconify icon="eva:close-outline" />}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}

ClassRosterDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  slot: PropTypes.object,
  members: PropTypes.array,
  onClose: PropTypes.func.isRequired,
  onChanged: PropTypes.func,
};

ClassRosterDialog.defaultProps = { slot: null, members: [], onChanged: null };
