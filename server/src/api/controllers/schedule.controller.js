const mongoose = require("mongoose");
const Schedule = require("./../models/schedule");
const ClassBooking = require("./../models/classBookings");
const sendError = require("./../utils/sendError");
const { isDayString } = require("./../services/memberStatus");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));

const EDITABLE = [
  "title",
  "category",
  "sportType",
  "trainer",
  "room",
  "capacity",
  "waitlistEnabled",
  "waitlistLimit",
  "level",
  "description",
  "bookingWindowDays",
  "cancelWindowHours",
  "status",
  "start",
  "end",
  "startTime",
  "endTime",
  "daysOfWeek",
  "recurrenceEndDate",
];

const pick = (body = {}) => {
  const out = {};
  EDITABLE.forEach((f) => {
    if (f in body) out[f] = body[f];
  });
  ["trainer", "sportType"].forEach((f) => {
    if (f in out && !out[f]) out[f] = undefined;
  });
  if ("capacity" in out) out.capacity = Math.max(1, Number(out.capacity) || 20);
  if ("waitlistLimit" in out) out.waitlistLimit = Math.max(0, Number(out.waitlistLimit) || 0);
  if ("room" in out) out.room = String(out.room || "Main Floor").trim() || "Main Floor";
  return out;
};

exports.addSchedule = async (req, res) => {
  try {
    const event = await Schedule.create(pick(req.body));
    res.status(201).send(await Schedule.findById(event._id).populate("trainer").populate("sportType"));
  } catch (err) {
    sendError(res, err);
  }
};

exports.getSchedules = async (req, res) => {
  try {
    const events = await Schedule.find().populate("trainer").populate("sportType").sort({ startTime: 1, title: 1 });
    res.send(events);
  } catch (err) {
    sendError(res, err);
  }
};

exports.updateSchedule = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(400).send({ message: "Invalid class id" });
    const event = await Schedule.findById(req.params.id);
    if (!event) return res.status(404).send({ message: "Event not found" });
    Object.assign(event, pick(req.body));
    await event.save();
    res.send(await Schedule.findById(event._id).populate("trainer").populate("sportType"));
  } catch (err) {
    sendError(res, err);
  }
};

exports.cancelOccurrence = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(400).send({ message: "Invalid class id" });
    const { date, reason } = req.body || {};
    if (!isDayString(date)) return res.status(400).send({ message: "Date must be in YYYY-MM-DD format" });
    const event = await Schedule.findById(req.params.id);
    if (!event) return res.status(404).send({ message: "Class not found" });
    if (!event.cancelledDates.includes(date)) {
      event.cancelledDates.push(date);
      await event.save();
    }
    const result = await ClassBooking.updateMany(
      { schedule: event._id, date, status: { $in: ["booked", "waitlisted"] } },
      { $set: { status: "cancelled", cancelledAt: new Date(), cancelledBy: req.userId, cancelReason: reason || "Class occurrence cancelled" } }
    );
    res.send({ message: "Occurrence cancelled", cancelledBookings: result.modifiedCount || 0 });
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteSchedule = async (req, res) => {
  try {
    const event = await Schedule.findByIdAndDelete(req.params.id);
    if (!event) return res.status(404).send({ message: "Event not found" });
    await ClassBooking.updateMany(
      { schedule: event._id, status: { $in: ["booked", "waitlisted"] } },
      { $set: { status: "cancelled", cancelledAt: new Date(), cancelReason: "Class removed from schedule" } }
    );
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};
