const mongoose = require("mongoose");
const Schedule = require("../models/schedule");
const ClassBooking = require("../models/classBookings");
const Settings = require("../models/settings");
const sendError = require("../utils/sendError");
const classesService = require("../services/classes");
const { dayString, isDayString } = require("../services/memberStatus");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fail = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err.code && typeof err.code === "string" && err.status) {
      return res.status(err.status).send({ message: err.message, code: err.code });
    }
    sendError(res, err);
  }
};

// GET /api/classes/rooms
exports.rooms = handle(async (req, res) => {
  const [settings, used] = await Promise.all([Settings.get(), Schedule.distinct("room")]);
  const list = [...new Set([...(settings.classRooms || []), ...used.filter(Boolean)])];
  res.send({
    rooms: list,
    rules: {
      bookingWindowDays: settings.classBookingWindowDays ?? 14,
      cancelHours: settings.classCancelHours ?? 4,
      maxActiveBookings: settings.classMaxActiveBookings ?? 6,
      maxDailyBookings: settings.classMaxDailyBookings ?? 2,
      noShowLimit: settings.classNoShowLimit ?? 3,
      noShowWindowDays: settings.classNoShowWindowDays ?? 30,
    },
  });
});

// GET /api/classes/timetable?from=YYYY-MM-DD&to=YYYY-MM-DD&category=&trainer=&room=
exports.timetable = handle(async (req, res) => {
  const from = isDayString(req.query.from) ? req.query.from : dayString();
  const to = isDayString(req.query.to) ? req.query.to : classesService.addDaysStr(from, 6);
  const slots = await classesService.slotsInRange({
    from,
    to,
    category: req.query.category || undefined,
    trainer: req.query.trainer || undefined,
    room: req.query.room || undefined,
  });
  res.send({ from, to, slots });
});

// GET /api/classes/slot?schedule=:id&date=YYYY-MM-DD
exports.slotRoster = handle(async (req, res) => {
  res.send(await classesService.slotRoster(req.query.schedule, req.query.date || dayString()));
});

// POST /api/classes/book { schedule, date, member, overrideLimits? }
exports.book = handle(async (req, res) => {
  const booking = await classesService.bookSlot({
    scheduleId: req.body.schedule,
    date: req.body.date || dayString(),
    memberId: req.body.member,
    userId: req.userId,
    via: "staff",
    overrideLimits: Boolean(req.body.overrideLimits),
  });
  res.status(201).send(booking);
});

// POST /api/classes/bookings/:id/cancel { reason? }
exports.cancel = handle(async (req, res) => {
  const result = await classesService.cancelBooking({
    bookingId: req.params.id,
    userId: req.userId,
    byMember: false,
    reason: req.body?.reason,
    force: true,
  });
  res.send(result);
});

// PATCH /api/classes/bookings/:id/status { status: "attended" | "no_show" | "booked" }
exports.markStatus = handle(async (req, res) => {
  res.send(
    await classesService.markAttendance({
      bookingId: req.params.id,
      status: req.body?.status,
      userId: req.userId,
    })
  );
});

// POST /api/classes/bookings/:id/promote
exports.promote = handle(async (req, res) => {
  res.send(await classesService.promoteBooking({ bookingId: req.params.id }));
});

// POST /api/classes/slot/mark-no-shows { schedule, date }
exports.markRemainingNoShows = handle(async (req, res) => {
  const { schedule, date } = req.body || {};
  if (!isId(schedule) || !isDayString(date)) throw fail(400, "Provide a valid schedule and date");
  const pending = await ClassBooking.find({ schedule, date, status: "booked" }).select("_id").lean();
  await Promise.all(
    pending.map((b) =>
      classesService.markAttendance({
        bookingId: b._id,
        status: "no_show",
        userId: req.userId,
      })
    )
  );
  res.send({ marked: pending.length });
});

// GET /api/classes/member/:memberId
exports.memberBookings = handle(async (req, res) => {
  if (!isId(req.params.memberId)) throw fail(400, "Invalid member");
  const today = dayString();
  const [bookings, settings] = await Promise.all([
    ClassBooking.find({ member: req.params.memberId })
      .sort({ date: -1, startTime: -1 })
      .limit(100)
      .populate("trainer", "firstName lastName")
      .lean(),
    Settings.get(),
  ]);
  const sinceNoShow = classesService.addDaysStr(today, -(settings.classNoShowWindowDays || 30));
  const recentNoShows = bookings.filter((b) => b.status === "no_show" && b.date >= sinceNoShow).length;
  res.send({
    bookings,
    stats: {
      total: bookings.length,
      upcoming: bookings.filter((b) => ["booked", "waitlisted"].includes(b.status) && b.date >= today).length,
      attended: bookings.filter((b) => b.status === "attended").length,
      noShows: bookings.filter((b) => b.status === "no_show").length,
      recentNoShows,
      lateCancels: bookings.filter((b) => b.lateCancel).length,
    },
  });
});
