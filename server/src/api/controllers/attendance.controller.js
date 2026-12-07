const mongoose = require("mongoose");
const Attendance = require("./../models/attendance");
const AccessLog = require("./../models/accessLogs");
const ClassAttendance = require("./../models/classAttendance");
const Schedule = require("./../models/schedule");
const Member = require("./../models/members");
const sendError = require("./../utils/sendError");
const access = require("./../services/access");
const { dayString, isDayString, membershipExpiries, membershipOf, lastVisits } = require("./../services/memberStatus");

const { MEMBER_FIELDS } = access;
const isId = (id) => mongoose.Types.ObjectId.isValid(String(id));

// A date may be today or in the past (one day of slack for timezone differences)
const checkDay = (date) => {
  if (!isDayString(date)) return "Date must be in YYYY-MM-DD format";
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (date > dayString(tomorrow)) return "Attendance cannot be recorded for a future date";
  return null;
};

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    // refusals carry a code (NO_VALID_MEMBERSHIP, OUTSIDE_PLAN_HOURS, ALREADY_IN...) for the desk
    if (err.code && typeof err.code === "string" && err.status) {
      return res.status(err.status).send({ message: err.message, code: err.code, membership: err.membership, overridable: err.overridable });
    }
    sendError(res, err);
  }
};

const staff = (req) => ({ by: req.userId, byName: req.user?.username, canOverride: req.can("attendance.override") });

// GET /api/attendance/day?date=YYYY-MM-DD
// Every active member (plus anyone who attended that day) with their attendance record,
// membership status and last visit: powers both "checked in" and "not yet checked in" lists.
exports.getDay = handle(async (req, res) => {
  const date = req.query.date || dayString();
  const problem = checkDay(date);
  if (problem) return res.status(400).send({ message: problem });

  const records = await Attendance.find({ date });
  const attendedIds = records.map((r) => r.member);
  const members = await Member.find({ $or: [{ isActive: { $ne: false } }, { _id: { $in: attendedIds } }] })
    .select(MEMBER_FIELDS)
    .lean();

  const ids = members.map((m) => m._id);
  const [expiries, visits] = await Promise.all([membershipExpiries(ids), lastVisits(ids)]);
  const byMember = new Map(records.map((r) => [String(r.member), r]));

  return res.send({
    date,
    rows: members.map((member) => ({
      member,
      attendance: byMember.get(String(member._id)) || null,
      membership: membershipOf(expiries, member._id),
      lastVisit: visits.get(String(member._id)) || null,
    })),
  });
});

// POST /api/attendance  { member, date?, checkIn?, override?, overrideReason? }
exports.checkIn = handle(async (req, res) => {
  const date = req.body.date || dayString();
  const problem = checkDay(date);
  if (problem) return res.status(400).send({ message: problem });
  if (!isId(req.body.member)) return res.status(400).send({ message: "Choose a member" });
  const member = await Member.findById(req.body.member).select(MEMBER_FIELDS);
  if (!member) return res.status(404).send({ message: "Member not found" });

  const result = await access.enter(member, {
    ...staff(req),
    method: "staff",
    date,
    checkIn: req.body.checkIn,
    override: Boolean(req.body.override),
    overrideReason: req.body.overrideReason,
  });
  return res.status(201).send(result);
});

// POST /api/attendance/scan { code, direction? }  -> a card scanned at the desk (QR, member ID,
// CIN or RFID number): checks the member in, or out if they are inside
exports.scan = handle(async (req, res) => {
  const value = String(req.body.code || "").trim();
  if (!value) return res.status(400).send({ message: "Scan a card or type a code" });
  const direction = ["in", "out"].includes(req.body.direction) ? req.body.direction : "both";
  const result = await access.scan({
    type: "auto",
    value,
    direction,
    ...staff(req),
    override: Boolean(req.body.override),
    overrideReason: req.body.overrideReason,
  });
  return res.status(result.direction === "in" ? 201 : 200).send(result);
});

// PATCH /api/attendance/:id  { checkOut: ISO date | true | null }
exports.update = handle(async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).send({ message: "Invalid id" });
  const record = await Attendance.findById(req.params.id);
  if (!record) return res.status(404).send({ message: "Attendance record not found" });

  if ("checkOut" in req.body) {
    if (req.body.checkOut === null) {
      record.checkOut = undefined;
      // the last exit was a mistake
      const last = record.events?.[record.events.length - 1];
      if (last?.type === "out") record.events.pop();
    } else {
      const checkOut = req.body.checkOut === true ? new Date() : new Date(req.body.checkOut);
      if (Number.isNaN(checkOut.getTime())) return res.status(400).send({ message: "Invalid check-out time" });
      if (record.checkIn && checkOut < record.checkIn) return res.status(400).send({ message: "Check-out cannot be before check-in" });
      record.checkOut = checkOut;
      record.events.push({ type: "out", at: checkOut, method: "staff", by: req.userId });
      const member = await Member.findById(record.member).select(MEMBER_FIELDS);
      if (member) {
        await AccessLog.create({
          member: member._id,
          memberName: `${member.firstName} ${member.lastName}`,
          result: "exit",
          direction: "out",
          method: "staff",
          attendance: record._id,
          by: req.userId,
          byName: req.user?.username,
        });
      }
    }
  }
  await record.save();
  return res.send(record);
});

// DELETE /api/attendance/:id  (undo a mistaken check-in)
exports.remove = handle(async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).send({ message: "Invalid id" });
  const record = await Attendance.findByIdAndDelete(req.params.id);
  if (!record) return res.status(404).send({ message: "Attendance record not found" });
  return res.send({ message: "deleted" });
});

// GET /api/attendance/member/:id?days=120  -> recent visits and simple stats
exports.memberHistory = handle(async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).send({ message: "Invalid id" });
  const member = await Member.findById(req.params.id).select(MEMBER_FIELDS);
  if (!member) return res.status(404).send({ message: "Member not found" });
  return res.send(await exports.historyOf(member, req.query.days));
});

// Shared with the member app
exports.historyOf = async (member, daysParam) => {
  const days = Math.min(Math.max(parseInt(daysParam, 10) || 120, 1), 730);
  const since = new Date();
  since.setDate(since.getDate() - (days - 1));
  const thirtyAgo = new Date();
  thirtyAgo.setDate(thirtyAgo.getDate() - 29);
  const monthStart = new Date();
  monthStart.setDate(1);

  const [records, total, last30, thisMonth, last, classes] = await Promise.all([
    Attendance.find({ member: member._id, date: { $gte: dayString(since) } }).sort({ date: -1 }),
    Attendance.countDocuments({ member: member._id }),
    Attendance.countDocuments({ member: member._id, date: { $gte: dayString(thirtyAgo) } }),
    Attendance.countDocuments({ member: member._id, date: { $gte: dayString(monthStart) } }),
    Attendance.findOne({ member: member._id }).sort({ date: -1 }),
    ClassAttendance.find({ member: member._id, date: { $gte: dayString(since) } })
      .select("date title schedule")
      .sort({ date: -1 })
      .lean(),
  ]);

  return {
    member,
    days,
    records,
    classes,
    stats: { total, last30, thisMonth, lastVisit: last ? last.date : null },
  };
};

// ---------------------------------------------------------------------------
// Access log (audit trail): entries, exits, refusals, duplicates, unknown cards, overrides

// GET /api/attendance/log?from=YYYY-MM-DD&to=YYYY-MM-DD&result=denied,duplicate&member=<id>&alerts=true
exports.log = handle(async (req, res) => {
  const filter = {};
  const from = isDayString(req.query.from) ? new Date(`${req.query.from}T00:00:00`) : new Date(Date.now() - 7 * 86400000);
  const to = isDayString(req.query.to) ? new Date(`${req.query.to}T00:00:00`) : null;
  filter.at = { $gte: from };
  if (to) filter.at.$lt = new Date(to.getTime() + 86400000);
  if (req.query.alerts === "true") filter.result = { $in: ["denied", "duplicate", "invalid", "override"] };
  else if (req.query.result) filter.result = { $in: String(req.query.result).split(",") };
  if (req.query.member) {
    if (!isId(req.query.member)) return res.status(400).send({ message: "Invalid member" });
    filter.member = req.query.member;
  }
  if (req.query.device) {
    if (!isId(req.query.device)) return res.status(400).send({ message: "Invalid device" });
    filter.device = req.query.device;
  }
  const rows = await AccessLog.find(filter).sort({ at: -1 }).limit(1000).populate("member", "firstName lastName memberCode profilePic").lean();
  return res.send(rows);
});

// ---------------------------------------------------------------------------
// Class attendance

// The calendar entries that run on a day: weekly ones on that weekday, one-time ones on that date
const classesOn = async (date) => {
  const weekday = new Date(`${date}T12:00:00`).getDay();
  const all = await Schedule.find().populate("trainer", "firstName lastName").populate("sportType", "name").lean();
  // one-time classes: a day ("YYYY-MM-DD", all day) or a moment (ISO string, usually UTC)
  const local = (start) => {
    if (!start) return null;
    if (isDayString(start)) return { day: start, time: "" };
    const d = new Date(start);
    if (Number.isNaN(d.getTime())) return null;
    return { day: dayString(d), time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` };
  };
  return all
    .map((c) => ({ c, once: c.daysOfWeek?.length ? null : local(c.start) }))
    .filter(({ c, once }) => (c.daysOfWeek?.length ? c.daysOfWeek.includes(weekday) : once?.day === date))
    .map(({ c, once }) => ({ ...c, time: once ? once.time : (c.startTime || "").slice(0, 5) }))
    .sort((a, b) => (a.time || "").localeCompare(b.time || ""));
};

// used by training-session booking to spot a trainer's class at the same time
exports.classesOn = classesOn;

// GET /api/attendance/classes?date=YYYY-MM-DD  -> that day's classes with who attended
exports.classes =handle(async (req, res) => {
  const date = req.query.date || dayString();
  const problem = checkDay(date);
  if (problem) return res.status(400).send({ message: problem });
  const [classes, records] = await Promise.all([
    classesOn(date),
    ClassAttendance.find({ date }).populate("member", "firstName lastName memberCode profilePic").lean(),
  ]);
  return res.send({
    date,
    classes: classes.map((c) => ({ ...c, attendees: records.filter((r) => String(r.schedule) === String(c._id) && r.member) })),
  });
});

// POST /api/attendance/classes { schedule, member, date? }
exports.addClassAttendee = handle(async (req, res) => {
  const date = req.body.date || dayString();
  const problem = checkDay(date);
  if (problem) return res.status(400).send({ message: problem });
  if (!isId(req.body.schedule) || !isId(req.body.member)) return res.status(400).send({ message: "Choose a class and a member" });
  const [cls, member] = await Promise.all([Schedule.findById(req.body.schedule).lean(), Member.findById(req.body.member).select(MEMBER_FIELDS)]);
  if (!cls) return res.status(404).send({ message: "Class not found" });
  if (!member) return res.status(404).send({ message: "Member not found" });
  if (!(await classesOn(date)).some((c) => String(c._id) === String(cls._id))) {
    return res.status(400).send({ message: `${cls.title || "This class"} does not take place on ${date}` });
  }
  if (member.status === "blocked") return res.status(403).send({ message: `${member.firstName} ${member.lastName} is suspended` });
  try {
    const record = await ClassAttendance.create({ schedule: cls._id, date, member: member._id, title: cls.title, trainer: cls.trainer, by: req.userId });
    return res.status(201).send(await record.populate("member", "firstName lastName memberCode profilePic"));
  } catch (err) {
    if (err.code === 11000) return res.status(409).send({ message: `${member.firstName} ${member.lastName} is already marked in this class` });
    throw err;
  }
});

// DELETE /api/attendance/classes/:id
exports.removeClassAttendee = handle(async (req, res) => {
  if (!isId(req.params.id)) return res.status(400).send({ message: "Invalid id" });
  const record = await ClassAttendance.findByIdAndDelete(req.params.id);
  if (!record) return res.status(404).send({ message: "Not found" });
  return res.send({ message: "deleted" });
});

exports.classesOn = classesOn;
