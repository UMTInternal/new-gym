const Attendance = require("./../models/attendance");
const Member = require("./../models/members");
const sendError = require("./../utils/sendError");
const {
  dayString,
  isDayString,
  membershipExpiries,
  membershipOf,
  lastVisits,
} = require("./../services/memberStatus");

const MEMBER_FIELDS = "firstName lastName cin phoneNumber profilePic isActive gender";

// A date may be today or in the past (one day of slack for timezone differences)
const checkDay = (date) => {
  if (!isDayString(date)) return "Date must be in YYYY-MM-DD format";
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (date > dayString(tomorrow)) return "Attendance cannot be recorded for a future date";
  return null;
};

// GET /api/attendance/day?date=YYYY-MM-DD
// Every active member (plus anyone who attended that day) with their attendance record,
// membership status and last visit: powers both "checked in" and "not yet checked in" lists.
exports.getDay = async (req, res) => {
  try {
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
    const now = new Date();

    res.send({
      date,
      rows: members.map((member) => ({
        member,
        attendance: byMember.get(String(member._id)) || null,
        membership: membershipOf(expiries, member._id, now),
        lastVisit: visits.get(String(member._id)) || null,
      })),
    });
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/attendance  { member, date?, checkIn? }
exports.checkIn = async (req, res) => {
  try {
    const date = req.body.date || dayString();
    const problem = checkDay(date);
    if (problem) return res.status(400).send({ message: problem });

    const member = await Member.findById(req.body.member).select(MEMBER_FIELDS);
    if (!member) return res.status(404).send({ message: "Member not found" });

    // Today: record the actual time; a past day: just mark present unless a time is given
    let checkIn = req.body.checkIn ? new Date(req.body.checkIn) : null;
    if (!checkIn && date === dayString()) checkIn = new Date();
    if (checkIn && Number.isNaN(checkIn.getTime())) return res.status(400).send({ message: "Invalid check-in time" });

    let attendance;
    try {
      attendance = await Attendance.create({
        member: member._id,
        date,
        checkIn: checkIn || undefined,
        recordedBy: req.userId,
      });
    } catch (err) {
      if (err.code === 11000) {
        return res
          .status(409)
          .send({ message: `${member.firstName} ${member.lastName} is already checked in for ${date}` });
      }
      throw err;
    }

    const expiries = await membershipExpiries([member._id]);
    res.status(201).send({ attendance, member, membership: membershipOf(expiries, member._id) });
  } catch (err) {
    sendError(res, err);
  }
};

// PATCH /api/attendance/:id  { checkOut: ISO date | null }
exports.update = async (req, res) => {
  try {
    const record = await Attendance.findById(req.params.id);
    if (!record) return res.status(404).send({ message: "Attendance record not found" });

    if ("checkOut" in req.body) {
      if (req.body.checkOut === null) {
        record.checkOut = undefined;
      } else {
        const checkOut = req.body.checkOut === true ? new Date() : new Date(req.body.checkOut);
        if (Number.isNaN(checkOut.getTime())) return res.status(400).send({ message: "Invalid check-out time" });
        if (record.checkIn && checkOut < record.checkIn)
          return res.status(400).send({ message: "Check-out cannot be before check-in" });
        record.checkOut = checkOut;
      }
    }
    await record.save();
    res.send(record);
  } catch (err) {
    sendError(res, err);
  }
};

// DELETE /api/attendance/:id  (undo a mistaken check-in)
exports.remove = async (req, res) => {
  try {
    const record = await Attendance.findByIdAndDelete(req.params.id);
    if (!record) return res.status(404).send({ message: "Attendance record not found" });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/attendance/member/:id?days=120  -> recent visits and simple stats
exports.memberHistory = async (req, res) => {
  try {
    const member = await Member.findById(req.params.id).select(MEMBER_FIELDS);
    if (!member) return res.status(404).send({ message: "Member not found" });

    const days = Math.min(Math.max(parseInt(req.query.days, 10) || 120, 1), 730);
    const since = new Date();
    since.setDate(since.getDate() - (days - 1));
    const thirtyAgo = new Date();
    thirtyAgo.setDate(thirtyAgo.getDate() - 29);
    const monthStart = new Date();
    monthStart.setDate(1);

    const [records, total, last30, thisMonth, last] = await Promise.all([
      Attendance.find({ member: member._id, date: { $gte: dayString(since) } }).sort({ date: -1 }),
      Attendance.countDocuments({ member: member._id }),
      Attendance.countDocuments({ member: member._id, date: { $gte: dayString(thirtyAgo) } }),
      Attendance.countDocuments({ member: member._id, date: { $gte: dayString(monthStart) } }),
      Attendance.findOne({ member: member._id }).sort({ date: -1 }),
    ]);

    res.send({
      member,
      days,
      records,
      stats: { total, last30, thisMonth, lastVisit: last ? last.date : null },
    });
  } catch (err) {
    sendError(res, err);
  }
};
