const Member = require("../models/members");
const Subscription = require("../models/subscriptions");
const Payment = require("../models/payments");
const Attendance = require("../models/attendance");
const { Lead } = require("../models/leads");
const ClassBooking = require("../models/classBookings");
const Settings = require("../models/settings");
const gemini = require("./gemini");

const DAY_MS = 86400000;
const dayStr = (d) => new Date(d).toISOString().slice(0, 10);

const fallbackWorkout = ({ member, goal, daysPerWeek }) => {
  const g = goal || member?.fitnessGoals || "general fitness & strength";
  const days = Math.min(Math.max(Number(daysPerWeek) || 4, 2), 6);
  const splits = {
    2: [
      { day: "Day 1 - Full Body A", focus: "Squat, Push, Row, Core", exercises: ["Goblet Squat 3x12", "Push-Ups / Bench Press 3x10", "Seated Cable Row 3x12", "Plank 3x45s"] },
      { day: "Day 2 - Full Body B", focus: "Hinge, Overhead Press, Pull, Cardio", exercises: ["Romanian Deadlift 3x10", "Dumbbell Shoulder Press 3x10", "Lat Pulldown 3x12", "20 min Brisk Incline Walk"] },
    ],
    3: [
      { day: "Day 1 - Push & Core", focus: "Chest, Shoulders, Triceps", exercises: ["Barbell/DB Bench Press 3x10", "Overhead Press 3x10", "Lateral Raises 3x15", "Hanging Knee Raises 3x12"] },
      { day: "Day 2 - Pull & Mobility", focus: "Back, Biceps, Rear Delts", exercises: ["Lat Pulldown 3x10", "Dumbbell Row 3x12", "Face Pulls 3x15", "Incline Curl 3x12"] },
      { day: "Day 3 - Legs & Conditioning", focus: "Quads, Hamstrings, Glutes", exercises: ["Squat / Leg Press 4x10", "Romanian Deadlift 3x10", "Walking Lunges 3x12/leg", "15 min Cycling Intervals"] },
    ],
    4: [
      { day: "Day 1 - Upper Strength", focus: "Horizontal Push & Pull", exercises: ["Bench Press 4x8", "Barbell/Cable Row 4x10", "Incline DB Press 3x12", "Triceps Pushdown 3x12"] },
      { day: "Day 2 - Lower Strength", focus: "Squat & Posterior Chain", exercises: ["Back/Goblet Squat 4x8", "Romanian Deadlift 3x10", "Leg Curl 3x12", "Standing Calf Raise 4x15"] },
      { day: "Day 3 - Upper Hypertrophy", focus: "Shoulders & Arms", exercises: ["Overhead Press 3x10", "Lat Pulldown 3x12", "Lateral Raise 4x15", "Hammer Curl 3x12"] },
      { day: "Day 4 - Conditioning & Core", focus: "Full Body Metabolic + Core", exercises: ["Kettlebell Swings 4x15", "Walking Lunges 3x12", "Battle Ropes / Rower 15 min", "Dead Bug & Plank 3x45s"] },
    ],
  };
  const template = splits[days] || [
    ...splits[4],
    { day: "Day 5 - Active Recovery & Zone 2", focus: "Cardio Endurance & Mobility", exercises: ["35 min Zone 2 Treadmill/Bike", "Hip & Thoracic Mobility Flow 15 min"] },
    ...(days >= 6 ? [{ day: "Day 6 - Weak-Point & Core", focus: "Glutes, Rear Delts, Core", exercises: ["Hip Thrust 3x12", "Face Pulls 3x15", "Ab Wheel / Pallof Press 3x12"] }] : []),
  ];

  return {
    title: `${days}-Day AI Draft: ${g}`,
    goal: g,
    daysPerWeek: days,
    sessions: template,
    notes: "AI-generated draft based on member goal & profile. Requires certified trainer review before assigning to member.",
  };
};

exports.computeInsights = async () => {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY_MS);
  const fourteenDaysAgoStr = dayStr(now.getTime() - 14 * DAY_MS);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const next14Days = new Date(now.getTime() + 14 * DAY_MS);
  const next30Days = new Date(now.getTime() + 30 * DAY_MS);

  const [settings, activeSubs, recentAttendance, recentNoShows, paymentsMonth, paymentsLast30, openLeads] = await Promise.all([
    Settings.findOne({ key: "main" }).lean(),
    Subscription.find({ status: "active", endDate: { $gt: now } })
      .populate("member", "firstName lastName memberCode phoneNumber aiConsent")
      .populate("plan", "name price")
      .lean(),
    Attendance.find({ date: { $gte: dayStr(thirtyDaysAgo) } }).select("member date").lean(),
    ClassBooking.find({ status: "no_show", createdAt: { $gte: thirtyDaysAgo } }).select("member").lean(),
    Payment.find({ date: { $gte: monthStart }, status: "paid" }).select("amount").lean(),
    Payment.find({ date: { $gte: thirtyDaysAgo }, status: "paid" }).select("amount date").lean(),
    Lead.find({ stage: { $nin: ["converted", "lost"] } })
      .populate("assignedTo", "username firstName lastName")
      .sort({ score: -1, updatedAt: -1 })
      .limit(15)
      .lean(),
  ]);

  const lastVisitMap = new Map();
  const visits30Map = new Map();
  for (const a of recentAttendance) {
    const k = String(a.member);
    visits30Map.set(k, (visits30Map.get(k) || 0) + 1);
    const prev = lastVisitMap.get(k);
    if (!prev || a.date > prev) lastVisitMap.set(k, a.date);
  }

  const noShowMap = new Map();
  for (const b of recentNoShows) {
    const k = String(b.member);
    noShowMap.set(k, (noShowMap.get(k) || 0) + 1);
  }

  const churnRisks = [];
  let expectedRenewalsRevenue = 0;
  let scheduledInstalments30d = 0;

  for (const sub of activeSubs) {
    if (!sub.member) continue;
    const mid = String(sub.member._id);
    const lastVisit = lastVisitMap.get(mid) || null;
    const visits30 = visits30Map.get(mid) || 0;
    const noShows = noShowMap.get(mid) || 0;
    const daysToExpiry = Math.ceil((new Date(sub.endDate) - now) / DAY_MS);
    const owed = Math.max(0, (sub.total || 0) - (sub.paid || 0));

    let risk = 15;
    const factors = [];
    if (!lastVisit) {
      risk += 35;
      factors.push("No check-in in last 30 days");
    } else if (lastVisit < fourteenDaysAgoStr) {
      risk += 25;
      factors.push(`Inactive since ${lastVisit}`);
    }
    if (daysToExpiry <= 14) {
      risk += daysToExpiry <= 5 ? 30 : 20;
      factors.push(`Expires in ${daysToExpiry} day(s)`);
    }
    if (noShows >= 2) {
      risk += 15;
      factors.push(`${noShows} class no-shows`);
    }
    if (owed > 0) {
      risk += 10;
      factors.push(`Outstanding balance ${owed}`);
    }
    risk = Math.min(98, risk);

    if (daysToExpiry <= 30) {
      const renewalProb = Math.max(0.25, 1 - risk / 120);
      expectedRenewalsRevenue += (sub.plan?.price || sub.total || 0) * renewalProb;
    }

    for (const inst of sub.instalments || []) {
      if (inst.status === "pending" && new Date(inst.dueDate) <= next30Days) {
        scheduledInstalments30d += inst.amount || 0;
      }
    }

    if (risk >= 45) {
      churnRisks.push({
        memberId: sub.member._id,
        memberName: `${sub.member.firstName} ${sub.member.lastName}`,
        memberCode: sub.member.memberCode,
        phone: sub.member.phoneNumber,
        planName: sub.plan?.name || sub.planSnapshot?.name || "Membership",
        daysToExpiry,
        visitsLast30d: visits30,
        lastVisit,
        riskScore: risk,
        riskLevel: risk >= 70 ? "high" : "medium",
        factors,
        suggestedAction:
          daysToExpiry <= 14
            ? "Send personalized renewal reminder with trainer check-in offer"
            : "Trigger win-back WhatsApp/call & invite to group class",
      });
    }
  }

  churnRisks.sort((a, b) => b.riskScore - a.riskScore);

  const revenueMTD = paymentsMonth.reduce((s, p) => s + (p.amount || 0), 0);
  const revenueLast30 = paymentsLast30.reduce((s, p) => s + (p.amount || 0), 0);
  const dailyRunRate = revenueLast30 / 30;
  const projected30Days = Math.round((dailyRunRate * 20 + expectedRenewalsRevenue + scheduledInstalments30d) * 100) / 100;
  const projected90Days = Math.round((projected30Days + dailyRunRate * 60) * 100) / 100;

  const leadRecommendations = openLeads.map((l) => ({
    _id: l._id,
    name: l.name || "Lead",
    stage: l.stage,
    source: l.source,
    score: l.score || 50,
    assignedTo: l.assignedTo?.username || "Unassigned",
    nextFollowUpAt: l.nextFollowUpAt,
    nextBestAction:
      l.stage === "new"
        ? "Call within 2 hours and offer complimentary trial pass"
        : l.stage === "contacted"
          ? "Book guided gym tour or free group class trial"
          : l.stage === "trial_booked"
            ? "Send trial reminder and assign trainer onboarding"
            : "Follow up with limited-time joining offer",
  }));

  return {
    generatedAt: now.toISOString(),
    aiEnabled: settings?.security?.aiEnabled !== false,
    requireHumanReview: settings?.security?.aiRequireHumanReview !== false,
    geminiConfigured: gemini.isConfigured(),
    churnRisks: churnRisks.slice(0, 25),
    renewalAlertsCount: activeSubs.filter((s) => new Date(s.endDate) <= next14Days).length,
    revenueForecast: {
      revenueMTD: Math.round(revenueMTD * 100) / 100,
      revenueLast30Days: Math.round(revenueLast30 * 100) / 100,
      dailyRunRate: Math.round(dailyRunRate * 100) / 100,
      expectedRenewals30d: Math.round(expectedRenewalsRevenue * 100) / 100,
      scheduledInstalments30d: Math.round(scheduledInstalments30d * 100) / 100,
      projected30Days,
      projected90Days,
    },
    leadRecommendations,
    aiDisclosure:
      "AI insights combine deterministic gym telemetry with predictive scoring. Workout, nutrition, and outreach suggestions require human review and respect member consent settings.",
  };
};

exports.draftWorkoutPlan = async ({ memberId, goal, daysPerWeek = 4, notes }) => {
  const member = memberId ? await Member.findById(memberId).lean() : null;
  if (member && member.aiConsent === false) {
    const err = new Error("Member has opted out of AI-generated workout & diet suggestions");
    err.status = 403;
    throw err;
  }

  let draft = fallbackWorkout({ member, goal, daysPerWeek });
  let usedGemini = false;

  if (gemini.isConfigured()) {
    try {
      const prompt = `Create a structured JSON workout plan for a gym member.
Member goal: ${goal || member?.fitnessGoals || "general fitness"}
Days per week: ${daysPerWeek}
Notes: ${notes || member?.goalNotes || "None"}
Return ONLY valid JSON: { "title": string, "goal": string, "daysPerWeek": number, "sessions": [{ "day": string, "focus": string, "exercises": [string] }], "notes": string }`;
      const raw = await gemini.chat({
        system: "You are a certified fitness coach assistant. Always return strictly valid JSON with safe exercise progressions.",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
      });
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        if (parsed?.sessions?.length) {
          draft = parsed;
          usedGemini = true;
        }
      }
    } catch (_) {
      // Fall back cleanly if Gemini returns non-JSON or times out
    }
  }

  return {
    ...draft,
    aiGenerated: true,
    usedGemini,
    reviewRequired: true,
    status: "pending_review",
    disclaimer: "AI draft only — a qualified trainer must review and approve this plan before member use.",
  };
};

exports.approveWorkoutPlan = async ({ memberId, workoutPlan, reviewerId, reviewerName }) => {
  const member = await Member.findById(memberId);
  if (!member) {
    const err = new Error("Member not found");
    err.status = 404;
    throw err;
  }
  member.workoutPlan = {
    title: workoutPlan.title || "Approved Training Plan",
    goal: workoutPlan.goal || member.fitnessGoals?.[0] || "General Fitness",
    daysPerWeek: Number(workoutPlan.daysPerWeek) || workoutPlan.sessions?.length || 4,
    sessions: workoutPlan.sessions || [],
    notes: workoutPlan.notes || "",
    aiGenerated: Boolean(workoutPlan.aiGenerated),
    reviewedBy: reviewerId || undefined,
    reviewedByName: reviewerName || "Trainer",
    reviewedAt: new Date(),
    updatedAt: new Date(),
  };
  await member.save();
  return member.workoutPlan;
};
