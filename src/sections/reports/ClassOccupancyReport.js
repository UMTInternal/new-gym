import PropTypes from "prop-types";
import { Link as RouterLink } from "react-router-dom";
import { merge } from "lodash";
import ReactApexChart from "react-apexcharts";
import { Alert, Box, Button, Card, CardHeader, Grid, Link, Skeleton, Stack, Table, TableBody, TableCell, TableHead, TableRow } from "@mui/material";
import EmptyState from "../../components/EmptyState";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import { BaseOptionChart } from "../../components/charts";
import { StatCard } from "../dashboard/DashboardWidgets";
import useApiData from "../../hooks/useApiData";
import { fullName } from "../../utils/api";
import exportCsv from "../../utils/exportCsv";
import { isoDay } from "../memberships/membershipUtils";
import { categoryInfo } from "../classes/classUtils";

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

export default function ClassOccupancyReport({ range }) {
  const from = isoDay(range.from);
  const to = isoDay(range.to);
  const { data, loading, error } = useApiData(`/api/reports/classes?from=${from}&to=${to}`, null);
  if (error) return <Alert severity="error">{error}</Alert>;
  if (loading || !data) return <Skeleton variant="rectangular" height={420} sx={{ borderRadius: 2 }} />;

  const s = data.summary;
  const weekdayOptions = merge(BaseOptionChart(), {
    xaxis: { categories: data.byWeekday.map((w) => w.day) },
    yaxis: { max: 100, labels: { formatter: (v) => `${v}%` } },
    tooltip: { y: { formatter: (v) => `${v}%` } },
    plotOptions: { bar: { columnWidth: "55%", borderRadius: 3 } },
  });

  const categoryOptions = merge(BaseOptionChart(), {
    xaxis: { categories: data.byCategory.map((c) => categoryInfo(c.category).label) },
    yaxis: { max: 100, labels: { formatter: (v) => `${v}%` } },
    tooltip: { y: { formatter: (v) => `${v}%` } },
    plotOptions: { bar: { horizontal: true, barHeight: "55%", borderRadius: 3 } },
  });

  return (
    <Stack spacing={3}>
      <Grid container spacing={3}>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard icon="eva:calendar-fill" label="Class sessions" value={s.sessions} caption={`${s.totalCapacity} total spots offered`} />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard
            icon="eva:pie-chart-2-fill"
            color="success"
            label="Attendance occupancy"
            value={`${s.occupancyRate}%`}
            caption={`${s.attended} attended · ${s.booked} booked (${s.bookedUtilizationRate}%)`}
          />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard
            icon="eva:alert-triangle-fill"
            color={s.noShowRate > 15 ? "error" : "warning"}
            label="No-show rate"
            value={`${s.noShowRate}%`}
            caption={`${s.noShows} no-shows · ${s.lateCancels} late cancels`}
          />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <StatCard
            icon="eva:clock-fill"
            color="info"
            label="Waitlisted demand"
            value={s.waitlisted}
            caption={`${s.cancelled} total cancellations`}
          />
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Occupancy by weekday" subheader="Attended vs booked utilization (%)" />
            <Box sx={{ p: 2 }}>
              <ReactApexChart
                type="bar"
                height={260}
                options={weekdayOptions}
                series={[
                  { name: "Attended %", data: data.byWeekday.map((w) => w.occupancyRate) },
                  { name: "Booked %", data: data.byWeekday.map((w) => w.bookedRate) },
                ]}
              />
            </Box>
          </Card>
        </Grid>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Utilization by category" subheader="Yoga, Zumba, CrossFit, Spinning..." />
            <Box sx={{ p: 2 }}>
              {data.byCategory.length ? (
                <ReactApexChart
                  type="bar"
                  height={260}
                  options={categoryOptions}
                  series={[{ name: "Occupancy %", data: data.byCategory.map((c) => c.occupancyRate) }]}
                />
              ) : (
                <EmptyState icon="eva:bar-chart-2-outline" title="No class sessions in this period" compact />
              )}
            </Box>
          </Card>
        </Grid>
      </Grid>

      <Card>
        <CardHeader
          title="Occupancy & utilization by class"
          action={
            <Button
              size="small"
              color="inherit"
              startIcon={<Iconify icon="eva:download-outline" />}
              disabled={!data.byClass.length}
              onClick={() =>
                exportCsv(
                  `class-occupancy-${from}-to-${to}`,
                  [
                    { label: "Class", value: (r) => r.title },
                    { label: "Category", value: (r) => categoryInfo(r.category).label },
                    { label: "Room", value: (r) => r.room },
                    { label: "Trainer", value: (r) => r.trainer },
                    { label: "Sessions", value: (r) => r.sessions },
                    { label: "Total capacity", value: (r) => r.totalCapacity },
                    { label: "Booked", value: (r) => r.booked },
                    { label: "Attended", value: (r) => r.attended },
                    { label: "No-shows", value: (r) => r.noShows },
                    { label: "Waitlisted", value: (r) => r.waitlisted },
                    { label: "Occupancy %", value: (r) => r.occupancyRate },
                  ],
                  data.byClass
                )
              }
            >
              CSV
            </Button>
          }
        />
        <Box sx={{ p: 2 }}>
          <MiniTable
            empty="No classes in this period"
            rows={data.byClass}
            columns={[
              { label: "Class", render: (r) => r.title },
              { label: "Category", render: (r) => <Label color={categoryInfo(r.category).color}>{categoryInfo(r.category).label}</Label> },
              { label: "Room", render: (r) => r.room },
              { label: "Trainer", render: (r) => r.trainer },
              { label: "Sessions", align: "right", render: (r) => r.sessions },
              { label: "Capacity", align: "right", render: (r) => r.totalCapacity },
              { label: "Booked", align: "right", render: (r) => r.booked },
              { label: "Attended", align: "right", render: (r) => r.attended },
              { label: "No-shows", align: "right", render: (r) => r.noShows },
              { label: "Occupancy", align: "right", render: (r) => <b>{r.occupancyRate}%</b> },
            ]}
          />
        </Box>
      </Card>

      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Room utilization" />
            <Box sx={{ p: 2 }}>
              <MiniTable
                empty="No room sessions recorded"
                rows={data.byRoom}
                columns={[
                  { label: "Room", render: (r) => r.room },
                  { label: "Sessions", align: "right", render: (r) => r.sessions },
                  { label: "Total spots", align: "right", render: (r) => r.totalCapacity },
                  { label: "Attended", align: "right", render: (r) => r.attended },
                  { label: "Occupancy", align: "right", render: (r) => <b>{r.occupancyRate}%</b> },
                ]}
              />
            </Box>
          </Card>
        </Grid>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Members with no-shows" subheader="In the selected date range" />
            <Box sx={{ p: 2 }}>
              <MiniTable
                empty="No no-shows recorded in this period"
                rows={data.noShowMembers}
                columns={[
                  {
                    label: "Member",
                    render: (r) => (
                      <Link component={RouterLink} to={`/dashboard/members/${r.member._id}`} underline="hover" color="text.primary">
                        {fullName(r.member)}
                      </Link>
                    ),
                  },
                  { label: "Member ID", render: (r) => r.member.memberCode || "—" },
                  { label: "No-shows", align: "right", render: (r) => <Label color="error">{r.count}</Label> },
                  { label: "Last no-show", align: "right", render: (r) => r.lastNoShow },
                ]}
              />
            </Box>
          </Card>
        </Grid>
      </Grid>
    </Stack>
  );
}

ClassOccupancyReport.propTypes = { range: PropTypes.object.isRequired };
