// Trainer report for a period: workload, sessions, classes, feedback, revenue and client progress
const Trainer = require("../models/trainers");
const TrainingSession = require("../models/trainingSessions");
const TrainerAttendance = require("../models/trainerAttendance");
const TrainerLeave = require("../models/trainerLeaves");
const ClassAttendance = require("../models/classAttendance");
const Subscription = require("../models/subscriptions");
const Payment = require("../models/payments");
const Member = require("../models/members");
const T = require("./trainers");
const { dayString } = require("./memberStatus");

const { round2 } = T;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

// Weight and body fat at the start and end of the period (start: the last reading before or the
// first one in the period; end: the last reading in the period)
const progressOf = (measurements, range) => {
  const list = (measurements || []).filter((m) => m.date && new Date(m.date) < range.$lt).sort((a, b) => new Date(a.date) - new Date(b.date));
  const inRange = list.filter((m) => new Date(m.date) >= range.$gte);
  if (!inRange.length) return null;
  const before = list.filter((m) => new Date(m.date) < range.$gte);
  const pickField = (rows, f, last) => {
    const withF = rows.filter((m) => m[f] !== undefined && m[f] !== null);
    return withF.length ? withF[last ? withF.length - 1 : 0] : null;
  };
  const out = { readings: inRange.length, lastDate: inRange[inRange.length - 1].date };
  ["weight", "bodyFat"].forEach((f) => {
    const start = pickField(before, f, true) || pickField(inRange, f, false);
    const end = pickField(inRange, f, true);
    if (start && end && start !== end) out[f] = { from: start[f], to: end[f], change: round2(end[f] - start[f]) };
    else if (end) out[f] = { from: null, to: end[f], change: null };
  });
  return out;
};

exports.report = async (range) => {
  const from = dayString(range.$gte);
  const lastDay = new Date(range.$lt);
  lastDay.setDate(lastDay.getDate() - 1);
  const to = dayString(lastDay);
  const days = Math.max(1, Math.round((range.$lt - range.$gte) / 86400000));
  const inRange = { $gte: range.$gte, $lt: range.$lt };

  const [trainers, sessionRows, ratingRows, classRows, attendanceRows, leaves, assigned, sessionMembers, feedback] = await Promise.all([
    Trainer.find().select("firstName lastName profilePic isActive shifts skills").lean(),
    TrainingSession.aggregate([
      { $match: { start: inRange } },
      {
        $group: {
          _id: { t: "$trainer", s: "$status" },
          n: { $sum: 1 },
          minutes: { $sum: { $divide: [{ $subtract: ["$end", "$start"] }, 60000] } },
          byMember: { $sum: { $cond: ["$cancelledByMember", 1, 0] } },
          charged: { $sum: { $cond: ["$charged", 1, 0] } },
          rescheduled: { $sum: { $cond: [{ $gt: ["$rescheduled", 0] }, 1, 0] } },
        },
      },
    ]),
    TrainingSession.aggregate([
      { $match: { start: inRange, "feedback.rating": { $gte: 1 } } },
      { $group: { _id: "$trainer", avg: { $avg: "$feedback.rating" }, n: { $sum: 1 } } },
    ]),
    ClassAttendance.aggregate([
      { $match: { date: { $gte: from, $lte: to }, trainer: { $ne: null } } },
      { $group: { _id: "$trainer", attendees: { $sum: 1 }, classes: { $addToSet: { s: "$schedule", d: "$date" } } } },
    ]),
    TrainerAttendance.aggregate([
      { $match: { date: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: "$trainer",
          present: { $sum: { $cond: [{ $eq: ["$status", "present"] }, 1, { $cond: [{ $eq: ["$status", "half_day"] }, 0.5, 0] }] } },
          absent: { $sum: { $cond: [{ $eq: ["$status", "absent"] }, 1, 0] } },
          hours: {
            $sum: {
              $cond: [{ $and: [{ $ifNull: ["$checkIn", false] }, { $ifNull: ["$checkOut", false] }] }, { $divide: [{ $subtract: ["$checkOut", "$checkIn"] }, 3600000] }, 0],
            },
          },
        },
      },
    ]),
    TrainerLeave.find({ status: "approved", from: { $lte: to }, to: { $gte: from } }).lean(),
    Member.find({ trainer: { $ne: null }, status: { $ne: "inactive" } }).select("trainer firstName lastName memberCode measurements fitnessGoals").lean(),
    TrainingSession.aggregate([{ $match: { start: inRange, status: "completed" } }, { $group: { _id: "$trainer", members: { $addToSet: "$member" } } }]),
    TrainingSession.find({ start: inRange, "feedback.rating": { $gte: 1 } })
      .sort({ "feedback.at": -1 })
      .limit(30)
      .select("trainer member start feedback")
      .populate("trainer", "firstName lastName")
      .populate("member", "firstName lastName memberCode")
      .lean(),
  ]);

  // PT package revenue collected in the period, by the package's trainer
  const ptSubs = await Subscription.find({ trainer: { $ne: null } }).select("trainer").lean();
  const subTrainer = new Map(ptSubs.map((s) => [String(s._id), String(s.trainer)]));
  const payments = ptSubs.length
    ? await Payment.aggregate([{ $match: { subscription: { $in: ptSubs.map((s) => s._id) }, date: inRange } }, { $group: { _id: "$subscription", total: { $sum: "$amount" } } }])
    : [];
  const revenue = new Map();
  payments.forEach((p) => {
    const t = subTrainer.get(String(p._id));
    revenue.set(t, (revenue.get(t) || 0) + p.total);
  });

  // members trained in the period who are not assigned, for client progress
  const trainedIds = [...new Set(sessionMembers.flatMap((r) => r.members.map(String)))];
  const assignedIds = new Set(assigned.map((m) => String(m._id)));
  const extra = await Member.find({ _id: { $in: trainedIds.filter((id) => !assignedIds.has(id)) } })
    .select("firstName lastName memberCode measurements fitnessGoals")
    .lean();
  const membersById = new Map([...assigned, ...extra].map((m) => [String(m._id), m]));

  const key = (id) => String(id);
  const sessionsBy = new Map();
  sessionRows.forEach((r) => {
    const t = key(r._id.t);
    if (!sessionsBy.has(t)) sessionsBy.set(t, {});
    sessionsBy.get(t)[r._id.s] = r;
  });
  const ratingBy = new Map(ratingRows.map((r) => [key(r._id), r]));
  const classBy = new Map(classRows.map((r) => [key(r._id), r]));
  const attBy = new Map(attendanceRows.map((r) => [key(r._id), r]));
  const trainedBy = new Map(sessionMembers.map((r) => [key(r._id), r.members.map(String)]));

  const rows = trainers.map((t) => {
    const id = key(t._id);
    const s = sessionsBy.get(id) || {};
    const count = (st) => s[st]?.n || 0;
    const completed = count("completed");
    const cancelled = count("cancelled");
    const noShow = count("no_show");
    const scheduled = count("scheduled");
    const closed = completed + cancelled + noShow;
    const bookedHours = round2(((s.completed?.minutes || 0) + (s.scheduled?.minutes || 0)) / 60);
    const shiftHours = round2((T.weeklyShiftHours(t) * days) / 7);
    const leaveDays = leaves.filter((l) => key(l.trainer) === id).reduce((sum, l) => sum + T.overlapDays(l, from, to), 0);
    const clientIds = [...new Set([...assigned.filter((m) => key(m.trainer) === id).map((m) => key(m._id)), ...(trainedBy.get(id) || [])])];
    const progress = clientIds
      .map((cid) => {
        const m = membersById.get(cid);
        const p = m && progressOf(m.measurements, range);
        return p ? { member: { _id: m._id, firstName: m.firstName, lastName: m.lastName, memberCode: m.memberCode }, goals: m.fitnessGoals || [], ...p } : null;
      })
      .filter(Boolean);
    const changes = progress.filter((p) => p.weight?.change !== null && p.weight?.change !== undefined).map((p) => p.weight.change);
    const cls = classBy.get(id);
    const att = attBy.get(id);
    return {
      trainer: { _id: t._id, firstName: t.firstName, lastName: t.lastName, profilePic: t.profilePic, isActive: t.isActive, skills: t.skills },
      clients: assigned.filter((m) => key(m.trainer) === id).length,
      membersTrained: (trainedBy.get(id) || []).length,
      sessions: { completed, scheduled, cancelled, noShow, cancelledByMember: s.cancelled?.byMember || 0, charged: (s.cancelled?.charged || 0) + (s.no_show?.charged || 0), rescheduled: Object.values(s).reduce((sum, r) => sum + (r.rescheduled || 0), 0) },
      completionRate: pct(completed, closed),
      hoursTrained: round2((s.completed?.minutes || 0) / 60),
      bookedHours,
      shiftHours,
      utilization: pct(bookedHours, shiftHours),
      classes: cls ? cls.classes.length : 0,
      classAttendees: cls ? cls.attendees : 0,
      rating: ratingBy.has(id) ? { avg: round2(ratingBy.get(id).avg), count: ratingBy.get(id).n } : { avg: null, count: 0 },
      revenue: round2(revenue.get(id) || 0),
      daysPresent: att ? att.present : 0,
      daysAbsent: att ? att.absent : 0,
      hoursOnSheet: att ? round2(att.hours) : 0,
      leaveDays,
      progress: {
        measured: progress.length,
        avgWeightChange: changes.length ? round2(changes.reduce((a, b) => a + b, 0) / changes.length) : null,
        clients: progress.sort((a, b) => Math.abs(b.weight?.change || 0) - Math.abs(a.weight?.change || 0)),
      },
    };
  });

  const active = rows.filter((r) => r.trainer.isActive || r.sessions.completed || r.classes || r.revenue);
  const sum = (f) => active.reduce((acc, r) => acc + f(r), 0);
  return {
    from,
    to,
    trainers: active,
    totals: {
      completed: sum((r) => r.sessions.completed),
      cancelled: sum((r) => r.sessions.cancelled),
      noShow: sum((r) => r.sessions.noShow),
      hoursTrained: round2(sum((r) => r.hoursTrained)),
      revenue: round2(sum((r) => r.revenue)),
      classes: sum((r) => r.classes),
      rating: (() => {
        const n = sum((r) => r.rating.count);
        return n ? round2(sum((r) => (r.rating.avg || 0) * r.rating.count) / n) : null;
      })(),
      ratings: sum((r) => r.rating.count),
    },
    feedback: feedback.map((f) => ({ _id: f._id, trainer: f.trainer, member: f.member, start: f.start, ...f.feedback })),
  };
};
