import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import Axios from "axios";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Divider,
  FormControlLabel,
  Grid,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import { api, fullName, currency, errorMessage } from "../../utils/api";
import { PAYMENT_METHODS, TRAINER_CATEGORIES, categoryLabel, fDay, fDuration, fMoney } from "./membershipUtils";

const round2 = (n) => Math.round(n * 100) / 100;

function addDuration(date, value, unit) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  if (unit === "day") d.setDate(d.getDate() + value);
  else if (unit === "week") d.setDate(d.getDate() + 7 * value);
  else if (unit === "year") d.setFullYear(d.getFullYear() + value);
  else d.setMonth(d.getMonth() + value);
  return d;
}

// Same rule as the server: paid minus the value of the days already used
function carryOver(sub, now = new Date()) {
  const start = new Date(sub.startDate);
  const total = new Date(sub.endDate) - start;
  const used = Math.min(Math.max(now - start, 0), total);
  const usedValue = total > 0 ? (sub.net * used) / total : sub.net;
  return round2(Math.min(sub.paid, sub.net) - usedValue);
}

const TITLES = {
  new: { title: "New membership", submit: "Create membership", done: "Membership created" },
  renew: { title: "Renew membership", submit: "Renew", done: "Membership renewed" },
  change: { title: "Change plan", submit: "Change plan", done: "Plan changed" },
};

// mode "new": sell a plan to `member`; "renew" / "change": based on `subscription`
export default function MembershipDialog({ open, mode, member, subscription, plans, members, onClose, onSaved }) {
  const [form, setForm] = useState({});
  const [trainers, setTrainers] = useState([]);
  const [referral, setReferral] = useState(null);
  const [coupon, setCoupon] = useState({ checking: false, error: "" });

  const holder = mode === "new" ? member : subscription?.member;

  useEffect(() => {
    if (!open) return;
    Axios.get(api("/api/trainers"))
      .then((res) => setTrainers(Array.isArray(res.data) ? res.data : []))
      .catch(() => setTrainers([]));
  }, [open]);

  // the referral offer applies to a member's first membership (the server decides; this shows it)
  useEffect(() => {
    setReferral(null);
    if (!open || mode !== "new" || !member?._id) return;
    if (member.referral !== undefined) {
      setReferral(member.referral?.offer ? { ...member.referral.offer, by: member.referral.referredBy } : null);
      return;
    }
    if (!member.referredBy) return;
    Axios.get(api(`/api/members/${member._id}`))
      .then((res) => setReferral(res.data?.referral?.offer ? { ...res.data.referral.offer, by: res.data.referral.referredBy } : null))
      .catch(() => setReferral(null));
  }, [open, mode, member]);

  useEffect(() => {
    if (!open) return;
    const now = new Date();
    let plan = "";
    let start = now;
    if (mode === "renew" && subscription) {
      plan = plans.some((p) => p._id === subscription.plan?._id) ? subscription.plan._id : "";
      start = ["active", "frozen", "upcoming"].includes(subscription.state) ? new Date(subscription.endDate) : now;
    }
    // a corporate employee starts with their company's discount
    const company = holder?.corporate && typeof holder.corporate === "object" ? holder.corporate : null;
    const corporateDiscount = mode !== "change" && company?.discountPercent > 0 && company.isActive !== false;
    setForm({
      plan,
      startDate: start,
      sharedWith: mode === "new" ? [] : subscription?.sharedWith || [],
      discountMode: corporateDiscount ? "percent" : "amount",
      discount: corporateDiscount ? String(company.discountPercent) : "",
      discountReason: corporateDiscount ? `Corporate: ${company.name}` : "",
      amount: "",
      method: "cash",
      notes: "",
      couponCode: "",
      coupon: null, // { code, amount, plan } once checked
      applyReferral: true,
      trainer: subscription?.trainer?._id || subscription?.trainer || "",
      autoRenew: mode !== "new" && Boolean(subscription?.autoRenew),
    });
    setCoupon({ checking: false, error: "" });
  }, [open, mode, subscription, plans, holder]);

  const plan = plans.find((p) => p._id === form.plan);
  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  // a coupon is checked for one plan: choosing another plan asks to apply it again
  const setPlan = (event) => setForm({ ...form, plan: event.target.value, coupon: null });

  const applyCoupon = async () => {
    const code = (form.couponCode || "").trim();
    if (!code) return;
    if (!plan) {
      setCoupon({ checking: false, error: "Choose a plan first" });
      return;
    }
    setCoupon({ checking: true, error: "" });
    try {
      const params = new URLSearchParams({ code, plan: plan._id, ...(holder?._id ? { member: holder._id } : {}) });
      const res = await Axios.get(api(`/api/coupons/check?${params}`));
      setForm((f) => ({ ...f, couponCode: res.data.code, coupon: { ...res.data, plan: plan._id } }));
      setCoupon({ checking: false, error: "" });
    } catch (err) {
      setForm((f) => ({ ...f, coupon: null }));
      setCoupon({ checking: false, error: errorMessage(err, "This coupon cannot be used") });
    }
  };
  const couponApplied = form.coupon && form.coupon.plan === form.plan ? form.coupon : null;
  const referralPercent = mode === "new" && referral && form.applyReferral ? referral.discountPercent || 0 : 0;

  const summary = useMemo(() => {
    if (!plan) return null;
    const carry = mode === "change" && subscription ? carryOver(subscription) : 0;
    const credit = Math.max(0, carry);
    const carriedIn = Math.max(0, -carry);
    const gross = plan.price + carriedIn;
    const d = Number(form.discount) || 0;
    const extra = form.discountMode === "percent" ? round2((plan.price * d) / 100) : d;
    const couponAmount = couponApplied ? couponApplied.amount : 0;
    const referralAmount = round2((plan.price * referralPercent) / 100);
    const discount = Math.min(gross, round2(credit + extra + couponAmount + referralAmount));
    const start = mode === "change" ? new Date() : form.startDate || new Date();
    return {
      credit,
      carriedIn,
      extra,
      couponAmount,
      referralAmount,
      discount,
      due: round2(Math.max(0, gross - discount)),
      start,
      end: addDuration(start, plan.durationValue, plan.durationUnit),
    };
  }, [plan, form.discount, form.discountMode, form.startDate, mode, subscription, couponApplied, referralPercent]);

  const sharedOptions = members.filter((m) => m._id !== holder?._id && m.status !== "blocked");
  const maxShared = plan ? plan.maxMembers - 1 : 0;

  const handleSubmit = async () => {
    if (!plan) throw new Error("Choose a plan.");
    if (mode === "change" && plan._id === subscription.plan?._id) throw new Error("Choose a different plan.");
    if (form.sharedWith.length > maxShared) {
      throw new Error(maxShared ? `This plan covers at most ${plan.maxMembers} people.` : "This plan is for one person only.");
    }
    const d = Number(form.discount) || 0;
    if (d < 0) throw new Error("The discount cannot be negative.");
    if (form.discountMode === "percent" && d > 100) throw new Error("The discount cannot be more than 100%.");
    const amount = Number(form.amount) || 0;
    if (amount < 0) throw new Error("The amount paid cannot be negative.");
    if (amount > summary.due + 0.001) throw new Error(`The amount paid cannot be more than ${fMoney(summary.due)}.`);
    if ((form.couponCode || "").trim() && !couponApplied) throw new Error("Apply the coupon code first, or clear it.");
    if (mode !== "change" && (!form.startDate || Number.isNaN(new Date(form.startDate).getTime()))) {
      throw new Error("Enter a valid start date.");
    }

    const body = {
      plan: plan._id,
      sharedWith: maxShared ? form.sharedWith.map((m) => m._id) : [],
      discountReason: form.discountReason.trim(),
      notes: form.notes.trim(),
      payment: { amount, method: form.method },
      ...(form.discountMode === "percent" ? { discountPercent: d } : { discount: d }),
      ...(couponApplied ? { couponCode: couponApplied.code } : {}),
      trainer: form.trainer || "",
      autoRenew: Boolean(form.autoRenew),
    };
    if (mode === "new") body.applyReferral = Boolean(form.applyReferral);
    if (mode !== "change") body.startDate = form.startDate;
    if (mode === "change") body.note = body.notes;

    let url = "/api/subscriptions";
    if (mode === "new") body.member = member._id;
    if (mode === "renew") url = `/api/subscriptions/${subscription._id}/renew`;
    if (mode === "change") url = `/api/subscriptions/${subscription._id}/change-plan`;
    await Axios.post(api(url), body);
    onSaved(TITLES[mode].done);
  };

  const planOptions = mode === "change" ? plans.filter((p) => p._id !== subscription?.plan?._id) : plans;

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={TITLES[mode].title}
      subtitle={
        holder
          ? `${fullName(holder)}${subscription ? ` · current plan: ${subscription.planSnapshot?.name}` : ""}`
          : undefined
      }
      submitLabel={TITLES[mode].submit}
      maxWidth="md"
    >
      {open && (
        <Grid container spacing={2.5}>
          {plans.length === 0 && (
            <Grid item xs={12}>
              <Alert severity="warning">No plans are on sale. An administrator can add plans on the Membership plans page.</Alert>
            </Grid>
          )}
          <Grid item xs={12} sm={mode === "change" ? 12 : 7}>
            <TextField select label="Plan" value={form.plan || ""} onChange={setPlan} required fullWidth>
              {planOptions.map((p) => (
                <MenuItem key={p._id} value={p._id}>
                  <Stack direction="row" justifyContent="space-between" sx={{ width: 1 }} spacing={2}>
                    <span>
                      {p.name}{" "}
                      <Typography component="span" variant="caption" sx={{ color: "text.secondary" }}>
                        {categoryLabel(p.category)} · {fDuration(p.durationValue, p.durationUnit)}
                      </Typography>
                    </span>
                    <span>
                      {p.sessions ? `${p.sessions} sessions · ` : ""}
                      {p.price ? fMoney(p.price) : "Free"}
                    </span>
                  </Stack>
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          {mode !== "change" && (
            <Grid item xs={12} sm={5}>
              <DatePicker
                label="Start date"
                value={form.startDate}
                onChange={(value) => setForm({ ...form, startDate: value })}
                renderInput={(params) => <TextField {...params} fullWidth required />}
              />
            </Grid>
          )}

          {maxShared > 0 && (
            <Grid item xs={12}>
              <Autocomplete
                multiple
                options={sharedOptions}
                value={form.sharedWith}
                onChange={(e, value) => setForm({ ...form, sharedWith: value.slice(0, maxShared) })}
                getOptionLabel={(m) => `${fullName(m)}${m.memberCode ? ` (${m.memberCode})` : ""}`}
                isOptionEqualToValue={(a, b) => a._id === b._id}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label={`Also covers (up to ${maxShared} ${maxShared === 1 ? "person" : "people"})`}
                    helperText={`${categoryLabel(plan.category)} plan: other members who use this membership`}
                  />
                )}
              />
            </Grid>
          )}

          <Grid item xs={12} sm={4}>
            <ToggleButtonGroup
              exclusive
              size="small"
              value={form.discountMode}
              onChange={(e, value) => value && setForm({ ...form, discountMode: value })}
              sx={{ mb: 1 }}
            >
              <ToggleButton value="amount">{currency()}</ToggleButton>
              <ToggleButton value="percent">%</ToggleButton>
            </ToggleButtonGroup>
            <TextField
              label="Discount"
              type="number"
              value={form.discount}
              onChange={set("discount")}
              fullWidth
              InputProps={{
                inputProps: { min: 0, step: "0.01" },
                endAdornment: <InputAdornment position="end">{form.discountMode === "percent" ? "%" : currency()}</InputAdornment>,
              }}
            />
          </Grid>
          <Grid item xs={12} sm={8} sx={{ alignSelf: "flex-end" }}>
            <TextField
              label="Discount reason / offer"
              value={form.discountReason}
              onChange={set("discountReason")}
              fullWidth
              placeholder="e.g. New Year offer, student rate"
            />
          </Grid>

          <Grid item xs={12} sm={6}>
            <Stack direction="row" spacing={1} alignItems="flex-start">
              <TextField
                label="Coupon code"
                value={form.couponCode || ""}
                onChange={(e) => setForm({ ...form, couponCode: e.target.value.toUpperCase(), coupon: null })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyCoupon();
                  }
                }}
                fullWidth
                error={Boolean(coupon.error)}
                helperText={coupon.error || (couponApplied ? `${fMoney(couponApplied.amount)} off${couponApplied.description ? ` · ${couponApplied.description}` : ""}` : " ")}
                FormHelperTextProps={couponApplied ? { sx: { color: "success.main" } } : undefined}
              />
              <Button variant="outlined" sx={{ height: 56, flexShrink: 0 }} onClick={applyCoupon} disabled={!form.couponCode || coupon.checking}>
                {couponApplied ? "Applied" : "Apply"}
              </Button>
            </Stack>
          </Grid>
          {plan && (TRAINER_CATEGORIES.includes(plan.category) || plan.sessions || form.trainer) && (
            <Grid item xs={12} sm={6}>
              <TextField select label="Trainer" value={form.trainer || ""} onChange={set("trainer")} fullWidth helperText="Who runs the sessions">
                <MenuItem value="">No trainer</MenuItem>
                {trainers.map((t) => (
                  <MenuItem key={t._id} value={t._id}>
                    {fullName(t)}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
          )}
          {referral && mode === "new" && (
            <Grid item xs={12}>
              <FormControlLabel
                control={<Checkbox checked={Boolean(form.applyReferral)} onChange={(e) => setForm({ ...form, applyReferral: e.target.checked })} />}
                label={
                  <Typography variant="body2">
                    Referral offer{referral.by ? ` (referred by ${fullName(referral.by)})` : ""}
                    {referral.discountPercent > 0 ? `: ${referral.discountPercent}% off this first membership` : ""}
                    {referral.rewardDays > 0 ? `; ${referral.by?.firstName || "the referrer"} gets ${referral.rewardDays} free days` : ""}
                  </Typography>
                }
              />
            </Grid>
          )}

          {summary && (
            <Grid item xs={12}>
              <Box sx={{ p: 2, borderRadius: 1.5, bgcolor: "background.neutral", border: 1, borderColor: "divider" }}>
                <Stack spacing={0.75}>
                  <Row label="Period" value={`${fDay(summary.start)} → ${fDay(summary.end)}`} />
                  <Row label={`${plan.name} price`} value={fMoney(plan.price)} />
                  {summary.carriedIn > 0 && <Row label="Unpaid from current plan" value={`+ ${fMoney(summary.carriedIn)}`} />}
                  {summary.credit > 0 && <Row label="Credit for unused days (estimate)" value={`− ${fMoney(summary.credit)}`} />}
                  {summary.extra > 0 && <Row label="Discount" value={`− ${fMoney(summary.extra)}`} />}
                  {summary.couponAmount > 0 && <Row label={`Coupon ${couponApplied.code}`} value={`− ${fMoney(summary.couponAmount)}`} />}
                  {summary.referralAmount > 0 && <Row label={`Referral discount (${referralPercent}%)`} value={`− ${fMoney(summary.referralAmount)}`} />}
                  {plan.sessions > 0 && <Row label="Sessions included" value={plan.sessions} />}
                  {plan.grantsAccess === false && <Row label="Gym entry" value="Not included (add-on)" />}
                  <Divider />
                  <Row label="Amount due" value={fMoney(summary.due)} strong />
                </Stack>
              </Box>
            </Grid>
          )}

          <Grid item xs={12} sm={5}>
            <TextField
              label="Amount paid now"
              type="number"
              value={form.amount}
              onChange={set("amount")}
              fullWidth
              helperText="The rest is recorded as owed"
              InputProps={{
                inputProps: { min: 0, step: "0.01" },
                endAdornment: <InputAdornment position="end">{currency()}</InputAdornment>,
              }}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField select label="Payment method" value={form.method || "cash"} onChange={set("method")} fullWidth helperText=" ">
              {PAYMENT_METHODS.map((m) => (
                <MenuItem key={m.value} value={m.value}>
                  {m.label}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={3}>
            <Button
              fullWidth
              variant="outlined"
              sx={{ height: 56 }}
              disabled={!summary}
              onClick={() => setForm({ ...form, amount: String(summary.due) })}
            >
              Pay in full
            </Button>
          </Grid>
          <Grid item xs={12}>
            <FormControlLabel
              control={<Checkbox checked={Boolean(form.autoRenew)} onChange={(e) => setForm({ ...form, autoRenew: e.target.checked })} />}
              label={
                <Typography variant="body2">
                  Renew automatically: the next period and its invoice are created a day before this one ends
                </Typography>
              }
            />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Notes" value={form.notes || ""} onChange={set("notes")} fullWidth multiline minRows={1} />
          </Grid>
        </Grid>
      )}
    </FormDialog>
  );
}

function Row({ label, value, strong }) {
  return (
    <Stack direction="row" justifyContent="space-between">
      <Typography variant={strong ? "subtitle1" : "body2"} sx={{ color: strong ? "text.primary" : "text.secondary" }}>
        {label}
      </Typography>
      <Typography variant={strong ? "subtitle1" : "body2"}>{value}</Typography>
    </Stack>
  );
}

Row.propTypes = { label: PropTypes.node, value: PropTypes.node, strong: PropTypes.bool };

MembershipDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  mode: PropTypes.oneOf(["new", "renew", "change"]).isRequired,
  member: PropTypes.object,
  subscription: PropTypes.object,
  plans: PropTypes.array,
  members: PropTypes.array,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};

MembershipDialog.defaultProps = { plans: [], members: [] };
