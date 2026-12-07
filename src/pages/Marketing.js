import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Box,
  Button,
  Card,
  Chip,
  Container,
  Grid,
  MenuItem,
  Rating,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import FormDialog from "../components/FormDialog";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import { api, errorMessage } from "../utils/api";

const TYPES = ["promotion", "renewal", "win_back", "birthday", "survey", "announcement"];
const CHANNELS = ["whatsapp", "sms", "email", "push"];
const AUDIENCES = ["all_active", "expiring_soon", "expired", "inactive_30d", "birthday_today"];

export default function Marketing() {
  const { enqueueSnackbar } = useSnackbar();
  const [tab, setTab] = useState("campaigns");
  const [campaigns, setCampaigns] = useState([]);
  const [retention, setRetention] = useState(null);
  const [surveys, setSurveys] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [campOpen, setCampOpen] = useState(false);
  const [campForm, setCampForm] = useState({
    name: "",
    type: "promotion",
    channel: "whatsapp",
    audience: "all_active",
    subject: "",
    messageTemplate: "Hi {{name}}, we miss you at the gym! Renew or book a class this week.",
  });

  const [loyaltyOpen, setLoyaltyOpen] = useState(false);
  const [loyaltyForm, setLoyaltyForm] = useState({ member: "", points: 50, type: "earn", reason: "Referral / Attendance Milestone" });

  const [replyOpen, setReplyOpen] = useState(false);
  const [activeSurvey, setActiveSurvey] = useState(null);
  const [replyText, setReplyText] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, rRes, sRes, aRes] = await Promise.all([
        Axios.get(api("/api/marketing/campaigns")),
        Axios.get(api("/api/marketing/retention")),
        Axios.get(api("/api/marketing/surveys")),
        Axios.get(api("/api/marketing/analytics")),
      ]);
      setCampaigns(cRes.data || []);
      setRetention(rRes.data || null);
      setSurveys(sRes.data || []);
      setAnalytics(aRes.data || null);
      Axios.get(api("/api/members"))
        .then((m) => setMembers(m.data || []))
        .catch(() => {});
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not load marketing data"), { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [enqueueSnackbar]);

  useEffect(() => {
    load();
  }, [load]);

  const createCampaign = async () => {
    await Axios.post(api("/api/marketing/campaigns"), campForm);
    setCampOpen(false);
    enqueueSnackbar("Campaign draft created", { variant: "success" });
    load();
  };

  const sendCampaign = async (c) => {
    try {
      const { data } = await Axios.post(api(`/api/marketing/campaigns/${c._id}/send`));
      enqueueSnackbar(`Sent to ${data.stats?.sent || 0} consented members (skipped ${data.stats?.skippedNoConsent || 0} opt-outs)`, {
        variant: "success",
      });
      load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not send campaign"), { variant: "error" });
    }
  };

  const submitLoyalty = async () => {
    await Axios.post(api("/api/marketing/loyalty"), loyaltyForm);
    setLoyaltyOpen(false);
    enqueueSnackbar("Loyalty points updated", { variant: "success" });
    load();
  };

  const submitReply = async () => {
    await Axios.patch(api(`/api/marketing/surveys/${activeSurvey._id}/reply`), { staffReply: replyText, reviewRequested: true });
    setReplyOpen(false);
    enqueueSnackbar("Survey response saved", { variant: "success" });
    load();
  };

  return (
    <Page title="Marketing & Retention | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Marketing & Member Retention"
          subtitle="Consent-compliant WhatsApp/SMS/email campaigns, win-back triggers, loyalty points and NPS surveys"
          actions={
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" startIcon={<Iconify icon="eva:award-fill" />} onClick={() => setLoyaltyOpen(true)}>
                Loyalty points
              </Button>
              <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setCampOpen(true)}>
                New campaign
              </Button>
            </Stack>
          }
        />

        {analytics && (
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Campaigns sent" value={analytics.sentCount} icon="eva:paper-plane-fill" color="primary" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Messages delivered" value={analytics.totalSent} icon="eva:checkmark-circle-2-fill" color="success" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Avg rating" value={`${analytics.avgRating || 0}/5`} icon="eva:star-fill" color="warning" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="NPS score" value={analytics.nps} icon="eva:heart-fill" color="info" />
            </Grid>
          </Grid>
        )}

        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab value="campaigns" label="Campaigns" />
          <Tab value="retention" label="Retention & Win-Back" />
          <Tab value="loyalty" label="Loyalty & Referrals" />
          <Tab value="surveys" label="Feedback & Surveys" />
        </Tabs>

        {tab === "campaigns" && (
          <EntityTable
            columns={[
              { id: "name", label: "Campaign", render: (r) => <Typography variant="subtitle2">{r.name}</Typography> },
              { id: "type", label: "Type", render: (r) => <Chip size="small" label={r.type?.replace("_", " ")} /> },
              { id: "channel", label: "Channel", render: (r) => r.channel?.toUpperCase() },
              { id: "audience", label: "Audience", render: (r) => r.audience?.replace("_", " ") },
              { id: "status", label: "Status", render: (r) => <Label color={r.status === "sent" ? "success" : "default"}>{r.status}</Label> },
              {
                id: "stats",
                label: "Delivery & Consent",
                render: (r) =>
                  r.status === "sent"
                    ? `${r.stats?.sent || 0} sent / ${r.stats?.skippedNoConsent || 0} opt-out skipped`
                    : "Ready to dispatch",
              },
            ]}
            rows={campaigns}
            loading={loading}
            searchText={(r) => `${r.name} ${r.type} ${r.channel}`}
            renderActions={(r) => (
              <Stack direction="row" spacing={1} justifyContent="flex-end">
                <Button size="small" variant="contained" onClick={() => sendCampaign(r)}>
                  {r.status === "sent" ? "Resend" : "Send now"}
                </Button>
              </Stack>
            )}
          />
        )}

        {tab === "retention" && retention && (
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 1.5 }}>
                  Inactive Members (21+ Days No Visit): {retention.inactiveCount}
                </Typography>
                <Stack spacing={1}>
                  {(retention.inactive || []).slice(0, 15).map((item) => (
                    <Stack key={item.member._id} direction="row" justifyContent="space-between" sx={{ py: 0.75, borderBottom: "1px dashed", borderColor: "divider" }}>
                      <Box>
                        <Typography variant="subtitle2">
                          {item.member.firstName} {item.member.lastName}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {item.plan} · Last visit: {item.lastVisit || "Never"}
                        </Typography>
                      </Box>
                      <Label color="warning">Win-back due</Label>
                    </Stack>
                  ))}
                  {!(retention.inactive || []).length && <Typography color="text.secondary">All active members visited recently.</Typography>}
                </Stack>
              </Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 1.5 }}>
                  Birthdays Today ({retention.birthdaysToday?.length || 0}) & Renewals Due ({retention.expiringCount || 0})
                </Typography>
                <Stack spacing={1}>
                  {(retention.birthdaysToday || []).map((m) => (
                    <Stack key={m._id} direction="row" justifyContent="space-between">
                      <Typography>
                        {m.firstName} {m.lastName} ({m.memberCode})
                      </Typography>
                      <Label color="success">Birthday</Label>
                    </Stack>
                  ))}
                  {!(retention.birthdaysToday || []).length && (
                    <Typography color="text.secondary">No member birthdays today.</Typography>
                  )}
                </Stack>
              </Card>
            </Grid>
          </Grid>
        )}

        {tab === "loyalty" && (
          <Card sx={{ p: 3 }}>
            <Typography variant="h6" sx={{ mb: 2 }}>
              Loyalty Points Leaderboard
            </Typography>
            <Stack spacing={1.2}>
              {(retention?.loyaltyLeaders || []).map((m) => (
                <Stack key={m._id} direction="row" justifyContent="space-between" sx={{ py: 0.75, borderBottom: "1px dashed", borderColor: "divider" }}>
                  <Typography>
                    {m.firstName} {m.lastName} ({m.memberCode})
                  </Typography>
                  <Label color="primary">{m.loyaltyPoints} pts</Label>
                </Stack>
              ))}
              {!(retention?.loyaltyLeaders || []).length && <Typography color="text.secondary">No loyalty points awarded yet.</Typography>}
            </Stack>
          </Card>
        )}

        {tab === "surveys" && (
          <EntityTable
            columns={[
              {
                id: "member",
                label: "Member",
                render: (r) => (r.member ? `${r.member.firstName} ${r.member.lastName}` : "Member"),
              },
              { id: "rating", label: "Rating", render: (r) => <Rating value={r.rating} readOnly size="small" /> },
              { id: "npsScore", label: "NPS", render: (r) => (typeof r.npsScore === "number" ? `${r.npsScore}/10` : "—") },
              { id: "category", label: "Category" },
              { id: "comment", label: "Feedback" },
              { id: "status", label: "Status", render: (r) => <Label color={r.status === "reviewed" ? "success" : "warning"}>{r.status}</Label> },
            ]}
            rows={surveys}
            loading={loading}
            searchText={(r) => `${r.comment || ""} ${r.category || ""}`}
            renderActions={(r) => (
              <Button
                size="small"
                onClick={() => {
                  setActiveSurvey(r);
                  setReplyText(r.staffReply || "");
                  setReplyOpen(true);
                }}
              >
                Reply
              </Button>
            )}
          />
        )}

        <FormDialog open={campOpen} onClose={() => setCampOpen(false)} title="Create Campaign" onSubmit={createCampaign} submitLabel="Save Campaign">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Campaign Name" value={campForm.name} onChange={(e) => setCampForm({ ...campForm, name: e.target.value })} required />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField select fullWidth label="Type" value={campForm.type} onChange={(e) => setCampForm({ ...campForm, type: e.target.value })}>
                {TYPES.map((t) => (
                  <MenuItem key={t} value={t}>
                    {t.replace("_", " ")}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select fullWidth label="Channel" value={campForm.channel} onChange={(e) => setCampForm({ ...campForm, channel: e.target.value })}>
                {CHANNELS.map((c) => (
                  <MenuItem key={c} value={c}>
                    {c.toUpperCase()}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <TextField select label="Target Audience" value={campForm.audience} onChange={(e) => setCampForm({ ...campForm, audience: e.target.value })}>
              {AUDIENCES.map((a) => (
                <MenuItem key={a} value={a}>
                  {a.replace("_", " ")}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              multiline
              minRows={3}
              label="Message Template"
              value={campForm.messageTemplate}
              onChange={(e) => setCampForm({ ...campForm, messageTemplate: e.target.value })}
              required
            />
          </Stack>
        </FormDialog>

        <FormDialog open={loyaltyOpen} onClose={() => setLoyaltyOpen(false)} title="Adjust Loyalty Points" onSubmit={submitLoyalty} submitLabel="Apply Points">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField select label="Member" value={loyaltyForm.member} onChange={(e) => setLoyaltyForm({ ...loyaltyForm, member: e.target.value })} required>
              {members.map((m) => (
                <MenuItem key={m._id} value={m._id}>
                  {m.firstName} {m.lastName} ({m.loyaltyPoints || 0} pts)
                </MenuItem>
              ))}
            </TextField>
            <Stack direction="row" spacing={2}>
              <TextField select fullWidth label="Action" value={loyaltyForm.type} onChange={(e) => setLoyaltyForm({ ...loyaltyForm, type: e.target.value })}>
                <MenuItem value="earn">Award points</MenuItem>
                <MenuItem value="redeem">Redeem points</MenuItem>
              </TextField>
              <TextField fullWidth type="number" label="Points" value={loyaltyForm.points} onChange={(e) => setLoyaltyForm({ ...loyaltyForm, points: Number(e.target.value) })} />
            </Stack>
            <TextField label="Reason" value={loyaltyForm.reason} onChange={(e) => setLoyaltyForm({ ...loyaltyForm, reason: e.target.value })} />
          </Stack>
        </FormDialog>

        <FormDialog open={replyOpen} onClose={() => setReplyOpen(false)} title="Respond to Member Feedback" onSubmit={submitReply} submitLabel="Save Reply">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField multiline minRows={3} label="Staff Reply" value={replyText} onChange={(e) => setReplyText(e.target.value)} required />
          </Stack>
        </FormDialog>
      </Container>
    </Page>
  );
}
