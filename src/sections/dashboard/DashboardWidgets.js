import PropTypes from "prop-types";
import { merge } from "lodash";
import ReactApexChart from "react-apexcharts";
import { alpha, useTheme } from "@mui/material/styles";
import { Box, Card, CardHeader, Divider, List, Skeleton, Stack, Typography } from "@mui/material";
import { BaseOptionChart } from "../../components/charts";
import Iconify from "../../components/Iconify";
import EmptyState from "../../components/EmptyState";
import { NotificationItem } from "../../layouts/dashboard/NotificationsPopover";
import { fullName } from "../../utils/api";
import { fNumber } from "../../utils/formatNumber";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ----------------------------------------------------------------------

export function StatCard({ icon, label, value, caption, color = "primary", loading }) {
  return (
    <Card
      sx={{
        p: 3,
        height: "100%",
        minHeight: 152,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        overflow: "hidden",
        "&::after": {
          content: '""',
          position: "absolute",
          width: 96,
          height: 96,
          right: -56,
          bottom: -58,
          borderRadius: "50%",
          bgcolor: (theme) => alpha(theme.palette[color].main, 0.08),
        },
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Typography variant="body2" sx={{ color: "text.secondary", fontWeight: 600 }}>
          {label}
        </Typography>
        <Box
          sx={{
            width: 48,
            height: 48,
            flexShrink: 0,
            borderRadius: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: (theme) => theme.palette[color].dark,
            bgcolor: (theme) => alpha(theme.palette[color].main, 0.11),
          }}
        >
          <Iconify icon={icon} width={24} height={24} />
        </Box>
      </Stack>
      <Box sx={{ mt: 1.5, minWidth: 0 }}>
        <Typography variant="h3" sx={{ fontWeight: 700, letterSpacing: "-0.03em" }} noWrap>
          {loading ? <Skeleton width={60} /> : value}
        </Typography>
        {caption && (
          <Typography variant="caption" sx={{ color: "text.secondary", display: "block", lineHeight: 1.4 }}>
            {caption}
          </Typography>
        )}
      </Box>
    </Card>
  );
}

StatCard.propTypes = {
  icon: PropTypes.string.isRequired,
  label: PropTypes.node.isRequired,
  value: PropTypes.node,
  caption: PropTypes.node,
  color: PropTypes.string,
  loading: PropTypes.bool,
};

// ----------------------------------------------------------------------

export function NewMembersChart({ data, year }) {
  const values = data && data.length === 12 ? data : new Array(12).fill(0);
  const total = values.reduce((sum, n) => sum + n, 0);
  const series = [{ name: "New members", data: values.map((n) => (n > 0 ? n : null)) }];
  const options = merge(BaseOptionChart(), {
    plotOptions: { bar: { columnWidth: "45%", borderRadius: 4 } },
    xaxis: { categories: MONTHS },
    yaxis: { min: 0, tickAmount: Math.min(Math.max(...values, 1), 5), labels: { formatter: (v) => fNumber(Math.round(v)) } },
    tooltip: { y: { formatter: (v) => `${v || 0} new ${v === 1 ? "member" : "members"}` } },
    legend: { show: false },
  });

  return (
    <Card sx={{ height: "100%" }}>
      <CardHeader title="New members" subheader={`${total} joined in ${year || new Date().getFullYear()}`} />
      <Box sx={{ p: 3, pb: 1 }} dir="ltr">
        <ReactApexChart type="bar" series={series} options={options} height={320} />
      </Box>
    </Card>
  );
}

NewMembersChart.propTypes = { data: PropTypes.array, year: PropTypes.number };

// ----------------------------------------------------------------------

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// data: [{ date: "YYYY-MM-DD", count }] for the last 14 days, oldest first
export function AttendanceTrendChart({ data }) {
  const rows = data || [];
  const counts = rows.map((r) => r.count);
  const max = Math.max(1, ...counts);
  const average = rows.length ? (counts.reduce((s, n) => s + n, 0) / rows.length).toFixed(1) : 0;
  const labels = rows.map((r) => {
    const d = new Date(`${r.date}T00:00:00`);
    return `${DAY_NAMES[d.getDay()]} ${d.getDate()}`;
  });
  const options = merge(BaseOptionChart(), {
    plotOptions: { bar: { columnWidth: "50%", borderRadius: 4 } },
    xaxis: { categories: labels },
    yaxis: { min: 0, max: max <= 5 ? max : undefined, tickAmount: Math.min(max, 5), labels: { formatter: (v) => Math.round(v) } },
    tooltip: { y: { formatter: (v) => `${v || 0} ${v === 1 ? "check-in" : "check-ins"}` } },
    legend: { show: false },
  });

  return (
    <Card sx={{ height: "100%" }}>
      <CardHeader title="Attendance" subheader={`Check-ins over the last 14 days · ${average} per day on average`} />
      <Box sx={{ p: 3, pb: 1 }} dir="ltr">
        <ReactApexChart
          type="bar"
          series={[{ name: "Check-ins", data: counts.map((n) => (n > 0 ? n : null)) }]}
          options={options}
          height={300}
        />
      </Box>
    </Card>
  );
}

AttendanceTrendChart.propTypes = { data: PropTypes.array };

// ----------------------------------------------------------------------

export function IncomeBySportChart({ data }) {
  const theme = useTheme();
  const rows = (data || []).filter((r) => r.sport && r.income > 0);
  const options = merge(BaseOptionChart(), {
    colors: [
      theme.palette.primary.main,
      theme.palette.info.main,
      theme.palette.warning.main,
      theme.palette.error.main,
      theme.palette.secondary.main,
      theme.palette.success.dark,
    ],
    labels: rows.map((r) => r.sport.name),
    stroke: { colors: [theme.palette.background.paper] },
    legend: { floating: false, horizontalAlign: "center", position: "bottom" },
    dataLabels: { enabled: true, dropShadow: { enabled: false } },
    tooltip: { fillSeriesColor: false, y: { formatter: (v) => `${fNumber(v)} DHS` } },
    plotOptions: { pie: { donut: { size: "60%", labels: { show: false } } } },
  });

  return (
    <Card sx={{ height: "100%" }}>
      <CardHeader title="Income by sport" subheader="All payments recorded" />
      {rows.length === 0 ? (
        <EmptyState
          compact
          icon="eva:pie-chart-outline"
          title="No income yet"
          description="Income per sport appears once payments are recorded."
          sx={{ py: 8 }}
        />
      ) : (
        <Box sx={{ p: 3 }} dir="ltr">
          <ReactApexChart type="donut" series={rows.map((r) => r.income)} options={options} height={300} />
        </Box>
      )}
    </Card>
  );
}

IncomeBySportChart.propTypes = { data: PropTypes.array };

// ----------------------------------------------------------------------

export function MembersBySportChart({ data }) {
  const rows = (data || []).filter((r) => r.sport).sort((a, b) => b.members - a.members);
  const max = Math.max(1, ...rows.map((r) => r.members));
  const options = merge(BaseOptionChart(), {
    plotOptions: { bar: { horizontal: true, barHeight: "40%", borderRadius: 4 } },
    xaxis: {
      categories: rows.map((r) => r.sport.name),
      min: 0,
      max: max <= 5 ? max : undefined,
      tickAmount: Math.min(max, 5),
      labels: { formatter: (v) => Math.round(v) },
    },
    tooltip: { y: { formatter: (v) => `${v} ${v === 1 ? "subscription" : "subscriptions"}`, title: { formatter: () => "" } } },
    legend: { show: false },
  });

  return (
    <Card sx={{ height: "100%" }}>
      <CardHeader title="Subscriptions by sport" subheader="Number of payments per sport" />
      {rows.length === 0 ? (
        <EmptyState
          compact
          icon="eva:bar-chart-outline"
          title="No subscriptions yet"
          description="Record payments to see which sports are most popular."
          sx={{ py: 8 }}
        />
      ) : (
        <Box sx={{ p: 3, pb: 1 }} dir="ltr">
          <ReactApexChart
            type="bar"
            series={[{ name: "Subscriptions", data: rows.map((r) => r.members) }]}
            options={options}
            height={Math.max(160, rows.length * 56)}
          />
        </Box>
      )}
    </Card>
  );
}

MembersBySportChart.propTypes = { data: PropTypes.array };

// ----------------------------------------------------------------------

export function NotificationsCard({ data }) {
  const items = (data || []).slice(0, 6);
  return (
    <Card sx={{ height: "100%" }}>
      <CardHeader title="Notifications" subheader="Expired memberships and unpaid credit" />
      {items.length === 0 ? (
        <EmptyState compact icon="eva:bell-off-outline" title="All caught up" description="Nothing needs your attention." sx={{ py: 6 }} />
      ) : (
        <List disablePadding sx={{ pt: 1 }}>
          {items.map((n) => (
            <NotificationItem key={n._id} notification={n} />
          ))}
        </List>
      )}
    </Card>
  );
}

NotificationsCard.propTypes = { data: PropTypes.array };

// ----------------------------------------------------------------------

const timeOf = (entry) => {
  if (entry.startTime) return entry.startTime.slice(0, 5);
  if (!entry.start || /^\d{4}-\d{2}-\d{2}$/.test(entry.start)) return "";
  const d = new Date(entry.start);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const endOf = (entry) => {
  if (entry.endTime) return entry.endTime.slice(0, 5);
  if (!entry.end) return "";
  const d = new Date(entry.end);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export function TodayClassesCard({ data }) {
  const items = [...(data || [])].sort((a, b) => (timeOf(a) || "00:00").localeCompare(timeOf(b) || "00:00"));
  return (
    <Card sx={{ height: "100%" }}>
      <CardHeader title="Today's classes" subheader={new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })} />
      {items.length === 0 ? (
        <EmptyState compact icon="eva:calendar-outline" title="No classes today" description="Add classes from the Calendar page." sx={{ py: 6 }} />
      ) : (
        <Stack divider={<Divider flexItem />} sx={{ p: 1, pt: 2 }}>
          {items.map((entry) => (
            <Stack key={entry._id} direction="row" spacing={2} alignItems="center" sx={{ px: 2, py: 1.5 }}>
              <Box
                sx={{
                  minWidth: 64,
                  textAlign: "center",
                  py: 0.75,
                  borderRadius: 1,
                  bgcolor: "primary.lighter",
                  color: "primary.darker",
                  typography: "subtitle2",
                }}
              >
                {timeOf(entry) || "All day"}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" noWrap>
                  {entry.title}
                </Typography>
                <Typography variant="caption" sx={{ color: "text.secondary" }} noWrap component="div">
                  {[endOf(entry) && `until ${endOf(entry)}`, entry.sportType?.name, entry.trainer && fullName(entry.trainer)]
                    .filter(Boolean)
                    .join(" · ")}
                </Typography>
              </Box>
            </Stack>
          ))}
        </Stack>
      )}
    </Card>
  );
}

TodayClassesCard.propTypes = { data: PropTypes.array };
