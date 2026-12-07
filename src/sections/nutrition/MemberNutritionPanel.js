import PropTypes from "prop-types";
import { useCallback, useEffect, useState } from "react";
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
  Divider,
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
import DatePicker from "@mui/lab/DatePicker";
import EmptyState from "../../components/EmptyState";
import FormDialog from "../../components/FormDialog";
import Iconify from "../../components/Iconify";
import Label from "../../components/Label";
import { BaseOptionChart } from "../../components/charts";
import { api, can, errorMessage } from "../../utils/api";
import { fDay, isoDay } from "../memberships/membershipUtils";
import DietPlanDialog from "./DietPlanDialog";
import ReviewPlanDialog from "./ReviewPlanDialog";
import { DIET_TYPES, MEAL_SLOTS, PLAN_STATUS, REVIEW_STATUS, formatDays, slotLabel } from "./nutritionUtils";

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

MacroBar.propTypes = { label: PropTypes.string, value: PropTypes.number, target: PropTypes.number, unit: PropTypes.string, color: PropTypes.string };

export default function MemberNutritionPanel({ memberId, nutritionists = [], onUpdated }) {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("nutrition.manage");
  const canReview = can("nutrition.review");

  const [date, setDate] = useState(new Date());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [planDialog, setPlanDialog] = useState({ open: false, plan: null });
  const [reviewPlan, setReviewPlan] = useState(null);
  const [dietDialog, setDietDialog] = useState(false);
  const [logDialog, setLogDialog] = useState(false);
  const [aiDialog, setAiDialog] = useState(false);
  const [dietForm, setDietForm] = useState({});
  const [logForm, setLogForm] = useState({ slot: "breakfast", time: "08:00", name: "", calories: "", protein: "", carbs: "", fats: "" });
  const [aiForm, setAiForm] = useState({ goal: "", notes: "" });

  const dayStr = isoDay(date && !Number.isNaN(date.getTime()) ? date : new Date());

  const load = useCallback(async () => {
    if (!memberId) return;
    setError("");
    try {
      const res = await Axios.get(api(`/api/nutrition/members/${memberId}?date=${dayStr}&days=14`));
      setData(res.data);
    } catch (err) {
      setError(errorMessage(err, "Could not load nutrition profile"));
    } finally {
      setLoading(false);
    }
  }, [memberId, dayStr]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const assignNutritionist = async (userId) => {
    try {
      await Axios.post(api("/api/nutrition/assign"), { member: memberId, nutritionist: userId || null });
      enqueueSnackbar(userId ? "Nutritionist assigned" : "Nutritionist unassigned", { variant: "success" });
      load();
      if (onUpdated) onUpdated();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const openDietaryEdit = () => {
    const d = data?.member?.dietary || {};
    const gt = data?.member?.goalTargets || {};
    setDietForm({
      dietType: d.dietType || "",
      allergies: (d.allergies || []).join(", "),
      intolerances: (d.intolerances || []).join(", "),
      dislikes: (d.dislikes || []).join(", "),
      preferences: (d.preferences || []).join(", "),
      mealsPerDay: d.mealsPerDay ?? 4,
      calorieTarget: d.calorieTarget ?? "",
      proteinTarget: d.proteinTarget ?? "",
      carbsTarget: d.carbsTarget ?? "",
      fatsTarget: d.fatsTarget ?? "",
      waterTargetLiters: d.waterTargetLiters ?? "",
      notes: d.notes || "",
      fitnessGoals: (data?.member?.fitnessGoals || []).join(", "),
      goalNotes: data?.member?.goalNotes || "",
      targetWeight: gt.targetWeight ?? "",
      targetBodyFat: gt.targetBodyFat ?? "",
      weeklyWorkouts: gt.weeklyWorkouts ?? "",
    });
    setDietDialog(true);
  };

  const saveDietary = async () => {
    await Axios.patch(api(`/api/nutrition/members/${memberId}/dietary`), {
      ...dietForm,
      fitnessGoals: dietForm.fitnessGoals.split(",").map((s) => s.trim()).filter(Boolean),
      goalTargets: {
        targetWeight: dietForm.targetWeight,
        targetBodyFat: dietForm.targetBodyFat,
        weeklyWorkouts: dietForm.weeklyWorkouts,
      },
    });
    setDietDialog(false);
    enqueueSnackbar("Dietary preferences & goals updated", { variant: "success" });
    load();
    if (onUpdated) onUpdated();
  };

  const logMeal = async (entry) => {
    try {
      await Axios.post(api("/api/nutrition/logs"), { member: memberId, date: dayStr, addEntry: entry });
      enqueueSnackbar(`Logged ${entry.name}`, { variant: "success" });
      load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const removeLogEntry = async (entryId) => {
    try {
      await Axios.post(api("/api/nutrition/logs"), { member: memberId, date: dayStr, removeEntryId: entryId });
      load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const updateWater = async (delta) => {
    const next = Math.max(0, Math.round(((data?.todayLog?.waterLiters || 0) + delta) * 10) / 10);
    try {
      await Axios.post(api("/api/nutrition/logs"), { member: memberId, date: dayStr, waterLiters: next });
      load();
    } catch (err) {
      enqueueSnackbar(errorMessage(err), { variant: "error" });
    }
  };

  const requestAiSuggestion = async () => {
    await Axios.post(api("/api/nutrition/plans/ai-suggest"), { member: memberId, goal: aiForm.goal, notes: aiForm.notes });
    setAiDialog(false);
    enqueueSnackbar("AI suggestion created — queued for qualified professional review", { variant: "info" });
    load();
    if (onUpdated) onUpdated();
  };

  if (loading) return <Skeleton variant="rectangular" height={340} sx={{ borderRadius: 2 }} />;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return null;

  const { member, targets, activePlan, plans = [], todayLog, daily = [], summary, bodyProgress } = data;
  const dietary = member.dietary || {};
  const totals = todayLog?.totals || { calories: 0, protein: 0, carbs: 0, fats: 0, fiber: 0 };

  const chartOptions = merge(BaseOptionChart(), {
    xaxis: { categories: daily.map((d) => d.date.slice(5)) },
    yaxis: [{ title: { text: "kcal" } }, { opposite: true, title: { text: "Protein (g)" } }],
    stroke: { width: [3, 2, 2], dashArray: [0, 0, 5] },
  });

  return (
    <Stack spacing={3}>
      {/* Top actions & Nutritionist assignment */}
      <Card sx={{ p: 2.5 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems={{ md: "center" }} justifyContent="space-between">
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
            <TextField
              select
              size="small"
              label="Assigned nutritionist"
              value={member.nutritionist?._id || ""}
              onChange={(e) => assignNutritionist(e.target.value)}
              disabled={!canManage}
              sx={{ minWidth: 240 }}
            >
              <MenuItem value="">
                <em>Unassigned</em>
              </MenuItem>
              {nutritionists.map((n) => (
                <MenuItem key={n._id} value={n._id}>
                  {n.username} ({n.roles?.map((r) => r.label).join(", ")})
                </MenuItem>
              ))}
            </TextField>
            {canManage && (
              <Button variant="outlined" color="inherit" startIcon={<Iconify icon="eva:edit-outline" />} onClick={openDietaryEdit}>
                Dietary profile & goals
              </Button>
            )}
          </Stack>
          {canManage && (
            <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", rowGap: 1 }}>
              <Button
                variant="outlined"
                color="secondary"
                startIcon={<Iconify icon="mdi:sparkles" />}
                onClick={() => {
                  setAiForm({ goal: (member.fitnessGoals || []).join(", "), notes: "" });
                  setAiDialog(true);
                }}
              >
                AI meal suggestion
              </Button>
              <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setPlanDialog({ open: true, plan: null })}>
                New meal plan
              </Button>
            </Stack>
          )}
        </Stack>
      </Card>

      {/* Dietary Profile & Goal Progress KPIs */}
      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Food preferences, allergies & dietary notes" />
            <CardContent>
              <Stack spacing={1.5}>
                <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
                  <Chip size="small" color="primary" label={`Diet: ${dietary.dietType || "Balanced"}`} />
                  <Chip size="small" variant="outlined" label={`${dietary.mealsPerDay || 4} meals/day`} />
                  {(dietary.allergies || []).map((a) => (
                    <Chip key={a} size="small" color="error" label={`Allergy: ${a}`} />
                  ))}
                  {(dietary.intolerances || []).map((a) => (
                    <Chip key={a} size="small" color="warning" label={`Intolerance: ${a}`} />
                  ))}
                  {(dietary.preferences || []).map((p) => (
                    <Chip key={p} size="small" color="success" variant="outlined" label={p} />
                  ))}
                  {(dietary.dislikes || []).map((d) => (
                    <Chip key={d} size="small" variant="outlined" label={`Avoids: ${d}`} />
                  ))}
                </Stack>
                {dietary.notes ? (
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    {dietary.notes}
                  </Typography>
                ) : (
                  <Typography variant="body2" sx={{ color: "text.disabled" }}>
                    No dietary notes recorded yet.
                  </Typography>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card sx={{ height: "100%" }}>
            <CardHeader title="Progress against fitness goals" subheader={(member.fitnessGoals || []).join(" · ") || "No fitness goals set"} />
            <CardContent>
              <Grid container spacing={2}>
                <Grid item xs={6} sm={3}>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Adherence (14d)
                  </Typography>
                  <Typography variant="h5">{summary.avgAdherencePct}%</Typography>
                </Grid>
                <Grid item xs={6} sm={3}>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Streak
                  </Typography>
                  <Typography variant="h5">{summary.streakDays}d</Typography>
                </Grid>
                <Grid item xs={6} sm={3}>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Weight
                  </Typography>
                  <Typography variant="h5">{bodyProgress.latestWeight ? `${bodyProgress.latestWeight} kg` : "—"}</Typography>
                  {bodyProgress.targetWeight && (
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      Target {bodyProgress.targetWeight} kg
                    </Typography>
                  )}
                </Grid>
                <Grid item xs={6} sm={3}>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    Gym visits (30d)
                  </Typography>
                  <Typography variant="h5">{summary.workoutsLast30}</Typography>
                  {member.goalTargets?.weeklyWorkouts && (
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {summary.weeklyWorkoutAvg}/wk (goal {member.goalTargets.weeklyWorkouts})
                    </Typography>
                  )}
                </Grid>
              </Grid>
              {bodyProgress.weightDelta !== null && (
                <Typography variant="body2" sx={{ mt: 1.5, color: "text.secondary" }}>
                  Weight change since first measurement: <b>{bodyProgress.weightDelta > 0 ? `+${bodyProgress.weightDelta}` : bodyProgress.weightDelta} kg</b>
                  {bodyProgress.latestBmi ? ` · Current BMI ${bodyProgress.latestBmi}` : ""}
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Daily calorie & protein target tracking */}
      <Card>
        <CardHeader
          title="Daily nutrition & macro targets"
          subheader={`Targets: ${targets.calories} kcal · ${targets.protein}g protein · ${targets.carbs}g carbs · ${targets.fats}g fats`}
          action={
            <Stack direction="row" spacing={1.5} alignItems="center">
              <DatePicker
                label="Day"
                value={date}
                disableFuture
                onChange={(v) => v && setDate(v)}
                renderInput={(params) => <TextField {...params} size="small" sx={{ width: 165 }} />}
              />
              {canManage && (
                <Button size="small" variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setLogDialog(true)}>
                  Log food
                </Button>
              )}
            </Stack>
          }
        />
        <CardContent>
          <Grid container spacing={3}>
            <Grid item xs={12} md={5}>
              <Stack spacing={2}>
                <MacroBar label="Calories" value={totals.calories} target={targets.calories} unit="kcal" color="primary" />
                <MacroBar label="Protein" value={totals.protein} target={targets.protein} unit="g" color="success" />
                <MacroBar label="Carbohydrates" value={totals.carbs} target={targets.carbs} unit="g" color="info" />
                <MacroBar label="Fats" value={totals.fats} target={targets.fats} unit="g" color="warning" />
                <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ pt: 1 }}>
                  <Typography variant="body2">
                    Water intake: <b>{todayLog?.waterLiters || 0} / {targets.waterLiters} L</b>
                  </Typography>
                  {canManage && (
                    <Stack direction="row" spacing={1}>
                      <Button size="small" variant="outlined" onClick={() => updateWater(-0.25)}>
                        -0.25L
                      </Button>
                      <Button size="small" variant="outlined" onClick={() => updateWater(0.25)}>
                        +0.25L
                      </Button>
                    </Stack>
                  )}
                </Stack>
              </Stack>
            </Grid>
            <Grid item xs={12} md={7}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Logged items on {dayStr}
              </Typography>
              {!todayLog?.entries?.length ? (
                <EmptyState icon="mdi:food-apple-outline" title="No meals logged for this day" description="Log meals below or click Check off on the active meal schedule." compact />
              ) : (
                <Stack spacing={1}>
                  {todayLog.entries.map((entry) => (
                    <Paper key={entry._id} variant="outlined" sx={{ p: 1.5 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Box>
                          <Typography variant="subtitle2">
                            {entry.time} · {slotLabel(entry.slot)} — {entry.name}
                          </Typography>
                          <Typography variant="caption" sx={{ color: "text.secondary" }}>
                            {entry.calories} kcal · {entry.protein}g P · {entry.carbs}g C · {entry.fats}g F
                          </Typography>
                        </Box>
                        {canManage && (
                          <IconButton size="small" color="error" onClick={() => removeLogEntry(entry._id)} aria-label="Remove food log">
                            <Iconify icon="eva:trash-2-outline" />
                          </IconButton>
                        )}
                      </Stack>
                    </Paper>
                  ))}
                </Stack>
              )}
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Active Meal Plan & Schedule */}
      <Card>
        <CardHeader
          title={activePlan ? `Active meal plan: ${activePlan.title}` : "Active meal plan"}
          subheader={
            activePlan
              ? [
                  activePlan.nutritionist && `Nutritionist: ${activePlan.nutritionist.username}`,
                  activePlan.reviewedByName && `Reviewed by ${activePlan.reviewedByName}`,
                  activePlan.startDate && `From ${fDay(activePlan.startDate)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "No active meal plan yet"
          }
          action={
            activePlan && canManage ? (
              <Button size="small" variant="outlined" onClick={() => setPlanDialog({ open: true, plan: activePlan })}>
                Edit plan
              </Button>
            ) : null
          }
        />
        <CardContent>
          {!activePlan ? (
            <EmptyState
              icon="mdi:silverware-fork-knife"
              title="No active meal plan"
              description="Create a meal plan or generate an AI suggestion for qualified review."
              compact
            />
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
                        <Typography variant="caption" sx={{ color: "text.secondary", display: "block" }}>
                          {formatDays(m.daysOfWeek)}
                        </Typography>
                        {m.description && (
                          <Typography variant="body2" sx={{ mt: 0.75, color: "text.secondary" }}>
                            {m.description}
                          </Typography>
                        )}
                        <Typography variant="caption" sx={{ display: "block", mt: 0.75, fontWeight: 600 }}>
                          {m.calories} kcal · {m.protein}g P · {m.carbs}g C · {m.fats}g F
                        </Typography>
                      </Box>
                      {canManage && (
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() =>
                            logMeal({
                              slot: m.slot,
                              time: m.time,
                              name: m.name,
                              calories: m.calories,
                              protein: m.protein,
                              carbs: m.carbs,
                              fats: m.fats,
                              fiber: m.fiber,
                              plannedMealId: m._id,
                            })
                          }
                        >
                          Log
                        </Button>
                      )}
                    </Stack>
                  </Paper>
                </Grid>
              ))}
            </Grid>
          )}
        </CardContent>
      </Card>

      {/* 14-day Calorie & Protein Trend */}
      <Card>
        <CardHeader title="14-day calorie & protein intake vs target" subheader={`Avg ${summary.avgCalories} kcal/day · ${summary.avgProtein}g protein/day`} />
        <CardContent>
          <ReactApexChart
            type="line"
            height={260}
            options={chartOptions}
            series={[
              { name: "Calories", data: daily.map((d) => d.calories) },
              { name: "Protein (g)", data: daily.map((d) => d.protein) },
              { name: "Calorie target", data: daily.map((d) => d.targetCalories) },
            ]}
          />
        </CardContent>
      </Card>

      {/* All plans & pending AI reviews */}
      <Card>
        <CardHeader title={`All meal plans & review history (${plans.length})`} />
        <CardContent>
          {!plans.length ? (
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              No meal plans recorded for this member.
            </Typography>
          ) : (
            <Stack spacing={1.5}>
              {plans.map((p) => {
                const st = PLAN_STATUS[p.status] || PLAN_STATUS.draft;
                const rv = REVIEW_STATUS[p.reviewStatus] || REVIEW_STATUS.not_needed;
                return (
                  <Paper key={p._id} variant="outlined" sx={{ p: 2 }}>
                    <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1.5} alignItems={{ sm: "center" }}>
                      <Box>
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: "wrap", rowGap: 0.5 }}>
                          <Typography variant="subtitle2">{p.title}</Typography>
                          <Label color={st.color}>{st.text}</Label>
                          {p.aiGenerated && <Label color={rv.color}>{rv.text}</Label>}
                        </Stack>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          {[
                            `${p.targets?.calories || 0} kcal · ${p.targets?.protein || 0}g P`,
                            p.nutritionist && `Nutritionist: ${p.nutritionist.username}`,
                            p.reviewedByName && `Reviewed by ${p.reviewedByName}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1}>
                        {p.reviewStatus === "pending" && canReview && (
                          <Button size="small" variant="contained" color="warning" onClick={() => setReviewPlan(p)}>
                            Review & approve
                          </Button>
                        )}
                        {canManage && (
                          <Button size="small" variant="outlined" color="inherit" onClick={() => setPlanDialog({ open: true, plan: p })}>
                            Edit
                          </Button>
                        )}
                      </Stack>
                    </Stack>
                  </Paper>
                );
              })}
            </Stack>
          )}
        </CardContent>
      </Card>

      {/* Dialogs */}
      <DietPlanDialog
        open={planDialog.open}
        plan={planDialog.plan}
        memberId={memberId}
        nutritionists={nutritionists}
        defaultTargets={targets}
        onClose={() => setPlanDialog({ open: false, plan: null })}
        onSaved={(msg) => {
          setPlanDialog({ open: false, plan: null });
          enqueueSnackbar(msg, { variant: "success" });
          load();
          if (onUpdated) onUpdated();
        }}
      />

      <ReviewPlanDialog
        open={Boolean(reviewPlan)}
        plan={reviewPlan}
        onClose={() => setReviewPlan(null)}
        onReviewed={(msg) => {
          setReviewPlan(null);
          enqueueSnackbar(msg, { variant: "success" });
          load();
          if (onUpdated) onUpdated();
        }}
      />

      <FormDialog
        open={dietDialog}
        onClose={() => setDietDialog(false)}
        onSubmit={saveDietary}
        title="Dietary preferences, allergies & goals"
        submitLabel="Save profile"
      >
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            <TextField select label="Diet type" value={dietForm.dietType || ""} onChange={(e) => setDietForm({ ...dietForm, dietType: e.target.value })} fullWidth>
              {DIET_TYPES.map((t) => (
                <MenuItem key={t.value} value={t.value}>
                  {t.label}
                </MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label="Meals per day"
              type="number"
              value={dietForm.mealsPerDay ?? 4}
              onChange={(e) => setDietForm({ ...dietForm, mealsPerDay: e.target.value })}
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Allergies (comma separated)" placeholder="e.g. Peanuts, Shellfish" value={dietForm.allergies || ""} onChange={(e) => setDietForm({ ...dietForm, allergies: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Intolerances (comma separated)" placeholder="e.g. Lactose, Gluten" value={dietForm.intolerances || ""} onChange={(e) => setDietForm({ ...dietForm, intolerances: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Food preferences" placeholder="e.g. High protein, Mediterranean" value={dietForm.preferences || ""} onChange={(e) => setDietForm({ ...dietForm, preferences: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField label="Foods disliked / avoided" value={dietForm.dislikes || ""} onChange={(e) => setDietForm({ ...dietForm, dislikes: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Dietary notes" value={dietForm.notes || ""} onChange={(e) => setDietForm({ ...dietForm, notes: e.target.value })} multiline minRows={2} fullWidth />
          </Grid>
          <Grid item xs={12}>
            <Divider />
          </Grid>
          <Grid item xs={12}>
            <TextField label="Fitness goals (comma separated)" placeholder="e.g. Fat loss, Strength" value={dietForm.fitnessGoals || ""} onChange={(e) => setDietForm({ ...dietForm, fitnessGoals: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={4}>
            <TextField label="Target weight (kg)" type="number" value={dietForm.targetWeight ?? ""} onChange={(e) => setDietForm({ ...dietForm, targetWeight: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={4}>
            <TextField label="Target body fat (%)" type="number" value={dietForm.targetBodyFat ?? ""} onChange={(e) => setDietForm({ ...dietForm, targetBodyFat: e.target.value })} fullWidth />
          </Grid>
          <Grid item xs={4}>
            <TextField label="Weekly workouts goal" type="number" value={dietForm.weeklyWorkouts ?? ""} onChange={(e) => setDietForm({ ...dietForm, weeklyWorkouts: e.target.value })} fullWidth />
          </Grid>
        </Grid>
      </FormDialog>

      <FormDialog
        open={logDialog}
        onClose={() => setLogDialog(false)}
        onSubmit={async () => {
          if (!logForm.name.trim()) throw new Error("Enter the food or meal name.");
          await logMeal({
            ...logForm,
            calories: Number(logForm.calories) || 0,
            protein: Number(logForm.protein) || 0,
            carbs: Number(logForm.carbs) || 0,
            fats: Number(logForm.fats) || 0,
          });
          setLogDialog(false);
        }}
        title="Log food / meal"
        submitLabel="Add to daily log"
      >
        <Grid container spacing={2}>
          <Grid item xs={6}>
            <TextField select label="Meal slot" value={logForm.slot} onChange={(e) => setLogForm({ ...logForm, slot: e.target.value })} fullWidth>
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
            <TextField label="Meal / food name" value={logForm.name} onChange={(e) => setLogForm({ ...logForm, name: e.target.value })} required fullWidth />
          </Grid>
          <Grid item xs={3}>
            <TextField label="Calories" type="number" value={logForm.calories} onChange={(e) => setLogForm({ ...logForm, calories: e.target.value })} fullWidth />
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

      <FormDialog
        open={aiDialog}
        onClose={() => setAiDialog(false)}
        onSubmit={requestAiSuggestion}
        title="Generate AI meal plan suggestion"
        subtitle="Uses the member's fitness goals, allergies, food preferences and body measurements."
        submitLabel="Generate draft for review"
      >
        <Stack spacing={2}>
          <Alert severity="warning">
            AI-generated suggestions are saved as <b>Pending Review</b> and must be reviewed and approved by a qualified professional before becoming active.
          </Alert>
          <TextField label="Primary goal" value={aiForm.goal} onChange={(e) => setAiForm({ ...aiForm, goal: e.target.value })} fullWidth />
          <TextField label="Additional clinical / dietary context" value={aiForm.notes} onChange={(e) => setAiForm({ ...aiForm, notes: e.target.value })} multiline minRows={2} fullWidth />
        </Stack>
      </FormDialog>
    </Stack>
  );
}

MemberNutritionPanel.propTypes = {
  memberId: PropTypes.string.isRequired,
  nutritionists: PropTypes.array,
  onUpdated: PropTypes.func,
};

MemberNutritionPanel.defaultProps = { nutritionists: [], onUpdated: null };
