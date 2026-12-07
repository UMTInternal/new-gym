import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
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
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import { fDay } from "../sections/memberships/membershipUtils";
import { api, downloadFile, errorMessage, getStoredUser } from "../utils/api";

export default function AdminSecurity() {
  const { enqueueSnackbar } = useSnackbar();
  const [tab, setTab] = useState("audit");
  const [logs, setLogs] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);

  const [mfaData, setMfaData] = useState(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaEnabled, setMfaEnabled] = useState(Boolean(getStoredUser()?.mfaEnabled));

  const [hookOpen, setHookOpen] = useState(false);
  const [hookForm, setHookForm] = useState({ name: "", category: "payment", url: "", secret: "", events: "" });

  const [replyOpen, setReplyOpen] = useState(false);
  const [activeTicket, setActiveTicket] = useState(null);
  const [replyText, setReplyText] = useState("");

  const [restoreJson, setRestoreJson] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [logRes, hookRes, tickRes, setRes, meRes] = await Promise.allSettled([
        Axios.get(api("/api/admin/audit-logs")),
        Axios.get(api("/api/admin/webhooks")),
        Axios.get(api("/api/admin/support")),
        Axios.get(api("/api/settings")),
        Axios.get(api("/api/auth/me")),
      ]);
      if (logRes.status === "fulfilled") setLogs(logRes.value.data || []);
      if (hookRes.status === "fulfilled") setWebhooks(hookRes.value.data || []);
      if (tickRes.status === "fulfilled") setTickets(tickRes.value.data || []);
      if (setRes.status === "fulfilled") setSettings(setRes.value.data || null);
      if (meRes.status === "fulfilled") setMfaEnabled(Boolean(meRes.value.data?.mfaEnabled));
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not load security center"), { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [enqueueSnackbar]);

  useEffect(() => {
    load();
  }, [load]);

  const startMfaSetup = async () => {
    const { data } = await Axios.post(api("/api/auth/mfa/setup"));
    setMfaData(data);
    enqueueSnackbar("Secret generated — enter 6-digit TOTP code to verify", { variant: "info" });
  };

  const verifyMfa = async () => {
    try {
      await Axios.post(api("/api/auth/mfa/verify"), { code: mfaCode });
      setMfaEnabled(true);
      setMfaData(null);
      setMfaCode("");
      enqueueSnackbar("MFA enabled on your account", { variant: "success" });
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Verification failed"), { variant: "error" });
    }
  };

  const disableMfa = async () => {
    await Axios.post(api("/api/auth/mfa/disable"));
    setMfaEnabled(false);
    setMfaData(null);
    enqueueSnackbar("MFA disabled", { variant: "info" });
  };

  const saveSecurityPolicy = async () => {
    try {
      await Axios.patch(api("/api/settings"), { security: settings.security });
      enqueueSnackbar("Security & privacy policy saved", { variant: "success" });
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not save policy"), { variant: "error" });
    }
  };

  const runRetention = async () => {
    const { data } = await Axios.post(api("/api/admin/retention/run"));
    enqueueSnackbar(`Retention completed: purged ${data.purgedAuditLogs} audit logs & ${data.purgedAccessLogs} access logs`, {
      variant: "success",
    });
    load();
  };

  const createWebhook = async () => {
    const events = hookForm.events
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await Axios.post(api("/api/admin/webhooks"), { ...hookForm, events });
    setHookOpen(false);
    enqueueSnackbar("Webhook configured", { variant: "success" });
    load();
  };

  const testWebhook = async (hook) => {
    const { data } = await Axios.post(api(`/api/admin/webhooks/${hook._id}/test`));
    enqueueSnackbar(`Test ping status: ${data.delivery?.status || "sent"}`, { variant: "info" });
    load();
  };

  const submitTicketReply = async () => {
    await Axios.post(api(`/api/admin/support/${activeTicket._id}/reply`), { message: replyText, status: "resolved" });
    setReplyOpen(false);
    enqueueSnackbar("Reply sent & ticket updated", { variant: "success" });
    load();
  };

  const restoreFromText = async (dryRun) => {
    try {
      const parsed = JSON.parse(restoreJson);
      const { data } = await Axios.post(api("/api/admin/restore"), { ...parsed, dryRun });
      enqueueSnackbar(dryRun ? "Dry-run restore verified" : "Backup restored successfully", { variant: "success" });
      if (!dryRun) setRestoreJson("");
      console.info("Restore summary", data);
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Invalid backup JSON"), { variant: "error" });
    }
  };

  return (
    <Page title="Admin & Security | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="Admin, Security, Backups & Integrations"
          subtitle="Audit trail, password & privacy policies, optional TOTP MFA, JSON backup/restore, Excel exports & webhooks"
          actions={
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" startIcon={<Iconify icon="eva:download-fill" />} onClick={() => downloadFile("/api/admin/backup", "gym-backup.json")}>
                Download Backup
              </Button>
              {tab === "webhooks" && (
                <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setHookOpen(true)}>
                  Add Webhook
                </Button>
              )}
            </Stack>
          }
        />

        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
          <Tab value="audit" label="Activity Audit Logs" />
          <Tab value="security" label="MFA & Privacy Policy" />
          <Tab value="backup" label="Backup, Restore & Excel Export" />
          <Tab value="webhooks" label="API & Webhooks" />
          <Tab value="support" label={`Member Support (${tickets.filter((t) => t.status === "open").length})`} />
        </Tabs>

        {tab === "audit" && (
          <EntityTable
            columns={[
              { id: "createdAt", label: "Time", render: (r) => new Date(r.createdAt).toLocaleString() },
              { id: "actorName", label: "Actor" },
              { id: "method", label: "Method", render: (r) => <Label color="info">{r.method}</Label> },
              { id: "resource", label: "Module" },
              { id: "path", label: "Endpoint" },
              { id: "statusCode", label: "Status", render: (r) => <Label color={r.statusCode < 400 ? "success" : "error"}>{r.statusCode}</Label> },
            ]}
            rows={logs}
            loading={loading}
            searchText={(r) => `${r.actorName || ""} ${r.resource || ""} ${r.path || ""}`}
          />
        )}

        {tab === "security" && (
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 1.5 }}>
                  Two-Factor Authentication (TOTP MFA)
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Protect your account with any standard 6-digit authenticator app (Google Authenticator / Authy).
                </Typography>
                <Stack spacing={2}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Label color={mfaEnabled ? "success" : "default"}>{mfaEnabled ? "MFA Enabled" : "MFA Not Enabled"}</Label>
                    {!mfaEnabled ? (
                      <Button variant="contained" size="small" onClick={startMfaSetup}>
                        Setup TOTP MFA
                      </Button>
                    ) : (
                      <Button variant="outlined" color="error" size="small" onClick={disableMfa}>
                        Disable MFA
                      </Button>
                    )}
                  </Stack>

                  {mfaData && (
                    <Box sx={{ p: 2, bgcolor: "background.neutral", borderRadius: 1.5 }}>
                      <Typography variant="subtitle2">Authenticator Secret (Base32):</Typography>
                      <Typography variant="body2" sx={{ fontFamily: "monospace", mb: 1 }}>
                        {mfaData.secret}
                      </Typography>
                      <Stack direction="row" spacing={1}>
                        <TextField size="small" label="6-Digit Code" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} />
                        <Button variant="contained" onClick={verifyMfa}>
                          Verify & Activate
                        </Button>
                      </Stack>
                    </Box>
                  )}
                </Stack>
              </Card>
            </Grid>

            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 2 }}>
                  Password, Retention & AI Privacy Policy
                </Typography>
                {settings?.security ? (
                  <Stack spacing={2}>
                    <Stack direction="row" spacing={2}>
                      <TextField
                        fullWidth
                        type="number"
                        label="Min Password Length"
                        value={settings.security.minPasswordLength ?? 6}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            security: { ...settings.security, minPasswordLength: Number(e.target.value) },
                          })
                        }
                      />
                      <TextField
                        fullWidth
                        type="number"
                        label="Log Retention (Days)"
                        value={settings.security.dataRetentionDays ?? 365}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            security: { ...settings.security, dataRetentionDays: Number(e.target.value) },
                          })
                        }
                      />
                    </Stack>
                    <Stack direction="row" flexWrap="wrap" gap={1}>
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={Boolean(settings.security.requireUppercase)}
                            onChange={(e) =>
                              setSettings({ ...settings, security: { ...settings.security, requireUppercase: e.target.checked } })
                            }
                          />
                        }
                        label="Require uppercase"
                      />
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={Boolean(settings.security.requireNumber)}
                            onChange={(e) =>
                              setSettings({ ...settings, security: { ...settings.security, requireNumber: e.target.checked } })
                            }
                          />
                        }
                        label="Require number"
                      />
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={settings.security.aiRequireHumanReview !== false}
                            onChange={(e) =>
                              setSettings({ ...settings, security: { ...settings.security, aiRequireHumanReview: e.target.checked } })
                            }
                          />
                        }
                        label="Mandatory Human Review on AI Plans"
                      />
                    </Stack>
                    <Button variant="contained" onClick={saveSecurityPolicy}>
                      Save Policy Settings
                    </Button>
                  </Stack>
                ) : (
                  <Typography color="text.secondary">Policy settings only visible with settings permission.</Typography>
                )}
              </Card>
            </Grid>
          </Grid>
        )}

        {tab === "backup" && (
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 1.5 }}>
                  Excel-Compatible CSV Exports & Retention
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Download UTF-8 BOM spreadsheets compatible with Microsoft Excel, Google Sheets and accounting tools.
                </Typography>
                <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mb: 3 }}>
                  {["members", "payments", "expenses", "leads"].map((ent) => (
                    <Button
                      key={ent}
                      variant="outlined"
                      startIcon={<Iconify icon="eva:file-text-fill" />}
                      onClick={() => downloadFile(`/api/admin/export-excel?entity=${ent}`, `gym-${ent}.csv`)}
                    >
                      Export {ent}
                    </Button>
                  ))}
                </Stack>
                <Button color="warning" variant="contained" onClick={runRetention}>
                  Run Data Retention Cleanup Now
                </Button>
              </Card>
            </Grid>

            <Grid item xs={12} md={6}>
              <Card sx={{ p: 3 }}>
                <Typography variant="h6" sx={{ mb: 1.5 }}>
                  Disaster Recovery Restore (JSON Backup)
                </Typography>
                <Alert severity="info" sx={{ mb: 2 }}>
                  Only missing records are inserted (non-destructive merge by document ID). Run Dry-Run first to inspect counts.
                </Alert>
                <TextField
                  fullWidth
                  multiline
                  minRows={5}
                  placeholder='Paste JSON snapshot from "Download Backup"...'
                  value={restoreJson}
                  onChange={(e) => setRestoreJson(e.target.value)}
                  sx={{ mb: 2 }}
                />
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" onClick={() => restoreFromText(true)}>
                    Dry-Run Validate
                  </Button>
                  <Button variant="contained" color="warning" onClick={() => restoreFromText(false)}>
                    Restore Missing Records
                  </Button>
                </Stack>
              </Card>
            </Grid>
          </Grid>
        )}

        {tab === "webhooks" && (
          <EntityTable
            columns={[
              { id: "name", label: "Webhook" },
              { id: "category", label: "Category" },
              { id: "url", label: "Endpoint URL" },
              { id: "lastStatus", label: "Last Status", render: (r) => r.lastStatus || "Never pinged" },
              { id: "isActive", label: "State", render: (r) => <Label color={r.isActive ? "success" : "default"}>{r.isActive ? "Active" : "Paused"}</Label> },
            ]}
            rows={webhooks}
            loading={loading}
            searchText={(r) => `${r.name} ${r.category} ${r.url}`}
            renderActions={(r) => (
              <Stack direction="row" spacing={1} justifyContent="flex-end">
                <Button size="small" onClick={() => testWebhook(r)}>
                  Send Test
                </Button>
                <Button
                  size="small"
                  color="error"
                  onClick={async () => {
                    await Axios.delete(api(`/api/admin/webhooks/${r._id}`));
                    load();
                  }}
                >
                  Delete
                </Button>
              </Stack>
            )}
          />
        )}

        {tab === "support" && (
          <EntityTable
            columns={[
              { id: "createdAt", label: "Date", render: (r) => fDay(r.createdAt) },
              { id: "member", label: "Member", render: (r) => (r.member ? `${r.member.firstName} ${r.member.lastName}` : "Member") },
              { id: "category", label: "Category" },
              { id: "subject", label: "Subject" },
              { id: "messages", label: "Last Message", render: (r) => r.messages?.[r.messages.length - 1]?.text || "" },
              { id: "status", label: "Status", render: (r) => <Label color={r.status === "resolved" ? "success" : "warning"}>{r.status}</Label> },
            ]}
            rows={tickets}
            loading={loading}
            searchText={(r) => `${r.subject} ${r.member?.firstName || ""}`}
            renderActions={(r) => (
              <Button
                size="small"
                onClick={() => {
                  setActiveTicket(r);
                  setReplyText("");
                  setReplyOpen(true);
                }}
              >
                Reply & Resolve
              </Button>
            )}
          />
        )}

        <FormDialog open={hookOpen} onClose={() => setHookOpen(false)} title="Configure API Webhook" onSubmit={createWebhook} submitLabel="Create Webhook">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Integration Name" value={hookForm.name} onChange={(e) => setHookForm({ ...hookForm, name: e.target.value })} required />
            <TextField select label="Category" value={hookForm.category} onChange={(e) => setHookForm({ ...hookForm, category: e.target.value })}>
              {["payment", "messaging", "access_device", "accounting"].map((c) => (
                <MenuItem key={c} value={c}>
                  {c.replace("_", " ")}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Webhook URL" value={hookForm.url} onChange={(e) => setHookForm({ ...hookForm, url: e.target.value })} required />
            <TextField label="HMAC Signing Secret" value={hookForm.secret} onChange={(e) => setHookForm({ ...hookForm, secret: e.target.value })} />
            <TextField label="Subscribed Events (comma separated)" value={hookForm.events} onChange={(e) => setHookForm({ ...hookForm, events: e.target.value })} placeholder="payment.created, member.checked_in" />
          </Stack>
        </FormDialog>

        <FormDialog open={replyOpen} onClose={() => setReplyOpen(false)} title={`Reply: ${activeTicket?.subject || ""}`} onSubmit={submitTicketReply} submitLabel="Send Reply">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField multiline minRows={3} label="Response to Member" value={replyText} onChange={(e) => setReplyText(e.target.value)} required />
          </Stack>
        </FormDialog>
      </Container>
    </Page>
  );
}
