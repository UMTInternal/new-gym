import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Container,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import { fMoney } from "../sections/memberships/membershipUtils";
import { api, can, errorMessage } from "../utils/api";

export default function AiInsights() {
  const { enqueueSnackbar } = useSnackbar();
  const [insights, setInsights] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [memberId, setMemberId] = useState("");
  const [goal, setGoal] = useState("Fat loss & strength conditioning");
  const [daysPerWeek, setDaysPerWeek] = useState(4);
  const [draft, setDraft] = useState(null);
  const [drafting, setDrafting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [insRes, memRes] = await Promise.all([
        Axios.get(api("/api/assistant/insights")),
        Axios.get(api("/api/members")).catch(() => ({ data: [] })),
      ]);
      setInsights(insRes.data || null);
      setMembers(memRes.data || []);
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not load AI insights"), { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [enqueueSnackbar]);

  useEffect(() => {
    load();
  }, [load]);

  const generateDraft = async () => {
    setDrafting(true);
    try {
      const { data } = await Axios.post(api("/api/assistant/draft-workout"), {
        member: memberId || undefined,
        goal,
        daysPerWeek: Number(daysPerWeek),
      });
      setDraft(data);
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not generate workout draft"), { variant: "error" });
    } finally {
      setDrafting(false);
    }
  };

  const approveDraft = async () => {
    if (!memberId) {
      enqueueSnackbar("Select a member first to assign & approve the workout plan", { variant: "warning" });
      return;
    }
    try {
      await Axios.post(api("/api/assistant/approve-workout"), { member: memberId, workoutPlan: draft });
      enqueueSnackbar("Workout plan reviewed, approved and published to Member Portal", { variant: "success" });
      setDraft(null);
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not approve workout plan"), { variant: "error" });
    }
  };

  const fc = insights?.revenueForecast || {};

  return (
    <Page title="AI Insights & Copilots | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="AI-Powered Insights & Coaching Drafts"
          subtitle="Churn-risk prediction, 30/90-day revenue forecast, lead scoring and trainer-reviewed workout drafts"
          actions={
            <Button variant="outlined" startIcon={<Iconify icon="eva:refresh-fill" />} onClick={load}>
              Refresh telemetry
            </Button>
          }
        />

        {insights?.aiDisclosure && (
          <Alert severity="info" sx={{ mb: 3 }}>
            {insights.aiDisclosure}
          </Alert>
        )}

        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={6} md={3}>
            <StatCard label="Churn alerts" value={insights?.churnRisks?.length || 0} icon="eva:alert-triangle-fill" color="error" />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <StatCard label="Renewals due (14d)" value={insights?.renewalAlertsCount || 0} icon="eva:clock-fill" color="warning" />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <StatCard label="Projected 30-day revenue" value={fMoney(fc.projected30Days || 0)} icon="eva:trending-up-fill" color="success" />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <StatCard label="Projected 90-day revenue" value={fMoney(fc.projected90Days || 0)} icon="eva:bar-chart-2-fill" color="primary" />
          </Grid>
        </Grid>

        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={12} md={7}>
            <Card sx={{ p: 3, height: "100%" }}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                AI Workout Plan Drafter (Human Review Required)
              </Typography>
              <Stack spacing={2}>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <TextField select fullWidth label="Member" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
                    <MenuItem value="">Select member...</MenuItem>
                    {members.map((m) => (
                      <MenuItem key={m._id} value={m._id}>
                        {m.firstName} {m.lastName} ({m.memberCode})
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    type="number"
                    label="Days / Week"
                    value={daysPerWeek}
                    onChange={(e) => setDaysPerWeek(e.target.value)}
                    sx={{ minWidth: 140 }}
                    inputProps={{ min: 2, max: 6 }}
                  />
                </Stack>
                <TextField label="Fitness Goal / Restrictions" value={goal} onChange={(e) => setGoal(e.target.value)} />
                <Stack direction="row" spacing={1}>
                  <Button variant="contained" disabled={drafting} onClick={generateDraft} startIcon={<Iconify icon="eva:flash-fill" />}>
                    {drafting ? "Drafting..." : "Generate AI Workout Draft"}
                  </Button>
                  {draft && (can("members.edit") || can("classes.manage")) && (
                    <Button variant="contained" color="success" onClick={approveDraft}>
                      Approve & Publish to Member
                    </Button>
                  )}
                </Stack>

                {draft && (
                  <Box sx={{ mt: 1, p: 2, borderRadius: 1.5, bgcolor: "background.neutral" }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                      <Typography variant="subtitle1">{draft.title}</Typography>
                      <Label color="warning">Pending Trainer Review</Label>
                    </Stack>
                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.5 }}>
                      {draft.disclaimer}
                    </Typography>
                    <Stack spacing={1}>
                      {(draft.sessions || []).map((s) => (
                        <Box key={s.day}>
                          <Typography variant="subtitle2">
                            {s.day} ({s.focus})
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {(s.exercises || []).join(" · ")}
                          </Typography>
                        </Box>
                      ))}
                    </Stack>
                  </Box>
                )}
              </Stack>
            </Card>
          </Grid>

          <Grid item xs={12} md={5}>
            <Card sx={{ p: 3, height: "100%" }}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Revenue Forecast Breakdown
              </Typography>
              <Stack spacing={1.5}>
                <Stack direction="row" justifyContent="space-between">
                  <Typography color="text.secondary">Month-to-date collected</Typography>
                  <Typography variant="subtitle2">{fMoney(fc.revenueMTD || 0)}</Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography color="text.secondary">Daily collection run-rate</Typography>
                  <Typography variant="subtitle2">{fMoney(fc.dailyRunRate || 0)} / day</Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography color="text.secondary">Expected renewal collections (30d)</Typography>
                  <Typography variant="subtitle2">{fMoney(fc.expectedRenewals30d || 0)}</Typography>
                </Stack>
                <Stack direction="row" justifyContent="space-between">
                  <Typography color="text.secondary">Scheduled instalments due (30d)</Typography>
                  <Typography variant="subtitle2">{fMoney(fc.scheduledInstalments30d || 0)}</Typography>
                </Stack>
              </Stack>
            </Card>
          </Grid>
        </Grid>

        <Card sx={{ p: 2, mb: 3 }}>
          <Typography variant="h6" sx={{ px: 1, py: 1 }}>
            Churn-Risk & Renewal Watchlist
          </Typography>
          <EntityTable
            columns={[
              {
                id: "memberName",
                label: "Member",
                render: (r) => (
                  <Box>
                    <Typography variant="subtitle2">{r.memberName}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {r.memberCode} · {r.planName}
                    </Typography>
                  </Box>
                ),
              },
              {
                id: "riskScore",
                label: "Risk Score",
                render: (r) => <Label color={r.riskLevel === "high" ? "error" : "warning"}>{r.riskScore}/100 ({r.riskLevel})</Label>,
              },
              { id: "daysToExpiry", label: "Days Left" },
              {
                id: "factors",
                label: "Signals",
                render: (r) => (
                  <Stack direction="row" spacing={0.5} flexWrap="wrap">
                    {(r.factors || []).map((f) => (
                      <Chip key={f} size="small" label={f} sx={{ mb: 0.5 }} />
                    ))}
                  </Stack>
                ),
              },
              { id: "suggestedAction", label: "Recommended Action" },
            ]}
            rows={insights?.churnRisks || []}
            getRowId={(r) => r.memberId}
            loading={loading}
            searchText={(r) => `${r.memberName} ${r.memberCode} ${r.suggestedAction}`}
          />
        </Card>
      </Container>
    </Page>
  );
}
