import PropTypes from "prop-types";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Card, CardHeader, Grid, Link, Skeleton, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import EntityTable from "../../components/EntityTable";
import EmptyState from "../../components/EmptyState";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import useApiData from "../../hooks/useApiData";
import { fullName } from "../../utils/api";
import exportCsv from "../../utils/exportCsv";
import { StatCard, TrendChart, PeakHoursChart } from "../dashboard/DashboardWidgets";
import { REFUSAL_LABELS, fLastVisit, methodLabel } from "../attendance/attendanceUtils";
import { isoDay } from "../memberships/membershipUtils";

const fMinutes = (m) => {
  if (m === null || m === undefined) return "—";
  const h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min` : `${m} min`;
};

function MiniTable({ columns, rows, empty }) {
  if (!rows.length) return <EmptyState icon="eva:file-outline" title={empty} compact />;
  return (
    <Box sx={{ overflowX: "auto" }}>
    <Table size="small">
      <TableHead>
        <TableRow>
          {columns.map((c) => (
            <TableCell key={c.label} align={c.align}>
              {c.label}
            </TableCell>
          ))}
        </TableRow>
      </TableHead>
      <TableBody>
        {rows.map((r, i) => (
          <TableRow key={i} hover>
            {columns.map((c) => (
              <TableCell key={c.label} align={c.align}>
                {c.render(r)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
    </Box>
  );
}

MiniTable.propTypes = { columns: PropTypes.array, rows: PropTypes.array, empty: PropTypes.string };

const csv = (onClick) => (
  <Button size="small" color="inherit" startIcon={<Iconify icon="eva:download-outline" />} onClick={onClick}>
    CSV
  </Button>
);

const memberLink = (m) =>
  m ? (
    <Link component={RouterLink} to={`/dashboard/members/${m._id}`} underline="hover" color="text.primary">
      {fullName(m)}
    </Link>
  ) : (
    "—"
  );

export default function AttendanceReport({ range }) {
  const from = isoDay(range.from);
  const to = isoDay(range.to);
  const { data, loading, error } = useApiData(`/api/reports/attendance?from=${from}&to=${to}`, null);
  if (error) return <Alert severity="error">{error}</Alert>;
  if (loading || !data) return <Skeleton variant="rectangular" height={420} sx={{ borderRadius: 2 }} />;
  return <Body data={data} from={from} to={to} />;
}

AttendanceReport.propTypes = { range: PropTypes.object.isRequired };

// rendered once the data is in (the charts use the theme)
function Body({ data: a, from, to }) {
  const s = a.security;
  const memberColumns = [
    { id: "member", label: "Member", sortValue: (r) => fullName(r.member), render: (r) => memberLink(r.member) },
    { id: "memberCode", label: "Member ID", sortValue: (r) => r.member.memberCode, render: (r) => r.member.memberCode || "—" },
    { id: "visits", label: "Visits", align: "right" },
    { id: "perWeek", label: "Per week", align: "right" },
    { id: "avgMinutes", label: "Avg. time in gym", align: "right", render: (r) => fMinutes(r.avgMinutes) },
    { id: "lastVisit", label: "Last visit", render: (r) => fLastVisit(r.lastVisit) },
  ];

  return (
    <Stack spacing={3}>
      <Grid container spacing={3}>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard icon="eva:person-done-fill" label="Visits" value={a.visits} caption={`${a.avgPerDay} a day on average`} />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard icon="eva:people-fill" color="info" label="Members who came" value={a.uniqueMembers} caption={`${a.notSeen.length} with a membership did not come`} />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard icon="eva:clock-fill" color="success" label="Average time in gym" value={fMinutes(a.avgMinutes)} caption="Visits with a check-out" />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard
            icon="eva:shield-fill"
            color={s.denied + s.duplicate + s.invalid ? "error" : "warning"}
            label="Access alerts"
            value={s.denied + s.duplicate + s.invalid}
            caption={`${s.override} override${s.override === 1 ? "" : "s"} · ${s.invalid} unknown card${s.invalid === 1 ? "" : "s"}`}
          />
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid item xs={12} md={7}>
          <TrendChart title="Visits" rows={a.daily} series={[{ name: "Visits", key: "count" }]} empty="No visits in this period" />
        </Grid>
        <Grid item xs={12} md={5}>
          <PeakHoursChart hours={a.hours} weekdays={a.weekdays} peakHour={a.peakHour} />
        </Grid>
      </Grid>

      <Card>
        <CardHeader
          title="By member"
          subheader="Who comes and how often"
          action={csv(() =>
            exportCsv(`attendance-by-member-${from}-to-${to}`, [
              { label: "Member", value: (r) => fullName(r.member) },
              { label: "Member ID", value: (r) => r.member.memberCode },
              { label: "Visits", value: (r) => r.visits },
              { label: "Per week", value: (r) => r.perWeek },
              { label: "Avg minutes", value: (r) => r.avgMinutes ?? "" },
              { label: "Last visit", value: (r) => r.lastVisit },
            ], a.members)
          )}
        />
        <Box sx={{ p: 2 }}>
          <EntityTable
            columns={memberColumns}
            rows={a.members}
            getRowId={(r) => r.member._id}
            defaultOrderBy="visits"
            defaultOrder="desc"
            searchPlaceholder="Search members..."
            searchText={(r) => `${fullName(r.member)} ${r.member.memberCode || ""}`}
            emptyState={<EmptyState icon="eva:people-outline" title="No visits in this period" compact />}
          />
        </Box>
      </Card>

      <Grid container spacing={3}>
        <Grid item xs={12} lg={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="By class" subheader="From class attendance on the Attendance page" />
            <Box sx={{ p: 2 }}>
              <MiniTable
                empty="No class attendance recorded"
                rows={a.classes}
                columns={[
                  { label: "Class", render: (r) => r.title },
                  { label: "Trainer", render: (r) => r.trainer || "—" },
                  { label: "Sessions", align: "right", render: (r) => r.sessions },
                  { label: "Attendees", align: "right", render: (r) => r.attendees },
                  { label: "Avg. per session", align: "right", render: (r) => r.avgPerSession },
                ]}
              />
            </Box>
          </Card>
        </Grid>
        <Grid item xs={12} lg={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="By trainer" subheader="Class attendees and personal training sessions" />
            <Box sx={{ p: 2 }}>
              <MiniTable
                empty="No classes or training sessions recorded"
                rows={a.trainers}
                columns={[
                  { label: "Trainer", render: (r) => fullName(r.trainer) },
                  { label: "Classes", align: "right", render: (r) => r.classes },
                  { label: "Class attendees", align: "right", render: (r) => r.classAttendees },
                  { label: "PT sessions", align: "right", render: (r) => r.ptSessions },
                  { label: "PT clients", align: "right", render: (r) => r.ptMembers },
                ]}
              />
            </Box>
          </Card>
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid item xs={12} md={4}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="By entrance" subheader="Desk, member app and access devices" />
            <Box sx={{ p: 2 }}>
              <MiniTable
                empty="No entries recorded"
                rows={a.entrances}
                columns={[
                  { label: "Entrance", render: (r) => r.entrance },
                  { label: "Entries", align: "right", render: (r) => r.count },
                ]}
              />
            </Box>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="How members got in" />
            <Box sx={{ p: 2 }}>
              <MiniTable
                empty="No visits"
                rows={a.methods}
                columns={[
                  { label: "Method", render: (r) => methodLabel(r.method) },
                  { label: "Visits", align: "right", render: (r) => r.count },
                ]}
              />
            </Box>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Refused and flagged" subheader="Details in the access log on the Attendance page" />
            <Box sx={{ p: 2 }}>
              <MiniTable
                empty="Nothing was refused"
                rows={s.reasons}
                columns={[
                  { label: "Reason", render: (r) => REFUSAL_LABELS[r.code] || r.code },
                  { label: "Times", align: "right", render: (r) => r.count },
                ]}
              />
              {s.override > 0 && (
                <Typography variant="body2" sx={{ mt: 1.5, color: "warning.dark" }}>
                  {s.override} entr{s.override === 1 ? "y" : "ies"} let in by override
                </Typography>
              )}
            </Box>
          </Card>
        </Grid>
      </Grid>

      <Card>
        <CardHeader
          title="Members with a membership who did not come"
          subheader="Worth a call before they stop renewing"
          action={csv(() =>
            exportCsv(`not-seen-${from}-to-${to}`, [
              { label: "Member", value: (r) => fullName(r.member) },
              { label: "Member ID", value: (r) => r.member.memberCode },
              { label: "Phone", value: (r) => r.member.phoneNumber },
              { label: "Plan", value: (r) => r.plan || "" },
              { label: "Last visit", value: (r) => r.lastVisit || "never" },
            ], a.notSeen)
          )}
        />
        <Box sx={{ p: 2 }}>
          <MiniTable
            empty="Everyone with a membership came at least once"
            rows={a.notSeen.slice(0, 50)}
            columns={[
              { label: "Member", render: (r) => memberLink(r.member) },
              { label: "Plan", render: (r) => r.plan || "—" },
              { label: "Last visit", render: (r) => <Label color={r.lastVisit ? "default" : "error"}>{fLastVisit(r.lastVisit)}</Label> },
            ]}
          />
          {a.notSeen.length > 50 && (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Showing 50 of {a.notSeen.length}; download the CSV for all.
            </Typography>
          )}
        </Box>
      </Card>
      <Typography variant="caption" sx={{ color: "text.secondary" }}>
        Branch-wise figures will appear once multiple branches are set up.
      </Typography>
    </Stack>
  );
}

Body.propTypes = { data: PropTypes.object.isRequired, from: PropTypes.string, to: PropTypes.string };
