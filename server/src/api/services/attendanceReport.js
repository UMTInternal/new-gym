// Attendance report for a period: by member, class, trainer, entrance and time,
// with how members got in and what the access control refused.
const Attendance = require("../models/attendance");
const AccessLog = require("../models/accessLogs");
const ClassAttendance = require("../models/classAttendance");
const Subscription = require("../models/subscriptions");
const Member = require("../models/members");
const Trainer = require("../models/trainers");
const R = require("./reports");
const { dayString, membershipExpiries, lastVisits } = require("./memberStatus");

const round1 = (n) => Math.round((n || 0) * 10) / 10;
const fullName = (p) => (p ? `${p.firstName || ""} ${p.lastName || ""}`.trim() : "");

const minutesExpr = {
  $cond: [
    { $and: [{ $ifNull: ["$checkIn", false] }, { $ifNull: ["$checkOut", false] }] },
    { $divide: [{ $subtract: ["$checkOut", "$checkIn"] }, 60000] },
    null,
  ],
};

exports.report = async (range) => {
  const from = dayString(range.$gte);
  const last = new Date(range.$lt);
  last.setDate(last.getDate() - 1);
  const to = dayString(last);
  const match = { date: { $gte: from, $lte: to } };
  const dayCount = Math.max(1, Math.round((range.$lt - range.$gte) / 86400000));

  const [base, memberRows, durations, methodRows, classRows, trainerClassRows, ptRows, entranceRows, logRows, codeRows] = await Promise.all([
    R.attendance(range),
    Attendance.aggregate([
      { $match: match },
      { $group: { _id: "$member", visits: { $sum: 1 }, lastVisit: { $max: "$date" }, minutes: { $avg: minutesExpr } } },
      { $sort: { visits: -1 } },
      { $limit: 1000 },
    ]),
    Attendance.aggregate([{ $match: match }, { $group: { _id: null, minutes: { $avg: minutesExpr } } }]),
    Attendance.aggregate([{ $match: match }, { $group: { _id: { $ifNull: ["$method", "staff"] }, count: { $sum: 1 } } }]),
    ClassAttendance.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$schedule",
          title: { $last: "$title" },
          trainer: { $last: "$trainer" },
          attendees: { $sum: 1 },
          members: { $addToSet: "$member" },
          dates: { $addToSet: "$date" },
        },
      },
    ]),
    ClassAttendance.aggregate([
      { $match: { ...match, trainer: { $ne: null } } },
      { $group: { _id: "$trainer", attendees: { $sum: 1 }, sessions: { $addToSet: { s: "$schedule", d: "$date" } } } },
    ]),
    // personal training sessions logged on packages in the period
    Subscription.aggregate([
      { $match: { "sessions.date": range } },
      { $unwind: "$sessions" },
      { $match: { "sessions.date": range } },
      { $group: { _id: { $ifNull: ["$sessions.trainer", "$trainer"] }, sessions: { $sum: 1 }, members: { $addToSet: "$member" } } },
    ]),
    AccessLog.aggregate([
      { $match: { at: range, result: { $in: ["allowed", "override"] }, direction: "in" } },
      {
        $group: {
          _id: { $ifNull: ["$deviceName", { $cond: [{ $eq: ["$method", "app"] }, "Member app", "Front desk"] }] },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
    ]),
    AccessLog.aggregate([{ $match: { at: range } }, { $group: { _id: "$result", count: { $sum: 1 } } }]),
    AccessLog.aggregate([
      { $match: { at: range, result: { $in: ["denied", "duplicate", "invalid"] } } },
      { $group: { _id: "$code", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
  ]);

  // members
  const members = await Member.find({ _id: { $in: memberRows.map((r) => r._id) } })
    .select("firstName lastName memberCode")
    .lean();
  const memberById = new Map(members.map((m) => [String(m._id), m]));
  const byMember = memberRows
    .filter((r) => memberById.has(String(r._id)))
    .map((r) => ({
      member: memberById.get(String(r._id)),
      visits: r.visits,
      perWeek: round1((r.visits / dayCount) * 7),
      lastVisit: r.lastVisit,
      avgMinutes: r.minutes == null ? null : Math.round(r.minutes),
    }));

  // members with a running membership who did not come at all
  const expiries = await membershipExpiries();
  const visited = new Set(memberRows.map((r) => String(r._id)));
  const absentIds = [...expiries.entries()].filter(([id, e]) => e.active && !visited.has(id)).map(([id]) => id);
  const [absentMembers, absentVisits] = await Promise.all([
    Member.find({ _id: { $in: absentIds }, status: { $ne: "blocked" } })
      .select("firstName lastName memberCode phoneNumber")
      .lean(),
    lastVisits(absentIds),
  ]);
  const notSeen = absentMembers
    .map((m) => ({ member: m, lastVisit: absentVisits.get(String(m._id)) || null, plan: expiries.get(String(m._id))?.plan || null }))
    .sort((a, b) => (a.lastVisit || "").localeCompare(b.lastVisit || ""));

  // trainers: class attendees they taught and personal training sessions they ran
  const trainerIds = [...trainerClassRows.map((r) => r._id), ...ptRows.map((r) => r._id), ...classRows.map((r) => r.trainer)].filter(Boolean);
  const trainers = await Trainer.find({ _id: { $in: trainerIds } }).select("firstName lastName").lean();
  const trainerById = new Map(trainers.map((t) => [String(t._id), t]));
  const trainerStats = new Map();
  const tStat = (id) => {
    const key = String(id);
    if (!trainerStats.has(key)) trainerStats.set(key, { trainer: trainerById.get(key) || null, classes: 0, classAttendees: 0, ptSessions: 0, ptMembers: 0 });
    return trainerStats.get(key);
  };
  trainerClassRows.forEach((r) => {
    const t = tStat(r._id);
    t.classes = r.sessions.length;
    t.classAttendees = r.attendees;
  });
  ptRows.filter((r) => r._id).forEach((r) => {
    const t = tStat(r._id);
    t.ptSessions = r.sessions;
    t.ptMembers = r.members.length;
  });
  const byTrainer = [...trainerStats.values()]
    .filter((t) => t.trainer)
    .map((t) => ({ ...t, total: t.classAttendees + t.ptSessions, avgPerClass: t.classes ? round1(t.classAttendees / t.classes) : null }))
    .sort((a, b) => b.total - a.total);

  const byClass = classRows
    .map((r) => ({
      schedule: r._id,
      title: r.title || "Class",
      trainer: fullName(trainerById.get(String(r.trainer))) || null,
      sessions: r.dates.length,
      attendees: r.attendees,
      uniqueMembers: r.members.length,
      avgPerSession: round1(r.attendees / Math.max(1, r.dates.length)),
    }))
    .sort((a, b) => b.attendees - a.attendees);

  const results = Object.fromEntries(logRows.map((r) => [r._id, r.count]));
  return {
    from,
    to,
    ...base,
    avgPerDay: round1(base.visits / dayCount),
    avgMinutes: durations[0]?.minutes == null ? null : Math.round(durations[0].minutes),
    methods: methodRows.map((r) => ({ method: r._id, count: r.count })).sort((a, b) => b.count - a.count),
    entrances: entranceRows.map((r) => ({ entrance: r._id, count: r.count })),
    members: byMember,
    notSeen,
    classes: byClass,
    trainers: byTrainer,
    security: {
      denied: results.denied || 0,
      duplicate: results.duplicate || 0,
      invalid: results.invalid || 0,
      override: results.override || 0,
      reasons: codeRows.map((r) => ({ code: r._id || "OTHER", count: r.count })),
    },
  };
};
