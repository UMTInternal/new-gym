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
import RowMenu from "../components/RowMenu";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import AttendanceHistoryDialog from "../sections/attendance/AttendanceHistoryDialog";
import {
  dayString,
  fDuration,
  fLastVisit,
  fTime,
  membershipLabel,
  parseDay,
} from "../sections/attendance/attendanceUtils";
import { api, errorMessage, fullName, imageSrc, initials } from "../utils/api";

const searchKey = (row) => `${fullName(row.member)} ${row.member.cin || ""} ${row.member.phoneNumber || ""}`.toLowerCase();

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
  let tip = "No payment recorded";
  if (membership?.expires) {
    tip = `${membership.active ? "Expires" : "Expired"} ${format(new Date(membership.expires), "d MMM yyyy")}`;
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

  const checkIn = async (row) => {
    if (busy) return;
    setBusy(true);
    try {
      const { data } = await Axios.post(api("/api/attendance"), { member: row.member._id, date });
      const name = fullName(row.member);
      const m = data.membership;
      if (!m?.expires) {
        enqueueSnackbar(`${name} checked in, but has no payment on record`, { variant: "warning" });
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
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    } finally {
      setBusy(false);
      searchRef.current?.focus();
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
      render: (r) =>
        r.attendance.checkIn ? (
          fTime(r.attendance.checkIn)
        ) : (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Marked present
          </Typography>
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
          <Typography variant="subtitle1" sx={{ mb: 1.5 }}>
            {isToday ? "Quick check-in" : `Mark present on ${format(parseDay(date), "d MMM yyyy")}`}
          </Typography>
          <Autocomplete
            options={absent}
            value={null}
            inputValue={query}
            onInputChange={(e, value, reason) => reason !== "reset" && setQuery(value)}
            onChange={(e, row) => row && checkIn(row)}
            getOptionLabel={(row) => fullName(row.member)}
            filterOptions={(options, { inputValue }) => {
              const q = inputValue.trim().toLowerCase();
              if (!q) return options.slice(0, 50);
              // exact CIN first, so a scanned membership card checks in the right person on Enter
              const exact = options.filter((o) => (o.member.cin || "").toLowerCase() === q);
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
                      {row.member.cin} · last visit {fLastVisit(row.lastVisit).toLowerCase()}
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
                placeholder="Type a name, CIN or phone number (or scan a membership card) and press Enter"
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
        </Tabs>

        {tab === "present" ? (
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
        ) : (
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
