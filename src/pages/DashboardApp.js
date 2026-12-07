import PropTypes from "prop-types";
import { useState } from "react";
import { Alert, Box, Button, Container, Grid, Stack, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useNavigate } from "react-router-dom";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import DateRangeBar from "../components/DateRangeBar";
import useApiData from "../hooks/useApiData";
import { getStoredUser, can, currency } from "../utils/api";
import { fNumber } from "../utils/formatNumber";
import { fDay, fMoney, isoDay, rangePreset } from "../sections/memberships/membershipUtils";
import {
  StatCard,
  AttendanceTrendChart,
  IncomeBySportChart,
  MembersBySportChart,
  NotificationsCard,
  PeakHoursChart,
  TodayClassesCard,
  TrendChart,
} from "../sections/dashboard/DashboardWidgets";

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
};

const PERIOD_LABELS = {
  today: "today",
  "7d": "in the last 7 days",
  month: "this month",
  lastMonth: "last month",
  quarter: "this quarter",
  year: "this year",
};

const hourLabel = (h) => (h === null || h === undefined ? "—" : `${String(h).padStart(2, "0")}:00`);
const present = (v) => v !== null && v !== undefined;

// A stat card that opens a page when the user may see it
function LinkedCard({ to, perm, ...card }) {
  const navigate = useNavigate();
  const allowed = to && (!perm || can(perm));
  return (
    <Box role={allowed ? "link" : undefined} onClick={allowed ? () => navigate(to) : undefined} sx={{ height: "100%", cursor: allowed ? "pointer" : "default" }}>
      <StatCard {...card} />
    </Box>
  );
}

LinkedCard.propTypes = { to: PropTypes.string, perm: PropTypes.string };

export default function DashboardApp() {
  const [range, setRange] = useState(() => {
    const [from, to] = rangePreset("month");
    return { from, to, preset: "month" };
  });
  // "this month" is the server's default period
  const query = range.preset === "month" ? "" : `?from=${isoDay(range.from)}&to=${isoDay(range.to)}`;
  const { data, loading, error } = useApiData(`/api/dashboard${query}`, {});
  const user = getStoredUser();
  const navigate = useNavigate();
  const k = data.kpis || {};
  const p = data.period || {};
  const showMoney = present(data.totalIncome);
  const periodLabel = PERIOD_LABELS[range.preset] || "in this period";
  const periodRange = p.from ? `${fDay(p.from)} – ${fDay(p.to)}` : "";

  // money owed and memberships to chase, as of today
  const followUps = [
    { key: "todayCollections", color: "success", icon: "eva:archive-fill", label: "Today's collections", to: "/dashboard/reports?tab=cash", perm: "reports.view" },
    {
      key: "pendingDues",
      color: "warning",
      icon: "eva:alert-triangle-fill",
      label: "Pending dues",
      caption: k.membersWithDues ? `${k.membersWithDues} members owe money` : "Nobody owes money",
      to: "/dashboard/reports?tab=dues",
      perm: "reports.view",
    },
    {
      key: "overdueDues",
      color: "error",
      icon: "eva:alert-circle-fill",
      label: "Overdue payments",
      caption: k.overdueCount ? `${k.overdueCount} members owe for over ${k.overdueDays} days` : `Nothing owed for over ${k.overdueDays ?? 30} days`,
      to: "/dashboard/reports?tab=dues",
      perm: "reports.view",
    },
  ]
    .filter((m) => present(k[m.key]))
    .map((m) => ({ ...m, value: fMoney(k[m.key]) }));
  followUps.push({
    key: "pendingRenewals",
    color: "secondary",
    icon: "eva:refresh-fill",
    label: "Pending renewals",
    value: fNumber(k.pendingRenewals || 0),
    caption: `Ended in the last ${k.renewalWindowDays ?? 90} days, not renewed`,
    to: "/dashboard/reports?tab=renewals",
    perm: "reports.view",
  });

  // the picked period
  const periodCards = [
    {
      key: "newMembers",
      color: "info",
      icon: "eva:person-add-fill",
      label: "New registrations",
      value: fNumber(p.newMembers || 0),
      caption: `${p.newMemberships || 0} memberships sold · ${p.renewals || 0} renewals`,
    },
    { key: "visits", color: "info", icon: "eva:person-done-fill", label: "Visits", value: fNumber(p.visits || 0), caption: `${p.uniqueMembers || 0} different members` },
    { key: "peak", color: "secondary", icon: "eva:clock-fill", label: "Peak hour", value: hourLabel(p.peakHour), caption: "Most check-ins" },
    present(p.revenue) && {
      key: "revenue",
      color: "success",
      icon: "eva:trending-up-fill",
      label: `Revenue ${periodLabel}`,
      value: fMoney(p.revenue),
      to: "/dashboard/reports",
      perm: "reports.view",
    },
    present(p.expenses) && {
      key: "expenses",
      color: "error",
      icon: "eva:trending-down-fill",
      label: `Expenses ${periodLabel}`,
      value: fMoney(p.expenses),
      to: "/dashboard/expenses",
      perm: "expenses.view",
    },
    present(p.profit) && {
      key: "profit",
      color: p.profit < 0 ? "error" : "primary",
      icon: "eva:activity-fill",
      label: `${p.profit < 0 ? "Loss" : "Profit"} ${periodLabel}`,
      value: fMoney(Math.abs(p.profit)),
      to: "/dashboard/reports",
      perm: "reports.view",
    },
  ].filter(Boolean);

  return (
    <Page title="Dashboard | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader title={`${greeting()}, ${user?.username || "there"}`} subtitle="Here's what's happening at the gym." />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <Box
          sx={{
            mb: 3,
            p: { xs: 3, md: 4 },
            borderRadius: 3,
            overflow: "hidden",
            position: "relative",
            color: "common.white",
            background: "linear-gradient(135deg, #064E3B 0%, #047857 58%, #10B981 100%)",
            boxShadow: (theme) => `0 18px 40px ${alpha(theme.palette.primary.darker, 0.18)}`,
          }}
        >
          <Box
            sx={{
              position: "absolute",
              width: 280,
              height: 280,
              right: -120,
              top: -150,
              borderRadius: "50%",
              border: "48px solid rgba(255,255,255,.08)",
            }}
          />
          <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", sm: "center" }} spacing={2} sx={{ position: "relative" }}>
            <Box>
              <Typography variant="overline" sx={{ opacity: 0.72, letterSpacing: "0.14em" }}>
                Today's overview
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 700, mb: 0.5 }}>
                Keep the gym moving
              </Typography>
              <Typography variant="body2" sx={{ opacity: 0.78 }}>
                {data.checkedInToday || 0} members checked in today
              </Typography>
            </Box>
            <Stack direction="row" spacing={1.5} sx={{ "& > *": { flex: { xs: 1, sm: "none" } } }}>
              <Button variant="contained" color="inherit" onClick={() => navigate("/dashboard/members")} sx={{ color: "primary.darker", bgcolor: "common.white", "&:hover": { bgcolor: "grey.100" } }}>
                Add member
              </Button>
              <Button variant="outlined" onClick={() => navigate("/dashboard/attendance")} sx={{ color: "common.white", borderColor: "rgba(255,255,255,.38)", "&:hover": { borderColor: "common.white", bgcolor: "rgba(255,255,255,.08)" } }}>
                Attendance
              </Button>
            </Stack>
          </Stack>
        </Box>

        <Grid container spacing={3}>
          <Grid item xs={12} sm={6} lg={3}>
            <StatCard
              loading={loading}
              icon="eva:people-fill"
              label="Members"
              value={fNumber(k.totalMembers ?? data.membersCount ?? 0)}
              caption={`${k.activeMembers || 0} active · ${(k.inactiveMembers || 0) + (k.blockedMembers || 0)} inactive · +${k.newThisMonth || 0} this month`}
            />
          </Grid>
          <Grid item xs={12} sm={6} lg={3}>
            <StatCard
              loading={loading}
              color="primary"
              icon="eva:pricetags-fill"
              label="Active memberships"
              value={fNumber(k.activeMemberships || 0)}
              caption={`${k.expiredMemberships || 0} expired · ${k.frozenMemberships || 0} frozen`}
            />
          </Grid>
          <Grid item xs={12} sm={6} lg={3}>
            <LinkedCard
              loading={loading}
              color="warning"
              icon="eva:clock-fill"
              label="Expiring soon"
              value={fNumber(k.expiringSoon || 0)}
              caption={`Within ${k.warningDays ?? 7} days${k.inGracePeriod ? ` · ${k.inGracePeriod} in grace period` : ""}`}
              to="/dashboard/reports?tab=expiring"
              perm="reports.view"
            />
          </Grid>
          <Grid item xs={12} sm={6} lg={3}>
            <StatCard
              loading={loading}
              color="info"
              icon="eva:person-done-fill"
              label="Checked in today"
              value={fNumber(data.checkedInToday || 0)}
              caption={`${data.inGymNow || 0} in the gym right now`}
            />
          </Grid>

          {followUps.map(({ key, ...card }) => (
            <Grid item xs={12} sm={6} lg={followUps.length >= 4 ? 3 : 4} key={key}>
              <LinkedCard loading={loading} {...card} />
            </Grid>
          ))}

          <Grid item xs={12} md={8}>
            <AttendanceTrendChart data={data.attendanceTrend} />
          </Grid>
          <Grid item xs={12} md={4}>
            <TodayClassesCard data={data.todaySchedule} />
          </Grid>

          <Grid item xs={12}>
            <Stack direction={{ xs: "column", lg: "row" }} spacing={2} justifyContent="space-between" alignItems={{ lg: "center" }} sx={{ mt: 2 }}>
              <Box>
                <Typography variant="h5">Performance</Typography>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {periodRange || "Pick a period"}
                </Typography>
              </Box>
              <DateRangeBar value={range} onChange={setRange} />
            </Stack>
          </Grid>

          {periodCards.map(({ key, ...card }) => (
            <Grid item xs={12} sm={6} md={4} lg={periodCards.length > 4 ? 4 : 12 / periodCards.length} key={key}>
              <LinkedCard loading={loading} {...card} />
            </Grid>
          ))}

          {p.moneyDaily && (
            <Grid item xs={12} md={showMoney ? 8 : 12}>
              <TrendChart
                title="Revenue and expenses"
                subheader={`In ${currency()}`}
                rows={p.moneyDaily}
                series={[
                  { name: "Revenue", key: "revenue" },
                  { name: "Expenses", key: "expenses" },
                ]}
                format={(v) => fMoney(v)}
                empty="No money in or out in this period"
              />
            </Grid>
          )}
          {showMoney && (
            <Grid item xs={12} md={p.moneyDaily ? 4 : 12}>
              <IncomeBySportChart data={data.sportTypesByIncome} />
            </Grid>
          )}

          <Grid item xs={12} md={6}>
            <TrendChart
              title="New registrations"
              subheader={`${p.newMembers || 0} joined`}
              rows={p.joinedDaily}
              series={[{ name: "New members", key: "count" }]}
              format={(v) => `${v || 0} new ${v === 1 ? "member" : "members"}`}
              empty="Nobody joined in this period"
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <PeakHoursChart hours={p.hours} weekdays={p.weekdays} peakHour={p.peakHour} />
          </Grid>

          <Grid item xs={12} md={6}>
            <NotificationsCard data={data.notifications} />
          </Grid>
          <Grid item xs={12} md={6}>
            <MembersBySportChart data={data.sportsByMembers} />
          </Grid>
        </Grid>
      </Container>
    </Page>
  );
}
