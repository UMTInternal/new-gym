// Booking rules for training sessions and how they use sessions of a package
const mongoose = require("mongoose");
const TrainingSession = require("../models/trainingSessions");
const Subscription = require("../models/subscriptions");
const Member = require("../models/members");
const S = require("./subscriptions");
const T = require("./trainers");
const { dayString } = require("./memberStatus");

const { fail } = T;
const fullName = (p) => (p ? `${p.firstName || ""} ${p.lastName || ""}`.trim() : "");
const fTime = (d) => T.hhmm(new Date(d));

const POPULATE = [
  { path: "trainer", select: "firstName lastName profilePic phoneNumber" },
  { path: "member", select: "firstName lastName memberCode profilePic phoneNumber status" },
  { path: "subscription", select: "planSnapshot.name sessionsTotal sessions endDate startDate status member" },
];
exports.POPULATE = POPULATE;

// What the client needs of the package: name, sessions total / used
exports.shape = (s) => {
  const o = s.toObject ? s.toObject() : { ...s };
  if (o.subscription && o.subscription.planSnapshot) {
    o.package = {
      _id: o.subscription._id,
      name: o.subscription.planSnapshot?.name,
      total: o.subscription.sessionsTotal,
      used: (o.subscription.sessions || []).length,
      endDate: o.subscription.endDate,
    };
    o.subscription = o.subscription._id;
  }
  return o;
};

// When a class of this trainer overlaps [start, end)
const classClash = async (trainerId, start, end) => {
  const { classesOn } = require("../controllers/attendance.controller"); // eslint-disable-line global-require
  const day = dayString(start);
  const classes = (await classesOn(day)).filter((c) => String(c.trainer?._id || c.trainer) === String(trainerId) && c.time);
  const at = (time) => new Date(`${day}T${time}:00`);
  return classes.find((c) => {
    const cStart = at(c.time);
    let cEnd = c.daysOfWeek?.length && c.endTime ? at(c.endTime.slice(0, 5)) : c.end && !/^\d{4}-\d{2}-\d{2}$/.test(c.end) ? new Date(c.end) : null;
    if (!cEnd || Number.isNaN(cEnd.getTime()) || cEnd <= cStart) cEnd = new Date(cStart.getTime() + 3600000);
    return cStart < end && start < cEnd;
  });
};

// Can the package pay for one more booked session? (`except`: the session being moved)
const checkPackage = async (subId, memberId, start, except) => {
  if (!mongoose.Types.ObjectId.isValid(String(subId))) throw fail(400, "Invalid package");
  const sub = await Subscription.findById(subId);
  if (!sub) throw fail(404, "Package not found");
  const forMember = [sub.member, ...(sub.sharedWith || [])].some((m) => String(m) === String(memberId));
  if (!forMember) throw fail(400, "This package belongs to another member");
  if (!sub.sessionsTotal) throw fail(400, "This membership has no sessions to book (it is not a session package)");
  if (["cancelled", "changed"].includes(S.statusOf(sub))) throw fail(400, "This package was cancelled or changed");
  if (start >= sub.endDate) throw fail(400, `This package ends on ${dayString(sub.endDate)}; book before then or renew it`, { code: "PACKAGE_ENDS" });
  if (start < sub.startDate) throw fail(400, `This package starts on ${dayString(sub.startDate)}`);
  const booked = await TrainingSession.countDocuments({ subscription: sub._id, status: "scheduled", packageSession: null, _id: { $ne: except } });
  const left = sub.sessionsTotal - sub.sessions.length - booked;
  if (left < 1) throw fail(400, `All ${sub.sessionsTotal} sessions of this package are used or already booked`, { code: "PACKAGE_FULL" });
  return sub;
};
exports.checkPackage = checkPackage;

// The checks before booking or moving a session. Throws an error with a code; `overridable`
// ones (outside the trainer's shift, a class at the same time) pass with force.
exports.checkBooking = async ({ trainer, memberId, start, end, except, force }) => {
  if (!trainer.isActive) throw fail(400, `${fullName(trainer)} is not active`, { code: "TRAINER_INACTIVE" });
  const member = await Member.findById(memberId).select("firstName lastName status");
  if (!member) throw fail(404, "Member not found");
  if (member.status === "blocked") throw fail(403, `${fullName(member)} is suspended`, { code: "MEMBER_SUSPENDED" });
  const overlap = { status: { $in: ["scheduled", "completed"] }, start: { $lt: end }, end: { $gt: start }, _id: { $ne: except } };
  const busy = await TrainingSession.findOne({ ...overlap, trainer: trainer._id }).populate("member", "firstName lastName");
  if (busy) throw fail(409, `${fullName(trainer)} already has a session with ${fullName(busy.member)} at ${fTime(busy.start)}`, { code: "TRAINER_BUSY" });
  const memberBusy = await TrainingSession.findOne({ ...overlap, member: member._id }).populate("trainer", "firstName lastName");
  if (memberBusy) throw fail(409, `${fullName(member)} already has a session with ${fullName(memberBusy.trainer)} at ${fTime(memberBusy.start)}`, { code: "MEMBER_BUSY" });
  const leave = await T.leaveOn(trainer._id, dayString(start));
  if (leave) throw fail(409, `${fullName(trainer)} is on leave from ${leave.from} to ${leave.to}`, { code: "ON_LEAVE" });
  if (force) return member;
  const cls = await classClash(trainer._id, start, end);
  if (cls) throw fail(409, `${fullName(trainer)} teaches ${cls.title || "a class"} at ${cls.time}`, { code: "CLASS_CLASH", overridable: true });
  if (!T.withinShift(trainer, start, end)) {
    const shifts = T.shiftsOn(trainer, start);
    const when = shifts.length ? `works ${shifts.map((s) => `${s.from}-${s.to}`).join(", ")} that day` : "does not work that day";
    throw fail(409, `${fullName(trainer)} ${when}`, { code: "OUTSIDE_SHIFT", overridable: true });
  }
  return member;
};

// Use one session of the session's package (completion, charged no-show or late cancellation)
exports.chargePackage = async (session, note, user) => {
  if (!session.subscription || session.packageSession) return;
  const sub = await Subscription.findById(session.subscription);
  if (!sub) return;
  if (sub.sessions.length >= sub.sessionsTotal) throw fail(400, `All ${sub.sessionsTotal} sessions of this package have been used`, { code: "PACKAGE_FULL" });
  sub.sessions.push({ date: session.start, note, trainer: session.trainer, by: user?._id, byName: user?.username, trainingSession: session._id });
  sub.history.push({ action: "session", note: `Session ${sub.sessions.length} of ${sub.sessionsTotal}: ${note}`, by: user?._id });
  await sub.save();
  session.packageSession = sub.sessions[sub.sessions.length - 1]._id;
};

// Give the package its session back (reopening a session)
exports.refundPackage = async (session, user) => {
  if (!session.subscription || !session.packageSession) return;
  const sub = await Subscription.findById(session.subscription);
  if (sub && sub.sessions.id(session.packageSession)) {
    sub.sessions.pull(session.packageSession);
    sub.history.push({ action: "session removed", note: `Training session of ${dayString(session.start)} reopened`, by: user?._id });
    await sub.save();
  }
  session.packageSession = null;
};
