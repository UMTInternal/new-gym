// Trainer helpers: months, leave days, shifts and the monthly pay calculation
const Trainer = require("../models/trainers");
const TrainerAttendance = require("../models/trainerAttendance");
const TrainerLeave = require("../models/trainerLeaves");
const TrainingSession = require("../models/trainingSessions");
const ClassAttendance = require("../models/classAttendance");
const Subscription = require("../models/subscriptions");
const Payment = require("../models/payments");
const { PayAdjustment, Payroll } = require("../models/trainerPay");
const { dayString } = require("./memberStatus");

const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });
exports.fail = fail;

const round2 = (n) => Math.round((n || 0) * 100) / 100;
exports.round2 = round2;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
exports.thisMonth = (d = new Date()) => dayString(d).slice(0, 7);

// "YYYY-MM" -> its days and the Date range [first day, first day of next month)
const monthRange = (month) => {
  if (!MONTH_RE.test(month || "")) throw fail(400, "Month is YYYY-MM");
  const [y, m] = month.split("-").map(Number);
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 1);
  const days = Math.round((end - start) / 86400000);
  return { month, from: `${month}-01`, to: `${month}-${String(days).padStart(2, "0")}`, $gte: start, $lt: end, days };
};
exports.monthRange = monthRange;

// Days of a [from, to] leave (inclusive day strings) that fall inside [lo, hi]
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000) + 1;
const overlapDays = (leave, lo, hi) => {
  const from = leave.from > lo ? leave.from : lo;
  const to = leave.to < hi ? leave.to : hi;
  return to < from ? 0 : daysBetween(from, to);
};
exports.overlapDays = overlapDays;
exports.daysBetween = daysBetween;

// Approved leave covering a day (one trainer, or a Map trainerId -> leave for all)
exports.leaveOn = (trainer, day) => TrainerLeave.findOne({ trainer, status: "approved", from: { $lte: day }, to: { $gte: day } }).lean();
exports.leavesOn = async (day) => {
  const leaves = await TrainerLeave.find({ status: "approved", from: { $lte: day }, to: { $gte: day } }).lean();
  return new Map(leaves.map((l) => [String(l.trainer), l]));
};

const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
exports.hhmm = hhmm;

// The trainer's shifts on the weekday of a date
exports.shiftsOn = (trainer, date) => (trainer.shifts || []).filter((s) => s.day === date.getDay()).sort((a, b) => a.from.localeCompare(b.from));

// Does a session [start, end) fall inside one of the trainer's shifts? (no roster: always yes)
exports.withinShift = (trainer, start, end) => {
  if (!trainer.shifts?.length) return true;
  if (dayString(start) !== dayString(new Date(end - 1))) return false;
  const from = hhmm(start);
  const to = hhmm(end) === "00:00" ? "24:00" : hhmm(end);
  return exports.shiftsOn(trainer, start).some((s) => s.from <= from && to <= s.to);
};

// Hours a week the roster has the trainer working
exports.weeklyShiftHours = (trainer) =>
  round2(
    (trainer.shifts || []).reduce((sum, s) => {
      const [fh, fm] = s.from.split(":").map(Number);
      const [th, tm] = s.to.split(":").map(Number);
      return sum + (th * 60 + tm - fh * 60 - fm) / 60;
    }, 0)
  );

// What the trainer did in a month: attendance, leave, sessions, classes and PT sales
const monthActivity = async (trainer, r) => {
  const id = trainer._id;
  const [records, leaves, sessions, classes, ptSubs] = await Promise.all([
    TrainerAttendance.find({ trainer: id, date: { $gte: r.from, $lte: r.to } }).lean(),
    TrainerLeave.find({ trainer: id, status: "approved", from: { $lte: r.to }, to: { $gte: r.from } }).lean(),
    TrainingSession.find({ trainer: id, start: { $gte: r.$gte, $lt: r.$lt }, status: { $in: ["completed", "no_show"] } }).select("status charged start end").lean(),
    ClassAttendance.aggregate([{ $match: { trainer: id, date: { $gte: r.from, $lte: r.to } } }, { $group: { _id: { s: "$schedule", d: "$date" } } }]),
    Subscription.find({ trainer: id }).select("_id").lean(),
  ]);
  const sales = ptSubs.length
    ? await Payment.aggregate([
        { $match: { subscription: { $in: ptSubs.map((s) => s._id) }, date: { $gte: r.$gte, $lt: r.$lt } } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ])
    : [];
  const leaveDays = { paid: 0, unpaid: 0 };
  leaves.forEach((l) => {
    leaveDays[l.type === "unpaid" ? "unpaid" : "paid"] += overlapDays(l, r.from, r.to);
  });
  const hours = records.reduce((sum, a) => sum + (a.checkIn && a.checkOut ? (new Date(a.checkOut) - new Date(a.checkIn)) / 3600000 : 0), 0);
  return {
    present: records.filter((a) => a.status === "present").length,
    halfDays: records.filter((a) => a.status === "half_day").length,
    absent: records.filter((a) => a.status === "absent").length,
    hours: round2(hours),
    leaveDays,
    sessions: sessions.filter((s) => s.status === "completed").length,
    chargedNoShows: sessions.filter((s) => s.status === "no_show" && s.charged).length,
    sessionHours: round2(sessions.filter((s) => s.status === "completed").reduce((sum, s) => sum + (new Date(s.end) - new Date(s.start)) / 3600000, 0)),
    classes: classes.length,
    ptSales: round2(sales[0]?.total || 0),
  };
};
exports.monthActivity = monthActivity;

const KIND_LABELS = { bonus: "Bonus", incentive: "Incentive", deduction: "Deduction", advance: "Salary advance" };
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// The month's pay of a trainer: each line with how it was worked out.
// A paid month returns what was paid (the stored payroll), not a fresh calculation.
exports.payFor = async (trainer, month) => {
  const r = monthRange(month);
  const [activity, adjustments, paid] = await Promise.all([
    monthActivity(trainer, r),
    PayAdjustment.find({ trainer: trainer._id, month }).sort({ createdAt: 1 }).lean(),
    Payroll.findOne({ trainer: trainer._id, month }).lean(),
  ]);
  const pay = trainer.pay || {};
  const lines = [];
  const add = (key, label, detail, amount) => {
    if (amount) lines.push({ key, label, detail, amount: round2(amount) });
  };
  if ((pay.model || "monthly") === "monthly") {
    add("base", "Base salary", "Monthly salary", pay.baseSalary);
    const unpaid = activity.leaveDays.unpaid + activity.absent + activity.halfDays * 0.5;
    if (pay.baseSalary && unpaid) {
      const parts = [];
      if (activity.leaveDays.unpaid) parts.push(plural(activity.leaveDays.unpaid, "unpaid leave day"));
      if (activity.absent) parts.push(plural(activity.absent, "absent day"));
      if (activity.halfDays) parts.push(plural(activity.halfDays, "half day"));
      add("unpaid", "Unpaid days", `${parts.join(", ")} at ${round2(pay.baseSalary / r.days)} a day`, -(pay.baseSalary / r.days) * unpaid);
    }
  } else if (pay.model === "hourly") {
    add("hours", "Hours worked", `${activity.hours} h on the attendance sheet x ${pay.hourlyRate}`, activity.hours * (pay.hourlyRate || 0));
  }
  const paidSessions = activity.sessions + activity.chargedNoShows;
  if (pay.sessionRate) {
    const detail = `${plural(activity.sessions, "completed session")}${activity.chargedNoShows ? ` + ${activity.chargedNoShows} charged no-show` : ""} x ${pay.sessionRate}`;
    add("sessions", "Training sessions", detail, paidSessions * pay.sessionRate);
  }
  if (pay.classRate) add("classes", "Classes taught", `${plural(activity.classes, "class")} with attendance x ${pay.classRate}`, activity.classes * pay.classRate);
  if (pay.commissionPercent) {
    add("commission", "Commission", `${pay.commissionPercent}% of ${activity.ptSales} collected on their PT packages`, (activity.ptSales * pay.commissionPercent) / 100);
  }
  if (pay.targetSessions && pay.targetBonus && activity.sessions >= pay.targetSessions) {
    add("target", "Session target bonus", `${activity.sessions} of ${pay.targetSessions} sessions reached`, pay.targetBonus);
  }
  adjustments.forEach((a) => {
    const negative = a.kind === "deduction" || a.kind === "advance";
    lines.push({ key: `adj:${a._id}`, label: KIND_LABELS[a.kind], detail: a.note || "", amount: round2(negative ? -a.amount : a.amount), adjustment: a._id });
  });
  const earnings = round2(lines.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0));
  const deductions = round2(-lines.filter((l) => l.amount < 0).reduce((s, l) => s + l.amount, 0));
  const calc = { month, lines, earnings, deductions, net: round2(Math.max(0, earnings - deductions)) };
  return { trainer: trainer._id, activity, adjustments, ...(paid ? { ...calc, lines: paid.lines, earnings: paid.earnings, deductions: paid.deductions, net: paid.net } : calc), paid };
};

exports.loadTrainer = async (id) => {
  const trainer = await Trainer.findById(id).catch(() => null);
  if (!trainer) throw fail(404, "Trainer not found");
  return trainer;
};
