import { useState } from "react";
import Axios from "axios";
import PropTypes from "prop-types";
import { useSearchParams } from "react-router-dom";
import { useSnackbar } from "notistack";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardHeader,
  Container,
  Divider,
  Grid,
  LinearProgress,
  MenuItem,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import EntityTable from "../components/EntityTable";
import EmptyState from "../components/EmptyState";
import FormDialog from "../components/FormDialog";
import useApiData from "../hooks/useApiData";
import DigitalCard from "../sections/members/DigitalCard";
import MemberClassesTab from "../sections/portal/MemberClassesTab";
import MemberNutritionTab from "../sections/portal/MemberNutritionTab";
import MemberSupportTab from "../sections/portal/MemberSupportTab";
import { api, errorMessage, fullName, imageSrc, initials, openPdf, setSettings } from "../utils/api";
import { fDay, fMoney, methodLabel, stateLabel, isOpenState, categoryLabel } from "../sections/memberships/membershipUtils";
import { fLastVisit, fTime, membershipLabel, methodLabel as entryLabel, parseDay } from "../sections/attendance/attendanceUtils";

const DAY = 86400000;

function Stat({ icon, label, value, caption }) {
  return (
    <Card sx={{ p: 2.5, height: "100%" }}>
      <Stack direction="row" spacing={2} alignItems="center">
        <Box
          sx={{
            width: 44,
            height: 44,
            borderRadius: 1.5,
            display: "grid",
            placeItems: "center",
            bgcolor: "primary.lighter",
            color: "primary.dark",
            flexShrink: 0,
          }}
        >
          <Iconify icon={icon} width={24} height={24} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {label}
          </Typography>
          <Typography variant="h5" noWrap>
            {value}
          </Typography>
          {caption && (
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              {caption}
            </Typography>
          )}
        </Box>
      </Stack>
    </Card>
  );
}

Stat.propTypes = { icon: PropTypes.string, label: PropTypes.node, value: PropTypes.node, caption: PropTypes.node };

// One open membership: plan, dates, how much of it is used, money and freezes
function MembershipCard({ m, onInvoice }) {
  const state = stateLabel(m.state);
  const start = new Date(m.startDate).getTime();
  const end = new Date(m.endDate).getTime();
  const used = Math.min(100, Math.max(0, ((Date.now() - start) / Math.max(DAY, end - start)) * 100));
  const freezeLeft = typeof m.maxFreezeDays === "number" ? Math.max(0, m.maxFreezeDays - (m.usedFreezeDays || 0)) : null;
  return (
    <Box sx={{ p: 2.5, borderRadius: 1.5, border: (theme) => `1px solid ${theme.palette.divider}` }}>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography variant="h6">{m.plan}</Typography>
            <Label color={state.color}>{state.text}</Label>
          </Stack>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {[categoryLabel(m.category), `${fDay(m.startDate)} → ${fDay(m.endDate)}`].join(" · ")}
          </Typography>
        </Box>
        {m.invoiceNo && (
          <Button size="small" color="inherit" startIcon={<Iconify icon="eva:file-text-outline" />} onClick={() => onInvoice(m)}>
            Invoice {m.invoiceNo}
          </Button>
        )}
      </Stack>

      {m.state !== "upcoming" && (
        <Box sx={{ mt: 2 }}>
          <LinearProgress variant="determinate" value={used} sx={{ height: 8, borderRadius: 4 }} aria-label="Membership used" />
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {m.daysLeft} day{m.daysLeft === 1 ? "" : "s"} left
          </Typography>
        </Box>
      )}

      <Stack direction="row" spacing={3} sx={{ mt: 2, flexWrap: "wrap", rowGap: 1 }}>
        <Box>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            Price
          </Typography>
          <Typography variant="body2">{fMoney(m.net)}</Typography>
        </Box>
        <Box>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            Paid
          </Typography>
          <Typography variant="body2">{fMoney(m.paid)}</Typography>
        </Box>
        {m.holder && (
          <Box>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Still to pay
            </Typography>
            <Typography variant="body2" sx={{ color: m.balance > 0 ? "warning.dark" : "text.primary", fontWeight: m.balance > 0 ? 600 : 400 }}>
              {m.balance > 0 ? fMoney(m.balance) : "Nothing"}
            </Typography>
          </Box>
        )}
        {freezeLeft !== null && (
          <Box>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Freeze days left
            </Typography>
            <Typography variant="body2">{freezeLeft}</Typography>
          </Box>
        )}
        {m.sharedWith?.length > 0 && (
          <Box>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Shared with
            </Typography>
            <Typography variant="body2">{m.sharedWith.join(", ")}</Typography>
          </Box>
        )}
      </Stack>
      {m.currentFreeze && (
        <Alert severity="info" sx={{ mt: 2 }}>
          Frozen from {fDay(m.currentFreeze.start)} to {fDay(m.currentFreeze.end)}.
        </Alert>
      )}
    </Box>
  );
}

MembershipCard.propTypes = { m: PropTypes.object.isRequired, onInvoice: PropTypes.func.isRequired };

// The last 12 weeks as small squares, one per day (darker = visited)
function VisitStrip({ visits }) {
  const days = new Set(visits.map((v) => v.date));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cells = Array.from({ length: 84 }, (_, i) => {
    const d = new Date(today.getTime() - (83 - i) * DAY);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { key, visited: days.has(key), label: fDay(d) };
  });
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gridTemplateRows: "repeat(7, 1fr)", gridAutoFlow: "column", gap: 0.5 }}>
      {cells.map((c) => (
        <Box
          key={c.key}
          title={`${c.label}${c.visited ? " · visited" : ""}`}
          sx={{ aspectRatio: "1", borderRadius: 0.5, bgcolor: c.visited ? "primary.main" : "action.hover", maxHeight: 18 }}
        />
      ))}
    </Box>
  );
}

VisitStrip.propTypes = { visits: PropTypes.array.isRequired };

export default function MemberPortal() {
  const { enqueueSnackbar } = useSnackbar();
  const [params, setParams] = useSearchParams();
  const tab = ["overview", "classes", "nutrition", "support"].includes(params.get("tab")) ? params.get("tab") : "overview";
  const setTab = (value) => setParams(value === "overview" ? {} : { tab: value }, { replace: true });
  const { data, loading, error, reload } = useApiData("/api/portal", null);
  const [payOpen, setPayOpen] = useState(false);
  const [payForm, setPayForm] = useState({ subscription: "", amount: "", gateway: "razorpay", method: "online" });
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewForm, setRenewForm] = useState({ plan: "", gateway: "razorpay", method: "online" });
  // amounts are shown in the gym's currency (members can't read the staff settings)
  if (data?.gym) setSettings(data.gym);

  const pdf = async (path, what) => {
    try {
      await openPdf(path);
    } catch (err) {
      enqueueSnackbar(errorMessage(err, `Could not open the ${what}`), { variant: "error" });
    }
  };

  if (loading) {
    return (
      <Page title="My membership | Pocket Gym">
        <Container maxWidth="lg">
          <Skeleton variant="rectangular" height={140} sx={{ borderRadius: 2, mb: 3 }} />
          <Skeleton variant="rectangular" height={320} sx={{ borderRadius: 2 }} />
        </Container>
      </Page>
    );
  }

  if (!data) {
    return (
      <Page title="My membership | Pocket Gym">
        <Container maxWidth="lg">
          <Alert severity="error">{error || "Could not load your membership"}</Alert>
        </Container>
      </Page>
    );
  }

  const { member, membership, memberships, payments, attendance, gym, owed } = data;
  const ms = membershipLabel(membership);
  const current = memberships.filter((m) => isOpenState(m.state));
  const past = memberships.filter((m) => !isOpenState(m.state));
  const latest = member.measurements?.[0];
  const height = member.measurements?.find((x) => x.height)?.height;
  const bmi = latest?.weight && height ? Math.round((latest.weight / (height / 100) ** 2) * 10) / 10 : null;

  const paymentColumns = [
    { id: "date", label: "Date", sortValue: (p) => new Date(p.date).getTime(), render: (p) => fDay(p.date) },
    { id: "for", label: "For", render: (p) => p.for || "—" },
    { id: "receipt", label: "Receipt", render: (p) => p.receiptNo || "—" },
    { id: "method", label: "Method", render: (p) => methodLabel(p.method) },
    {
      id: "amount",
      label: "Amount",
      align: "right",
      sortValue: (p) => p.amount,
      render: (p) =>
        p.type === "refund" || p.amount < 0 ? (
          <Stack direction="row" spacing={1} justifyContent="flex-end" alignItems="center">
            <Label color="error">Refund</Label>
            <span>{fMoney(p.amount)}</span>
          </Stack>
        ) : (
          fMoney(p.amount)
        ),
    },
  ];

  const historyColumns = [
    { id: "plan", label: "Plan" },
    { id: "startDate", label: "From", sortValue: (m) => new Date(m.startDate).getTime(), render: (m) => fDay(m.startDate) },
    { id: "endDate", label: "To", sortValue: (m) => new Date(m.endDate).getTime(), render: (m) => fDay(m.endDate) },
    {
      id: "state",
      label: "Status",
      render: (m) => {
        const s = stateLabel(m.state);
        return <Label color={s.color}>{s.text}</Label>;
      },
    },
    { id: "net", label: "Price", align: "right", render: (m) => fMoney(m.net) },
  ];

  return (
    <Page title="My membership | Pocket Gym">
      <Container maxWidth="lg">
        <Card sx={{ p: 3, mb: 3 }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={3} alignItems={{ sm: "center" }}>
            <Avatar src={imageSrc(member.profilePic)} sx={{ width: 72, height: 72, fontSize: 28 }}>
              {initials(fullName(member))}
            </Avatar>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography variant="h4">Hi, {member.firstName}</Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                {[member.memberCode, gym?.gymName, `Member since ${fDay(member.createdAt)}`].filter(Boolean).join(" · ")}
              </Typography>
            </Box>
            <Stack alignItems={{ sm: "flex-end" }} spacing={0.5}>
              <Stack direction="row" spacing={1}>
                <Label color="info">{member.loyaltyPoints || 0} Loyalty pts</Label>
                <Label color={ms.color}>{ms.text}</Label>
              </Stack>
              {membership?.expires && (
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {membership.plan ? `${membership.plan} · ` : ""}
                  {membership.active || membership.frozen ? "ends" : "ended"} {fDay(membership.expires)}
                </Typography>
              )}
              <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                {owed > 0 && (
                  <Button
                    size="small"
                    variant="contained"
                    color="warning"
                    onClick={() => {
                      const owedSub = current.find((c) => c.balance > 0) || memberships.find((c) => c.balance > 0);
                      setPayForm({ subscription: owedSub?._id || "", amount: String(owedSub?.balance || owed), gateway: "razorpay", method: "online" });
                      setPayOpen(true);
                    }}
                  >
                    Pay Dues Online
                  </Button>
                )}
                {(data.plans || []).length > 0 && (
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => {
                      setRenewForm({ plan: data.plans[0]._id, gateway: "razorpay", method: "online" });
                      setRenewOpen(true);
                    }}
                  >
                    Renew / Buy Plan
                  </Button>
                )}
              </Stack>
            </Stack>
          </Stack>
        </Card>

        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 3 }} variant="scrollable" allowScrollButtonsMobile>
          <Tab value="overview" label="My membership" />
          <Tab value="classes" label="Group classes & booking" />
          <Tab value="nutrition" label="Diet & nutrition" />
          <Tab value="support" label="Workouts, Trainer & Support" />
        </Tabs>

        {tab === "classes" && <MemberClassesTab />}
        {tab === "nutrition" && <MemberNutritionTab />}
        {tab === "support" && (
          <MemberSupportTab member={member} notifications={data.notifications || []} trainer={data.trainer} onReload={reload} />
        )}
        {tab === "overview" && (
          <>
        <DigitalCard member={member} membership={membership} checkIn={data.checkIn} gymName={gym?.gymName} onChanged={reload} />

        {member.status === "blocked" && (
          <Alert severity="error" sx={{ mb: 3 }}>
            Your membership is on hold{member.blockedReason ? `: ${member.blockedReason}` : ""}. Please speak to the front desk.
          </Alert>
        )}
        {owed > 0 && (
          <Alert severity="warning" sx={{ mb: 3 }}>
            You have {fMoney(owed)} left to pay. You can pay at the front desk.
          </Alert>
        )}

        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={6} md={3}>
            <Stat icon="eva:calendar-fill" label="Visits this month" value={attendance.thisMonth} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Stat icon="eva:activity-fill" label="Last 30 days" value={attendance.last30} caption={`${attendance.total} visits in total`} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Stat icon="eva:clock-fill" label="Last visit" value={fLastVisit(attendance.lastVisit)} />
          </Grid>
          <Grid item xs={12} sm={6} md={3}>
            <Stat
              icon="mdi:scale-bathroom"
              label="Weight"
              value={latest?.weight ? `${latest.weight} kg` : "—"}
              caption={latest ? `${bmi ? `BMI ${bmi} · ` : ""}${fDay(latest.date)}` : "Ask a trainer to measure you"}
            />
          </Grid>
        </Grid>

        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={12} md={7}>
            <Card sx={{ height: "100%" }}>
              <CardHeader title="Current membership" />
              <Stack spacing={2} sx={{ p: 3 }}>
                {current.length ? (
                  current.map((m) => <MembershipCard key={m._id} m={m} onInvoice={(x) => pdf(`/api/portal/invoices/${x._id}/pdf`, "invoice")} />)
                ) : (
                  <EmptyState
                    icon="eva:award-outline"
                    title="No active membership"
                    description="Visit the front desk to start or renew a membership."
                    compact
                  />
                )}
              </Stack>
            </Card>
          </Grid>
          <Grid item xs={12} md={5}>
            <Card sx={{ height: "100%" }}>
              <CardHeader title="Your visits" subheader="The last 12 weeks" />
              <Box sx={{ p: 3 }}>
                <VisitStrip visits={attendance.visits} />
                <Divider sx={{ my: 2 }} />
                {attendance.visits.length ? (
                  <Stack spacing={1}>
                    {attendance.visits.slice(0, 5).map((v) => (
                      <Stack key={v.date} direction="row" justifyContent="space-between">
                        <Typography variant="body2">{fDay(parseDay(v.date))}</Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          {[fTime(v.checkIn), fTime(v.checkOut)].filter(Boolean).join(" – ") || "Present"}
                          {v.checkIn ? ` · ${entryLabel(v.method)}` : ""}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                ) : (
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    No visits in the last 12 weeks.
                  </Typography>
                )}
              </Box>
            </Card>
          </Grid>
        </Grid>

        <Card sx={{ mb: 3 }}>
          <CardHeader title="Payments" />
          <Box sx={{ p: 2 }}>
            <EntityTable
              columns={paymentColumns}
              rows={payments}
              minWidth={560}
              defaultOrderBy="date"
              defaultOrder="desc"
              searchPlaceholder="Search payments..."
              searchText={(p) => `${p.for} ${p.receiptNo || ""} ${p.method || ""}`}
              renderActions={(p) =>
                p.receiptNo ? (
                  <Button size="small" color="inherit" onClick={() => pdf(`/api/portal/receipts/${p._id}/pdf`, "receipt")}>
                    {p.amount < 0 ? "Credit note" : "Receipt"}
                  </Button>
                ) : null
              }
              emptyState={<EmptyState icon="eva:credit-card-outline" title="No payments yet" compact />}
            />
          </Box>
        </Card>

        {past.length > 0 && (
          <Card sx={{ mb: 3 }}>
            <CardHeader title="Past memberships" />
            <Box sx={{ p: 2 }}>
              <EntityTable columns={historyColumns} rows={past} minWidth={560} defaultOrderBy="startDate" defaultOrder="desc" searchText={(m) => m.plan} />
            </Box>
          </Card>
        )}

        {(gym?.phone || gym?.email || gym?.address) && (
          <Card sx={{ p: 3 }}>
            <Typography variant="subtitle1" sx={{ mb: 1 }}>
              Contact {gym.gymName}
            </Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={{ xs: 1, sm: 4 }}>
              {gym.phone && (
                <Stack direction="row" spacing={1} alignItems="center">
                  <Iconify icon="eva:phone-fill" sx={{ color: "text.secondary" }} />
                  <Typography variant="body2">{gym.phone}</Typography>
                </Stack>
              )}
              {gym.email && (
                <Stack direction="row" spacing={1} alignItems="center">
                  <Iconify icon="eva:email-fill" sx={{ color: "text.secondary" }} />
                  <Typography variant="body2">{gym.email}</Typography>
                </Stack>
              )}
              {gym.address && (
                <Stack direction="row" spacing={1} alignItems="center">
                  <Iconify icon="eva:pin-fill" sx={{ color: "text.secondary" }} />
                  <Typography variant="body2">{gym.address}</Typography>
                </Stack>
              )}
            </Stack>
          </Card>
        )}
          </>
        )}

        <FormDialog
          open={payOpen}
          onClose={() => setPayOpen(false)}
          title="Pay Outstanding Balance Online"
          submitLabel="Confirm Payment"
          onSubmit={async () => {
            await Axios.post(api("/api/portal/pay"), { ...payForm, amount: Number(payForm.amount) });
            setPayOpen(false);
            enqueueSnackbar("Payment recorded!", { variant: "success" });
            reload();
          }}
        >
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField type="number" label="Amount" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} required />
            <TextField select label="Payment Gateway" value={payForm.gateway} onChange={(e) => setPayForm({ ...payForm, gateway: e.target.value })}>
              <MenuItem value="razorpay">Razorpay (UPI / Card)</MenuItem>
              <MenuItem value="stripe">Stripe</MenuItem>
              <MenuItem value="upi_app">UPI App</MenuItem>
            </TextField>
          </Stack>
        </FormDialog>

        <FormDialog
          open={renewOpen}
          onClose={() => setRenewOpen(false)}
          title="Renew or Start Membership Plan"
          submitLabel="Proceed & Pay"
          onSubmit={async () => {
            await Axios.post(api("/api/portal/renew"), renewForm);
            setRenewOpen(false);
            enqueueSnackbar("Membership renewed successfully!", { variant: "success" });
            reload();
          }}
        >
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField select label="Membership Plan" value={renewForm.plan} onChange={(e) => setRenewForm({ ...renewForm, plan: e.target.value })} required>
              {(data.plans || []).map((p) => (
                <MenuItem key={p._id} value={p._id}>
                  {p.name} ({fMoney(p.price)} · {p.durationValue} {p.durationUnit})
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Payment Gateway" value={renewForm.gateway} onChange={(e) => setRenewForm({ ...renewForm, gateway: e.target.value })}>
              <MenuItem value="razorpay">Razorpay (UPI / Card)</MenuItem>
              <MenuItem value="stripe">Stripe</MenuItem>
              <MenuItem value="upi_app">UPI App</MenuItem>
            </TextField>
          </Stack>
        </FormDialog>
      </Container>
    </Page>
  );
}
