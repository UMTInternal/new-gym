const mongoose = require("mongoose");
const DietPlan = require("../models/dietPlans");
const NutritionLog = require("../models/nutritionLogs");
const Member = require("../models/members");
const Notification = require("../models/notifications");
const sendError = require("../utils/sendError");
const nutrition = require("../services/nutrition");
const { dayString, isDayString } = require("../services/memberStatus");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fail = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

const POPULATE_PLAN = [
  { path: "member", select: "firstName lastName memberCode profilePic fitnessGoals dietary" },
  { path: "nutritionist", select: "username email" },
  { path: "reviewedBy", select: "username email" },
  { path: "createdBy", select: "username" },
];

const sanitizeMeals = (meals) => {
  if (!Array.isArray(meals)) return [];
  return meals
    .filter((m) => m && String(m.name || "").trim())
    .map((m) => ({
      ...(m._id && isId(m._id) ? { _id: m._id } : {}),
      slot: DietPlan.MEAL_SLOTS.includes(m.slot) ? m.slot : "breakfast",
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(m.time || "")) ? m.time : "08:00",
      daysOfWeek: Array.isArray(m.daysOfWeek) ? m.daysOfWeek.map(Number).filter((d) => d >= 0 && d <= 6) : [],
      name: String(m.name).trim(),
      description: String(m.description || "").trim(),
      calories: Math.max(0, Number(m.calories) || 0),
      protein: Math.max(0, Number(m.protein) || 0),
      carbs: Math.max(0, Number(m.carbs) || 0),
      fats: Math.max(0, Number(m.fats) || 0),
      fiber: Math.max(0, Number(m.fiber) || 0),
      alternatives: String(m.alternatives || "").trim(),
    }));
};

const sanitizeTargets = (t = {}, fallback = {}) => ({
  calories: Math.max(0, Number(t.calories ?? fallback.calories ?? 2000) || 0),
  protein: Math.max(0, Number(t.protein ?? fallback.protein ?? 120) || 0),
  carbs: Math.max(0, Number(t.carbs ?? fallback.carbs ?? 220) || 0),
  fats: Math.max(0, Number(t.fats ?? fallback.fats ?? 65) || 0),
  fiber: Math.max(0, Number(t.fiber ?? fallback.fiber ?? 28) || 0),
  waterLiters: Math.max(0, Number(t.waterLiters ?? fallback.waterLiters ?? 2.5) || 0),
});

// GET /api/nutrition/nutritionists
exports.nutritionists = handle(async (req, res) => {
  res.send(await nutrition.listNutritionists());
});

// GET /api/nutrition/overview
exports.overview = handle(async (req, res) => {
  const [nutritionists, plans, membersWithPlanIds, totalMembers, pendingReviewList] = await Promise.all([
    nutrition.listNutritionists(),
    DietPlan.find()
      .sort({ updatedAt: -1 })
      .limit(100)
      .populate(POPULATE_PLAN)
      .lean(),
    DietPlan.distinct("member", { status: "active" }),
    Member.countDocuments({ status: { $ne: "blocked" } }),
    DietPlan.find({ reviewStatus: "pending" })
      .sort({ createdAt: -1 })
      .populate(POPULATE_PLAN)
      .lean(),
  ]);

  const activePlans = plans.filter((p) => p.status === "active").length;
  const aiPendingCount = pendingReviewList.filter((p) => p.aiGenerated).length;

  res.send({
    stats: {
      activePlans,
      pendingReviews: pendingReviewList.length,
      aiPendingReviews: aiPendingCount,
      membersWithActivePlan: membersWithPlanIds.length,
      totalActiveMembers: totalMembers,
    },
    nutritionists,
    pendingReview: pendingReviewList,
    plans,
  });
});

// POST /api/nutrition/assign { member, nutritionist: userId | null }
exports.assignNutritionist = handle(async (req, res) => {
  if (!isId(req.body.member)) throw fail(400, "Choose a member");
  const member = await Member.findById(req.body.member);
  if (!member) throw fail(404, "Member not found");

  if (!req.body.nutritionist) {
    member.nutritionist = undefined;
    await member.save();
    return res.send({ nutritionist: null });
  }
  if (!isId(req.body.nutritionist)) throw fail(400, "Invalid nutritionist");
  const qualified = await nutrition.listNutritionists();
  const match = qualified.find((n) => String(n._id) === String(req.body.nutritionist));
  if (!match) throw fail(400, "Selected staff user does not have nutrition review/management permissions");

  member.nutritionist = match._id;
  await member.save();
  res.send({ nutritionist: match });
});

// GET /api/nutrition/members/:memberId
exports.memberDetail = handle(async (req, res) => {
  if (!isId(req.params.memberId)) throw fail(400, "Invalid member");
  const [progress, plans, todayLog] = await Promise.all([
    nutrition.memberProgress(req.params.memberId, req.query.days || 14),
    DietPlan.find({ member: req.params.memberId }).sort({ createdAt: -1 }).populate(POPULATE_PLAN).lean(),
    NutritionLog.findOne({ member: req.params.memberId, date: nutrition.normalizeDay(req.query.date) }).lean(),
  ]);
  if (!progress) throw fail(404, "Member not found");
  res.send({ ...progress, plans, todayLog: todayLog || null });
});

// PATCH /api/nutrition/members/:memberId/dietary
exports.updateMemberDietary = handle(async (req, res) => {
  if (!isId(req.params.memberId)) throw fail(400, "Invalid member");
  const member = await Member.findById(req.params.memberId);
  if (!member) throw fail(404, "Member not found");

  const b = req.body || {};
  const list = (v) =>
    Array.isArray(v)
      ? v.map((s) => String(s).trim()).filter(Boolean)
      : typeof v === "string"
        ? v.split(",").map((s) => s.trim()).filter(Boolean)
        : undefined;

  const d = member.dietary ? member.dietary.toObject() : {};
  if ("dietType" in b) d.dietType = String(b.dietType || "").trim();
  ["allergies", "intolerances", "dislikes", "preferences"].forEach((k) => {
    if (k in b) d[k] = list(b[k]) || [];
  });
  ["mealsPerDay", "calorieTarget", "proteinTarget", "carbsTarget", "fatsTarget", "waterTargetLiters"].forEach((k) => {
    if (k in b) d[k] = b[k] === "" || b[k] === null ? undefined : Math.max(0, Number(b[k]) || 0);
  });
  if ("notes" in b) d.notes = String(b.notes || "").trim();
  member.dietary = d;

  if (Array.isArray(b.fitnessGoals)) member.fitnessGoals = b.fitnessGoals.map((g) => String(g).trim()).filter(Boolean);
  if ("goalNotes" in b) member.goalNotes = String(b.goalNotes || "").trim();
  if (b.goalTargets && typeof b.goalTargets === "object") {
    const gt = member.goalTargets ? member.goalTargets.toObject() : {};
    if ("targetWeight" in b.goalTargets) gt.targetWeight = b.goalTargets.targetWeight ? Number(b.goalTargets.targetWeight) : undefined;
    if ("targetBodyFat" in b.goalTargets) gt.targetBodyFat = b.goalTargets.targetBodyFat !== "" && b.goalTargets.targetBodyFat !== null ? Number(b.goalTargets.targetBodyFat) : undefined;
    if ("weeklyWorkouts" in b.goalTargets) gt.weeklyWorkouts = b.goalTargets.weeklyWorkouts ? Number(b.goalTargets.weeklyWorkouts) : undefined;
    if ("targetDate" in b.goalTargets) gt.targetDate = b.goalTargets.targetDate || undefined;
    member.goalTargets = gt;
  }
  if ("nutritionist" in b) {
    member.nutritionist = b.nutritionist && isId(b.nutritionist) ? b.nutritionist : undefined;
  }

  await member.save();
  const populated = await Member.findById(member._id).select("dietary fitnessGoals goalNotes goalTargets nutritionist").populate("nutritionist", "username email").lean();
  res.send(populated);
});

// GET /api/nutrition/plans
exports.listPlans = handle(async (req, res) => {
  const q = {};
  if (req.query.member && isId(req.query.member)) q.member = req.query.member;
  if (req.query.nutritionist && isId(req.query.nutritionist)) q.nutritionist = req.query.nutritionist;
  if (req.query.status) q.status = { $in: String(req.query.status).split(",") };
  if (req.query.reviewStatus) q.reviewStatus = { $in: String(req.query.reviewStatus).split(",") };
  if (req.query.aiGenerated === "true") q.aiGenerated = true;
  const plans = await DietPlan.find(q).sort({ updatedAt: -1 }).limit(200).populate(POPULATE_PLAN).lean();
  res.send(plans);
});

// POST /api/nutrition/plans
exports.createPlan = handle(async (req, res) => {
  const b = req.body || {};
  if (!isId(b.member)) throw fail(400, "Choose a member");
  const member = await Member.findById(b.member);
  if (!member) throw fail(404, "Member not found");

  const aiGenerated = Boolean(b.aiGenerated);
  let status = b.status || "draft";
  let reviewStatus = "not_needed";
  if (aiGenerated) {
    // Enforce rule: AI-generated suggestions always require qualified review before activation
    status = "pending_review";
    reviewStatus = "pending";
  } else if (b.submitForReview || status === "pending_review") {
    status = "pending_review";
    reviewStatus = "pending";
  } else if (status === "active" && !req.can("nutrition.review")) {
    // Non-reviewers drafting a plan queue it for qualified review instead of activating directly
    status = "pending_review";
    reviewStatus = "pending";
  }

  if (status === "active") {
    await DietPlan.updateMany({ member: member._id, status: "active" }, { $set: { status: "completed" } });
  }

  const plan = await DietPlan.create({
    member: member._id,
    nutritionist: b.nutritionist && isId(b.nutritionist) ? b.nutritionist : member.nutritionist || undefined,
    title: String(b.title || "Custom Meal Plan").trim(),
    goal: String(b.goal || (member.fitnessGoals || []).join(", ") || "").trim(),
    startDate: b.startDate || undefined,
    endDate: b.endDate || undefined,
    status,
    source: aiGenerated ? "ai_assisted" : "manual",
    aiGenerated,
    reviewStatus,
    targets: sanitizeTargets(b.targets, nutrition.computeTargets(member)),
    meals: sanitizeMeals(b.meals),
    notes: String(b.notes || "").trim(),
    createdBy: req.userId,
    createdByName: req.user?.username,
    history: [
      {
        action: status === "pending_review" ? "submitted_for_review" : "created",
        note: `Created as ${status}`,
        by: req.userId,
        byName: req.user?.username,
      },
    ],
  });

  res.status(201).send(await DietPlan.findById(plan._id).populate(POPULATE_PLAN));
});

// PATCH /api/nutrition/plans/:id
exports.updatePlan = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid meal plan");
  const plan = await DietPlan.findById(req.params.id);
  if (!plan) throw fail(404, "Meal plan not found");

  const b = req.body || {};
  if ("title" in b) plan.title = String(b.title || "").trim();
  if ("goal" in b) plan.goal = String(b.goal || "").trim();
  if ("startDate" in b) plan.startDate = b.startDate || undefined;
  if ("endDate" in b) plan.endDate = b.endDate || undefined;
  if ("notes" in b) plan.notes = String(b.notes || "").trim();
  if ("nutritionist" in b) plan.nutritionist = b.nutritionist && isId(b.nutritionist) ? b.nutritionist : undefined;
  if (b.targets) plan.targets = sanitizeTargets(b.targets, plan.targets);
  if ("meals" in b) plan.meals = sanitizeMeals(b.meals);

  if ("status" in b && b.status !== plan.status) {
    if (b.status === "active") {
      if (plan.aiGenerated && plan.reviewStatus !== "approved") {
        throw fail(400, "AI-generated suggestions must be reviewed and approved by a qualified professional before activation.");
      }
      if (!req.can("nutrition.review") && plan.reviewStatus !== "approved") {
        throw fail(403, "Only a qualified nutritionist/reviewer can activate an unapproved plan.");
      }
      await DietPlan.updateMany({ member: plan.member, _id: { $ne: plan._id }, status: "active" }, { $set: { status: "completed" } });
    }
    plan.status = b.status;
  }

  plan.history.push({ action: "updated", note: "Plan details updated", by: req.userId, byName: req.user?.username });
  await plan.save();
  res.send(await DietPlan.findById(plan._id).populate(POPULATE_PLAN));
});

// DELETE /api/nutrition/plans/:id
exports.deletePlan = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid meal plan");
  const plan = await DietPlan.findByIdAndDelete(req.params.id);
  if (!plan) throw fail(404, "Meal plan not found");
  res.send({ message: "deleted" });
});

// POST /api/nutrition/plans/ai-suggest { member, goal?, notes?, useAi? }
exports.aiSuggest = handle(async (req, res) => {
  if (!isId(req.body.member)) throw fail(400, "Choose a member");
  const member = await Member.findById(req.body.member).lean();
  if (!member) throw fail(404, "Member not found");

  const plan = await nutrition.suggestAiPlan({
    member,
    goal: req.body.goal,
    notes: req.body.notes,
    useAi: req.body.useAi !== false,
    requestedBy: req.userId,
    requestedByName: req.user?.username,
  });
  res.status(201).send(await DietPlan.findById(plan._id).populate(POPULATE_PLAN));
});

// POST /api/nutrition/plans/:id/submit-review
exports.submitReview = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid meal plan");
  const plan = await DietPlan.findById(req.params.id);
  if (!plan) throw fail(404, "Meal plan not found");
  plan.status = "pending_review";
  plan.reviewStatus = "pending";
  plan.history.push({ action: "submitted_for_review", note: req.body?.note || "Submitted for qualified review", by: req.userId, byName: req.user?.username });
  await plan.save();
  res.send(await DietPlan.findById(plan._id).populate(POPULATE_PLAN));
});

// POST /api/nutrition/plans/:id/review { decision: "approved" | "rejected", reviewNotes?, activate? }
exports.reviewPlan = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid meal plan");
  const plan = await DietPlan.findById(req.params.id);
  if (!plan) throw fail(404, "Meal plan not found");

  const decision = req.body?.decision;
  if (!["approved", "rejected"].includes(decision)) throw fail(400, "Decision must be approved or rejected");

  plan.reviewStatus = decision;
  plan.reviewedBy = req.userId;
  plan.reviewedByName = req.user?.username;
  plan.reviewedAt = new Date();
  plan.reviewNotes = String(req.body.reviewNotes || "").trim();

  if (decision === "approved") {
    const activate = req.body.activate !== false;
    if (activate) {
      await DietPlan.updateMany({ member: plan.member, _id: { $ne: plan._id }, status: "active" }, { $set: { status: "completed" } });
      plan.status = "active";
    } else {
      plan.status = "approved";
    }
    if (!plan.nutritionist) plan.nutritionist = req.userId;
  } else {
    plan.status = "draft";
  }

  plan.history.push({
    action: decision,
    note: plan.reviewNotes || `Plan ${decision} by ${req.user?.username || "nutritionist"}`,
    by: req.userId,
    byName: req.user?.username,
  });
  await plan.save();

  const member = await Member.findById(plan.member).select("firstName lastName").lean();
  if (member) {
    await Notification.create({
      title: `Diet plan ${decision}`,
      description: `${plan.title} for ${member.firstName} ${member.lastName} was ${decision} by ${req.user?.username || "a nutritionist"}.`,
      avatar: "/static/icons/ic_notification_chat.png",
      member: member._id,
      type: "nutrition_reviewed",
      createdAt: new Date(),
      isUnRead: true,
    });
  }

  res.send(await DietPlan.findById(plan._id).populate(POPULATE_PLAN));
});

// Shared log upsert helper (used by staff & member portal)
exports.upsertLogForMember = async ({ memberId, body = {}, userId }) => {
  const date = isDayString(body.date) ? body.date : dayString();
  let log = await NutritionLog.findOne({ member: memberId, date });
  if (!log) {
    const active = await DietPlan.findOne({ member: memberId, status: "active" }).select("_id").lean();
    log = new NutritionLog({ member: memberId, date, dietPlan: body.dietPlan || active?._id, entries: [] });
  }

  if (Array.isArray(body.entries)) {
    log.entries = body.entries.map((e) => ({
      slot: DietPlan.MEAL_SLOTS.includes(e.slot) ? e.slot : "breakfast",
      time: e.time || "12:00",
      name: String(e.name || "Meal").trim(),
      calories: Math.max(0, Number(e.calories) || 0),
      protein: Math.max(0, Number(e.protein) || 0),
      carbs: Math.max(0, Number(e.carbs) || 0),
      fats: Math.max(0, Number(e.fats) || 0),
      fiber: Math.max(0, Number(e.fiber) || 0),
      plannedMealId: e.plannedMealId && isId(e.plannedMealId) ? e.plannedMealId : undefined,
      completed: e.completed !== false,
      notes: String(e.notes || "").trim(),
      loggedBy: userId,
    }));
  }

  if (body.addEntry && String(body.addEntry.name || "").trim()) {
    const e = body.addEntry;
    log.entries.push({
      slot: DietPlan.MEAL_SLOTS.includes(e.slot) ? e.slot : "breakfast",
      time: e.time || "12:00",
      name: String(e.name).trim(),
      calories: Math.max(0, Number(e.calories) || 0),
      protein: Math.max(0, Number(e.protein) || 0),
      carbs: Math.max(0, Number(e.carbs) || 0),
      fats: Math.max(0, Number(e.fats) || 0),
      fiber: Math.max(0, Number(e.fiber) || 0),
      plannedMealId: e.plannedMealId && isId(e.plannedMealId) ? e.plannedMealId : undefined,
      completed: e.completed !== false,
      notes: String(e.notes || "").trim(),
      loggedBy: userId,
    });
  }

  if (body.removeEntryId && isId(body.removeEntryId)) {
    log.entries = log.entries.filter((e) => String(e._id) !== String(body.removeEntryId));
  }

  if (body.toggleEntryId && isId(body.toggleEntryId)) {
    const entry = log.entries.id(body.toggleEntryId);
    if (entry) entry.completed = !entry.completed;
  }

  if ("waterLiters" in body) {
    log.waterLiters = Math.min(20, Math.max(0, Number(body.waterLiters) || 0));
  }
  if ("notes" in body) {
    log.notes = String(body.notes || "").trim();
  }

  await log.save();
  return log;
};

// GET /api/nutrition/logs?member=:id&date=YYYY-MM-DD&from&to
exports.getLogs = handle(async (req, res) => {
  if (!isId(req.query.member)) throw fail(400, "Choose a member");
  if (req.query.date) {
    const date = nutrition.normalizeDay(req.query.date);
    const log = await NutritionLog.findOne({ member: req.query.member, date }).lean();
    return res.send(log || { member: req.query.member, date, entries: [], waterLiters: 0, totals: { calories: 0, protein: 0, carbs: 0, fats: 0, fiber: 0 } });
  }
  const from = isDayString(req.query.from) ? req.query.from : dayString(new Date(Date.now() - 13 * 86400000));
  const to = isDayString(req.query.to) ? req.query.to : dayString();
  const logs = await NutritionLog.find({ member: req.query.member, date: { $gte: from, $lte: to } }).sort({ date: -1 }).lean();
  res.send(logs);
});

// POST /api/nutrition/logs
exports.saveLog = handle(async (req, res) => {
  if (!isId(req.body.member)) throw fail(400, "Choose a member");
  if (!(await Member.exists({ _id: req.body.member }))) throw fail(404, "Member not found");
  const log = await exports.upsertLogForMember({ memberId: req.body.member, body: req.body, userId: req.userId });
  res.status(201).send(log);
});

// GET /api/nutrition/progress/:memberId?days=14
exports.progress = handle(async (req, res) => {
  if (!isId(req.params.memberId)) throw fail(400, "Invalid member");
  const data = await nutrition.memberProgress(req.params.memberId, req.query.days || 14);
  if (!data) throw fail(404, "Member not found");
  res.send(data);
});
