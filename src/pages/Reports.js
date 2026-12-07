import PropTypes from "prop-types";
import { useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { useSnackbar } from "notistack";
import { merge } from "lodash";
import ReactApexChart from "react-apexcharts";
import {
  Alert,
  Box,
  Button,
  Card,
  CardHeader,
  Chip,
  Container,
  Grid,
  Link,
  Skeleton,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import Iconify from "../components/Iconify";
import DateRangeBar from "../components/DateRangeBar";
import EmptyState from "../components/EmptyState";
import { BaseOptionChart } from "../components/charts";
import { StatCard, TrendChart, bucketRows, bucketLabel } from "../sections/dashboard/DashboardWidgets";
import useApiData from "../hooks/useApiData";
import { currency, downloadFile, errorMessage, fullName } from "../utils/api";
import { fPhone } from "../utils/formatNumber";
import exportCsv from "../utils/exportCsv";
import AttendanceReport from "../sections/reports/AttendanceReport";
import ClassOccupancyReport from "../sections/reports/ClassOccupancyReport";
import AccountingReport from "../sections/reports/AccountingReport";
import InventoryReport from "../sections/reports/InventoryReport";
import {
  expenseCategoryLabel,
  fDay,
  fMoney,
  isoDay,
  methodLabel,
  rangePreset,
} from "../sections/memberships/membershipUtils";

const hourLabel = (h) => (h === null || h === undefined ? "—" : `${String(h).padStart(2, "0")}:00`);

function ChartCard({ title, subheader, children, action }) {
  return (
    <Card sx={{ height: "100%" }}>
      <CardHeader title={title} subheader={subheader} action={action} />
      <Box sx={{ p: 2, pt: 1 }} dir="ltr">
        {children}
      </Box>
    </Card>
  );
}

ChartCard.propTypes = { title: PropTypes.node, subheader: PropTypes.node, children: PropTypes.node, action: PropTypes.node };

function SimpleTable({ columns, rows, empty }) {
  if (!rows.length) return <EmptyState icon="eva:file-outline" title={empty} compact />;
  return (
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
  );
}

SimpleTable.propTypes = { columns: PropTypes.array, rows: PropTypes.array, empty: PropTypes.string };

const csvButton = (onClick, disabled) => (
  <Button size="small" color="inherit" startIcon={<Iconify icon="eva:download-outline" />} onClick={onClick} disabled={disabled}>
    CSV
  </Button>
);

function Overview({ range }) {
  const from = isoDay(range.from);
  const to = isoDay(range.to);
  const { data, loading, error } = useApiData(`/api/reports/summary?from=${from}&to=${to}`, null);
  if (error) return <Alert severity="error">{error}</Alert>;
  if (loading || !data) return <Skeleton variant="rectangular" height={420} sx={{ borderRadius: 2 }} />;
  return <OverviewBody data={data} from={from} to={to} />;
}

Overview.propTypes = { range: PropTypes.object.isRequired };

// The charts call BaseOptionChart (which uses the theme hook), so they render only once data is in
function OverviewBody({ data, from, to }) {
  const { finance: f, growth: g, attendance: a, members: m, dues } = data;
  const cur = currency();

  // long periods are charted per month
  const money = bucketRows(f.daily, ["revenue", "expenses"]);
  const dailyOptions = merge(BaseOptionChart(), {
    xaxis: { categories: money.rows.map((d) => bucketLabel(d.date, money.monthly)), labels: { rotate: -45, hideOverlappingLabels: true } },
    yaxis: { labels: { formatter: (v) => Math.round(v) } },
    tooltip: { y: { formatter: (v) => fMoney(v) } },
    stroke: { width: [0, 0] },
    plotOptions: { bar: { columnWidth: "60%", borderRadius: 3 } },
  });
  const methodOptions = merge(BaseOptionChart(), {
    labels: f.byMethod.map((x) => methodLabel(x.method)),
    legend: { show: true, position: "bottom" },
    tooltip: { y: { formatter: (v) => fMoney(v) } },
    plotOptions: { pie: { donut: { size: "70%", labels: { show: true, total: { show: true, label: "Collected", formatter: () => fMoney(f.collected) } } } } },
    stroke: { show: false },
  });
  const hourOptions = merge(BaseOptionChart(), {
    xaxis: { categories: a.hours.map((h) => String(h.hour).padStart(2, "0")) },
    tooltip: { y: { formatter: (v) => `${v} check-ins` } },
    plotOptions: { bar: { columnWidth: "70%", borderRadius: 2 } },
  });
  const weekdayOptions = merge(BaseOptionChart(), {
    xaxis: { categories: a.weekdays.map((w) => w.day) },
    tooltip: { y: { formatter: (v) => `${v} visits` } },
    plotOptions: { bar: { columnWidth: "50%", borderRadius: 3 } },
  });

  return (
    <Stack spacing={3}>
      <Grid container spacing={3}>
        <Grid item xs={6} md={3}>
          <StatCard color="success" icon="eva:trending-up-fill" label="Collected" value={fMoney(f.collected)} caption={`${f.payments} payments`} />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatCard color="error" icon="eva:trending-down-fill" label="Expenses" value={fMoney(f.expenses)} caption={f.refunds ? `+ ${fMoney(f.refunds)} refunded` : undefined} />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatCard
            color={f.profit >= 0 ? "primary" : "error"}
            icon="eva:activity-fill"
            label={f.profit >= 0 ? "Profit" : "Loss"}
            value={fMoney(Math.abs(f.profit))}
            caption={`Net revenue ${fMoney(f.netRevenue)}`}
          />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatCard
            color="warning"
            icon="eva:alert-triangle-fill"
            label="Outstanding dues"
            value={fMoney(dues.total)}
            caption={`${dues.count} members today · ${fMoney(dues.overdueTotal)} overdue`}
          />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatCard color="info" icon="eva:person-add-fill" label="New members" value={g.newMembers} caption={`${g.newMemberships} new memberships`} />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatCard color="primary" icon="eva:refresh-fill" label="Renewals" value={g.renewals} caption={`${g.upgrades} upgrades · ${g.cancellations} cancellations`} />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatCard color="info" icon="eva:person-done-fill" label="Visits" value={a.visits} caption={`${a.uniqueMembers} different members`} />
        </Grid>
        <Grid item xs={6} md={3}>
          <StatCard color="secondary" icon="eva:clock-fill" label="Peak hour" value={hourLabel(a.peakHour)} caption="Most check-ins" />
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid item xs={12} lg={8}>
          <ChartCard
            title="Revenue and expenses"
            subheader={`Per ${money.monthly ? "month" : "day"}, in ${cur}`}
            action={csvButton(() =>
              exportCsv(`revenue-expenses-${from}-to-${to}`, [
                { label: "Date", value: (d) => d.date },
                { label: `Revenue (${cur})`, value: (d) => d.revenue },
                { label: `Expenses (${cur})`, value: (d) => d.expenses },
                { label: `Profit (${cur})`, value: (d) => Math.round((d.revenue - d.expenses) * 100) / 100 },
              ], f.daily)
            )}
          >
            <ReactApexChart
              type="bar"
              height={300}
              options={dailyOptions}
              series={[
                { name: "Revenue", data: money.rows.map((d) => d.revenue) },
                { name: "Expenses", data: money.rows.map((d) => d.expenses) },
              ]}
            />
          </ChartCard>
        </Grid>
        <Grid item xs={12} lg={4}>
          <ChartCard title="Payment methods">
            {f.byMethod.length ? (
              <ReactApexChart type="donut" height={300} options={methodOptions} series={f.byMethod.map((x) => x.amount)} />
            ) : (
              <EmptyState icon="eva:credit-card-outline" title="No payments in this period" compact />
            )}
          </ChartCard>
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <ChartCard
            title="Revenue by plan"
            action={csvButton(() => exportCsv(`revenue-by-plan-${from}-to-${to}`, [
              { label: "Plan / sport", value: (r) => r.name },
              { label: "Payments", value: (r) => r.count },
              { label: `Amount (${cur})`, value: (r) => r.amount },
            ], f.byPlan), !f.byPlan.length)}
          >
            <SimpleTable
              empty="No revenue in this period"
              rows={f.byPlan}
              columns={[
                { label: "Plan / sport", render: (r) => r.name },
                { label: "Payments", align: "right", render: (r) => r.count },
                { label: "Amount", align: "right", render: (r) => fMoney(r.amount) },
              ]}
            />
          </ChartCard>
        </Grid>
        <Grid item xs={12} md={6}>
          <ChartCard
            title="Expenses by category"
            action={csvButton(() => exportCsv(`expenses-by-category-${from}-to-${to}`, [
              { label: "Category", value: (r) => expenseCategoryLabel(r.category) },
              { label: "Entries", value: (r) => r.count },
              { label: `Amount (${cur})`, value: (r) => r.amount },
            ], f.expensesByCategory), !f.expensesByCategory.length)}
          >
            <SimpleTable
              empty="No expenses in this period"
              rows={f.expensesByCategory}
              columns={[
                { label: "Category", render: (r) => expenseCategoryLabel(r.category) },
                { label: "Entries", align: "right", render: (r) => r.count },
                { label: "Amount", align: "right", render: (r) => fMoney(r.amount) },
              ]}
            />
          </ChartCard>
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid item xs={12} md={7}>
          <ChartCard title="Check-ins by hour" subheader="When the gym is busiest">
            <ReactApexChart type="bar" height={260} options={hourOptions} series={[{ name: "Check-ins", data: a.hours.map((h) => h.count) }]} />
          </ChartCard>
        </Grid>
        <Grid item xs={12} md={5}>
          <ChartCard title="Visits by weekday">
            <ReactApexChart type="bar" height={260} options={weekdayOptions} series={[{ name: "Visits", data: a.weekdays.map((w) => w.count) }]} />
          </ChartCard>
        </Grid>
      </Grid>

      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <TrendChart
            title="New registrations"
            subheader={`${g.newMembers} joined`}
            rows={g.daily}
            series={[{ name: "New members", key: "count" }]}
            height={260}
            format={(v) => `${v || 0} new ${v === 1 ? "member" : "members"}`}
            empty="Nobody joined in this period"
            action={csvButton(() =>
              exportCsv(`new-registrations-${from}-to-${to}`, [
                { label: "Date", value: (d) => d.date },
                { label: "New members", value: (d) => d.count },
              ], g.daily)
            )}
          />
        </Grid>
        <Grid item xs={12} md={6}>
          <TrendChart
            title="Daily attendance"
            subheader={`${a.visits} visits`}
            rows={a.daily}
            series={[{ name: "Visits", key: "count" }]}
            height={260}
            format={(v) => `${v || 0} ${v === 1 ? "visit" : "visits"}`}
            empty="No visits in this period"
            action={csvButton(() =>
              exportCsv(`attendance-${from}-to-${to}`, [
                { label: "Date", value: (d) => d.date },
                { label: "Visits", value: (d) => d.count },
              ], a.daily)
            )}
          />
        </Grid>
      </Grid>

      <Card sx={{ p: 3 }}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          Members today
        </Typography>
        <Grid container spacing={2}>
          {[
            ["Total members", m.totalMembers],
            ["Active members", m.activeMembers],
            ["Inactive", m.inactiveMembers],
            ["Blocked", m.blockedMembers],
            ["Active memberships", m.activeMemberships],
            ["Frozen", m.frozenMemberships],
            ["Expired memberships", m.expiredMemberships],
            [`Expiring in ${m.warningDays} days`, m.expiringSoon],
            ["In grace period", m.inGracePeriod],
            [`Pending renewals (${m.renewalWindowDays} days)`, m.pendingRenewals],
            ["Never had a membership", m.noMembership],
          ].map(([label, value]) => (
            <Grid item xs={6} sm={4} md={2} key={label}>
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                {label}
              </Typography>
              <Typography variant="h5">{value}</Typography>
            </Grid>
          ))}
        </Grid>
      </Card>
    </Stack>
  );
}

OverviewBody.propTypes = { data: PropTypes.object.isRequired, from: PropTypes.string.isRequired, to: PropTypes.string.isRequired };

const memberLink = (m) =>
  m ? (
    <Link component={RouterLink} to={`/dashboard/members/${m._id}`} color="text.primary" underline="hover">
      {fullName(m)}
    </Link>
  ) : (
    "—"
  );

function Dues() {
  const { data, loading, error } = useApiData("/api/reports/dues", null);
  if (error) return <Alert severity="error">{error}</Alert>;
  if (loading || !data) return <Skeleton variant="rectangular" height={300} sx={{ borderRadius: 2 }} />;
  const AGING_COLORS = ["success", "warning", "error", "error"];
  return (
    <Stack spacing={3}>
      <Grid container spacing={3}>
        {data.aging.map((b, i) => (
          <Grid item xs={6} md={3} key={b.label}>
            <StatCard color={AGING_COLORS[i]} icon="eva:clock-outline" label={`Owed for ${b.label}`} value={fMoney(b.amount)} caption={`${b.count} ${b.count === 1 ? "member" : "members"}`} />
          </Grid>
        ))}
      </Grid>
    <ChartCard
      title={`Outstanding dues: ${fMoney(data.total)}`}
      subheader={`${data.count} members owe money · ${data.overdueCount} overdue (${fMoney(data.overdueTotal)} owed for over ${data.overdueDays} days)`}
      action={csvButton(() => exportCsv(`outstanding-dues-${isoDay(new Date())}`, [
        { label: "Member", value: (r) => fullName(r.member) },
        { label: "Member ID", value: (r) => r.member.memberCode },
        { label: "Phone", value: (r) => r.member.phoneNumber },
        { label: `Owed (${currency()})`, value: (r) => r.due },
        { label: "Since", value: (r) => isoDay(new Date(r.since)) },
        { label: "Days owed", value: (r) => r.daysOwed },
        { label: "Overdue", value: (r) => (r.overdue ? "Yes" : "No") },
      ], data.list), !data.list.length)}
    >
      <SimpleTable
        empty="Nobody owes anything"
        rows={data.list}
        columns={[
          { label: "Member", render: (r) => memberLink(r.member) },
          { label: "Member ID", render: (r) => r.member.memberCode || "—" },
          { label: "Phone", render: (r) => fPhone(r.member.phoneNumber) },
          { label: "Since", render: (r) => fDay(r.since) },
          {
            label: "Owed for",
            render: (r) => (
              <Stack direction="row" spacing={1} alignItems="center">
                <span>
                  {r.daysOwed} {r.daysOwed === 1 ? "day" : "days"}
                </span>
                {r.overdue && <Chip size="small" color="error" variant="outlined" label="Overdue" />}
              </Stack>
            ),
          },
          { label: "Owed", align: "right", render: (r) => <b>{fMoney(r.due)}</b> },
        ]}
      />
    </ChartCard>
    </Stack>
  );
}

function Renewals() {
  const { data, loading, error } = useApiData("/api/reports/renewals", null);
  if (error) return <Alert severity="error">{error}</Alert>;
  if (loading || !data) return <Skeleton variant="rectangular" height={300} sx={{ borderRadius: 2 }} />;
  return (
    <ChartCard
      title={`Pending renewals: ${data.count}`}
      subheader={`Memberships that ended in the last ${data.days} days and were not renewed`}
      action={csvButton(() => exportCsv(`pending-renewals-${isoDay(new Date())}`, [
        { label: "Member", value: (r) => fullName(r.member) },
        { label: "Member ID", value: (r) => r.member.memberCode },
        { label: "Phone", value: (r) => r.member.phoneNumber },
        { label: "Plan", value: (r) => r.plan },
        { label: "Ended", value: (r) => isoDay(new Date(r.expired)) },
        { label: "Days since", value: (r) => r.daysAgo },
        { label: "In grace period", value: (r) => (r.inGrace ? "Yes" : "No") },
      ], data.list), !data.list.length)}
    >
      <SimpleTable
        empty="Every recent membership was renewed"
        rows={data.list}
        columns={[
          { label: "Member", render: (r) => memberLink(r.member) },
          { label: "Member ID", render: (r) => r.member.memberCode || "—" },
          { label: "Phone", render: (r) => fPhone(r.member.phoneNumber) },
          { label: "Plan", render: (r) => r.plan || "—" },
          {
            label: "Ended",
            render: (r) => (
              <Stack direction="row" spacing={1} alignItems="center">
                <span>
                  {fDay(r.expired)} · {r.daysAgo === 0 ? "today" : `${r.daysAgo} ${r.daysAgo === 1 ? "day" : "days"} ago`}
                </span>
                {r.inGrace && <Chip size="small" color="warning" variant="outlined" label="Grace period" />}
                {r.member.status && r.member.status !== "active" && <Chip size="small" variant="outlined" label={r.member.status} />}
              </Stack>
            ),
          },
        ]}
      />
    </ChartCard>
  );
}

function Expiring() {
  const { data, loading, error } = useApiData("/api/reports/expiring", null);
  if (error) return <Alert severity="error">{error}</Alert>;
  if (loading || !data) return <Skeleton variant="rectangular" height={300} sx={{ borderRadius: 2 }} />;
  return (
    <ChartCard
      title="Memberships ending soon"
      subheader={`Ending in the next ${data.days} days without a renewal`}
      action={csvButton(() => exportCsv(`expiring-memberships-${isoDay(new Date())}`, [
        { label: "Member", value: (r) => fullName(r.member) },
        { label: "Member ID", value: (r) => r.member.memberCode },
        { label: "Phone", value: (r) => r.member.phoneNumber },
        { label: "Plan", value: (r) => r.plan },
        { label: "Ends", value: (r) => isoDay(new Date(r.expires)) },
      ], data.list), !data.list.length)}
    >
      <SimpleTable
        empty="No memberships end soon"
        rows={data.list}
        columns={[
          { label: "Member", render: (r) => memberLink(r.member) },
          { label: "Member ID", render: (r) => r.member.memberCode || "—" },
          { label: "Phone", render: (r) => fPhone(r.member.phoneNumber) },
          { label: "Plan", render: (r) => r.plan || "—" },
          { label: "Ends", align: "right", render: (r) => fDay(r.expires) },
        ]}
      />
    </ChartCard>
  );
}

function DailyCash() {
  const [date, setDate] = useState(new Date());
  const valid = date && !Number.isNaN(date.getTime());
  const { data, loading, error } = useApiData(`/api/reports/daily-cash?date=${isoDay(valid ? date : new Date())}`, null);
  return (
    <Stack spacing={3}>
      <Stack direction="row" spacing={2} alignItems="center" className="no-print">
        <DatePicker
          label="Day"
          value={date}
          disableFuture
          onChange={setDate}
          renderInput={(params) => <TextField {...params} size="small" sx={{ width: 180, bgcolor: "background.paper" }} />}
        />
        <Button variant="outlined" color="inherit" startIcon={<Iconify icon="eva:printer-outline" />} onClick={() => window.print()}>
          Print
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {loading || !data ? (
        <Skeleton variant="rectangular" height={300} sx={{ borderRadius: 2 }} />
      ) : (
        <>
          <Grid container spacing={3}>
            <Grid item xs={6} md={3}>
              <StatCard color="success" icon="eva:trending-up-fill" label="Received" value={fMoney(data.received)} />
            </Grid>
            <Grid item xs={6} md={3}>
              <StatCard color="warning" icon="eva:undo-fill" label="Refunded" value={fMoney(data.refunded)} />
            </Grid>
            <Grid item xs={6} md={3}>
              <StatCard color="error" icon="eva:trending-down-fill" label="Spent" value={fMoney(data.spent)} />
            </Grid>
            <Grid item xs={6} md={3}>
              <StatCard color="primary" icon="eva:archive-fill" label="Cash in hand" value={fMoney(data.cashInHand)} caption="Cash in − cash refunds − cash expenses" />
            </Grid>
          </Grid>
          <Card sx={{ p: 2 }}>
            <Stack direction="row" spacing={3} sx={{ flexWrap: "wrap", rowGap: 1 }}>
              {Object.entries(data.byMethod).length === 0 ? (
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  No payments on this day
                </Typography>
              ) : (
                Object.entries(data.byMethod).map(([method, amount]) => (
                  <Box key={method}>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {methodLabel(method)}
                    </Typography>
                    <Typography variant="subtitle1">{fMoney(amount)}</Typography>
                  </Box>
                ))
              )}
            </Stack>
          </Card>
          <ChartCard title="Payments">
            <SimpleTable
              empty="No payments on this day"
              rows={data.payments}
              columns={[
                { label: "Time", render: (p) => new Date(p.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) },
                { label: "Receipt", render: (p) => p.receiptNo || "—" },
                { label: "Member", render: (p) => memberLink(p.member) },
                { label: "For", render: (p) => p.plan?.name || p.sportType?.name || "—" },
                { label: "Method", render: (p) => methodLabel(p.method) },
                { label: "By", render: (p) => p.recordedBy?.username || "—" },
                { label: "Amount", align: "right", render: (p) => fMoney(p.amount) },
              ]}
            />
          </ChartCard>
          <ChartCard title="Expenses">
            <SimpleTable
              empty="No expenses on this day"
              rows={data.expenses}
              columns={[
                { label: "Category", render: (e) => expenseCategoryLabel(e.category) },
                { label: "Paid to", render: (e) => e.vendor || "—" },
                { label: "Method", render: (e) => methodLabel(e.method) },
                { label: "Amount", align: "right", render: (e) => fMoney(e.amount) },
              ]}
            />
          </ChartCard>
        </>
      )}
    </Stack>
  );
}

const TABS = ["overview", "accounting", "inventory", "attendance", "classes", "dues", "renewals", "expiring", "cash"];

export default function Reports() {
  const { enqueueSnackbar } = useSnackbar();
  // the tab lives in the address (?tab=dues) so dashboard cards can open it
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get("tab")) ? params.get("tab") : "overview";
  const setTab = (value) => setParams(value === "overview" ? {} : { tab: value }, { replace: true });
  const [downloading, setDownloading] = useState(false);
  const [range, setRange] = useState(() => {
    const [from, to] = rangePreset("month");
    return { from, to, preset: "month" };
  });

  const downloadPdf = async () => {
    const from = isoDay(range.from);
    const to = isoDay(range.to);
    setDownloading(true);
    try {
      await downloadFile(`/api/reports/pdf?from=${from}&to=${to}`, `report-${from}-to-${to}.pdf`);
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not create the PDF report"), { variant: "error" });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Page title="Reports | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Reports"
          subtitle="Revenue, expenses, profit, dues, renewals and attendance"
          actions={
            <Stack direction="row" spacing={1.5} className="no-print">
              {tab === "overview" && (
                <Button variant="contained" startIcon={<Iconify icon="eva:download-outline" />} onClick={downloadPdf} disabled={downloading}>
                  {downloading ? "Preparing…" : "Download PDF"}
                </Button>
              )}
              <Button variant="outlined" color="inherit" startIcon={<Iconify icon="eva:printer-outline" />} onClick={() => window.print()}>
                Print
              </Button>
            </Stack>
          }
        />
        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 3 }} variant="scrollable" allowScrollButtonsMobile className="no-print">
          <Tab value="overview" label="Overview" />
          <Tab value="accounting" label="Accounting & P&L" />
          <Tab value="inventory" label="Stock & sales" />
          <Tab value="attendance" label="Attendance" />
          <Tab value="classes" label="Class occupancy" />
          <Tab value="dues" label="Outstanding dues" />
          <Tab value="renewals" label="Pending renewals" />
          <Tab value="expiring" label="Expiring memberships" />
          <Tab value="cash" label="Daily cash" />
        </Tabs>
        {tab === "overview" && (
          <>
            <Box sx={{ mb: 3 }} className="no-print">
              <DateRangeBar value={range} onChange={setRange} />
            </Box>
            <Overview range={range} />
          </>
        )}
        {tab === "accounting" && (
          <>
            <Box sx={{ mb: 3 }} className="no-print">
              <DateRangeBar value={range} onChange={setRange} />
            </Box>
            <AccountingReport range={range} />
          </>
        )}
        {tab === "inventory" && (
          <>
            <Box sx={{ mb: 3 }} className="no-print">
              <DateRangeBar value={range} onChange={setRange} />
            </Box>
            <InventoryReport range={range} />
          </>
        )}
        {tab === "attendance" && (
          <>
            <Box sx={{ mb: 3 }} className="no-print">
              <DateRangeBar value={range} onChange={setRange} />
            </Box>
            <AttendanceReport range={range} />
          </>
        )}
        {tab === "classes" && (
          <>
            <Box sx={{ mb: 3 }} className="no-print">
              <DateRangeBar value={range} onChange={setRange} />
            </Box>
            <ClassOccupancyReport range={range} />
          </>
        )}
        {tab === "dues" && <Dues />}
        {tab === "renewals" && <Renewals />}
        {tab === "expiring" && <Expiring />}
        {tab === "cash" && <DailyCash />}
      </Container>
    </Page>
  );
}
