import PropTypes from "prop-types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Axios from "axios";
import { format } from "date-fns";
import { useSnackbar } from "notistack";
import {
  Alert,
  Autocomplete,
  Avatar,
  Box,
  Button,
  Card,
  Container,
  Grid,
  InputAdornment,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import ConfirmDialog from "../components/ConfirmDialog";
import FormDialog from "../components/FormDialog";
import RowMenu from "../components/RowMenu";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import AttendanceHistoryDialog from "../sections/attendance/AttendanceHistoryDialog";
import CameraScanDialog from "../sections/attendance/CameraScanDialog";
import ClassesPanel from "../sections/attendance/ClassesPanel";
import AccessLogPanel from "../sections/attendance/AccessLogPanel";
import {
  OVERRIDABLE,
  dayString,
  fDuration,
  fLastVisit,
  fTime,
  membershipLabel,
  methodLabel,
  parseDay,
} from "../sections/attendance/attendanceUtils";
import { api, can, errorMessage, fullName, imageSrc, initials } from "../utils/api";

const searchKey = (row) =>
  `${fullName(row.member)} ${row.member.memberCode || ""} ${row.member.cin || ""} ${row.member.phoneNumber || ""}`.toLowerCase();

function MemberCell({ member }) {
  return (
    <Stack direction="row" alignItems="center" spacing={1.5}>
      <Avatar src={imageSrc(member.profilePic)} alt={fullName(member)}>
        {initials(fullName(member))}
      </Avatar>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="subtitle2" noWrap>
          {fullName(member)}
        </Typography>
        <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap>
          {member.cin}
        </Typography>
      </Box>
    </Stack>
  );
}

MemberCell.propTypes = { member: PropTypes.object.isRequired };

function MembershipCell({ membership }) {
  const label = membershipLabel(membership);
  let tip = "No membership on record";
  if (membership?.expires) {
    tip = `${membership.plan ? `${membership.plan} · ` : ""}${membership.active || membership.frozen ? "Ends" : "Expired"} ${format(new Date(membership.expires), "d MMM yyyy")}`;
  }
  return (
    <Tooltip title={tip}>
      <span>
        <Label color={label.color}>{label.text}</Label>
      </span>
    </Tooltip>
  );
}

MembershipCell.propTypes = { membership: PropTypes.object };

export default function Attendance() {
  const { enqueueSnackbar } = useSnackbar();
  const [date, setDate] = useState(() => dayString());
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("present");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState(null); // member
  const [confirm, setConfirm] = useState(null); // row to un-check-in
  const [refused, setRefused] = useState(null); // { row | code, message } when entry was refused
  const [camera, setCamera] = useState(false);
  const [logRefresh, setLogRefresh] = useState(0);
  const [overrideReason, setOverrideReason] = useState("");
  const [now, setNow] = useState(() => new Date());
  const searchRef = useRef(null);

  const isToday = date === dayString();

  const load = useCallback(async () => {
    setError("");
    try {
      const { data } = await Axios.get(api(`/api/attendance/day?date=${date}`));
      setRows(data.rows);
    } catch (err) {
      setError(errorMessage(err, "Could not load attendance"));
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  // keep "time in gym" current
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const present = useMemo(() => rows.filter((r) => r.attendance), [rows]);
  const absent = useMemo(() => rows.filter((r) => !r.attendance), [rows]);
  const inGym = present.filter((r) => r.attendance.checkIn && !r.attendance.checkOut).length;
  const rate = rows.length ? Math.round((present.length / rows.length) * 100) : 0;

  const checkIn = async (row, override) => {
    if (busy) return;
    setBusy(true);
    try {
      const body = { member: row.member._id, date, ...(override ? { override: true, overrideReason: override } : {}) };
      const { data } = await Axios.post(api("/api/attendance"), body);
      const name = fullName(row.member);
      const m = data.membership;
      if (override) {
        enqueueSnackbar(`${name} let in (override recorded)`, { variant: "warning" });
      } else if (!m?.expires) {
        enqueueSnackbar(`${name} checked in, but has no membership on record`, { variant: "warning" });
      } else if (m.frozen) {
        enqueueSnackbar(`${name} checked in, but their membership is frozen`, { variant: "warning" });
      } else if (!m.active && m.grace) {
        enqueueSnackbar(`${name} checked in during the grace period (membership ended ${format(new Date(m.expires), "d MMM yyyy")})`, {
          variant: "warning",
        });
      } else if (!m.active) {
        enqueueSnackbar(`${name} checked in, but their membership expired on ${format(new Date(m.expires), "d MMM yyyy")}`, {
          variant: "warning",
        });
      } else {
        enqueueSnackbar(`${name} checked in`, { variant: "success" });
      }
      setQuery("");
      await load();
    } catch (err) {
      refusal(err, { row }, override);
    } finally {
      setBusy(false);
      setLogRefresh((n) => n + 1);
      searchRef.current?.focus();
    }
  };

  // A refused entry: offer the override to staff who may give one
  function refusal(err, target, override) {
    const code = err.response?.data?.code;
    if (OVERRIDABLE.includes(code) && !override) {
      if (can("attendance.override")) {
        setOverrideReason("");
        setRefused({ ...target, message: err.response.data.message });
      } else {
        enqueueSnackbar(`Entry refused: ${err.response.data.message}. Ask a manager to let them in.`, { variant: "error" });
      }
    } else {
      enqueueSnackbar(errorMessage(err), { variant: code === "ALREADY_IN" ? "info" : "error" });
    }
  }

  // A scanned card (QR, member ID, CIN or RFID number): in, or out if the member is inside
  const scan = async (code, override) => {
    if (busy || !code.trim()) return;
    setBusy(true);
    try {
      const body = { code: code.trim(), ...(override ? { override: true, overrideReason: override } : {}) };
      const { data } = await Axios.post(api("/api/attendance/scan"), body);
      const name = fullName(data.member);
      if (data.direction === "out") enqueueSnackbar(data.exitOnly ? `${name} went out (no entry recorded today)` : `${name} checked out`, { variant: "success" });
      else if (override) enqueueSnackbar(`${name} let in (override recorded)`, { variant: "warning" });
      else {
        const m = data.membership;
        const warn = !m?.expires ? "no membership on record" : (!m.active && (m.grace ? "grace period" : "membership expired")) || (m.frozen && "membership frozen");
        enqueueSnackbar(`${name} ${data.reentry ? "is back in" : "checked in"} (${methodLabel(data.attendance?.events?.slice(-1)[0]?.method || "code")})${warn ? `, ${warn}` : ""}`, {
          variant: warn ? "warning" : "success",
        });
      }
      setQuery("");
      await load();
    } catch (err) {
      refusal(err, { code: code.trim() }, override);
    } finally {
      setBusy(false);
      setLogRefresh((n) => n + 1);
      searchRef.current?.focus();
    }
  };

  // Enter on text no member matches by name is a scanned card
  const onSearchKeyDown = (event) => {
    if (event.key !== "Enter" || !isToday) return;
    const q = query.trim().toLowerCase();
    if (!q) return;
    const nameMatch = absent.some((o) => searchKey(o).includes(q));
    if (q.startsWith("pgm:") || !nameMatch) {
      event.defaultMuiPrevented = true; // eslint-disable-line no-param-reassign
      event.preventDefault();
      scan(query);
    }
  };

  const setCheckOut = async (row, value) => {
    try {
      await Axios.patch(api(`/api/attendance/${row.attendance._id}`), { checkOut: value });
      enqueueSnackbar(value ? `${fullName(row.member)} checked out` : "Check-out undone", { variant: "success" });
      await load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const presentColumns = [
    { id: "member", label: "Member", sortValue: (r) => fullName(r.member), render: (r) => <MemberCell member={r.member} /> },
    {
      id: "checkIn",
      label: "Checked in",
      sortValue: (r) => r.attendance.checkIn || "",
      render: (r) => (
        <Stack direction="row" spacing={1} alignItems="center">
          {r.attendance.checkIn ? (
            <span>{fTime(r.attendance.checkIn)}</span>
          ) : (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Marked present
            </Typography>
          )}
          {r.attendance.checkIn && r.attendance.method && r.attendance.method !== "staff" && (
            <Label color="default">{methodLabel(r.attendance.method)}</Label>
          )}
          {(r.attendance.events || []).filter((e) => e.type === "in").length > 1 && (
            <Tooltip title={r.attendance.events.map((e) => `${e.type === "in" ? "In" : "Out"} ${fTime(e.at)}`).join(" → ")}>
              <span>
                <Label color="info">{`In ${r.attendance.events.filter((e) => e.type === "in").length}×`}</Label>
              </span>
            </Tooltip>
          )}
          {r.attendance.override && (
            <Tooltip title={r.attendance.overrideReason || "Let in without a valid membership"}>
              <span>
                <Label color="warning">Override</Label>
              </span>
            </Tooltip>
          )}
        </Stack>
      ),
    },
    {
      id: "checkOut",
      label: "Checked out",
      sortValue: (r) => r.attendance.checkOut || "",
      render: (r) => {
        if (r.attendance.checkOut) return fTime(r.attendance.checkOut);
        if (isToday && r.attendance.checkIn)
          return (
            <Button size="small" variant="outlined" color="inherit" onClick={() => setCheckOut(r, new Date().toISOString())}>
              Check out
            </Button>
          );
        return "—";
      },
    },
    {
      id: "duration",
      label: "Time in gym",
      sortable: false,
      render: (r) => {
        const { checkIn: inAt, checkOut: outAt } = r.attendance;
        if (!inAt) return "—";
        if (!outAt && isToday)
          return (
            <Stack direction="row" spacing={1} alignItems="center">
              <Label color="info">In gym</Label>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                {fDuration(inAt, now)}
              </Typography>
            </Stack>
          );
        return outAt ? fDuration(inAt, outAt) : "—";
      },
    },
    {
      id: "membership",
      label: "Membership",
      sortValue: (r) => membershipLabel(r.membership).text,
      render: (r) => <MembershipCell membership={r.membership} />,
    },
  ];

  const absentColumns = [
    { id: "member", label: "Member", sortValue: (r) => fullName(r.member), render: (r) => <MemberCell member={r.member} /> },
    {
      id: "membership",
      label: "Membership",
      sortValue: (r) => membershipLabel(r.membership).text,
      render: (r) => <MembershipCell membership={r.membership} />,
    },
    {
      id: "lastVisit",
      label: "Last visit",
      sortValue: (r) => r.lastVisit || "",
      render: (r) => (
        <Typography variant="body2" sx={{ color: r.lastVisit ? "text.primary" : "text.disabled" }}>
          {fLastVisit(r.lastVisit)}
        </Typography>
      ),
    },
    {
      id: "action",
      label: "",
      sortable: false,
      align: "right",
      render: (r) => (
        <Button size="small" variant="contained" disabled={busy} onClick={() => checkIn(r)}>
          {isToday ? "Check in" : "Mark present"}
        </Button>
      ),
    },
  ];

  let noOptionsText = "No member matches";
  if (rows.length === 0) noOptionsText = "No active members yet";
  else if (absent.length === 0) noOptionsText = "Everyone is checked in";

  const dateLabel = isToday ? `Today, ${format(parseDay(date), "EEEE d MMMM")}` : format(parseDay(date), "EEEE d MMMM yyyy");

  return (
    <Page title="Attendance | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Attendance"
          subtitle={dateLabel}
          actions={
            <>
              {!isToday && (
                <Button variant="outlined" color="inherit" onClick={() => setDate(dayString())}>
                  Today
                </Button>
              )}
              <DatePicker
                label="Date"
                value={parseDay(date)}
                disableFuture
                onChange={(value) => {
                  // ignore half-typed dates (e.g. year "2" while typing 2026) and future days
                  if (value && !Number.isNaN(value.getTime()) && value.getFullYear() >= 2000 && value <= new Date()) {
                    setDate(dayString(value));
                  }
                }}
                renderInput={(params) => <TextField {...params} size="small" sx={{ width: 170, bgcolor: "background.paper" }} />}
              />
            </>
          }
        />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        <Card sx={{ p: { xs: 2, sm: 3 }, mb: 3 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
            <Typography variant="subtitle1">
              {isToday ? "Quick check-in" : `Mark present on ${format(parseDay(date), "d MMM yyyy")}`}
            </Typography>
            {isToday && (
              <Button size="small" variant="outlined" startIcon={<Iconify icon="mdi:qrcode-scan" />} onClick={() => setCamera(true)}>
                Scan QR with camera
              </Button>
            )}
          </Stack>
          <Autocomplete
            onKeyDown={onSearchKeyDown}
            options={absent}
            value={null}
            inputValue={query}
            onInputChange={(e, value, reason) => reason !== "reset" && setQuery(value)}
            onChange={(e, row) => row && checkIn(row)}
            getOptionLabel={(row) => fullName(row.member)}
            filterOptions={(options, { inputValue }) => {
              const q = inputValue.trim().toLowerCase();
              if (!q) return options.slice(0, 50);
              // exact member ID / CIN first, so a scanned membership card checks in the right person on Enter
              const exact = options.filter(
                (o) => (o.member.memberCode || "").toLowerCase() === q || (o.member.cin || "").toLowerCase() === q
              );
              return [...exact, ...options.filter((o) => !exact.includes(o) && searchKey(o).includes(q))].slice(0, 50);
            }}
            isOptionEqualToValue={(a, b) => a.member._id === b.member._id}
            autoHighlight
            disabled={busy || loading}
            noOptionsText={noOptionsText}
            renderOption={(props, row) => (
              <li {...props} key={row.member._id}>
                <Stack direction="row" alignItems="center" spacing={1.5} sx={{ width: 1 }}>
                  <Avatar src={imageSrc(row.member.profilePic)} sx={{ width: 32, height: 32 }}>
                    {initials(fullName(row.member))}
                  </Avatar>
                  <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                    <Typography variant="body2" noWrap>
                      {fullName(row.member)}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {[row.member.memberCode, row.member.cin].filter(Boolean).join(" · ")} · last visit {fLastVisit(row.lastVisit).toLowerCase()}
                    </Typography>
                  </Box>
                  <Label color={membershipLabel(row.membership).color}>{membershipLabel(row.membership).text}</Label>
                </Stack>
              </li>
            )}
            renderInput={(params) => (
              <TextField
                {...params}
                inputRef={searchRef}
                placeholder={isToday ? "Type a name, member ID or phone number, or scan a QR / RFID card (scanning someone inside checks them out)" : "Type a name, member ID, CIN or phone number"}
                InputProps={{
                  ...params.InputProps,
                  startAdornment: (
                    <InputAdornment position="start">
                      <Iconify icon="eva:person-done-outline" width={22} height={22} sx={{ color: "text.disabled" }} />
                    </InputAdornment>
                  ),
                }}
              />
            )}
          />
        </Card>

        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={6} lg={3}>
            <StatCard loading={loading} icon="eva:checkmark-circle-2-fill" label="Checked in" value={present.length} />
          </Grid>
          <Grid item xs={12} sm={6} lg={3}>
            <StatCard
              loading={loading}
              color="info"
              icon="eva:activity-fill"
              label="In the gym now"
              value={isToday ? inGym : "—"}
              caption={isToday ? "Not checked out yet" : "Only shown for today"}
            />
          </Grid>
          <Grid item xs={12} sm={6} lg={3}>
            <StatCard loading={loading} color="warning" icon="eva:clock-outline" label="Not checked in" value={absent.length} />
          </Grid>
          <Grid item xs={12} sm={6} lg={3}>
            <StatCard
              loading={loading}
              color="success"
              icon="eva:pie-chart-2-fill"
              label="Attendance rate"
              value={`${rate}%`}
              caption={`of ${rows.length} active members`}
            />
          </Grid>
        </Grid>

        <Tabs value={tab} onChange={(e, value) => setTab(value)} sx={{ mb: 2 }}>
          <Tab value="present" label={`Checked in (${present.length})`} />
          <Tab value="absent" label={`Not checked in (${absent.length})`} />
          <Tab value="classes" label="Classes" />
          <Tab value="log" label="Access log" />
        </Tabs>

        {tab === "classes" && <ClassesPanel date={date} rows={rows} />}
        {tab === "log" && <AccessLogPanel date={date} refresh={logRefresh} />}
        {tab === "present" && (
          <EntityTable
            key={`present-${date}`}
            columns={presentColumns}
            rows={present}
            loading={loading}
            getRowId={(r) => r.member._id}
            defaultOrderBy="checkIn"
            defaultOrder="desc"
            searchPlaceholder="Search checked-in members..."
            searchText={searchKey}
            renderActions={(r) => (
              <RowMenu
                actions={[
                  { label: "Attendance history", icon: "eva:calendar-outline", onClick: () => setHistory(r.member) },
                  ...(r.attendance.checkOut
                    ? [{ label: "Undo check-out", icon: "eva:undo-outline", onClick: () => setCheckOut(r, null) }]
                    : []),
                  { label: "Remove check-in", icon: "eva:trash-2-outline", color: "error", onClick: () => setConfirm(r) },
                ]}
              />
            )}
            emptyState={
              <EmptyState
                icon="eva:person-done-outline"
                title={isToday ? "Nobody has checked in yet today" : "Nobody was marked present on this day"}
                description="Use the check-in box above, or the Not checked in tab."
              />
            }
          />
        )}
        {tab === "absent" && (
          <EntityTable
            key={`absent-${date}`}
            columns={absentColumns}
            rows={absent}
            loading={loading}
            getRowId={(r) => r.member._id}
            defaultOrderBy="lastVisit"
            defaultOrder="desc"
            searchPlaceholder="Search members..."
            searchText={searchKey}
            renderActions={(r) => (
              <RowMenu actions={[{ label: "Attendance history", icon: "eva:calendar-outline", onClick: () => setHistory(r.member) }]} />
            )}
            emptyState={
              <EmptyState
                icon="eva:checkmark-circle-2-outline"
                title={rows.length === 0 ? "No active members yet" : "Everyone is checked in"}
                description={rows.length === 0 ? "Add members on the Members page first." : undefined}
              />
            }
          />
        )}
      </Container>

      <AttendanceHistoryDialog open={Boolean(history)} member={history} onClose={() => setHistory(null)} />
      <CameraScanDialog
        open={camera}
        onClose={() => setCamera(false)}
        onCode={(code) => {
          setCamera(false);
          scan(code);
        }}
      />
      <FormDialog
        open={Boolean(refused)}
        title="Entry refused"
        subtitle={refused?.message}
        submitLabel="Let in anyway"
        onClose={() => setRefused(null)}
        onSubmit={async () => {
          if (!overrideReason.trim()) throw new Error("Give a reason; overrides are recorded.");
          const { row, code } = refused;
          setRefused(null);
          if (row) await checkIn(row, overrideReason.trim());
          else await scan(code, overrideReason.trim());
        }}
      >
        <Stack spacing={2}>
          <Alert severity="warning">An entry rule refused this member. You can let them in; the override, your name and your reason are recorded in the access log.</Alert>
          <TextField
            label="Reason"
            value={overrideReason}
            onChange={(e) => setOverrideReason(e.target.value)}
            placeholder="e.g. paying today, renewal in progress"
            required
            fullWidth
          />
        </Stack>
      </FormDialog>
      <ConfirmDialog
        open={Boolean(confirm)}
        title="Remove check-in?"
        message={confirm && `${fullName(confirm.member)} will be marked as not checked in for this day.`}
        confirmLabel="Remove"
        onConfirm={async () => {
          await Axios.delete(api(`/api/attendance/${confirm.attendance._id}`));
          enqueueSnackbar("Check-in removed", { variant: "success" });
          await load();
        }}
        onClose={() => setConfirm(null)}
      />
    </Page>
  );
}
