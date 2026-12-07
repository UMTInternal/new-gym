import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Alert,
  Box,
  Button,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Link,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import useApiData from "../hooks/useApiData";
import { api, errorMessage, fullName, getSettings } from "../utils/api";
import { fDay } from "../sections/memberships/membershipUtils";

const KINDS = [
  { value: "renewal", label: "Renewals due", icon: "eva:refresh-outline", empty: "No membership ends soon without a reminder." },
  { value: "expired", label: "Expired", icon: "eva:alert-circle-outline", empty: "No recently expired membership left to follow up." },
  { value: "payment", label: "Payments due", icon: "eva:credit-card-outline", empty: "Nobody owes money, or they were reminded this week." },
];

const CHANNELS = {
  whatsapp: { label: "WhatsApp", icon: "ic:baseline-whatsapp", color: "#25D366" },
  sms: { label: "SMS", icon: "eva:message-square-outline" },
  email: { label: "Email", icon: "eva:email-outline" },
  call: { label: "Call", icon: "eva:phone-outline" },
};

// Local numbers get the gym's country code for WhatsApp (wa.me needs the international number)
function waNumber(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  const code = (getSettings().phoneCountryCode || "").replace(/\D/g, "");
  if (code && digits.length <= 10 && !digits.startsWith(code)) return `${code}${digits.replace(/^0+/, "")}`;
  return digits;
}

function channelLink(channel, member, message, subject) {
  const text = encodeURIComponent(message);
  const phone = String(member.phoneNumber || "");
  if (channel === "whatsapp") return `https://wa.me/${waNumber(phone)}?text=${text}`;
  if (channel === "sms") return `sms:${phone}?body=${text}`;
  if (channel === "email") return `mailto:${member.email}?subject=${encodeURIComponent(subject)}&body=${text}`;
  return `tel:${phone}`;
}

const SUBJECTS = { renewal: "Your membership is ending soon", expired: "Your membership has ended", payment: "Payment reminder" };

function SendDialog({ item, onClose, onSent }) {
  const { enqueueSnackbar } = useSnackbar();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (item) setMessage(item.message);
  }, [item]);
  if (!item) return null;

  const markSent = async (channel) => {
    setBusy(true);
    try {
      await Axios.post(api("/api/reminders/sent"), { member: item.member._id, kind: item.kind, key: item.key, channel, message });
      onSent(`Reminder to ${fullName(item.member)} recorded`);
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  const send = (channel) => {
    window.open(channelLink(channel, item.member, message, `${getSettings().gymName || "Gym"}: ${SUBJECTS[item.kind]}`), "_blank", "noopener");
    markSent(channel);
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>
        Remind {fullName(item.member)}
        <Typography variant="body2" sx={{ color: "text.secondary" }}>
          {item.detail}
          {item.preferredTime ? ` · prefers ${item.preferredTime.toLowerCase()}` : ""}
          {item.language ? ` · ${item.language}` : ""}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <TextField label="Message" value={message} onChange={(e) => setMessage(e.target.value)} fullWidth multiline minRows={4} sx={{ mt: 1 }} />
        <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: "wrap", gap: 1 }}>
          {Object.entries(CHANNELS).map(([key, c]) => (
            <Button
              key={key}
              variant="outlined"
              disabled={busy || !item.channels.includes(key)}
              startIcon={<Iconify icon={c.icon} sx={{ color: item.channels.includes(key) ? c.color : undefined }} />}
              onClick={() => send(key)}
            >
              {c.label}
            </Button>
          ))}
        </Stack>
        {item.channels.length < 4 && (
          <Typography variant="caption" sx={{ display: "block", mt: 1, color: "text.secondary" }}>
            Greyed-out channels are switched off in the member&apos;s communication preferences or have no contact details.
          </Typography>
        )}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose}>
          Close
        </Button>
        <Button variant="contained" disabled={busy} onClick={() => markSent("other")}>
          Mark as sent
        </Button>
      </DialogActions>
    </Dialog>
  );
}

SendDialog.propTypes = { item: PropTypes.object, onClose: PropTypes.func.isRequired, onSent: PropTypes.func.isRequired };

function MemberCell({ member }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Link component={RouterLink} to={`/dashboard/members/${member._id}`} variant="subtitle2" color="text.primary" underline="hover" noWrap>
        {fullName(member)}
      </Link>
      <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }} noWrap>
        {[member.memberCode, member.phoneNumber].filter(Boolean).join(" · ")}
      </Typography>
    </Box>
  );
}

MemberCell.propTypes = { member: PropTypes.object.isRequired };

export default function Reminders() {
  const { enqueueSnackbar } = useSnackbar();
  const [tab, setTab] = useState("renewal");
  const [sending, setSending] = useState(null);
  const { data, loading, error, reload } = useApiData("/api/reminders", null);
  const { data: log, loading: logLoading, reload: reloadLog } = useApiData("/api/reminders/log");
  const due = data && !Array.isArray(data) ? data : { renewal: [], expired: [], payment: [], optedOut: 0 };

  const columns = [
    { id: "member", label: "Member", sortValue: (r) => fullName(r.member), render: (r) => <MemberCell member={r.member} /> },
    { id: "detail", label: "Why", render: (r) => r.detail },
    {
      id: "message",
      label: "Message",
      sortable: false,
      render: (r) => (
        <Typography variant="body2" sx={{ color: "text.secondary", maxWidth: 420, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {r.message}
        </Typography>
      ),
    },
    {
      id: "channels",
      label: "Reach by",
      sortable: false,
      render: (r) =>
        r.channels.length ? (
          <Stack direction="row" spacing={0.75}>
            {r.channels.map((c) => (
              <Iconify key={c} icon={CHANNELS[c].icon} width={18} height={18} sx={{ color: "text.secondary" }} />
            ))}
          </Stack>
        ) : (
          <Label color="warning">No channel</Label>
        ),
    },
  ];

  const logColumns = [
    { id: "sentAt", label: "Sent", sortValue: (r) => new Date(r.sentAt).getTime(), render: (r) => fDay(r.sentAt) },
    { id: "member", label: "Member", sortValue: (r) => fullName(r.member), render: (r) => (r.member ? <MemberCell member={r.member} /> : "Deleted member") },
    { id: "kind", label: "Reminder", render: (r) => KINDS.find((k) => k.value === r.kind)?.label || r.kind },
    { id: "channel", label: "By", render: (r) => CHANNELS[r.channel]?.label || "Marked as sent" },
    { id: "byName", label: "Staff", render: (r) => r.byName || "—" },
  ];

  const kind = KINDS.find((k) => k.value === tab);

  return (
    <Page title="Reminders | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader title="Reminders" subtitle="Renewal, expiry and payment reminders to send today, with ready-made messages" />
        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}
        <Alert severity="info" sx={{ mb: 3 }}>
          Each button opens WhatsApp, your SMS app, your email or a phone call with the message filled in. The reminder is then
          recorded so it is not suggested again. Edit the messages in Gym settings.
          {due.optedOut > 0 && ` ${due.optedOut} member${due.optedOut === 1 ? " is" : "s are"} left out because they asked not to be contacted.`}
        </Alert>
        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 3 }} variant="scrollable" allowScrollButtonsMobile>
          {KINDS.map((k) => (
            <Tab key={k.value} value={k.value} label={`${k.label} (${due[k.value]?.length || 0})`} />
          ))}
          <Tab value="log" label="Sent" />
        </Tabs>

        {tab === "log" ? (
          <EntityTable
            columns={logColumns}
            rows={Array.isArray(log) ? log : []}
            loading={logLoading}
            defaultOrderBy="sentAt"
            defaultOrder="desc"
            searchPlaceholder="Search sent reminders..."
            searchText={(r) => `${fullName(r.member)} ${r.member?.memberCode || ""} ${r.kind} ${r.channel} ${r.byName || ""}`}
            emptyState={<EmptyState icon="eva:paper-plane-outline" title="No reminders sent yet" description="Reminders you send appear here." />}
          />
        ) : (
          <EntityTable
            columns={columns}
            rows={due[tab] || []}
            loading={loading}
            getRowId={(r) => r.key}
            defaultOrderBy="member"
            searchPlaceholder="Search members..."
            searchText={(r) => `${fullName(r.member)} ${r.member.memberCode || ""} ${r.member.phoneNumber || ""} ${r.detail}`}
            renderActions={(r) => (
              <Button size="small" variant="contained" startIcon={<Iconify icon="eva:paper-plane-outline" />} onClick={() => setSending(r)}>
                Send
              </Button>
            )}
            emptyState={<EmptyState icon={kind.icon} title="All caught up" description={kind.empty} />}
          />
        )}
      </Container>
      <SendDialog
        item={sending}
        onClose={() => setSending(null)}
        onSent={(message) => {
          setSending(null);
          enqueueSnackbar(message, { variant: "success" });
          reload();
          reloadLog();
        }}
      />
    </Page>
  );
}
