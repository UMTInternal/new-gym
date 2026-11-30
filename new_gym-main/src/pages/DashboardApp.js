import { Alert, Box, Button, Container, Grid, Stack, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useNavigate } from "react-router-dom";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import useApiData from "../hooks/useApiData";
import { getStoredUser } from "../utils/api";
import { fNumber } from "../utils/formatNumber";
import {
  StatCard,
  AttendanceTrendChart,
  NewMembersChart,
  IncomeBySportChart,
  MembersBySportChart,
  NotificationsCard,
  TodayClassesCard,
} from "../sections/dashboard/DashboardWidgets";

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
};

export default function DashboardApp() {
  const { data, loading, error } = useApiData("/api/dashboard", {});
  const user = getStoredUser();
  const navigate = useNavigate();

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
              value={fNumber(data.membersCount || 0)}
              caption={`+${data.membersPerMonth || 0} in the last 30 days`}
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
          <Grid item xs={12} sm={6} lg={3}>
            <StatCard
              loading={loading}
              color="warning"
              icon="eva:alert-triangle-fill"
              label="Unpaid credit"
              value={fNumber(data.unpaidCount || 0)}
              caption="Payments with money owed"
            />
          </Grid>
          <Grid item xs={12} sm={6} lg={3}>
            <StatCard
              loading={loading}
              color="success"
              icon="eva:trending-up-fill"
              label="Total income"
              value={`${fNumber(data.totalIncome || 0)} DHS`}
            />
          </Grid>

          <Grid item xs={12} md={8}>
            <NewMembersChart data={data.table} year={data.year} />
          </Grid>
          <Grid item xs={12} md={4}>
            <IncomeBySportChart data={data.sportTypesByIncome} />
          </Grid>

          <Grid item xs={12} md={8}>
            <AttendanceTrendChart data={data.attendanceTrend} />
          </Grid>
          <Grid item xs={12} md={4}>
            <TodayClassesCard data={data.todaySchedule} />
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
