import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import Axios from "axios";
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import DatePicker from "@mui/lab/DatePicker";
import FormDialog from "../../components/FormDialog";
import Iconify from "../../components/Iconify";
import { api, fullName } from "../../utils/api";
import { DAYS, MEAL_SLOTS } from "./nutritionUtils";

const emptyMeal = (slot = "breakfast") => {
  const def = MEAL_SLOTS.find((s) => s.value === slot) || MEAL_SLOTS[0];
  return {
    slot: def.value,
    time: def.time,
    daysOfWeek: [],
    name: "",
    description: "",
    calories: "",
    protein: "",
    carbs: "",
    fats: "",
    fiber: "",
    alternatives: "",
  };
};

const initialState = (plan, memberId, nutritionistId, defaults) => {
  if (plan) {
    return {
      member: plan.member?._id || plan.member || memberId || "",
      nutritionist: plan.nutritionist?._id || plan.nutritionist || nutritionistId || "",
      title: plan.title || "",
      goal: plan.goal || "",
      startDate: plan.startDate ? new Date(plan.startDate) : null,
      endDate: plan.endDate ? new Date(plan.endDate) : null,
      status: plan.status || "draft",
      targets: {
        calories: plan.targets?.calories ?? 2000,
        protein: plan.targets?.protein ?? 120,
        carbs: plan.targets?.carbs ?? 220,
        fats: plan.targets?.fats ?? 65,
        fiber: plan.targets?.fiber ?? 28,
        waterLiters: plan.targets?.waterLiters ?? 2.5,
      },
      meals: (plan.meals || []).map((m) => ({
        ...m,
        daysOfWeek: m.daysOfWeek || [],
      })),
      notes: plan.notes || "",
    };
  }
  return {
    member: memberId || "",
    nutritionist: nutritionistId || "",
    title: "",
    goal: "",
    startDate: new Date(),
    endDate: null,
    status: "active",
    targets: {
      calories: defaults?.calories ?? 2100,
      protein: defaults?.protein ?? 130,
      carbs: defaults?.carbs ?? 220,
      fats: defaults?.fats ?? 65,
      fiber: defaults?.fiber ?? 28,
      waterLiters: defaults?.waterLiters ?? 2.5,
    },
    meals: [emptyMeal("breakfast"), emptyMeal("lunch"), emptyMeal("dinner")],
    notes: "",
  };
};

export default function DietPlanDialog({ open, onClose, onSaved, plan, memberId, members, nutritionists, defaultTargets }) {
  const [form, setForm] = useState(() => initialState(plan, memberId, "", defaultTargets));

  useEffect(() => {
    if (open) {
      const mObj = members.find((m) => m._id === (plan?.member?._id || plan?.member || memberId));
      const nutId = plan?.nutritionist?._id || plan?.nutritionist || mObj?.nutritionist?._id || mObj?.nutritionist || "";
      setForm(initialState(plan, memberId, nutId, defaultTargets));
    }
  }, [open, plan, memberId, members, defaultTargets]);

  const setField = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setTarget = (k) => (e) => setForm({ ...form, targets: { ...form.targets, [k]: e.target.value } });

  const updateMeal = (idx, patch) => {
    const next = [...form.meals];
    next[idx] = { ...next[idx], ...patch };
    setForm({ ...form, meals: next });
  };

  const mealSums = useMemo(
    () =>
      form.meals.reduce(
        (acc, m) => ({
          calories: acc.calories + (Number(m.calories) || 0),
          protein: acc.protein + (Number(m.protein) || 0),
          carbs: acc.carbs + (Number(m.carbs) || 0),
          fats: acc.fats + (Number(m.fats) || 0),
        }),
        { calories: 0, protein: 0, carbs: 0, fats: 0 }
      ),
    [form.meals]
  );

  const handleSubmit = async () => {
    if (!form.member) throw new Error("Choose a member.");
    if (!form.title.trim()) throw new Error("Enter a plan title.");
    const meals = form.meals
      .filter((m) => m.name.trim())
      .map((m) => ({
        ...m,
        calories: Number(m.calories) || 0,
        protein: Number(m.protein) || 0,
        carbs: Number(m.carbs) || 0,
        fats: Number(m.fats) || 0,
        fiber: Number(m.fiber) || 0,
      }));
    if (!meals.length) throw new Error("Add at least one scheduled meal.");

    const payload = {
      member: form.member,
      nutritionist: form.nutritionist || undefined,
      title: form.title.trim(),
      goal: form.goal.trim(),
      startDate: form.startDate || undefined,
      endDate: form.endDate || undefined,
      status: form.status,
      targets: {
        calories: Number(form.targets.calories) || 0,
        protein: Number(form.targets.protein) || 0,
        carbs: Number(form.targets.carbs) || 0,
        fats: Number(form.targets.fats) || 0,
        fiber: Number(form.targets.fiber) || 0,
        waterLiters: Number(form.targets.waterLiters) || 0,
      },
      meals,
      notes: form.notes.trim(),
    };

    if (plan?._id) {
      await Axios.patch(api(`/api/nutrition/plans/${plan._id}`), payload);
      onSaved("Meal plan updated");
    } else {
      await Axios.post(api("/api/nutrition/plans"), payload);
      onSaved("Meal plan saved");
    }
  };

  const isPendingAi = plan?.aiGenerated && plan?.reviewStatus !== "approved";

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      maxWidth="md"
      title={plan?._id ? "Edit meal plan" : "Create meal plan"}
      subtitle="Configure daily calorie/macro targets and scheduled meals."
      submitLabel={plan?._id ? "Save changes" : "Save meal plan"}
    >
      <Stack spacing={2.5}>
        {isPendingAi && (
          <Alert severity="warning">
            This is an AI-generated suggestion. It cannot be activated until reviewed and approved by a qualified professional.
          </Alert>
        )}

        <Grid container spacing={2}>
          {!memberId && (
            <Grid item xs={12} sm={6}>
              <TextField select label="Member" value={form.member} onChange={setField("member")} required fullWidth disabled={Boolean(plan?._id)}>
                {members.map((m) => (
                  <MenuItem key={m._id} value={m._id}>
                    {fullName(m)} {m.memberCode ? `(${m.memberCode})` : ""}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
          )}
          <Grid item xs={12} sm={memberId ? 6 : 6}>
            <TextField select label="Assigned nutritionist" value={form.nutritionist} onChange={setField("nutritionist")} fullWidth>
              <MenuItem value="">
                <em>Unassigned</em>
              </MenuItem>
              {nutritionists.map((n) => (
                <MenuItem key={n._id} value={n._id}>
                  {n.username} ({n.roles?.map((r) => r.label).join(", ")})
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Plan title" placeholder="e.g. Lean Cut 1900 kcal" value={form.title} onChange={setField("title")} required fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Fitness / nutrition goal" placeholder="e.g. Fat loss & muscle retention" value={form.goal} onChange={setField("goal")} fullWidth />
          </Grid>
          <Grid item xs={12} sm={4}>
            <DatePicker
              label="Start date"
              value={form.startDate}
              onChange={(v) => setForm({ ...form, startDate: v })}
              renderInput={(params) => <TextField {...params} fullWidth />}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <DatePicker
              label="End date (optional)"
              value={form.endDate}
              onChange={(v) => setForm({ ...form, endDate: v })}
              renderInput={(params) => <TextField {...params} fullWidth />}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField select label="Status" value={form.status} onChange={setField("status")} fullWidth>
              <MenuItem value="draft">Draft</MenuItem>
              <MenuItem value="pending_review">Pending review</MenuItem>
              {(!plan?.aiGenerated || plan?.reviewStatus === "approved") && <MenuItem value="active">Active</MenuItem>}
              <MenuItem value="completed">Completed</MenuItem>
              <MenuItem value="archived">Archived</MenuItem>
            </TextField>
          </Grid>
        </Grid>

        <Divider />
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
            Daily nutrition targets
          </Typography>
          <Grid container spacing={1.5}>
            {[
              ["calories", "Calories", "kcal"],
              ["protein", "Protein", "g"],
              ["carbs", "Carbs", "g"],
              ["fats", "Fats", "g"],
              ["fiber", "Fiber", "g"],
              ["waterLiters", "Water", "L"],
            ].map(([k, label, unit]) => (
              <Grid item xs={6} sm={4} md={2} key={k}>
                <TextField
                  label={label}
                  type="number"
                  size="small"
                  value={form.targets[k]}
                  onChange={setTarget(k)}
                  fullWidth
                  InputProps={{
                    inputProps: { min: 0, step: k === "waterLiters" ? "0.1" : "1" },
                    endAdornment: <InputAdornment position="end">{unit}</InputAdornment>,
                  }}
                />
              </Grid>
            ))}
          </Grid>
        </Box>

        <Divider />
        <Box>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
            <Box>
              <Typography variant="subtitle2">Scheduled meals ({form.meals.length})</Typography>
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                Meal totals: {Math.round(mealSums.calories)} kcal · {Math.round(mealSums.protein)}g protein · {Math.round(mealSums.carbs)}g carbs · {Math.round(mealSums.fats)}g fats
              </Typography>
            </Box>
            <Button size="small" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setForm({ ...form, meals: [...form.meals, emptyMeal("mid_morning")] })}>
              Add meal
            </Button>
          </Stack>

          <Stack spacing={2}>
            {form.meals.map((meal, idx) => (
              <Paper key={idx} variant="outlined" sx={{ p: 2 }}>
                <Grid container spacing={1.5} alignItems="center">
                  <Grid item xs={6} sm={3}>
                    <TextField
                      select
                      size="small"
                      label="Slot"
                      value={meal.slot}
                      onChange={(e) => {
                        const def = MEAL_SLOTS.find((s) => s.value === e.target.value);
                        updateMeal(idx, { slot: e.target.value, time: meal.time || def?.time || "12:00" });
                      }}
                      fullWidth
                    >
                      {MEAL_SLOTS.map((s) => (
                        <MenuItem key={s.value} value={s.value}>
                          {s.label}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Grid>
                  <Grid item xs={4} sm={2}>
                    <TextField
                      size="small"
                      label="Time"
                      type="time"
                      value={meal.time || "08:00"}
                      onChange={(e) => updateMeal(idx, { time: e.target.value })}
                      fullWidth
                      InputLabelProps={{ shrink: true }}
                    />
                  </Grid>
                  <Grid item xs={10} sm={6}>
                    <TextField
                      size="small"
                      label="Meal name"
                      placeholder="e.g. Grilled chicken salad"
                      value={meal.name}
                      onChange={(e) => updateMeal(idx, { name: e.target.value })}
                      fullWidth
                    />
                  </Grid>
                  <Grid item xs={2} sm={1} sx={{ textAlign: "right" }}>
                    <IconButton size="small" color="error" onClick={() => setForm({ ...form, meals: form.meals.filter((_, i) => i !== idx) })} aria-label="Remove meal">
                      <Iconify icon="eva:trash-2-outline" />
                    </IconButton>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <TextField
                      size="small"
                      label="Portions / notes"
                      value={meal.description || ""}
                      onChange={(e) => updateMeal(idx, { description: e.target.value })}
                      fullWidth
                    />
                  </Grid>
                  <Grid item xs={3} sm={1.5}>
                    <TextField size="small" type="number" label="kcal" value={meal.calories} onChange={(e) => updateMeal(idx, { calories: e.target.value })} fullWidth />
                  </Grid>
                  <Grid item xs={3} sm={1.5}>
                    <TextField size="small" type="number" label="Pro (g)" value={meal.protein} onChange={(e) => updateMeal(idx, { protein: e.target.value })} fullWidth />
                  </Grid>
                  <Grid item xs={3} sm={1.5}>
                    <TextField size="small" type="number" label="Carb (g)" value={meal.carbs} onChange={(e) => updateMeal(idx, { carbs: e.target.value })} fullWidth />
                  </Grid>
                  <Grid item xs={3} sm={1.5}>
                    <TextField size="small" type="number" label="Fat (g)" value={meal.fats} onChange={(e) => updateMeal(idx, { fats: e.target.value })} fullWidth />
                  </Grid>
                  <Grid item xs={12}>
                    <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
                      <Typography variant="caption" sx={{ color: "text.secondary", mr: 1 }}>
                        Days (empty = every day):
                      </Typography>
                      {DAYS.map((d, dIdx) => {
                        const on = (meal.daysOfWeek || []).includes(dIdx);
                        return (
                          <Chip
                            key={d}
                            label={d}
                            size="small"
                            clickable
                            color={on ? "primary" : "default"}
                            variant={on ? "filled" : "outlined"}
                            onClick={() =>
                              updateMeal(idx, {
                                daysOfWeek: on ? meal.daysOfWeek.filter((x) => x !== dIdx) : [...(meal.daysOfWeek || []), dIdx].sort(),
                              })
                            }
                          />
                        );
                      })}
                    </Stack>
                  </Grid>
                </Grid>
              </Paper>
            ))}
          </Stack>
        </Box>

        <TextField label="Dietary instructions & notes" value={form.notes} onChange={setField("notes")} multiline minRows={2} fullWidth />
      </Stack>
    </FormDialog>
  );
}

DietPlanDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
  plan: PropTypes.object,
  memberId: PropTypes.string,
  members: PropTypes.array,
  nutritionists: PropTypes.array,
  defaultTargets: PropTypes.object,
};

DietPlanDialog.defaultProps = { plan: null, memberId: "", members: [], nutritionists: [], defaultTargets: null };
