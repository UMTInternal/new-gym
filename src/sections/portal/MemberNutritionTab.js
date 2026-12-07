import PropTypes from "prop-types";
import { useState } from "react";
import Axios from "axios";
import { merge } from "lodash";
import ReactApexChart from "react-apexcharts";
import { useSnackbar } from "notistack";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  Grid,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import EmptyState from "../../components/EmptyState";
import FormDialog from "../../components/FormDialog";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import { BaseOptionChart } from "../../components/charts";
import useApiData from "../../hooks/useApiData";
import { api, errorMessage } from "../../utils/api";
import { DIET_TYPES, MEAL_SLOTS, formatDays, slotLabel } from "../nutrition/nutritionUtils";

function MacroBar({ label, value, target, unit, color = "primary" }) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
        <Typography variant="body2">{label}</Typography>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {Math.round(value * 10) / 10} / {target} {unit} ({pct}%)
        </Typography>
      </Stack>
      <LinearProgress variant="determinate" value={pct} color={color} sx={{ height: 8, borderRadius: 4 }} />
    </Box>
  );
}

MacroBar.propTypes = {
  label: PropTypes.string,
  value: PropTypes.number,
  target: PropTypes.number,
  unit: PropTypes.string,
  color: PropTypes.string,
};

export default function MemberNutritionTab() {
  const { enqueueSnackbar } = useSnackbar();
  const { data, loading, error, reload } = useApiData("/api/portal/nutrition", null);

  const [prefDialog, setPrefDialog] = useState(false);
  const [logDialog, setLogDialog] = useState(false);
  const [aiDialog, setAiDialog] = useState(false);
  const [prefForm, setPrefForm] = useState({});
  const [logForm, setLogForm] = useState({ slot: "breakfast", time: "08:00", name: "", calories: "", protein: "", carbs: "", fats: "" });
  const [aiForm, setAiForm] = useState({ goal: "", notes: "" });

  if (loading && !data) return <Skeleton variant="rectangular" height={320} sx={{ borderRadius: 2 }} />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return null;

  const { member, targets, activePlan, pendingPlans = [], todayLog, daily = [], summary, bodyProgress } = data;
  const dietary = member.dietary || {};
  const totals = todayLog?.totals || { calories: 0, protein: 0, carbs: 0, fats: 0 };

  const openPref = () => {
    setPrefForm({
      dietType: dietary.dietType || "",
      allergies: (dietary.allergies || []).join(", "),
      intolerances: (dietary.intolerances || []).join(", "),
      preferences: (dietary.preferences || []).join(", "),
      dislikes: (dietary.dislikes || []).join(", "),
      mealsPerDay: dietary.mealsPerDay ?? 4,
      notes: dietary.notes || "",
    });
    setPrefDialog(true);
  };

  const savePrefs = async () => {
    await Axios.patch(api("/api/portal/nutrition/preferences"), prefForm);
    setPrefDialog(false);
    enqueueSnackbar("Dietary preferences saved", { variant: "success" });
    reload();
  };

  const logFood = async (entry) => {
    try {
      await Axios.post(api("/api/portal/nutrition/logs"), { date: todayLog.date, addEntry: entry });
      enqueueSnackbar(`Logged ${entry.name}`, { variant: "success" });
      reload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const removeFood = async (entryId) => {
    try {
      await Axios.post(api("/api/portal/nutrition/logs"), { date: todayLog.date, removeEntryId: entryId });
      reload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const updateWater = async (delta) => {
    const next = Math.max(0, Math.round(((todayLog?.waterLiters || 0) + delta) * 10) / 10);
    try {
      await Axios.post(api("/api/portal/nutrition/logs"), { date: todayLog.date, waterLiters: next });
      reload();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const requestAi = async () => {
    await Axios.post(api("/api/portal/nutrition/ai-suggest"), aiForm);
    setAiDialog(false);
    enqueueSnackbar("AI meal suggestion sent to your nutritionist for qualified review", { variant: "info" });
    reload();
  };

  const chartOptions = merge(BaseOptionChart(), {
    xaxis: { categories: daily.map((d) => d.date.slice(5)) },
    yaxis: [{ title: { text: "kcal" } }, { opposite: true, title: { text: "Protein (g)" } }],
    stroke: { width: [3, 2, 2], dashArray: [0, 0, 5] },
  });

  return (
    <Stack spacing={3}>
      {pendingPlans.length > 0 && (
        <Alert severity="info">
          You have {pendingPlans.length} AI meal plan suggestion{pendingPlans.length > 1 ? "s" : ""} currently awaiting review by a qualified nutritionist. Only approved plans become active.
        </Alert>
      )}

      {/* Top info: Nutritionist + Preferences + AI request */}
      <Card sx={{ p: 2.5 }}>
        <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={2} alignItems={{ md: "center" }}>
          <Box>
            <Typography variant="subtitle1">
              {member.nutritionist ? `Assigned nutritionist: ${member.nutritionist.username}` : "No nutritionist assigned yet"}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: "wrap", rowGap: 0.75 }}>
              <Chip size="small" color="primary" label={`Diet: ${dietary.dietType || "Balanced"}`} />
              {(dietary.allergies || []).map((a) => (
                <Chip key={a} size="small" color="error" label={`Allergy: ${a}`} />
              ))}
              {(dietary.preferences || []).map((p) => (
                <Chip key={p} size="small" variant="outlined" label={p} />
              ))}
            </Stack>
          </Box>
          <Stack direction="row" spacing={1.5}>
            <Button variant="outlined" color="inherit" startIcon={<Iconify icon="eva:edit-outline" />} onClick={openPref}>
              Allergies & preferences
            </Button>
            <Button
              variant="outlined"
              color="secondary"
              startIcon={<Iconify icon="mdi:sparkles" />}
              onClick={() => {
                setAiForm({ goal: (member.fitnessGoals || []).join(", "), notes: "" });
                setAiDialog(true);
              }}
            >
              Request AI meal suggestion
            </Button>
          </Stack>
        </Stack>
      </Card>

      {/* Today's targets & logging */}
      <Card>
        <CardHeader
          title="Today's calorie & protein tracking"
          subheader={`Daily target: ${targets.calories} kcal · ${targets.protein}g protein · ${targets.waterLiters}L water`}
          action={
            <Button size="small" variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setLogDialog(true)}>
              Log food
            </Button>
          }
        />
        <CardContent>
          <Grid container spacing={3}>
            <Grid item xs={12} md={5}>
              <Stack spacing={2}>
                <MacroBar label="Calories" value={totals.calories} target={targets.calories} unit="kcal" color="primary" />
                <MacroBar label="Protein" value={totals.protein} target={targets.protein} unit="g" color="success" />
                <MacroBar label="Carbs" value={totals.carbs} target={targets.carbs} unit="g" color="info" />
                <MacroBar label="Fats" value={totals.fats} target={targets.fats} unit="g" color="warning" />
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ pt: 1 }}>
                  <Typography variant="body2">
                    Water: <b>{todayLog?.waterLiters || 0} / {targets.waterLiters} L</b>
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    <Button size="small" variant="outlined" onClick={() => updateWater(-0.25)}>
                      -0.25L
                    </Button>
                    <Button size="small" variant="outlined" onClick={() => updateWater(0.25)}>
                      +0.25L
                    </Button>
                  </Stack>
                </Stack>
              </Stack>
            </Grid>
            <Grid item xs={12} md={7}>
              {!todayLog?.entries?.length ? (
                <EmptyState icon="mdi:food-apple-outline" title="Nothing logged today yet" description="Log your meals or check off items from your approved meal plan below." compact />
              ) : (
                <Stack spacing={1}>
                  {todayLog.entries.map((e) => (
                    <Paper key={e._id} variant="outlined" sx={{ p: 1.5 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="subtitle2">
                            {e.time} · {slotLabel(e.slot)} — {e.name}
                          </Typography>
                          <Typography variant="caption" sx={{ color: "text.secondary" }}>
                            {e.calories} kcal · {e.protein}g P · {e.carbs}g C · {e.fats}g F
                          </Typography>
                        </Box>
                        <IconButton size="small" color="error" onClick={() => removeFood(e._id)} aria-label="Remove logged food">
                          <Iconify icon="eva:trash-2-outline" />
                        </IconButton>
                      </Stack>
                    </Paper>
                  ))}
                </Stack>
              )}
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Approved Active Meal Plan */}
      <Card>
        <CardHeader
          title={activePlan ? `My meal plan: ${activePlan.title}` : "My meal plan"}
          subheader={
            activePlan
              ? [activePlan.nutritionist && `By ${activePlan.nutritionist.username}`, activePlan.reviewedByName && `Approved by ${activePlan.reviewedByName}`]
                  .filter(Boolean)
                  .join(" · ")
              : "Ask your nutritionist to assign or approve a meal plan for you"
          }
          action={activePlan && <Label color="success">Active</Label>}
        />
        <CardContent>
          {!activePlan ? (
            <EmptyState icon="mdi:silverware-fork-knife" title="No active approved meal plan" description="You can request an AI meal suggestion above, which your nutritionist will review and approve." compact />
          ) : (
            <Grid container spacing={2}>
              {(activePlan.meals || []).map((m) => (
                <Grid item xs={12} md={6} key={m._id}>
                  <Paper variant="outlined" sx={{ p: 2, height: "100%" }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                      <Box>
                        <Typography variant="subtitle2">
                          {m.time} · {slotLabel(m.slot)} — {m.name}
                        </Typography>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          {formatDays(m.daysOfWeek)}
                        </Typography>
                        {m.description && (
                          <Typography variant="body2" sx={{ mt: 0.5, color: "text.secondary" }}>
                            {m.description}
                          </Typography>
                        )}
                        <Typography variant="caption" sx={{ display: "block", mt: 0.5, fontWeight: 600 }}>
                          {m.calories} kcal · {m.protein}g P · {m.carbs}g C · {m.fats}g F
                        </Typography>
                      </Box>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() =>
                          logFood({
                            slot: m.slot,
                            time: m.time,
                            name: m.name,
                            calories: m.calories,
                            protein: m.protein,
                            carbs: m.carbs,
                            fats: m.fats,
                            plannedMealId: m._id,
                          })
                        }
                      >
                        Log
                      </Button>
                    </Stack>
                  </Paper>
                </Grid>
              ))}
            </Grid>
          )}
        </CardContent>
      </Card>

      {/* Progress against goals */}
      <Card>
        <CardHeader
          title="14-day progress against fitness goals"
          subheader={`Adherence: ${summary.avgAdherencePct}% · Streak: ${summary.streakDays} days${
            bodyProgress.targetWeight ? ` · Goal weight: ${bodyProgress.targetWeight} kg` : ""
          }`}
        />
        <CardContent>
          <ReactApexChart
            type="line"
            height={250}
            options={chartOptions}
            series={[
              { name: "Calories", data: daily.map((d) => d.calories) },
              { name: "Protein (g)", data: daily.map((d) => d.protein) },
              { name: "Target kcal", data: daily.map((d) => d.targetCalories) },
            ]}
          />
        </CardContent>
      </Card>

      {/* Dialogs */}
      <FormDialog open={prefDialog} onClose={() => setPrefDialog(false)} onSubmit={savePrefs} title="Food preferences & allergies" submitLabel="Save">
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            <TextField select label="Diet type" value={prefForm.dietType || ""} onChange={(e) => setPrefForm({ ...prefForm, dietType: e.target.value })} fullWidth>
              {DIET_TYPES.map((t) => (
                <MenuItem key={t.value} value={t.value}>
                  {t.label}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Meals per day" type="number" value={prefForm.mealsPerDay ?? 4} onChange={(e) => setPrefForm({ ...prefForm, mealsPerDay: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Allergies (comma separated)" value={prefForm.allergies || ""} onChange={(e) => setPrefForm({ ...prefForm, allergies: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Intolerances (comma separated)" value={prefForm.intolerances || ""} onChange={(e) => setPrefForm({ ...prefForm, intolerances: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Food preferences" value={prefForm.preferences || ""} onChange={(e) => setPrefForm({ ...prefForm, preferences: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Disliked foods" value={prefForm.dislikes || ""} onChange={(e) => setPrefForm({ ...prefForm, dislikes: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Dietary notes" value={prefForm.notes || ""} onChange={(e) => setPrefForm({ ...prefForm, notes: e.target.value })} multiline minRows={2} fullWidth />
          </Grid>
        </Grid>
      </FormDialog>

      <FormDialog
        open={logDialog}
        onClose={() => setLogDialog(false)}
        onSubmit={async () => {
          if (!logForm.name.trim()) throw new Error("Enter the food name.");
          await logFood({
            ...logForm,
            calories: Number(logForm.calories) || 0,
            protein: Number(logForm.protein) || 0,
            carbs: Number(logForm.carbs) || 0,
            fats: Number(logForm.fats) || 0,
          });
          setLogDialog(false);
        }}
        title="Log food / meal"
        submitLabel="Log food"
      >
        <Grid container spacing={2}>
          <Grid item xs={6}>
            <TextField select label="Slot" value={logForm.slot} onChange={(e) => setLogForm({ ...logForm, slot: e.target.value })} fullWidth>
              {MEAL_SLOTS.map((s) => (
                <MenuItem key={s.value} value={s.value}>
                  {s.label}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={6}>
            <TextField label="Time" type="time" value={logForm.time} onChange={(e) => setLogForm({ ...logForm, time: e.target.value })} fullWidth InputLabelProps={{ shrink: true }} />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Meal / food" value={logForm.name} onChange={(e) => setLogForm({ ...logForm, name: e.target.value })} required fullWidth />
          </Grid>
          <Grid item xs={3}>
            <TextField label="kcal" type="number" value={logForm.calories} onChange={(e) => setLogForm({ ...logForm, calories: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={3}>
            <TextField label="Protein (g)" type="number" value={logForm.protein} onChange={(e) => setLogForm({ ...logForm, protein: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={3}>
            <TextField label="Carbs (g)" type="number" value={logForm.carbs} onChange={(e) => setLogForm({ ...logForm, carbs: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={3}>
            <TextField label="Fats (g)" type="number" value={logForm.fats} onChange={(e) => setLogForm({ ...logForm, fats: e.target.value })} fullWidth />
          </Grid>
        </Grid>
      </FormDialog>

      <FormDialog open={aiDialog} onClose={() => setAiDialog(false)} onSubmit={requestAi} title="Request AI meal suggestion" submitLabel="Submit for nutritionist review">
        <Stack spacing={2}>
          <Alert severity="warning">
            AI-generated meal suggestions are reviewed by a qualified nutritionist before they become active in your plan.
          </Alert>
          <TextField label="Goal" value={aiForm.goal} onChange={(e) => setAiForm({ ...aiForm, goal: e.target.value })} fullWidth />
          <TextField label="Additional notes" value={aiForm.notes} onChange={(e) => setAiForm({ ...aiForm, notes: e.target.value })} multiline minRows={2} fullWidth />
        </Stack>
      </FormDialog>
    </Stack>
  );
}
