const mongoose = require("mongoose");
const DietPlan = require("../models/dietPlans");
const NutritionLog = require("../models/nutritionLogs");
const Member = require("../models/members");
const Attendance = require("../models/attendance");
const Notification = require("../models/notifications");
const db = require("../models/auth");
const gemini = require("./gemini");
const { dayString, isDayString } = require("./memberStatus");

const User = db.user;
const Role = db.role;

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

// Qualified professionals: staff whose role grants `nutrition.review` (nutritionists, managers, admins)
async function listNutritionists() {
  const roles = await Role.find({
    $or: [{ name: { $in: ["nutritionist", "admin", "super_admin"] } }, { permissions: "nutrition.review" }],
  })
    .select("_id name label")
    .lean();
  const roleIds = roles.map((r) => r._id);
  if (!roleIds.length) return [];
  const users = await User.find({ roles: { $in: roleIds }, member: { $exists: false } })
    .select("username email roles")
    .populate("roles", "name label")
    .sort({ username: 1 })
    .lean();
  return users.map((u) => ({
    _id: u._id,
    username: u.username,
    email: u.email,
    roles: (u.roles || []).map((r) => ({ name: r.name, label: r.label || r.name })),
    isDedicatedNutritionist: (u.roles || []).some((r) => r.name === "nutritionist"),
  }));
}

function computeTargets(member) {
  const d = member?.dietary || {};
  const latest = [...(member?.measurements || [])].sort((a, b) => new Date(b.date) - new Date(a.date))[0];
  const weight = latest?.weight || 70;
  const height = latest?.height || member?.measurements?.find((m) => m.height)?.height || 170;
  const age = member?.birthday ? Math.max(16, Math.min(85, Math.floor((Date.now() - new Date(member.birthday).getTime()) / (365.25 * 86400000)))) : 30;
  const isMale = String(member?.gender || "").toLowerCase() === "male";

  // Mifflin-St Jeor BMR * moderate activity factor (1.45)
  const bmr = 10 * weight + 6.25 * height - 5 * age + (isMale ? 5 : -161);
  let calories = Math.round(bmr * 1.45);
  const goalsText = `${(member?.fitnessGoals || []).join(" ")} ${member?.goalNotes || ""}`.toLowerCase();
  if (/loss|lean|cut|slim|fat/.test(goalsText)) calories = Math.max(1400, calories - 400);
  else if (/gain|bulk|muscle|mass|strength/.test(goalsText)) calories += 300;

  const finalCalories = d.calorieTarget > 0 ? d.calorieTarget : Math.round(calories / 50) * 50;
  const protein = d.proteinTarget > 0 ? d.proteinTarget : Math.round(weight * (/gain|muscle|strength/.test(goalsText) ? 2.0 : 1.7));
  const fats = d.fatsTarget > 0 ? d.fatsTarget : Math.round((finalCalories * 0.27) / 9);
  const carbs = d.carbsTarget > 0 ? d.carbsTarget : Math.max(60, Math.round((finalCalories - protein * 4 - fats * 9) / 4));
  const fiber = Math.max(22, Math.round((finalCalories / 1000) * 14));
  const waterLiters = d.waterTargetLiters > 0 ? d.waterTargetLiters : round1(Math.max(2.0, weight * 0.035));

  return { calories: finalCalories, protein, carbs, fats, fiber, waterLiters };
}

function buildFallbackMeals({ targets, dietary = {} }) {
  const type = String(dietary.dietType || "").toLowerCase();
  const allergies = (dietary.allergies || []).map((a) => a.toLowerCase());
  const noDairy = allergies.some((a) => /dairy|milk|lactose|whey/.test(a)) || type === "vegan";
  const noNuts = allergies.some((a) => /nut|peanut|almond|cashew/.test(a));
  const veg = type === "vegetarian" || type === "vegan";

  const proteinSource = type === "vegan" ? "Tofu & Lentil" : veg ? (noDairy ? "Tempeh & Edamame" : "Paneer & Greek Yogurt") : "Grilled Chicken & Egg White";
  const snackProtein = noDairy ? "Roasted Chickpeas & Seeds" : "Greek Yogurt with Chia Seeds";
  const dinnerProtein = type === "vegan" ? "Tempeh & Chickpea Curry" : veg ? "Tofu & Quinoa Stir-Fry" : "Baked Salmon / Lean Fish";

  const meals = [
    {
      slot: "breakfast",
      time: "08:00",
      daysOfWeek: [],
      name: noDairy ? "Oatmeal with Plant Protein & Berries" : "Protein Oats with Berries & Chia",
      description: `Rolled oats cooked in ${noDairy ? "soy milk" : "milk"}, ${noNuts ? "pumpkin seeds" : "chia & seeds"}, mixed berries.`,
      calories: Math.round(targets.calories * 0.25),
      protein: Math.round(targets.protein * 0.24),
      carbs: Math.round(targets.carbs * 0.3),
      fats: Math.round(targets.fats * 0.22),
      fiber: 8,
      alternatives: "2 whole eggs + 2 egg whites with whole-grain toast",
    },
    {
      slot: "lunch",
      time: "13:00",
      daysOfWeek: [],
      name: `${proteinSource} Power Bowl`,
      description: "Balanced bowl with brown rice or quinoa, steamed greens, olive oil dressing.",
      calories: Math.round(targets.calories * 0.33),
      protein: Math.round(targets.protein * 0.35),
      carbs: Math.round(targets.carbs * 0.35),
      fats: Math.round(targets.fats * 0.3),
      fiber: 9,
      alternatives: "Whole-wheat wrap with mixed greens and grilled protein",
    },
    {
      slot: "afternoon_snack",
      time: "16:30",
      daysOfWeek: [],
      name: snackProtein,
      description: "Pre-workout energy and steady protein intake.",
      calories: Math.round(targets.calories * 0.14),
      protein: Math.round(targets.protein * 0.15),
      carbs: Math.round(targets.carbs * 0.15),
      fats: Math.round(targets.fats * 0.18),
      fiber: 4,
      alternatives: "Apple slices with sunflower seed butter",
    },
    {
      slot: "dinner",
      time: "20:00",
      daysOfWeek: [],
      name: dinnerProtein,
      description: "Light, high-protein evening meal with roasted vegetables and sweet potato.",
      calories: Math.round(targets.calories * 0.28),
      protein: Math.round(targets.protein * 0.26),
      carbs: Math.round(targets.carbs * 0.2),
      fats: Math.round(targets.fats * 0.3),
      fiber: 7,
      alternatives: "Mixed vegetable & lentil soup with sourdough slice",
    },
  ];

  return meals;
}

function extractJson(text) {
  const cleaned = String(text || "").trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) throw new Error("Invalid AI response format");
  return JSON.parse(cleaned.slice(start, end + 1));
}

async function suggestAiPlan({ member, goal, notes, requestedBy, requestedByName, useAi = true }) {
  const baseTargets = computeTargets(member);
  const dietary = member.dietary || {};
  const latest = [...(member.measurements || [])].sort((a, b) => new Date(b.date) - new Date(a.date))[0];
  const goalSummary = goal || (member.fitnessGoals || []).join(", ") || "General fitness";

  const promptInput = {
    goal: goalSummary,
    goalNotes: member.goalNotes || undefined,
    extraNotes: notes || undefined,
    dietType: dietary.dietType || "balanced",
    allergies: dietary.allergies || [],
    intolerances: dietary.intolerances || [],
    dislikes: dietary.dislikes || [],
    preferences: dietary.preferences || [],
    mealsPerDay: dietary.mealsPerDay || 4,
    dietaryNotes: dietary.notes || undefined,
    latestWeightKg: latest?.weight,
    latestBodyFatPct: latest?.bodyFat,
    suggestedTargets: baseTargets,
  };

  let generated = null;
  let usedGemini = false;
  if (useAi && gemini.isConfigured()) {
    try {
      const system = `You are a sports nutrition assistant drafting a structured meal plan suggestion that WILL BE REVIEWED by a qualified nutritionist before reaching the member.
Return ONLY valid JSON (no markdown fences) matching:
{
  "title": "short descriptive plan title",
  "targets": { "calories": number, "protein": number, "carbs": number, "fats": number, "fiber": number, "waterLiters": number },
  "notes": "brief clinical/practical guidance for the reviewing nutritionist",
  "meals": [
    {
      "slot": "breakfast|mid_morning|lunch|afternoon_snack|dinner|evening_snack|pre_workout|post_workout",
      "time": "HH:MM",
      "name": "meal name",
      "description": "portion & ingredients",
      "calories": number,
      "protein": number,
      "carbs": number,
      "fats": number,
      "fiber": number,
      "alternatives": "swap option"
    }
  ]
}
Strictly avoid ALL listed allergies, intolerances and dislikes, and respect dietType.`;
      const reply = await gemini.chat({
        system,
        messages: [{ role: "user", content: `Draft a meal plan for this profile (no PII):\n${JSON.stringify(promptInput)}` }],
        temperature: 0.35,
      });
      const parsed = extractJson(reply);
      if (Array.isArray(parsed.meals) && parsed.meals.length > 0) {
        generated = parsed;
        usedGemini = true;
      }
    } catch (err) {
      // Fall back to deterministic target-based plan when Gemini is unreachable or rate-limited
      generated = null;
    }
  }

  const validSlots = new Set(DietPlan.MEAL_SLOTS);
  const targets = {
    calories: Math.max(800, Number(generated?.targets?.calories) || baseTargets.calories),
    protein: Math.max(30, Number(generated?.targets?.protein) || baseTargets.protein),
    carbs: Math.max(20, Number(generated?.targets?.carbs) || baseTargets.carbs),
    fats: Math.max(15, Number(generated?.targets?.fats) || baseTargets.fats),
    fiber: Math.max(10, Number(generated?.targets?.fiber) || baseTargets.fiber),
    waterLiters: Math.max(1, round1(generated?.targets?.waterLiters) || baseTargets.waterLiters),
  };

  const meals = generated?.meals?.length
    ? generated.meals.slice(0, 8).map((m, idx) => ({
        slot: validSlots.has(m.slot) ? m.slot : DietPlan.MEAL_SLOTS[idx % DietPlan.MEAL_SLOTS.length],
        time: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(m.time || "")) ? m.time : "12:00",
        daysOfWeek: [],
        name: String(m.name || "Suggested Meal").slice(0, 160),
        description: String(m.description || "").slice(0, 1000),
        calories: Math.max(0, Math.round(Number(m.calories) || 0)),
        protein: Math.max(0, Math.round(Number(m.protein) || 0)),
        carbs: Math.max(0, Math.round(Number(m.carbs) || 0)),
        fats: Math.max(0, Math.round(Number(m.fats) || 0)),
        fiber: Math.max(0, Math.round(Number(m.fiber) || 0)),
        alternatives: String(m.alternatives || "").slice(0, 500),
      }))
    : buildFallbackMeals({ targets, dietary });

  const plan = await DietPlan.create({
    member: member._id,
    nutritionist: member.nutritionist || undefined,
    title: String(generated?.title || `AI Draft: ${goalSummary} (${targets.calories} kcal)`).slice(0, 160),
    goal: goalSummary,
    status: "pending_review",
    source: "ai_assisted",
    aiGenerated: true,
    reviewStatus: "pending",
    aiPromptSummary: [
      `Goal: ${goalSummary}`,
      dietary.dietType ? `Diet: ${dietary.dietType}` : null,
      dietary.allergies?.length ? `Allergies: ${dietary.allergies.join(", ")}` : null,
      notes ? `Notes: ${notes}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    aiDisclaimer: "AI-generated suggestion. Must be reviewed and approved by a qualified nutritionist before activation.",
    targets,
    meals,
    notes: String(generated?.notes || "Generated based on member fitness goals, measurements, and dietary restrictions. Pending qualified review.").slice(0, 2000),
    createdBy: requestedBy,
    createdByName: requestedByName,
    history: [
      {
        action: "ai_generated",
        note: usedGemini
          ? "AI suggestion generated via Gemini; queued for qualified professional review"
          : "Rule-based nutrition suggestion drafted; queued for qualified professional review",
        by: requestedBy,
        byName: requestedByName,
      },
    ],
  });

  await Notification.create({
    title: "AI diet plan awaiting review",
    description: `An AI-generated meal plan for ${member.firstName} ${member.lastName} needs qualified nutritionist review.`,
    avatar: "/static/icons/ic_notification_chat.png",
    member: member._id,
    type: "nutrition_review",
    createdAt: new Date(),
    isUnRead: true,
  });

  return plan;
}

async function memberProgress(memberId, daysParam = 14) {
  const days = Math.min(Math.max(parseInt(daysParam, 10) || 14, 1), 90);
  const member = await Member.findById(memberId)
    .select("firstName lastName memberCode birthday gender fitnessGoals goalNotes goalTargets dietary measurements nutritionist")
    .populate("nutritionist", "username email")
    .lean();
  if (!member) return null;

  const since = new Date();
  since.setDate(since.getDate() - (days - 1));
  const sinceStr = dayString(since);
  const today = dayString();

  const thirtyAgo = new Date();
  thirtyAgo.setDate(thirtyAgo.getDate() - 29);

  const [activePlan, pendingReviewPlans, logs, workouts30] = await Promise.all([
    DietPlan.findOne({ member: memberId, status: "active" })
      .sort({ updatedAt: -1 })
      .populate("nutritionist", "username email")
      .populate("reviewedBy", "username email")
      .lean(),
    DietPlan.countDocuments({ member: memberId, reviewStatus: "pending" }),
    NutritionLog.find({ member: memberId, date: { $gte: sinceStr, $lte: today } }).sort({ date: 1 }).lean(),
    Attendance.countDocuments({ member: memberId, date: { $gte: dayString(thirtyAgo) } }),
  ]);

  const fallbackTargets = computeTargets(member);
  const targets = activePlan?.targets?.calories ? activePlan.targets : fallbackTargets;

  const byDate = new Map(logs.map((l) => [l.date, l]));
  const daily = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = dayString(d);
    const log = byDate.get(key);
    const calories = log?.totals?.calories || 0;
    const protein = log?.totals?.protein || 0;
    const carbs = log?.totals?.carbs || 0;
    const fats = log?.totals?.fats || 0;
    const waterLiters = log?.waterLiters || 0;
    const calRatio = targets.calories ? Math.min(1.25, calories / targets.calories) : 0;
    const proRatio = targets.protein ? Math.min(1.25, protein / targets.protein) : 0;
    const adherencePct = log && (calories > 0 || protein > 0)
      ? Math.round(Math.max(0, 100 - Math.abs(1 - calRatio) * 60 - Math.max(0, 1 - proRatio) * 40))
      : null;
    daily.push({
      date: key,
      logged: Boolean(log && (log.entries?.length || log.waterLiters > 0)),
      calories,
      protein,
      carbs,
      fats,
      waterLiters,
      targetCalories: targets.calories,
      targetProtein: targets.protein,
      adherencePct,
    });
  }

  const logged = daily.filter((d) => d.logged);
  const avg = (k) => (logged.length ? round1(logged.reduce((s, d) => s + d[k], 0) / logged.length) : 0);
  const scored = logged.filter((d) => d.adherencePct !== null);
  const avgAdherencePct = scored.length ? Math.round(scored.reduce((s, d) => s + d.adherencePct, 0) / scored.length) : 0;

  // consecutive logging streak ending today or yesterday
  let streakDays = 0;
  for (let i = daily.length - 1; i >= 0; i--) {
    if (daily[i].logged) streakDays++;
    else if (i < daily.length - 1) break;
  }

  const measurements = [...(member.measurements || [])].sort((a, b) => new Date(a.date) - new Date(b.date));
  const weights = measurements.filter((m) => m.weight > 0);
  const firstWeight = weights[0]?.weight ?? null;
  const latestWeight = weights[weights.length - 1]?.weight ?? null;
  const latestHeight = [...measurements].reverse().find((m) => m.height > 0)?.height ?? null;
  const latestBodyFat = [...measurements].reverse().find((m) => m.bodyFat >= 0)?.bodyFat ?? null;
  const latestBmi = latestWeight && latestHeight ? round1(latestWeight / (latestHeight / 100) ** 2) : null;
  const targetWeight = member.goalTargets?.targetWeight || null;

  return {
    days,
    member: {
      _id: member._id,
      firstName: member.firstName,
      lastName: member.lastName,
      memberCode: member.memberCode,
      fitnessGoals: member.fitnessGoals || [],
      goalNotes: member.goalNotes || "",
      goalTargets: member.goalTargets || {},
      dietary: member.dietary || {},
      nutritionist: member.nutritionist || null,
    },
    targets,
    activePlan,
    pendingReviewPlans,
    summary: {
      loggedDays: logged.length,
      streakDays,
      avgCalories: avg("calories"),
      avgProtein: avg("protein"),
      avgCarbs: avg("carbs"),
      avgFats: avg("fats"),
      avgWaterLiters: avg("waterLiters"),
      avgAdherencePct,
      workoutsLast30: workouts30,
      weeklyWorkoutAvg: round1((workouts30 / 30) * 7),
    },
    bodyProgress: {
      firstWeight,
      latestWeight,
      weightDelta: firstWeight !== null && latestWeight !== null ? round1(latestWeight - firstWeight) : null,
      targetWeight,
      weightRemaining: targetWeight !== null && latestWeight !== null ? round1(latestWeight - targetWeight) : null,
      latestBodyFat,
      targetBodyFat: member.goalTargets?.targetBodyFat ?? null,
      latestBmi,
      trend: measurements.slice(-12).map((m) => ({
        date: dayString(m.date),
        weight: m.weight ?? null,
        bodyFat: m.bodyFat ?? null,
        waist: m.waist ?? null,
      })),
    },
    daily,
  };
}

const normalizeDay = (d) => (isDayString(d) ? d : dayString());

module.exports = {
  listNutritionists,
  computeTargets,
  suggestAiPlan,
  memberProgress,
  normalizeDay,
};
