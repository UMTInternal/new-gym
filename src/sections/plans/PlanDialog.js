import PropTypes from "prop-types";
import { useEffect, useState } from "react";
import Axios from "axios";
import {
  Chip,
  FormControlLabel,
  Grid,
  InputAdornment,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import FormDialog from "../../components/FormDialog";
import { api, currency } from "../../utils/api";
import { DURATION_PRESETS, DURATION_UNITS, PLAN_CATEGORIES } from "../memberships/membershipUtils";

const EMPTY = {
  name: "",
  category: "standard",
  durationValue: 1,
  durationUnit: "month",
  price: "",
  sportType: "",
  maxMembers: 1,
  maxFreezeDays: "",
  sessions: "",
  grantsAccess: true,
  accessFrom: "",
  accessTo: "",
  accessDays: [],
  company: "",
  description: "",
  isActive: true,
};

export default function PlanDialog({ open, onClose, onSaved, plan, sports }) {
  const edit = Boolean(plan);
  const [form, setForm] = useState(EMPTY);

  useEffect(() => {
    if (!open) return;
    setForm(
      plan
        ? {
            ...EMPTY,
            ...plan,
            sportType: plan.sportType?._id || plan.sportType || "",
            maxFreezeDays: plan.maxFreezeDays ?? "",
            sessions: plan.sessions ?? "",
            grantsAccess: plan.grantsAccess !== false,
            accessFrom: plan.accessFrom || "",
            accessTo: plan.accessTo || "",
            accessDays: plan.accessDays || [],
            company: plan.company || "",
            description: plan.description || "",
          }
        : EMPTY
    );
  }, [open, plan]);

  const set = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  const setCategory = (event) => {
    const category = event.target.value;
    let { maxMembers, durationValue, durationUnit, price } = form;
    if (category === "couple") maxMembers = 2;
    else if (category === "family") maxMembers = Math.max(3, Number(maxMembers) || 0);
    else maxMembers = 1;
    if (category === "trial" && !edit) {
      durationValue = 7;
      durationUnit = "day";
      price = price === "" ? 0 : price;
    }
    // add-ons (locker, towel, diet plan...) are sold next to a membership and never open the door
    let { grantsAccess } = form;
    if (category === "addon") grantsAccess = false;
    else if (form.category === "addon") grantsAccess = true;
    setForm({ ...form, category, maxMembers, durationValue, durationUnit, price, grantsAccess });
  };

  const handleSubmit = async () => {
    if (!form.name.trim()) throw new Error("Give the plan a name.");
    if (!(Number(form.durationValue) >= 1)) throw new Error("Duration must be at least 1.");
    if (form.price === "" || Number(form.price) < 0) throw new Error("Enter the price (0 for a free plan).");
    if (form.category === "family" && Number(form.maxMembers) < 2) throw new Error("A family plan covers at least 2 people.");
    if (Boolean(form.accessFrom) !== Boolean(form.accessTo)) throw new Error("Give both the start and the end of the entry hours, or neither.");
    if (form.accessFrom && form.accessFrom === form.accessTo) throw new Error("The entry hours cannot start and end at the same time.");
    if (form.sessions !== "" && !(Number(form.sessions) >= 1)) throw new Error("Sessions included must be at least 1 (leave it empty for no limit).");

    const body = {
      name: form.name.trim(),
      category: form.category,
      durationValue: Number(form.durationValue),
      durationUnit: form.durationUnit,
      price: Number(form.price),
      sportType: form.sportType || "",
      maxMembers: Number(form.maxMembers) || 1,
      maxFreezeDays: form.maxFreezeDays === "" ? "" : Number(form.maxFreezeDays),
      sessions: form.sessions === "" ? "" : Number(form.sessions),
      grantsAccess: form.category === "addon" ? false : form.grantsAccess,
      accessFrom: form.accessFrom || "",
      accessTo: form.accessTo || "",
      accessDays: form.accessDays.length === 7 ? [] : form.accessDays,
      company: form.company.trim(),
      description: form.description.trim(),
      isActive: form.isActive,
    };
    if (edit) await Axios.patch(api(`/api/plans/${plan._id}`), body);
    else await Axios.post(api("/api/plans"), body);
    onSaved(edit ? "Plan updated" : "Plan created");
  };

  const shared = ["couple", "family"].includes(form.category);

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      title={edit ? "Edit plan" : "New membership plan"}
      subtitle={edit ? plan.name : "Plans are what members buy: a length, a price and its rules."}
      submitLabel={edit ? "Save changes" : "Create plan"}
    >
      <Grid container spacing={2.5}>
        <Grid item xs={12} sm={7}>
          <TextField label="Plan name" value={form.name} onChange={set("name")} required fullWidth placeholder="e.g. Quarterly" />
        </Grid>
        <Grid item xs={12} sm={5}>
          <TextField select label="Type" value={form.category} onChange={setCategory} fullWidth>
            {PLAN_CATEGORIES.map((c) => (
              <MenuItem key={c.value} value={c.value}>
                {c.label}
              </MenuItem>
            ))}
          </TextField>
        </Grid>

        <Grid item xs={12}>
          <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
            Length
          </Typography>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1, mb: 2 }}>
            {DURATION_PRESETS.map((p) => {
              const selected = Number(form.durationValue) === p.value && form.durationUnit === p.unit;
              return (
                <Chip
                  key={p.label}
                  label={p.label}
                  color={selected ? "primary" : "default"}
                  variant={selected ? "filled" : "outlined"}
                  onClick={() => setForm({ ...form, durationValue: p.value, durationUnit: p.unit })}
                />
              );
            })}
          </Stack>
          <Grid container spacing={2}>
            <Grid item xs={6}>
              <TextField
                label="Duration"
                type="number"
                value={form.durationValue}
                onChange={set("durationValue")}
                required
                fullWidth
                InputProps={{ inputProps: { min: 1, step: 1 } }}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField select label="Unit" value={form.durationUnit} onChange={set("durationUnit")} fullWidth>
                {DURATION_UNITS.map((u) => (
                  <MenuItem key={u.value} value={u.value}>
                    {u.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
          </Grid>
        </Grid>

        <Grid item xs={12} sm={6}>
          <TextField
            label="Price"
            type="number"
            value={form.price}
            onChange={set("price")}
            required
            fullWidth
            InputProps={{
              inputProps: { min: 0, step: "0.01" },
              endAdornment: <InputAdornment position="end">{currency()}</InputAdornment>,
            }}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            select
            label="Sport"
            value={form.sportType}
            onChange={set("sportType")}
            fullWidth
            helperText="Leave on 'Whole gym' for full access"
          >
            <MenuItem value="">Whole gym</MenuItem>
            {sports.map((s) => (
              <MenuItem key={s._id} value={s._id}>
                {s.name}
              </MenuItem>
            ))}
          </TextField>
        </Grid>

        {shared && (
          <Grid item xs={12} sm={6}>
            <TextField
              label="People covered"
              type="number"
              value={form.maxMembers}
              onChange={set("maxMembers")}
              disabled={form.category === "couple"}
              fullWidth
              InputProps={{ inputProps: { min: 2, max: 10 } }}
              helperText="The holder plus the members sharing it"
            />
          </Grid>
        )}
        <Grid item xs={12} sm={6}>
          <TextField
            label="Freeze days allowed"
            type="number"
            value={form.maxFreezeDays}
            onChange={set("maxFreezeDays")}
            fullWidth
            InputProps={{ inputProps: { min: 0 } }}
            helperText="Empty = no limit, 0 = freezing not allowed"
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Sessions included"
            type="number"
            value={form.sessions}
            onChange={set("sessions")}
            fullWidth
            InputProps={{ inputProps: { min: 1, step: 1 } }}
            helperText="For training or class packs. Empty = no limit"
          />
        </Grid>
        {form.category !== "addon" && (
          <Grid item xs={12}>
            <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
              Entry hours (e.g. an off-peak plan). Leave empty for any time, every day.
            </Typography>
            <Grid container spacing={2} alignItems="center">
              <Grid item xs={6}>
                <TextField label="From" type="time" value={form.accessFrom} onChange={set("accessFrom")} fullWidth InputLabelProps={{ shrink: true }} />
              </Grid>
              <Grid item xs={6}>
                <TextField label="Until" type="time" value={form.accessTo} onChange={set("accessTo")} fullWidth InputLabelProps={{ shrink: true }} />
              </Grid>
              <Grid item xs={12}>
                <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => {
                    const on = form.accessDays.includes(i);
                    return (
                      <Chip
                        key={day}
                        size="small"
                        label={day}
                        color={on ? "primary" : "default"}
                        variant={on ? "filled" : "outlined"}
                        onClick={() =>
                          setForm({ ...form, accessDays: on ? form.accessDays.filter((d) => d !== i) : [...form.accessDays, i].sort() })
                        }
                      />
                    );
                  })}
                </Stack>
                <Typography variant="caption" sx={{ color: "text.secondary" }}>
                  {form.accessDays.length && form.accessDays.length < 7 ? "Entry only on the chosen days" : "Every day"}
                </Typography>
              </Grid>
            </Grid>
          </Grid>
        )}
        {form.category === "corporate" && (
          <Grid item xs={12} sm={6}>
            <TextField label="Company" value={form.company} onChange={set("company")} fullWidth />
          </Grid>
        )}
        <Grid item xs={12}>
          <TextField label="Description" value={form.description} onChange={set("description")} fullWidth multiline minRows={2} />
        </Grid>
        <Grid item xs={12}>
          <FormControlLabel
            control={<Switch checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />}
            label="On sale (can be chosen for new memberships)"
          />
          <FormControlLabel
            control={
              <Switch
                checked={form.category !== "addon" && form.grantsAccess}
                disabled={form.category === "addon"}
                onChange={(e) => setForm({ ...form, grantsAccess: e.target.checked })}
              />
            }
            label={form.category === "addon" ? "Add-ons do not give gym entry on their own" : "Gives gym entry (check-in)"}
          />
        </Grid>
      </Grid>
    </FormDialog>
  );
}

PlanDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  plan: PropTypes.object,
  sports: PropTypes.array,
};

PlanDialog.defaultProps = { sports: [] };
