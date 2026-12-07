import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import {
  Alert,
  Autocomplete,
  Checkbox,
  FormControlLabel,
  Grid,
  InputAdornment,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import { api, fullName, currency } from "../../utils/api";
import { PAYMENT_GATEWAYS, PAYMENT_METHODS, fDay, fMoney } from "./membershipUtils";

const addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

const CONFIG = {
  payment: { title: "Record payment", submit: "Record payment", done: "Payment recorded" },
  instalments: { title: "Schedule instalments", submit: "Save instalment plan", done: "Instalment schedule saved" },
  freeze: { title: "Freeze membership", submit: "Freeze", done: "Membership frozen" },
  extend: { title: "Extend membership", submit: "Extend", done: "Membership extended" },
  cancel: { title: "Cancel membership", submit: "Cancel membership", done: "Membership cancelled" },
  transfer: { title: "Transfer membership", submit: "Transfer", done: "Membership transferred" },
  refund: { title: "Refund", submit: "Issue refund", done: "Refund recorded; a credit note was created" },
  session: { title: "Log a session", submit: "Log session", done: "Session logged" },
};

// Small actions on one membership: payment, freeze, extend, cancel, transfer, refund
export default function MembershipActionDialog({ open, action, subscription, members, onClose, onSaved }) {
  const [form, setForm] = useState({});

  useEffect(() => {
    if (open) {
      setForm({
        amount: "",
        method: "cash",
        gateway: "manual",
        referenceId: "",
        note: "",
        days: "",
        count: 3,
        intervalDays: 30,
        firstDueDate: addDays(new Date(), 30),
        startDate: new Date(),
        reason: "",
        waiveBalance: false,
        toMember: null,
        date: new Date(),
      });
    }
  }, [open, action]);

  if (!subscription || !action) return null;
  const cfg = CONFIG[action];
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const sub = subscription;
  const days = Number(form.days) || 0;

  const allowedFreeze = sub.planSnapshot?.maxFreezeDays;
  const freezeLeft = typeof allowedFreeze === "number" ? Math.max(0, allowedFreeze - (sub.usedFreezeDays || 0)) : null;

  const handleSubmit = async () => {
    const url = (path) => api(`/api/subscriptions/${sub._id}/${path}`);
    if (action === "payment") {
      const amount = Number(form.amount);
      if (!(amount > 0)) throw new Error("Enter the amount received.");
      if (amount > sub.balance + 0.001) throw new Error(`The balance is only ${fMoney(sub.balance)}.`);
      await Axios.post(url("payments"), {
        amount,
        method: form.method,
        gateway: form.gateway || "manual",
        referenceId: (form.referenceId || "").trim(),
        note: form.note.trim(),
      });
    } else if (action === "instalments") {
      const count = Number(form.count);
      if (!Number.isInteger(count) || count < 2 || count > 24) throw new Error("Choose between 2 and 24 instalments.");
      await Axios.post(url("instalments"), {
        count,
        firstDueDate: form.firstDueDate,
        intervalDays: Number(form.intervalDays) || 30,
      });
    } else if (action === "freeze") {
      if (!Number.isInteger(days) || days < 1) throw new Error("Enter the number of days to freeze.");
      await Axios.post(url("freeze"), { days, startDate: form.startDate, reason: form.reason.trim() });
    } else if (action === "extend") {
      if (!Number.isInteger(days) || days < 1) throw new Error("Enter the number of days to add.");
      await Axios.post(url("extend"), { days, reason: form.reason.trim() });
    } else if (action === "cancel") {
      await Axios.post(url("cancel"), { reason: form.reason.trim(), waiveBalance: form.waiveBalance });
    } else if (action === "refund") {
      const amount = Number(form.amount);
      if (!(amount > 0)) throw new Error("Enter the amount to refund.");
      if (amount > sub.paid + 0.001) throw new Error(`At most ${fMoney(sub.paid)} can be refunded.`);
      await Axios.post(url("refund"), { amount, method: form.method, reason: form.reason.trim() });
    } else if (action === "session") {
      if (!form.date || Number.isNaN(new Date(form.date).getTime())) throw new Error("Enter the date of the session.");
      await Axios.post(url("sessions"), { date: form.date, note: form.note.trim() });
    } else if (action === "transfer") {
      if (!form.toMember) throw new Error("Choose the member who takes over the membership.");
      await Axios.post(url("transfer"), { toMember: form.toMember._id, reason: form.reason.trim() });
    }
    onSaved(cfg.done);
  };

  const reasonField = (label, placeholder) => (
    <Grid item xs={12}>
      <TextField label={label} value={form.reason || ""} onChange={set("reason")} fullWidth placeholder={placeholder} />
    </Grid>
  );

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={cfg.title}
      subtitle={`${fullName(sub.member)} · ${sub.planSnapshot?.name} · ${fDay(sub.startDate)} → ${fDay(sub.endDate)}`}
      submitLabel={cfg.submit}
    >
      <Grid container spacing={2.5}>
        {action === "payment" && (
          <>
            <Grid item xs={12}>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Due {fMoney(sub.net)} · paid {fMoney(sub.paid)} · <b>balance {fMoney(sub.balance)}</b>
              </Typography>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Amount received"
                type="number"
                value={form.amount}
                onChange={set("amount")}
                required
                fullWidth
                InputProps={{
                  inputProps: { min: 0, step: "0.01" },
                  endAdornment: <InputAdornment position="end">{currency()}</InputAdornment>,
                }}
                helperText={
                  <span
                    role="button"
                    tabIndex={0}
                    style={{ cursor: "pointer", textDecoration: "underline" }}
                    onClick={() => setForm({ ...form, amount: String(sub.balance) })}
                    onKeyDown={(e) => e.key === "Enter" && setForm({ ...form, amount: String(sub.balance) })}
                  >
                    Pay full balance
                  </span>
                }
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField select label="Method" value={form.method || "cash"} onChange={set("method")} fullWidth>
                {PAYMENT_METHODS.map((m) => (
                  <MenuItem key={m.value} value={m.value}>
                    {m.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField select label="Payment gateway" value={form.gateway || "manual"} onChange={set("gateway")} fullWidth>
                {PAYMENT_GATEWAYS.map((g) => (
                  <MenuItem key={g.value} value={g.value}>
                    {g.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Transaction / UTR reference" value={form.referenceId || ""} onChange={set("referenceId")} fullWidth />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Note" value={form.note || ""} onChange={set("note")} fullWidth />
            </Grid>
          </>
        )}

        {action === "instalments" && (
          <>
            <Grid item xs={12}>
              <Alert severity="info">
                Split the remaining balance of <b>{fMoney(sub.balance)}</b> into equal scheduled instalments. Incoming payments settle instalments automatically.
              </Alert>
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                label="Instalments"
                type="number"
                value={form.count ?? 3}
                onChange={set("count")}
                fullWidth
                InputProps={{ inputProps: { min: 2, max: 24, step: 1 } }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <DatePicker
                label="First due date"
                value={form.firstDueDate}
                onChange={(v) => setForm({ ...form, firstDueDate: v })}
                renderInput={(params) => <TextField {...params} fullWidth required />}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                label="Interval (days)"
                type="number"
                value={form.intervalDays ?? 30}
                onChange={set("intervalDays")}
                fullWidth
                InputProps={{ inputProps: { min: 1, max: 90 } }}
              />
            </Grid>
          </>
        )}

        {action === "freeze" && (
          <>
            <Grid item xs={12}>
              <Alert severity="info">
                The member can't use the gym while frozen; the end date moves back by the same number of days.
                {freezeLeft !== null && ` ${freezeLeft} of ${allowedFreeze} freeze days left on this plan.`}
              </Alert>
            </Grid>
            <Grid item xs={12} sm={6}>
              <DatePicker
                label="Freeze from"
                value={form.startDate}
                disablePast
                onChange={(value) => setForm({ ...form, startDate: value })}
                renderInput={(params) => <TextField {...params} fullWidth required />}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Days"
                type="number"
                value={form.days}
                onChange={set("days")}
                required
                fullWidth
                InputProps={{ inputProps: { min: 1, max: freezeLeft ?? 365, step: 1 } }}
                helperText={days > 0 ? `New end date: ${fDay(addDays(sub.endDate, days))}` : " "}
              />
            </Grid>
            {reasonField("Reason", "e.g. travel, injury, medical leave")}
          </>
        )}

        {action === "extend" && (
          <>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Days to add"
                type="number"
                value={form.days}
                onChange={set("days")}
                required
                fullWidth
                InputProps={{ inputProps: { min: 1, step: 1 } }}
                helperText={days > 0 ? `New end date: ${fDay(addDays(sub.endDate, days))}` : " "}
              />
            </Grid>
            {reasonField("Reason", "e.g. compensation for closure, goodwill")}
          </>
        )}

        {action === "cancel" && (
          <>
            <Grid item xs={12}>
              <Alert severity="warning">The membership ends immediately and can no longer be used.</Alert>
            </Grid>
            {reasonField("Reason")}
            {sub.balance > 0 && (
              <Grid item xs={12}>
                <FormControlLabel
                  control={
                    <Checkbox checked={form.waiveBalance} onChange={(e) => setForm({ ...form, waiveBalance: e.target.checked })} />
                  }
                  label={`Write off the unpaid balance of ${fMoney(sub.balance)}`}
                />
              </Grid>
            )}
          </>
        )}

        {action === "refund" && (
          <>
            <Grid item xs={12}>
              <Alert severity="info">
                Paid on this membership: <b>{fMoney(sub.paid)}</b>
                {sub.refunded > 0 && ` (after ${fMoney(sub.refunded)} already refunded)`}. A numbered credit note is created for the
                refund and any unpaid balance is written off.
              </Alert>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Amount to refund"
                type="number"
                value={form.amount}
                onChange={set("amount")}
                required
                fullWidth
                InputProps={{
                  inputProps: { min: 0, step: "0.01" },
                  endAdornment: <InputAdornment position="end">{currency()}</InputAdornment>,
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField select label="Refunded by" value={form.method || "cash"} onChange={set("method")} fullWidth>
                {PAYMENT_METHODS.map((m) => (
                  <MenuItem key={m.value} value={m.value}>
                    {m.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            {reasonField("Reason")}
          </>
        )}

        {action === "session" && (
          <>
            <Grid item xs={12}>
              <Alert severity="info">
                {sub.sessionsUsed || 0} of {sub.sessionsTotal} sessions used · {sub.sessionsLeft} left
                {sub.trainer ? ` · trainer ${fullName(sub.trainer)}` : ""}
              </Alert>
            </Grid>
            <Grid item xs={12} sm={6}>
              <DatePicker
                label="Date"
                value={form.date}
                disableFuture
                onChange={(value) => setForm({ ...form, date: value })}
                renderInput={(params) => <TextField {...params} fullWidth required />}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Note" value={form.note || ""} onChange={set("note")} fullWidth placeholder="e.g. upper body, assessment" />
            </Grid>
          </>
        )}

        {action === "transfer" && (
          <>
            <Grid item xs={12}>
              <Alert severity="info">
                The rest of this membership (until {fDay(sub.endDate)}) moves to another member. Payments stay with the
                current member.
              </Alert>
            </Grid>
            <Grid item xs={12}>
              <Autocomplete
                options={members.filter((m) => m._id !== sub.member?._id && m.status !== "blocked")}
                value={form.toMember}
                onChange={(e, value) => setForm({ ...form, toMember: value })}
                getOptionLabel={(m) => `${fullName(m)}${m.memberCode ? ` (${m.memberCode})` : ""}`}
                isOptionEqualToValue={(a, b) => a._id === b._id}
                renderInput={(params) => <TextField {...params} label="Transfer to" required />}
              />
            </Grid>
            {reasonField("Reason")}
          </>
        )}
      </Grid>
    </FormDialog>
  );
}

MembershipActionDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  action: PropTypes.oneOf(["payment", "freeze", "extend", "cancel", "transfer", "refund", "session"]),
  subscription: PropTypes.object,
  members: PropTypes.array,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};

MembershipActionDialog.defaultProps = { members: [] };
