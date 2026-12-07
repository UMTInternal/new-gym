import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import { Autocomplete, FormControlLabel, Grid, InputAdornment, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import { api, currency } from "../../utils/api";

const EMPTY = {
  code: "",
  description: "",
  type: "percent",
  value: "",
  validFrom: null,
  validTo: null,
  maxUses: "",
  perMemberLimit: "1",
  newMembersOnly: false,
  plans: [],
  isActive: true,
};

const idOf = (v) => (v && typeof v === "object" ? v._id : v);

export default function CouponDialog({ open, coupon, plans, onClose, onSaved }) {
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (!open) return;
    setForm(
      coupon
        ? {
            ...EMPTY,
            code: coupon.code,
            description: coupon.description || "",
            type: coupon.type,
            value: String(coupon.value),
            validFrom: coupon.validFrom ? new Date(coupon.validFrom) : null,
            validTo: coupon.validTo ? new Date(coupon.validTo) : null,
            maxUses: coupon.maxUses ? String(coupon.maxUses) : "",
            perMemberLimit: String(coupon.perMemberLimit || 1),
            newMembersOnly: Boolean(coupon.newMembersOnly),
            plans: (coupon.plans || []).map(idOf),
            isActive: coupon.isActive !== false,
          }
        : EMPTY
    );
  }, [open, coupon]);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const selectedPlans = plans.filter((p) => form.plans.includes(p._id));

  const submit = async () => {
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new Error("The code is 3 to 30 letters, digits, - or _ (no spaces).");
    const value = Number(form.value);
    if (!(value > 0)) throw new Error("Enter the discount.");
    if (form.type === "percent" && value > 100) throw new Error("A percentage discount is at most 100%.");
    if (form.maxUses !== "" && !(Number(form.maxUses) >= 1)) throw new Error("Total uses must be at least 1 (empty = unlimited).");
    if (!(Number(form.perMemberLimit) >= 1)) throw new Error("Uses per member must be at least 1.");
    if (form.validFrom && form.validTo && form.validTo < form.validFrom) throw new Error("The code cannot end before it starts.");
    const body = {
      code,
      description: form.description.trim(),
      type: form.type,
      value,
      validFrom: form.validFrom ? new Date(new Date(form.validFrom).setHours(0, 0, 0, 0)) : "",
      validTo: form.validTo || "",
      maxUses: form.maxUses === "" ? "" : Number(form.maxUses),
      perMemberLimit: Number(form.perMemberLimit),
      newMembersOnly: form.newMembersOnly,
      plans: form.plans,
      isActive: form.isActive,
    };
    if (coupon) await Axios.patch(api(`/api/coupons/${coupon._id}`), body);
    else await Axios.post(api("/api/coupons"), body);
    onSaved(coupon ? "Coupon updated" : `Coupon ${code} created`);
  };

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={submit}
      title={coupon ? "Edit coupon" : "New coupon"}
      subtitle="A code staff enter when selling a membership"
      submitLabel={coupon ? "Save changes" : "Create coupon"}
      maxWidth="sm"
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Code"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            required
            fullWidth
            placeholder="e.g. NEWYEAR25"
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <ToggleButtonGroup exclusive size="small" value={form.type} onChange={(e, v) => v && setForm({ ...form, type: v })} sx={{ mb: 1 }}>
            <ToggleButton value="percent">% off</ToggleButton>
            <ToggleButton value="amount">{currency() || "Amount"} off</ToggleButton>
          </ToggleButtonGroup>
          <TextField
            label="Discount"
            type="number"
            value={form.value}
            onChange={set("value")}
            required
            fullWidth
            InputProps={{
              inputProps: { min: 0, step: "0.01" },
              endAdornment: <InputAdornment position="end">{form.type === "percent" ? "%" : currency()}</InputAdornment>,
            }}
          />
        </Grid>
        <Grid item xs={12}>
          <TextField label="Description" value={form.description} onChange={set("description")} fullWidth placeholder="e.g. New Year offer" />
        </Grid>
        <Grid item xs={12} sm={6}>
          <DatePicker
            label="Valid from"
            value={form.validFrom}
            onChange={(v) => setForm({ ...form, validFrom: v })}
            renderInput={(params) => <TextField {...params} fullWidth helperText="Empty = from today" />}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <DatePicker
            label="Valid until"
            value={form.validTo}
            onChange={(v) => setForm({ ...form, validTo: v })}
            renderInput={(params) => <TextField {...params} fullWidth helperText="Empty = no end date" />}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Total uses"
            type="number"
            value={form.maxUses}
            onChange={set("maxUses")}
            fullWidth
            InputProps={{ inputProps: { min: 1, step: 1 } }}
            helperText={coupon ? `Used ${coupon.usedCount || 0} times. Empty = unlimited` : "Empty = unlimited"}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Uses per member"
            type="number"
            value={form.perMemberLimit}
            onChange={set("perMemberLimit")}
            fullWidth
            InputProps={{ inputProps: { min: 1, step: 1 } }}
          />
        </Grid>
        <Grid item xs={12}>
          <Autocomplete
            multiple
            options={plans}
            value={selectedPlans}
            onChange={(e, value) => setForm({ ...form, plans: value.map((p) => p._id) })}
            getOptionLabel={(p) => p.name}
            isOptionEqualToValue={(a, b) => a._id === b._id}
            renderInput={(params) => <TextField {...params} label="Only for these plans" helperText="Empty = every plan" />}
          />
        </Grid>
        <Grid item xs={12}>
          <FormControlLabel
            control={<Switch checked={form.newMembersOnly} onChange={(e) => setForm({ ...form, newMembersOnly: e.target.checked })} />}
            label={
              <Typography variant="body2">
                Only for a member&apos;s first membership
              </Typography>
            }
          />
          <FormControlLabel
            control={<Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />}
            label={<Typography variant="body2">Active (can be used)</Typography>}
          />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

CouponDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  coupon: PropTypes.object,
  plans: PropTypes.array,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};

CouponDialog.defaultProps = { plans: [] };
