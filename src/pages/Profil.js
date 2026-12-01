import { Link as RouterLink } from "react-router-dom";
import { Avatar, Box, Button, Card, CardHeader, Chip, Container, Divider, Grid, Stack, Typography } from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import Iconify from "../components/Iconify";
import Label from "../components/Label";
import EmptyState from "../components/EmptyState";
import useApiData from "../hooks/useApiData";
import { getStoredUser, initials, isAdmin } from "../utils/api";
import { fNumber } from "../utils/formatNumber";

export default function Profile() {
  const user = getStoredUser() || {};
  const { data: stats } = useApiData("/api/dashboard", {});
  const { data: sports } = useApiData("/api/sportTypes");

  const facts = [
    { icon: "eva:people-fill", label: "Members", value: fNumber(stats.membersCount || 0), to: "/dashboard/members" },
    { icon: "mdi:whistle", label: "Trainers", value: fNumber(stats.trainersCount || 0), to: "/dashboard/trainers" },
    { icon: "eva:grid-fill", label: "Sport types", value: fNumber(sports.length), to: "/dashboard/sportType" },
    { icon: "eva:trending-up-fill", label: "Total income", value: `${fNumber(stats.totalIncome || 0)} DHS`, to: "/dashboard/payment" },
  ];

  return (
    <Page title="Profile | Pocket Gym">
      <Container maxWidth="lg">
        <PageHeader title="Profile" subtitle="Your account and a snapshot of the gym" />
        <Grid container spacing={3}>
          <Grid item xs={12} md={4}>
            <Card sx={{ p: 4, textAlign: "center" }}>
              <Avatar sx={{ width: 96, height: 96, mx: "auto", mb: 2, fontSize: 36, bgcolor: "primary.main", color: "common.white" }}>
                {initials(user.username)}
              </Avatar>
              <Typography variant="h5">{user.username}</Typography>
              <Typography variant="body2" sx={{ color: "text.secondary", mb: 2 }}>
                {user.email}
              </Typography>
              <Label color={isAdmin(user) ? "info" : "default"}>{isAdmin(user) ? "Administrator" : "Receptionist"}</Label>
              <Divider sx={{ my: 3 }} />
              <Button
                fullWidth
                variant="outlined"
                component={RouterLink}
                to="/dashboard/settings"
                startIcon={<Iconify icon="eva:lock-outline" />}
              >
                Change password
              </Button>
            </Card>
          </Grid>

          <Grid item xs={12} md={8}>
            <Stack spacing={3}>
              <Card>
                <CardHeader title="Gym at a glance" />
                <Grid container sx={{ p: 2 }}>
                  {facts.map((fact) => (
                    <Grid key={fact.label} item xs={6} sm={3}>
                      <Box
                        component={RouterLink}
                        to={fact.to}
                        sx={{
                          display: "block",
                          p: 2,
                          borderRadius: 1.5,
                          textAlign: "center",
                          color: "inherit",
                          textDecoration: "none",
                          "&:hover": { bgcolor: "action.hover" },
                        }}
                      >
                        <Iconify icon={fact.icon} width={28} height={28} sx={{ color: "primary.main", mb: 1 }} />
                        <Typography variant="h5">{fact.value}</Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          {fact.label}
                        </Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              </Card>

              <Card>
                <CardHeader title="Sports offered" />
                {sports.length === 0 ? (
                  <EmptyState
                    compact
                    icon="eva:grid-outline"
                    title="No sport types yet"
                    action={
                      <Button component={RouterLink} to="/dashboard/sportType" variant="outlined">
                        Add sport types
                      </Button>
                    }
                  />
                ) : (
                  <Stack direction="row" spacing={1} sx={{ p: 3, flexWrap: "wrap", rowGap: 1 }}>
                    {sports.map((s) => (
                      <Chip key={s._id} label={s.name} icon={<Iconify icon="mdi:dumbbell" width={18} height={18} />} />
                    ))}
                  </Stack>
                )}
              </Card>
            </Stack>
          </Grid>
        </Grid>
      </Container>
    </Page>
  );
}
