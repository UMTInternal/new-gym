const mongoose = require("mongoose");
const Trainer = require("./../models/trainers");
const { TIME } = require("./../models/trainers");
const TrainerAttendance = require("./../models/trainerAttendance");
const TrainerLeave = require("./../models/trainerLeaves");
const { LEAVE_TYPES } = require("./../models/trainerLeaves");
const TrainingSession = require("./../models/trainingSessions");
const Member = require("./../models/members");
const Subscription = require("./../models/subscriptions");
const Notification = require("./../models/notifications");
const User = require("./../models/users");
const sendError = require("./../utils/sendError");
const T = require("./../services/trainers");
const TS = require("./../services/trainingSessions");
const S = require("./../services/subscriptions");
const { dayString } = require("./../services/memberStatus");

const { fail } = T;
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fullName = (p) => (p ? `${p.firstName || ""} ${p.lastName || ""}`.trim() : "");
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err.code && typeof err.code === "string" && err.status) {
      return res.status(err.status).send({ message: err.message, code: err.code, overridable: Boolean(err.overridable) });
    }
    sendError(res, err);
  }
};

const FIELDS = [
  "firstName",
  "lastName",
  "birthday",
  "email",
  "phoneNumber",
  "gender",
  "isActive",
  "cin",
  "sportTypes",
  "profilePic",
  "bio",
  "skills",
  "experienceYears",
  "employmentType",
  "joinedOn",
  "certifications",
  "shifts",
  "acceptingClients",
  "maxClients",
  "availabilityNote",
  "user",
];
const PAY_FIELDS = ["model", "baseSalary", "hourlyRate", "sessionRate", "classRate", "commissionPercent", "targetSessions", "targetBonus"];

// Pay is only for staff who handle payroll
const view = (trainer, req) => {
  const o = trainer.toObject ? trainer.toObject() : { ...trainer };
  if (!req.can("payroll.manage")) delete o.pay;
  return o;
};

const pick = async (body, req, existing) => {
  const out = {};
  FIELDS.forEach((f) => {
    if (f in body) out[f] = body[f];
  });
  if ("skills" in out) out.skills = [...new Set((out.skills || []).map((s) => String(s).trim()).filter(Boolean))];
  ["maxClients", "experienceYears", "joinedOn"].forEach((f) => {
    if (out[f] === "") out[f] = null;
  });
  if ("shifts" in out) {
    (out.shifts || []).forEach((s) => {
      if (!TIME.test(s.from || "") || !TIME.test(s.to || "")) throw fail(400, "Shift times are HH:MM");
    });
  }
  if ("user" in out) {
    if (!out.user) out.user = null;
    else {
      if (!isId(out.user)) throw fail(400, "Invalid login");
      const user = await User.findById(out.user);
      if (!user) throw fail(404, "Login not found");
      if (user.member) throw fail(400, "That is a member app login, not a staff login");
      const other = await Trainer.findOne({ user: user._id, _id: { $ne: existing?._id } }).select("firstName lastName");
      if (other) throw fail(409, `${user.username} is already linked to ${fullName(other)}`);
    }
  }
  if (body.pay && req.can("payroll.manage")) {
    const pay = { ...(existing?.pay?.toObject ? existing.pay.toObject() : existing?.pay || {}) };
    PAY_FIELDS.forEach((f) => {
      if (f in body.pay) pay[f] = body.pay[f] === "" || body.pay[f] === null ? 0 : body.pay[f];
    });
    if (pay.model === 0) pay.model = "monthly";
    out.pay = pay;
  }
  return out;
};

// Monday-based week around a date
const weekOf = (d = new Date()) => {
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return { $gte: start, $lt: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7) };
};

// GET /api/trainers  -> all trainers with their client count, this week's sessions and leave today
exports.getAllTrainers = handle(async (req, res) => {
  const today = dayString();
  const [trainers, clients, week, leaves] = await Promise.all([
    Trainer.find().populate("sportTypes").populate("user", "username"),
    Member.aggregate([{ $match: { trainer: { $ne: null }, status: { $ne: "inactive" } } }, { $group: { _id: "$trainer", n: { $sum: 1 } } }]),
    TrainingSession.aggregate([
      { $match: { start: weekOf(), status: { $in: ["scheduled", "completed"] } } },
      { $group: { _id: "$trainer", n: { $sum: 1 }, minutes: { $sum: { $divide: [{ $subtract: ["$end", "$start"] }, 60000] } } } },
    ]),
    T.leavesOn(today),
  ]);
  const by = (rows) => new Map(rows.map((r) => [String(r._id), r]));
  const c = by(clients);
  const w = by(week);
  res.send(
    trainers.map((t) => ({
      ...view(t, req),
      stats: {
        clients: c.get(String(t._id))?.n || 0,
        sessionsThisWeek: w.get(String(t._id))?.n || 0,
        hoursThisWeek: T.round2((w.get(String(t._id))?.minutes || 0) / 60),
        shiftHours: T.weeklyShiftHours(t),
        onLeave: leaves.get(String(t._id)) || null,
      },
    }))
  );
});

exports.addTrainer = handle(async (req, res) => {
  const trainer = await Trainer.create(await pick(req.body, req));
  res.status(201).send(view(trainer, req));
});

exports.deleteTrainer = handle(async (req, res) => {
  // classes, client assignments and future sessions go with the model's findOneAndDelete hook
  const trainer = await Trainer.findByIdAndDelete(req.params.id);
  if (!trainer) return res.status(404).send({ message: "Trainer not found" });
  res.send({ message: "deleted" });
});

exports.getTrainer = handle(async (req, res) => {
  const trainer = await Trainer.findById(req.params.id).populate("sportTypes").populate("user", "username");
  if (!trainer) return res.status(404).send({ message: "Trainer not found" });
  res.send(view(trainer, req));
});

exports.updateTrainer = handle(async (req, res) => {
  const existing = await T.loadTrainer(req.params.id);
  Object.assign(existing, await pick(req.body, req, existing));
  await existing.save();
  const trainer = await Trainer.findById(existing._id).populate("sportTypes").populate("user", "username");
  res.send(view(trainer, req));
});

// Everything on the trainer's page: clients, packages, sessions, today, leave, rating
const overviewOf = async (trainer, req) => {
  const id = trainer._id;
  const now = new Date();
  const today = dayString(now);
  const month = T.monthRange(T.thisMonth(now));
  const [clients, packages, upcoming, recent, attendance, leave, leaves, rating, monthRows] = await Promise.all([
    Member.find({ trainer: id }).select("firstName lastName memberCode profilePic status phoneNumber fitnessGoals").sort({ firstName: 1 }).lean(),
    Subscription.find({ trainer: id, sessionsTotal: { $gt: 0 } }).populate("member", "firstName lastName memberCode profilePic").sort({ endDate: -1 }).limit(100),
    TrainingSession.find({ trainer: id, status: "scheduled", end: { $gte: new Date(now.getTime() - 12 * 3600000) } }).sort({ start: 1 }).limit(30).populate(TS.POPULATE),
    TrainingSession.find({ trainer: id, status: { $ne: "scheduled" } }).sort({ start: -1 }).limit(15).populate(TS.POPULATE),
    TrainerAttendance.findOne({ trainer: id, date: today }).lean(),
    T.leaveOn(id, today),
    TrainerLeave.find({ trainer: id, to: { $gte: today }, status: { $ne: "rejected" } }).sort({ from: 1 }).lean(),
    TrainingSession.aggregate([{ $match: { trainer: id, "feedback.rating": { $gte: 1 } } }, { $group: { _id: null, avg: { $avg: "$feedback.rating" }, n: { $sum: 1 } } }]),
    TrainingSession.aggregate([{ $match: { trainer: id, start: { $gte: month.$gte, $lt: month.$lt } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const months = Object.fromEntries(monthRows.map((r) => [r._id, r.n]));
  return {
    trainer: view(trainer, req),
    clients,
    packages: packages
      .filter((p) => S.isOpen(p) || S.statusOf(p) === "expired")
      .slice(0, 50)
      .map((p) => ({
        _id: p._id,
        member: p.member,
        name: p.planSnapshot?.name,
        total: p.sessionsTotal,
        used: p.sessions.length,
        endDate: p.endDate,
        state: S.statusOf(p),
      })),
    upcoming: upcoming.map(TS.shape),
    recent: recent.map(TS.shape),
    today: { date: today, shifts: T.shiftsOn(trainer, now), attendance, leave },
    leaves,
    rating: rating[0] ? { avg: T.round2(rating[0].avg), count: rating[0].n } : { avg: null, count: 0 },
    thisMonth: { completed: months.completed || 0, scheduled: months.scheduled || 0, cancelled: months.cancelled || 0, noShow: months.no_show || 0 },
  };
};

// GET /api/trainers/:id/overview
exports.overview = handle(async (req, res) => {
  const trainer = await Trainer.findById(req.params.id).populate("sportTypes").populate("user", "username");
  if (!trainer) throw fail(404, "Trainer not found");
  res.send(await overviewOf(trainer, req));
});

// ---------------------------------------------------------------------------
// Attendance and shifts

const atTime = (date, time) => {
  if (!time) return undefined;
  if (!TIME.test(time)) throw fail(400, "Times are HH:MM");
  return new Date(`${date}T${time}:00`);
};

// GET /api/trainers/roster?date=YYYY-MM-DD  -> each active trainer's shift, attendance and leave that day
exports.roster = handle(async (req, res) => {
  const date = req.query.date || dayString();
  if (!DAY_RE.test(date)) throw fail(400, "Date is YYYY-MM-DD");
  const day = new Date(`${date}T12:00:00`);
  const [trainers, records, leaves, sessions] = await Promise.all([
    Trainer.find({ isActive: true }).select("firstName lastName profilePic shifts").sort({ firstName: 1 }),
    TrainerAttendance.find({ date }).lean(),
    T.leavesOn(date),
    TrainingSession.aggregate([
      { $match: { start: { $gte: new Date(`${date}T00:00:00`), $lt: new Date(new Date(`${date}T00:00:00`).getTime() + 86400000) }, status: { $ne: "cancelled" } } },
      { $group: { _id: "$trainer", n: { $sum: 1 } } },
    ]),
  ]);
  const rec = new Map(records.map((r) => [String(r.trainer), r]));
  const ses = new Map(sessions.map((r) => [String(r._id), r.n]));
  res.send({
    date,
    trainers: trainers.map((t) => ({
      trainer: { _id: t._id, firstName: t.firstName, lastName: t.lastName, profilePic: t.profilePic },
      shifts: T.shiftsOn(t, day),
      attendance: rec.get(String(t._id)) || null,
      leave: leaves.get(String(t._id)) || null,
      sessions: ses.get(String(t._id)) || 0,
    })),
  });
});

// GET /api/trainers/:id/attendance?month=YYYY-MM  -> the month's days, leave and totals
exports.attendance = handle(async (req, res) => {
  const trainer = await T.loadTrainer(req.params.id);
  const r = T.monthRange(req.query.month || T.thisMonth());
  const [records, leaves, activity] = await Promise.all([
    TrainerAttendance.find({ trainer: trainer._id, date: { $gte: r.from, $lte: r.to } }).sort({ date: 1 }).lean(),
    TrainerLeave.find({ trainer: trainer._id, from: { $lte: r.to }, to: { $gte: r.from } }).sort({ from: 1 }).lean(),
    T.monthActivity(trainer, r),
  ]);
  res.send({ month: r.month, records, leaves, summary: activity });
});

// POST /api/trainers/:id/attendance { date, status, checkIn "HH:MM", checkOut "HH:MM", note }
exports.setAttendance = handle(async (req, res) => {
  const trainer = await T.loadTrainer(req.params.id);
  const b = req.body;
  if (!DAY_RE.test(b.date || "")) throw fail(400, "Date is YYYY-MM-DD");
  if (b.date > dayString()) throw fail(400, "Attendance cannot be recorded for a future day");
  const status = b.status || "present";
  const record = (await TrainerAttendance.findOne({ trainer: trainer._id, date: b.date })) || new TrainerAttendance({ trainer: trainer._id, date: b.date });
  Object.assign(record, {
    status,
    checkIn: status === "absent" ? undefined : atTime(b.date, b.checkIn),
    checkOut: status === "absent" ? undefined : atTime(b.date, b.checkOut),
    note: b.note,
    by: req.userId,
  });
  await record.save();
  res.send(record);
});

// DELETE /api/trainers/attendance/:recordId
exports.removeAttendance = handle(async (req, res) => {
  if (!isId(req.params.recordId)) throw fail(400, "Invalid id");
  const record = await TrainerAttendance.findByIdAndDelete(req.params.recordId);
  if (!record) throw fail(404, "Not found");
  res.send({ message: "deleted" });
});

// Clock in or out now
const clock = async (trainer, action, req) => {
  const now = new Date();
  const date = dayString(now);
  const record = await TrainerAttendance.findOne({ trainer: trainer._id, date });
  if (action === "in") {
    if (record?.checkIn && !record.checkOut) throw fail(409, `${fullName(trainer)} is already clocked in`, { code: "ALREADY_IN" });
    if (record?.checkOut) throw fail(409, `${fullName(trainer)} already clocked out today; correct the day on the attendance sheet`, { code: "ALREADY_OUT" });
    const created = record || new TrainerAttendance({ trainer: trainer._id, date });
    Object.assign(created, { status: "present", checkIn: now, by: req.userId });
    return created.save();
  }
  if (action === "out") {
    if (!record?.checkIn || record.checkOut) throw fail(400, `${fullName(trainer)} is not clocked in`, { code: "NOT_IN" });
    record.checkOut = now;
    record.by = req.userId;
    return record.save();
  }
  throw fail(400, "Action is in or out");
};

// POST /api/trainers/:id/clock { action: "in" | "out" }
exports.clock = handle(async (req, res) => {
  const trainer = await T.loadTrainer(req.params.id);
  res.send(await clock(trainer, req.body.action, req));
});

// ---------------------------------------------------------------------------
// Leave

const clashesOf = (leave) =>
  TrainingSession.find({
    trainer: leave.trainer,
    status: "scheduled",
    start: { $gte: new Date(`${leave.from}T00:00:00`), $lt: new Date(new Date(`${leave.to}T00:00:00`).getTime() + 86400000) },
  })
    .populate("member", "firstName lastName")
    .sort({ start: 1 })
    .lean();

const checkLeave = async (b, trainerId, except) => {
  if (!DAY_RE.test(b.from || "") || !DAY_RE.test(b.to || "")) throw fail(400, "Choose the first and last day");
  if (b.to < b.from) throw fail(400, "The last day cannot be before the first day");
  if (b.type && !LEAVE_TYPES.includes(b.type)) throw fail(400, "Unknown leave type");
  const overlap = await TrainerLeave.findOne({ trainer: trainerId, status: { $ne: "rejected" }, from: { $lte: b.to }, to: { $gte: b.from }, _id: { $ne: except } });
  if (overlap) throw fail(409, `This overlaps leave from ${overlap.from} to ${overlap.to}`, { code: "LEAVE_OVERLAP" });
};

const sendLeave = async (res, leave, status = 200) => {
  const populated = await TrainerLeave.findById(leave._id).populate("trainer", "firstName lastName profilePic").populate("decidedBy", "username").lean();
  res.status(status).send({ ...populated, clashes: leave.status === "rejected" ? [] : await clashesOf(leave) });
};

// GET /api/trainers/leaves?status=pending&trainer=
exports.leaves = handle(async (req, res) => {
  const q = {};
  if (req.query.status) q.status = { $in: String(req.query.status).split(",") };
  if (req.query.trainer && isId(req.query.trainer)) q.trainer = req.query.trainer;
  if (req.query.upcoming) q.to = { $gte: dayString() };
  const leaves = await TrainerLeave.find(q).sort({ from: -1 }).limit(500).populate("trainer", "firstName lastName profilePic").populate("decidedBy", "username").lean();
  res.send(leaves);
});

// POST /api/trainers/:id/leaves { from, to, type, reason, approve? }  -> staff may approve at once
exports.addLeave = handle(async (req, res) => {
  const trainer = await T.loadTrainer(req.params.id);
  await checkLeave(req.body, trainer._id);
  const leave = await TrainerLeave.create({
    trainer: trainer._id,
    from: req.body.from,
    to: req.body.to,
    type: req.body.type || "casual",
    reason: req.body.reason,
    requestedBy: req.userId,
    ...(req.body.approve ? { status: "approved", decidedBy: req.userId, decidedAt: new Date() } : {}),
  });
  await sendLeave(res, leave, 201);
});

// PATCH /api/trainers/leaves/:leaveId { status?, decisionNote?, from?, to?, type?, reason? }
exports.updateLeave = handle(async (req, res) => {
  if (!isId(req.params.leaveId)) throw fail(400, "Invalid id");
  const leave = await TrainerLeave.findById(req.params.leaveId);
  if (!leave) throw fail(404, "Leave not found");
  const b = req.body;
  if (["from", "to", "type", "reason"].some((f) => f in b)) {
    const next = { from: b.from || leave.from, to: b.to || leave.to, type: b.type || leave.type };
    await checkLeave(next, leave.trainer, leave._id);
    Object.assign(leave, next, "reason" in b ? { reason: b.reason } : {});
  }
  if (b.status) {
    if (!["approved", "rejected", "pending"].includes(b.status)) throw fail(400, "Status is approved, rejected or pending");
    leave.status = b.status;
    leave.decidedBy = b.status === "pending" ? undefined : req.userId;
    leave.decidedAt = b.status === "pending" ? undefined : new Date();
  }
  if ("decisionNote" in b) leave.decisionNote = b.decisionNote;
  await leave.save();
  await sendLeave(res, leave);
});

exports.removeLeave = handle(async (req, res) => {
  if (!isId(req.params.leaveId)) throw fail(400, "Invalid id");
  const leave = await TrainerLeave.findByIdAndDelete(req.params.leaveId);
  if (!leave) throw fail(404, "Leave not found");
  res.send({ message: "deleted" });
});

// ---------------------------------------------------------------------------
// The signed-in trainer's own page (/api/me/trainer): any staff login linked to a trainer

const myTrainer = async (req) => {
  const trainer = await Trainer.findOne({ user: req.userId }).populate("sportTypes").populate("user", "username");
  if (!trainer) throw fail(404, "Your login is not linked to a trainer profile", { code: "NO_TRAINER_PROFILE" });
  return trainer;
};

exports.me = handle(async (req, res) => {
  const trainer = await myTrainer(req);
  const overview = await overviewOf(trainer, req);
  const r = T.monthRange(T.thisMonth());
  const pending = await TrainerLeave.find({ trainer: trainer._id, status: "pending" }).sort({ from: 1 }).lean();
  res.send({ ...overview, trainer: { ...overview.trainer, pay: undefined }, month: await T.monthActivity(trainer, r), pending });
});

exports.myClock = handle(async (req, res) => {
  const trainer = await myTrainer(req);
  res.send(await clock(trainer, req.body.action, req));
});

// POST /api/me/trainer/leaves { from, to, type, reason }  -> waits for a manager's approval
exports.myLeave = handle(async (req, res) => {
  const trainer = await myTrainer(req);
  await checkLeave(req.body, trainer._id);
  const leave = await TrainerLeave.create({
    trainer: trainer._id,
    from: req.body.from,
    to: req.body.to,
    type: req.body.type || "casual",
    reason: req.body.reason,
    requestedBy: req.userId,
  });
  await Notification.create({
    title: "Leave request",
    description: `${fullName(trainer)} asked for ${leave.type} leave from ${leave.from} to ${leave.to}`,
    avatar: "/static/icons/ic_notification_mail.png",
    type: "leave_request",
    createdAt: new Date(),
    isUnRead: true,
  });
  await sendLeave(res, leave, 201);
});

// DELETE /api/me/trainer/leaves/:leaveId  -> withdraw a request still pending
exports.withdrawLeave = handle(async (req, res) => {
  const trainer = await myTrainer(req);
  const leave = await TrainerLeave.findOne({ _id: isId(req.params.leaveId) ? req.params.leaveId : null, trainer: trainer._id });
  if (!leave) throw fail(404, "Leave not found");
  if (leave.status !== "pending") throw fail(400, "Only a pending request can be withdrawn; ask a manager");
  await leave.deleteOne();
  res.send({ message: "deleted" });
});
