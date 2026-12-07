const mongoose = require("mongoose");
const Reminder = require("./../models/reminders");
const Member = require("./../models/members");
const sendError = require("./../utils/sendError");
const reminders = require("./../services/reminders");

const fail = (status, message) => Object.assign(new Error(message), { status });
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/reminders  -> who to remind today, by kind, with the message
exports.due = handle(async (req, res) => {
  res.send(await reminders.due());
});

// POST /api/reminders/sent { member, kind, key, channel, message }  -> records that it was sent
exports.markSent = handle(async (req, res) => {
  const { member, kind, key, channel, message } = req.body;
  if (!mongoose.Types.ObjectId.isValid(String(member))) throw fail(400, "Invalid member");
  if (!(await Member.exists({ _id: member }))) throw fail(404, "Member not found");
  if (!key) throw fail(400, "Missing reminder key");
  const reminder = await Reminder.create({ member, kind, key, channel, message, by: req.userId, byName: req.user?.username });
  res.status(201).send(reminder);
});

// GET /api/reminders/log?member=<id>  -> reminders sent (latest first)
exports.log = handle(async (req, res) => {
  const filter = {};
  if (req.query.member) {
    if (!mongoose.Types.ObjectId.isValid(String(req.query.member))) throw fail(400, "Invalid member");
    filter.member = req.query.member;
  }
  res.send(await Reminder.find(filter).sort({ sentAt: -1 }).limit(200).populate("member", "firstName lastName memberCode"));
});
