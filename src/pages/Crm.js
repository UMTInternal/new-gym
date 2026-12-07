import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Box,
  Button,
  Card,
  Checkbox,
  Chip,
  Container,
  FormControlLabel,
  Grid,
  MenuItem,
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
import ConfirmDialog from "../components/ConfirmDialog";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import { fDay, fMoney } from "../sections/memberships/membershipUtils";
import { api, can, errorMessage } from "../utils/api";

const SOURCES = ["website", "social", "walk_in", "call", "referral", "campaign", "other"];
const STAGES = ["new", "contacted", "qualified", "trial_booked", "negotiation", "converted", "lost"];
const LOST_REASONS = ["price", "location", "timing", "joined_competitor", "not_interested", "unreachable", "other"];
const CHANNELS = ["call", "whatsapp", "sms", "email", "in_person"];

const stageColor = (stage) => {
  if (stage === "converted") return "success";
  if (stage === "lost") return "error";
  if (stage === "trial_booked" || stage === "negotiation") return "warning";
  if (stage === "qualified") return "info";
  return "default";
};

const EMPTY_LEAD = {
  name: "",
  phone: "",
  email: "",
  source: "walk_in",
  campaign: "",
  stage: "new",
  interest: "",
  budget: "",
  notes: "",
  lostReason: "",
  consent: { whatsapp: true, sms: true, email: true, call: true },
};

export default function Crm() {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("crm.manage");
  const [tab, setTab] = useState("pipeline");
  const [leads, setLeads] = useState([]);
  const [perf, setPerf] = useState(null);
  const [targets, setTargets] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [staffUsers, setStaffUsers] = useState([]);
  const [stageFilter, setStageFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const [leadOpen, setLeadOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_LEAD);

  const [followOpen, setFollowOpen] = useState(false);
  const [activeLead, setActiveLead] = useState(null);
  const [followForm, setFollowForm] = useState({ channel: "call", note: "", outcome: "", nextFollowUpAt: "" });

  const [trialOpen, setTrialOpen] = useState(false);
  const [trialForm, setTrialForm] = useState({ date: "", trainer: "", notes: "" });

  const [targetOpen, setTargetOpen] = useState(false);
  const [targetForm, setTargetForm] = useState({ user: "", targetLeads: 20, targetConversions: 5, targetRevenue: 50000 });

  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (stageFilter) params.stage = stageFilter;
      if (sourceFilter) params.source = sourceFilter;
      const [leadsRes, perfRes, targetsRes] = await Promise.all([
        Axios.get(api("/api/crm/leads"), { params }),
        Axios.get(api("/api/crm/performance")),
        Axios.get(api("/api/crm/targets")),
      ]);
      setLeads(leadsRes.data || []);
      setPerf(perfRes.data || null);
      setTargets(targetsRes.data || []);

      const [trRes, brRes] = await Promise.allSettled([
        Axios.get(api("/api/trainers")),
        Axios.get(api("/api/branches")),
      ]);
      if (trRes.status === "fulfilled") setTrainers(trRes.value.data || []);
      if (brRes.status === "fulfilled") setBranches(brRes.value.data || []);
      if (can("staff.manage")) {
        Axios.get(api("/api/users"))
          .then((r) => setStaffUsers(r.data || []))
          .catch(() => {});
      }
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not load CRM data"), { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [stageFilter, sourceFilter, enqueueSnackbar]);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_LEAD);
    setLeadOpen(true);
  };

  const openEdit = (lead) => {
    setEditing(lead);
    setForm({
      name: lead.name || "",
      phone: lead.phone || "",
      email: lead.email || "",
      source: lead.source || "walk_in",
      campaign: lead.campaign || "",
      stage: lead.stage || "new",
      interest: lead.interest || "",
      budget: lead.budget || "",
      notes: lead.notes || "",
      lostReason: lead.lostReason || "",
      branch: lead.branch?._id || "",
      assignedTo: lead.assignedTo?._id || "",
      consent: lead.consent || { whatsapp: true, sms: true, email: true, call: true },
    });
    setLeadOpen(true);
  };

  const saveLead = async () => {
    const payload = { ...form, budget: form.budget ? Number(form.budget) : undefined };
    if (editing) await Axios.patch(api(`/api/crm/leads/${editing._id}`), payload);
    else await Axios.post(api("/api/crm/leads"), payload);
    setLeadOpen(false);
    enqueueSnackbar(editing ? "Lead updated" : "Lead added", { variant: "success" });
    load();
  };

  const submitFollowUp = async () => {
    await Axios.post(api(`/api/crm/leads/${activeLead._id}/follow-up`), followForm);
    setFollowOpen(false);
    enqueueSnackbar("Follow-up logged", { variant: "success" });
    load();
  };

  const submitTrial = async () => {
    await Axios.post(api(`/api/crm/leads/${activeLead._id}/trial`), trialForm);
    setTrialOpen(false);
    enqueueSnackbar("Trial session booked", { variant: "success" });
    load();
  };

  const convertLead = async (lead) => {
    try {
      await Axios.post(api(`/api/crm/leads/${lead._id}/convert`), { conversionValue: lead.budget || 0 });
      enqueueSnackbar(`${lead.name} converted to member`, { variant: "success" });
      load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not convert lead"), { variant: "error" });
    }
  };

  const rescoreLead = async (lead) => {
    try {
      const { data } = await Axios.post(api(`/api/crm/leads/${lead._id}/ai-score`));
      enqueueSnackbar(`AI Lead Score: ${data.score}/100 — ${data.aiNextBestAction}`, { variant: "info" });
      load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not score lead"), { variant: "error" });
    }
  };

  const saveTarget = async () => {
    await Axios.post(api("/api/crm/targets"), targetForm);
    setTargetOpen(false);
    enqueueSnackbar("Sales target saved", { variant: "success" });
    load();
  };

  const columns = [
    {
      id: "name",
      label: "Lead",
      render: (r) => (
        <Box>
          <Typography variant="subtitle2">{r.name}</Typography>
          <Typography variant="caption" color="text.secondary">
            {r.phone} {r.email ? `· ${r.email}` : ""}
          </Typography>
        </Box>
      ),
    },
    { id: "source", label: "Source", render: (r) => <Chip size="small" label={r.source?.replace("_", " ")} /> },
    { id: "stage", label: "Stage", render: (r) => <Label color={stageColor(r.stage)}>{r.stage?.replace("_", " ")}</Label> },
    {
      id: "score",
      label: "AI Score",
      render: (r) => (
        <Box>
          <Label color={r.score >= 70 ? "success" : "warning"}>{r.score}/100</Label>
          <Typography variant="caption" display="block" color="text.secondary" sx={{ maxWidth: 220 }} noWrap>
            {r.aiNextBestAction}
          </Typography>
        </Box>
      ),
    },
    {
      id: "followUps",
      label: "Follow-ups",
      render: (r) => `${r.followUps?.length || 0}${r.nextFollowUpAt ? ` · Next ${fDay(r.nextFollowUpAt)}` : ""}`,
    },
  ];

  return (
    <Page title="Sales & CRM | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Sales & Lead Management (CRM)"
          subtitle="Lead pipeline, source tracking, consent-checked outreach, trial bookings and sales targets"
          actions={
            canManage && (
              <Stack direction="row" spacing={1}>
                {tab === "targets" && (
                  <Button variant="outlined" startIcon={<Iconify icon="eva:flag-fill" />} onClick={() => setTargetOpen(true)}>
                    Set target
                  </Button>
                )}
                <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={openAdd}>
                  Add lead
                </Button>
              </Stack>
            )
          }
        />

        {perf && (
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Total leads" value={perf.totalLeads} icon="eva:people-fill" color="primary" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Trials booked" value={perf.trialsBooked || 0} icon="eva:calendar-fill" color="info" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Conversions" value={perf.convertedLeads || 0} icon="eva:checkmark-circle-2-fill" color="success" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Conversion rate" value={`${perf.conversionRate || 0}%`} icon="eva:trending-up-fill" color="warning" />
            </Grid>
          </Grid>
        )}

        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab value="pipeline" label="Leads Pipeline" />
          <Tab value="targets" label="Sales Targets & Staff" />
          <Tab value="sources" label="Sources & Lost Reasons" />
        </Tabs>

        {tab === "pipeline" && (
          <>
            <Card sx={{ p: 2, mb: 2 }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField
                  select
                  size="small"
                  label="Stage"
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value)}
                  sx={{ minWidth: 180 }}
                >
                  <MenuItem value="">All stages</MenuItem>
                  {STAGES.map((s) => (
                    <MenuItem key={s} value={s}>
                      {s.replace("_", " ")}
                    </MenuItem>
                  ))}
                </TextField>
                <TextField
                  select
                  size="small"
                  label="Source"
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  sx={{ minWidth: 180 }}
                >
                  <MenuItem value="">All sources</MenuItem>
                  {SOURCES.map((s) => (
                    <MenuItem key={s} value={s}>
                      {s.replace("_", " ")}
                    </MenuItem>
                  ))}
                </TextField>
              </Stack>
            </Card>

            <EntityTable
              columns={columns}
              rows={leads}
              loading={loading}
              searchText={(r) => `${r.name} ${r.phone} ${r.email || ""} ${r.source} ${r.stage}`}
              searchPlaceholder="Search lead name, phone, source..."
              renderActions={
                canManage
                  ? (r) => (
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                        <Button
                          size="small"
                          onClick={() => {
                            setActiveLead(r);
                            setFollowForm({ channel: "call", note: "", outcome: "", nextFollowUpAt: "" });
                            setFollowOpen(true);
                          }}
                        >
                          Follow-up
                        </Button>
                        <Button
                          size="small"
                          onClick={() => {
                            setActiveLead(r);
                            setTrialForm({ date: new Date(Date.now() + 86400000).toISOString().slice(0, 16), trainer: "", notes: "" });
                            setTrialOpen(true);
                          }}
                        >
                          Trial
                        </Button>
                        <Button size="small" onClick={() => rescoreLead(r)}>
                          AI Score
                        </Button>
                        {r.stage !== "converted" && (
                          <Button size="small" color="success" onClick={() => convertLead(r)}>
                            Convert
                          </Button>
                        )}
                        <Button size="small" onClick={() => openEdit(r)}>
                          Edit
                        </Button>
                        <Button size="small" color="error" onClick={() => setDeleting(r)}>
                          Delete
                        </Button>
                      </Stack>
                    )
                  : undefined
              }
            />
          </>
        )}

        {tab === "targets" && (
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  Staff Performance
                </Typography>
                <Stack spacing={1.5}>
                  {(perf?.byStaff || []).map((st) => (
                    <Stack key={st.userId || st.username} direction="row" justifyContent="space-between" sx={{ py: 1, borderBottom: "1px dashed", borderColor: "divider" }}>
                      <Typography variant="subtitle2">{st.username || "Unassigned"}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {st.leads} leads · {st.converted} converted · {fMoney(st.revenue || 0)}
                      </Typography>
                    </Stack>
                  ))}
                  {!(perf?.byStaff || []).length && <Typography color="text.secondary">No staff assignments recorded yet.</Typography>}
                </Stack>
              </Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  Monthly Targets
                </Typography>
                <Stack spacing={1.5}>
                  {targets.map((t) => (
                    <Stack key={t._id} direction="row" justifyContent="space-between" sx={{ py: 1, borderBottom: "1px dashed", borderColor: "divider" }}>
                      <Typography variant="subtitle2">
                        {t.user?.username || "Staff"} ({t.month})
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        Leads: {t.targetLeads} · Conv: {t.targetConversions} · Rev: {fMoney(t.targetRevenue)}
                      </Typography>
                    </Stack>
                  ))}
                  {!targets.length && <Typography color="text.secondary">No targets configured for this month.</Typography>}
                </Stack>
              </Card>
            </Grid>
          </Grid>
        )}

        {tab === "sources" && (
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  Leads by Source
                </Typography>
                <Stack spacing={1}>
                  {(perf?.bySource || []).map((x) => (
                    <Stack key={x.source} direction="row" justifyContent="space-between">
                      <Typography>{x.source?.replace("_", " ")}</Typography>
                      <Label color="info">{x.count}</Label>
                    </Stack>
                  ))}
                </Stack>
              </Card>
            </Grid>
            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  Lost-Lead Reasons
                </Typography>
                <Stack spacing={1}>
                  {(perf?.lostReasons || []).map((x) => (
                    <Stack key={x.reason} direction="row" justifyContent="space-between">
                      <Typography>{x.reason?.replace("_", " ")}</Typography>
                      <Label color="error">{x.count}</Label>
                    </Stack>
                  ))}
                  {!(perf?.lostReasons || []).length && <Typography color="text.secondary">No lost leads logged.</Typography>}
                </Stack>
              </Card>
            </Grid>
          </Grid>
        )}

        <FormDialog open={leadOpen} onClose={() => setLeadOpen(false)} title={editing ? "Edit Lead" : "New Lead"} onSubmit={saveLead}>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField fullWidth label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
              <TextField fullWidth label="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField select fullWidth label="Source" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                {SOURCES.map((s) => (
                  <MenuItem key={s} value={s}>
                    {s.replace("_", " ")}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select fullWidth label="Stage" value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}>
                {STAGES.map((s) => (
                  <MenuItem key={s} value={s}>
                    {s.replace("_", " ")}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            {form.stage === "lost" && (
              <TextField select label="Lost reason" value={form.lostReason} onChange={(e) => setForm({ ...form, lostReason: e.target.value })}>
                {LOST_REASONS.map((r) => (
                  <MenuItem key={r} value={r}>
                    {r.replace("_", " ")}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField fullWidth label="Interest / Goal" value={form.interest} onChange={(e) => setForm({ ...form, interest: e.target.value })} />
              <TextField fullWidth type="number" label="Expected Value" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
            </Stack>
            {branches.length > 0 && (
              <TextField select label="Branch" value={form.branch || ""} onChange={(e) => setForm({ ...form, branch: e.target.value })}>
                <MenuItem value="">Main / Unassigned</MenuItem>
                {branches.map((b) => (
                  <MenuItem key={b._id} value={b._id}>
                    {b.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <Stack direction="row" flexWrap="wrap" gap={1}>
              {["whatsapp", "sms", "email", "call"].map((ch) => (
                <FormControlLabel
                  key={ch}
                  control={
                    <Checkbox
                      checked={form.consent?.[ch] !== false}
                      onChange={(e) => setForm({ ...form, consent: { ...form.consent, [ch]: e.target.checked } })}
                    />
                  }
                  label={`Consent: ${ch.toUpperCase()}`}
                />
              ))}
            </Stack>
            <TextField multiline minRows={2} label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Stack>
        </FormDialog>

        <FormDialog open={followOpen} onClose={() => setFollowOpen(false)} title={`Follow-up: ${activeLead?.name || ""}`} onSubmit={submitFollowUp} submitLabel="Log Follow-up">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField select label="Channel" value={followForm.channel} onChange={(e) => setFollowForm({ ...followForm, channel: e.target.value })}>
              {CHANNELS.map((c) => (
                <MenuItem key={c} value={c}>
                  {c.toUpperCase()}
                </MenuItem>
              ))}
            </TextField>
            <TextField multiline minRows={3} label="Notes" value={followForm.note} onChange={(e) => setFollowForm({ ...followForm, note: e.target.value })} required />
            <TextField label="Outcome" value={followForm.outcome} onChange={(e) => setFollowForm({ ...followForm, outcome: e.target.value })} />
            <TextField
              type="date"
              label="Next Follow-Up Date"
              InputLabelProps={{ shrink: true }}
              value={followForm.nextFollowUpAt}
              onChange={(e) => setFollowForm({ ...followForm, nextFollowUpAt: e.target.value })}
            />
          </Stack>
        </FormDialog>

        <FormDialog open={trialOpen} onClose={() => setTrialOpen(false)} title={`Book Trial: ${activeLead?.name || ""}`} onSubmit={submitTrial} submitLabel="Book Trial">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              type="datetime-local"
              label="Trial Date & Time"
              InputLabelProps={{ shrink: true }}
              value={trialForm.date}
              onChange={(e) => setTrialForm({ ...trialForm, date: e.target.value })}
              required
            />
            <TextField select label="Trainer" value={trialForm.trainer} onChange={(e) => setTrialForm({ ...trialForm, trainer: e.target.value })}>
              <MenuItem value="">Any available trainer</MenuItem>
              {trainers.map((t) => (
                <MenuItem key={t._id} value={t._id}>
                  {t.firstName} {t.lastName}
                </MenuItem>
              ))}
            </TextField>
            <TextField multiline minRows={2} label="Trial notes" value={trialForm.notes} onChange={(e) => setTrialForm({ ...trialForm, notes: e.target.value })} />
          </Stack>
        </FormDialog>

        <FormDialog open={targetOpen} onClose={() => setTargetOpen(false)} title="Set Monthly Sales Target" onSubmit={saveTarget} submitLabel="Save Target">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField select label="Staff Member" value={targetForm.user} onChange={(e) => setTargetForm({ ...targetForm, user: e.target.value })} required>
              {staffUsers.map((u) => (
                <MenuItem key={u._id} value={u._id}>
                  {u.username}
                </MenuItem>
              ))}
            </TextField>
            <TextField type="number" label="Target Leads" value={targetForm.targetLeads} onChange={(e) => setTargetForm({ ...targetForm, targetLeads: Number(e.target.value) })} />
            <TextField type="number" label="Target Conversions" value={targetForm.targetConversions} onChange={(e) => setTargetForm({ ...targetForm, targetConversions: Number(e.target.value) })} />
            <TextField type="number" label="Target Revenue" value={targetForm.targetRevenue} onChange={(e) => setTargetForm({ ...targetForm, targetRevenue: Number(e.target.value) })} />
          </Stack>
        </FormDialog>

        <ConfirmDialog
          open={Boolean(deleting)}
          onClose={() => setDeleting(null)}
          title="Delete Lead"
          message={`Delete lead "${deleting?.name}" permanently?`}
          onConfirm={async () => {
            await Axios.delete(api(`/api/crm/leads/${deleting._id}`));
            setDeleting(null);
            enqueueSnackbar("Lead deleted", { variant: "success" });
            load();
          }}
        />
      </Container>
    </Page>
  );
}
