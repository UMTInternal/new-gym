// What the AI assistant is told about the gym. Staff get a snapshot limited to what their role may
// see (the same permission checks as the dashboard and reports); a member gets only their own
// records. Health information and phone numbers are never sent to the AI service.
const Member = require("../models/members");
const Plan = require("../models/plans");
const Trainer = require("../models/trainers");
const Schedule = require("../models/schedule");
const Attendance = require("../models/attendance");
const Settings = require("../models/settings");
const R = require("./reports");
const { dayString } = require("./memberStatus");

const day = (value) => (value ? dayString(new Date(value)) : null);
const name = (p) => (p ? `${p.firstName || ""} ${p.lastName || ""}`.trim() : "");
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// The pages a staff member can open, so the assistant can point them to the right one
const STAFF_PAGES = [
  ["Dashboard", null, "today's overview"],
  ["Attendance", "attendance.manage", "check members in and out"],
  ["Members", "members.view", "member list, profiles, memberships, measurements, documents"],
  ["Plans", null, "membership plans"],
  ["Payments", "payments.view", "payments, invoices, receipts, refunds"],
  ["Expenses", "expenses.view", "gym expenses"],
  ["Reports", "reports.view", "revenue, attendance, class occupancy and growth reports with CSV export"],
  ["Classes & Bookings", null, "group class timetable, capacity, rooms, bookings, waitlist and attendance"],
  ["Calendar", null, "class schedule"],
  ["Nutrition", "nutrition.view", "diet plans, nutritionist assignment, meal tracking and AI plan review"],
  ["Trainers", null, "trainers"],
  ["Sport types", null, "sports offered"],
  ["Products", null, "products, store POS and inventory alerts"],
  ["CRM & Leads", "crm.view", "leads pipeline, trial bookings, sales targets"],
  ["HR & Employees", "hr.view", "employee profiles, attendance, payroll, holidays, reviews"],
  ["Marketing", "marketing.manage", "campaigns, loyalty points, satisfaction surveys"],
  ["Branches", "branches.manage", "multi-branch dashboard, branch transfers, hours"],
  ["AI Insights", "dashboard.view", "churn-risk alerts, revenue forecast and draft workouts"],
  ["Staff accounts", "staff.manage", "staff logins, roles and permissions"],
  ["Gym settings", "settings.manage", "gym details, tax, currency, grace period"],
  ["Security & Admin", "security.manage", "audit logs, MFA, backups, Excel exports and webhooks"],
];

const plansList = async () =>
  (await Plan.find({ isActive: true }).populate("sportType", "name").sort({ price: 1 }).lean()).map((p) => ({
    name: p.name,
    category: p.category,
    duration: `${p.durationValue} ${p.durationUnit}${p.durationValue > 1 ? "s" : ""}`,
    price: p.price,
    sport: p.sportType?.name || "whole gym",
    people: p.maxMembers > 1 ? p.maxMembers : undefined,
    freezeDays: p.maxFreezeDays ?? "no limit",
    description: p.description || undefined,
  }));

// Weekly classes plus one-off classes in the next 7 days
const classesList = async () => {
  const today = dayString();
  const inAWeek = dayString(new Date(Date.now() + 8 * 864e5));
  const rows = await Schedule.find({
    $or: [{ "daysOfWeek.0": { $exists: true } }, { start: { $gte: today, $lt: inAWeek } }],
  })
    .populate("trainer", "firstName lastName")
    .populate("sportType", "name")
    .limit(60)
    .lean();
  return rows.map((c) => ({
    title: c.title || c.sportType?.name || "Class",
    category: c.category || undefined,
    room: c.room || undefined,
    capacity: c.capacity || undefined,
    sport: c.sportType?.name,
    trainer: name(c.trainer) || undefined,
    when: c.daysOfWeek?.length ? `every ${c.daysOfWeek.map((d) => WEEKDAYS[d]).join(", ")}` : String(c.start || "").slice(0, 16).replace("T", " "),
    time: c.startTime ? `${c.startTime}${c.endTime ? `-${c.endTime}` : ""}` : undefined,
  }));
};

const trainersList = async () =>
  (await Trainer.find({}).select("firstName lastName sportTypes").populate("sportTypes", "name").limit(50).lean()).map((t) => ({
    name: name(t),
    sports: (t.sportTypes || []).map((s) => s?.name).filter(Boolean),
  }));

// The gym snapshot for a staff member (req has can() from loadUser)
async function staffContext(req) {
  const settings = await Settings.get();
  const can = (p) => req.can(p);
  const today = dayString();
  const data = {
    today: `${today} (${WEEKDAYS[new Date().getDay()]})`,
    gym: { name: settings.gymName, currency: settings.currency },
    you: { username: req.user.username, role: (req.user.roles || []).map((r) => r.label || r.name).join(", ") },
    pagesYouCanOpen: STAFF_PAGES.filter(([, p]) => !p || can(p)).map(([page, , what]) => `${page}: ${what}`),
  };

  const [plans, classes, trainers] = await Promise.all([plansList(), classesList(), trainersList()]);
  Object.assign(data, { membershipPlans: plans, classes, trainers });

  if (can("members.view") || can("dashboard.view")) {
    const snapshot = await R.memberSnapshot();
    const { expiries, expiringIds, ...counts } = snapshot;
    data.members = counts;
    const [checkedInToday, inGymNow] = await Promise.all([
      Attendance.countDocuments({ date: today }),
      Attendance.countDocuments({ date: today, checkIn: { $ne: null }, checkOut: null }),
    ]);
    data.attendanceToday = { checkedIn: checkedInToday, inGymNow };
    if (can("members.view")) {
      data.expiringSoon = (await R.expiringList(snapshot)).slice(0, 25).map((e) => ({
        member: name(e.member),
        code: e.member.memberCode,
        plan: e.plan,
        expires: day(e.expires),
      }));
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      data.members.newThisMonth = await Member.countDocuments({ createdAt: { $gte: monthStart } });
    }
  }

  if (can("payments.view")) {
    const [todayMoney, dues] = await Promise.all([R.finance(R.dayRange(today, today)), R.dues()]);
    data.money = { collectedToday: todayMoney.netRevenue, pendingDuesTotal: dues.total, membersWithDues: dues.count };
    if (can("members.view")) {
      data.topDues = dues.list.slice(0, 15).map((d) => ({ member: name(d.member), code: d.member.memberCode, due: d.due, since: day(d.since) }));
    }
  }

  if (can("reports.view")) {
    const range = R.dayRange();
    const [month, growth, visits] = await Promise.all([R.finance(range), R.growth(range), R.attendance(range)]);
    data.thisMonth = {
      revenue: month.netRevenue,
      refunds: month.refunds,
      expenses: can("expenses.view") ? month.expenses : undefined,
      profit: month.profit,
      revenueByMethod: month.byMethod,
      revenueByPlan: month.byPlan.slice(0, 10),
      expensesByCategory: can("expenses.view") ? month.expensesByCategory : undefined,
      ...growth,
      visits: visits.visits,
      uniqueVisitors: visits.uniqueMembers,
      peakHour: visits.peakHour,
      visitsByWeekday: visits.weekdays,
    };
  }
  return data;
}

// A member's own records (from the member portal) plus the gym's plans and classes
async function memberContext(overview) {
  const [plans, classes] = await Promise.all([plansList(), classesList()]);
  const { member, membership, owed, memberships, payments, attendance, gym } = overview;
  return {
    today: `${dayString()} (${WEEKDAYS[new Date().getDay()]})`,
    gym,
    you: {
      name: name(member),
      memberCode: member.memberCode,
      status: member.status,
      memberSince: day(member.createdAt),
      fitnessGoals: member.fitnessGoals,
      goalNotes: member.goalNotes,
      loyaltyPoints: member.loyaltyPoints || 0,
      workoutPlan: member.workoutPlan?.title ? member.workoutPlan : undefined,
      dietary: member.dietary,
      measurements: (member.measurements || []).map((m) => ({
        date: day(m.date),
        weightKg: m.weight,
        heightCm: m.height,
        bmi: m.weight && m.height ? Math.round((m.weight / (m.height / 100) ** 2) * 10) / 10 : undefined,
        bodyFatPct: m.bodyFat,
        chest: m.chest,
        waist: m.waist,
        hips: m.hips,
        arms: m.arms,
        thighs: m.thighs,
      })),
    },
    currentMembership: membership,
    amountOwed: owed,
    memberships: memberships.slice(0, 10).map((m) => ({
      plan: m.plan,
      state: m.state,
      start: day(m.startDate),
      end: day(m.endDate),
      daysLeft: m.daysLeft,
      paid: m.paid,
      balance: m.balance,
      freezeDaysUsed: m.usedFreezeDays,
      freezeDaysAllowed: m.maxFreezeDays ?? "no limit",
      sharedWith: m.sharedWith?.length ? m.sharedWith : undefined,
    })),
    recentPayments: payments.slice(0, 10).map((p) => ({ date: day(p.date), amount: p.amount, method: p.method, for: p.for })),
    visits: {
      total: attendance.total,
      thisMonth: attendance.thisMonth,
      last30Days: attendance.last30,
      lastVisit: attendance.lastVisit,
      recentDates: attendance.visits.slice(0, 30).map((v) => v.date),
    },
    membershipPlans: plans,
    classes,
  };
}

module.exports = { staffContext, memberContext };
