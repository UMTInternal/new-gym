const Schedule = require("../models/schedule");
const ClassBooking = require("../models/classBookings");
const ClassAttendance = require("../models/classAttendance");
const Member = require("../models/members");
const { dayString } = require("./memberStatus");
const { runsOnDate, slotTiming, dateRangeList } = require("./classes");

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const pct = (num, den) => (den > 0 ? round1((num / den) * 100) : 0);
const fullName = (p) => (p ? `${p.firstName || ""} ${p.lastName || ""}`.trim() : "");
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

exports.report = async (range) => {
  const from = dayString(range.$gte);
  const last = new Date(range.$lt);
  last.setDate(last.getDate() - 1);
  const to = dayString(last);
  const dates = dateRangeList(from, to, 120);

  const [schedules, bookings, legacyAttendance] = await Promise.all([
    Schedule.find().populate("trainer", "firstName lastName").populate("sportType", "name").lean(),
    ClassBooking.find({ date: { $gte: from, $lte: to } })
      .populate("trainer", "firstName lastName")
      .populate("member", "firstName lastName memberCode phoneNumber")
      .lean(),
    ClassAttendance.find({ date: { $gte: from, $lte: to } }).lean(),
  ]);

  const bookingsBySlot = new Map();
  bookings.forEach((b) => {
    const key = `${b.schedule}:${b.date}`;
    if (!bookingsBySlot.has(key)) bookingsBySlot.set(key, []);
    bookingsBySlot.get(key).push(b);
  });

  const legacyBySlot = new Map();
  legacyAttendance.forEach((a) => {
    const key = `${a.schedule}:${a.date}`;
    if (!legacyBySlot.has(key)) legacyBySlot.set(key, []);
    legacyBySlot.get(key).push(a);
  });

  const classMap = new Map();
  const categoryMap = new Map();
  const roomMap = new Map();
  const trainerMap = new Map();
  const weekdayMap = WEEKDAYS.map((day, idx) => ({ day, weekday: idx, sessions: 0, capacity: 0, attended: 0, booked: 0 }));

  const ensure = (map, key, init) => {
    if (!map.has(key)) map.set(key, init);
    return map.get(key);
  };

  let totalSessions = 0;
  let totalCapacity = 0;
  let totalBooked = 0;
  let totalAttended = 0;
  let totalNoShows = 0;
  let totalCancelled = 0;
  let totalLateCancels = 0;
  let totalWaitlisted = 0;

  const seenSlots = new Set();

  for (const date of dates) {
    const weekday = new Date(`${date}T12:00:00`).getDay();
    for (const cls of schedules) {
      if (!runsOnDate(cls, date, weekday)) continue;
      const timing = slotTiming(cls, date);
      if (!timing) continue;

      const slotKey = `${cls._id}:${date}`;
      seenSlots.add(slotKey);
      const slotBookings = bookingsBySlot.get(slotKey) || [];
      const legacy = legacyBySlot.get(slotKey) || [];
      const bookingMemberSet = new Set(slotBookings.map((b) => String(b.member?._id || b.member)));
      const extraLegacyAttended = legacy.filter((l) => !bookingMemberSet.has(String(l.member))).length;

      const capacity = cls.capacity || 20;
      const bookedOnly = slotBookings.filter((b) => b.status === "booked").length;
      const attended = slotBookings.filter((b) => b.status === "attended").length + extraLegacyAttended;
      const noShows = slotBookings.filter((b) => b.status === "no_show").length;
      const cancelled = slotBookings.filter((b) => b.status === "cancelled").length;
      const lateCancels = slotBookings.filter((b) => b.status === "cancelled" && b.lateCancel).length;
      const waitlisted = slotBookings.filter((b) => b.status === "waitlisted").length;
      const activeBooked = bookedOnly + attended;

      totalSessions++;
      totalCapacity += capacity;
      totalBooked += activeBooked;
      totalAttended += attended;
      totalNoShows += noShows;
      totalCancelled += cancelled;
      totalLateCancels += lateCancels;
      totalWaitlisted += waitlisted;

      const cEntry = ensure(classMap, String(cls._id), {
        schedule: cls._id,
        title: cls.title || cls.sportType?.name || "Class",
        category: cls.category || "other",
        room: cls.room || "Main Floor",
        trainer: fullName(cls.trainer) || "Unassigned",
        capacity,
        sessions: 0,
        totalCapacity: 0,
        booked: 0,
        attended: 0,
        noShows: 0,
        cancelled: 0,
        waitlisted: 0,
      });
      cEntry.sessions++;
      cEntry.totalCapacity += capacity;
      cEntry.booked += activeBooked;
      cEntry.attended += attended;
      cEntry.noShows += noShows;
      cEntry.cancelled += cancelled;
      cEntry.waitlisted += waitlisted;

      const catEntry = ensure(categoryMap, cls.category || "other", {
        category: cls.category || "other",
        sessions: 0,
        totalCapacity: 0,
        booked: 0,
        attended: 0,
        noShows: 0,
      });
      catEntry.sessions++;
      catEntry.totalCapacity += capacity;
      catEntry.booked += activeBooked;
      catEntry.attended += attended;
      catEntry.noShows += noShows;

      const roomName = cls.room || "Main Floor";
      const rEntry = ensure(roomMap, roomName, {
        room: roomName,
        sessions: 0,
        totalCapacity: 0,
        booked: 0,
        attended: 0,
      });
      rEntry.sessions++;
      rEntry.totalCapacity += capacity;
      rEntry.booked += activeBooked;
      rEntry.attended += attended;

      if (cls.trainer) {
        const tName = fullName(cls.trainer) || "Trainer";
        const tEntry = ensure(trainerMap, String(cls.trainer._id), {
          trainer: tName,
          sessions: 0,
          totalCapacity: 0,
          booked: 0,
          attended: 0,
          noShows: 0,
        });
        tEntry.sessions++;
        tEntry.totalCapacity += capacity;
        tEntry.booked += activeBooked;
        tEntry.attended += attended;
        tEntry.noShows += noShows;
      }

      weekdayMap[weekday].sessions++;
      weekdayMap[weekday].capacity += capacity;
      weekdayMap[weekday].attended += attended;
      weekdayMap[weekday].booked += activeBooked;
    }
  }

  // Include bookings on schedules deleted after the fact
  for (const [slotKey, slotBookings] of bookingsBySlot.entries()) {
    if (seenSlots.has(slotKey)) continue;
    const sample = slotBookings[0];
    const capacity = sample.capacity || 20;
    const attended = slotBookings.filter((b) => b.status === "attended").length;
    const bookedOnly = slotBookings.filter((b) => b.status === "booked").length;
    const noShows = slotBookings.filter((b) => b.status === "no_show").length;
    totalSessions++;
    totalCapacity += capacity;
    totalBooked += bookedOnly + attended;
    totalAttended += attended;
    totalNoShows += noShows;
  }

  // Repeat no-show members in period
  const noShowByMember = new Map();
  bookings
    .filter((b) => b.status === "no_show" && b.member)
    .forEach((b) => {
      const key = String(b.member._id);
      if (!noShowByMember.has(key)) {
        noShowByMember.set(key, { member: b.member, count: 0, lastNoShow: b.date, classes: [] });
      }
      const row = noShowByMember.get(key);
      row.count++;
      if (b.date > row.lastNoShow) row.lastNoShow = b.date;
      if (b.title && !row.classes.includes(b.title)) row.classes.push(b.title);
    });

  const finalize = (arr) =>
    arr.map((x) => ({
      ...x,
      occupancyRate: pct(x.attended, x.totalCapacity),
      bookedRate: pct(x.booked, x.totalCapacity),
      noShowRate: pct(x.noShows, (x.attended || 0) + (x.noShows || 0)),
      avgAttendees: x.sessions ? round1(x.attended / x.sessions) : 0,
    }));

  return {
    from,
    to,
    summary: {
      sessions: totalSessions,
      totalCapacity,
      booked: totalBooked,
      attended: totalAttended,
      noShows: totalNoShows,
      cancelled: totalCancelled,
      lateCancels: totalLateCancels,
      waitlisted: totalWaitlisted,
      occupancyRate: pct(totalAttended, totalCapacity),
      bookedUtilizationRate: pct(totalBooked, totalCapacity),
      noShowRate: pct(totalNoShows, totalAttended + totalNoShows),
    },
    byClass: finalize([...classMap.values()]).sort((a, b) => b.attended - a.attended || b.booked - a.booked),
    byCategory: finalize([...categoryMap.values()]).sort((a, b) => b.sessions - a.sessions),
    byRoom: finalize([...roomMap.values()]).sort((a, b) => b.occupancyRate - a.occupancyRate || b.sessions - a.sessions),
    byTrainer: finalize([...trainerMap.values()]).sort((a, b) => b.attended - a.attended),
    byWeekday: weekdayMap.map((w) => ({ ...w, occupancyRate: pct(w.attended, w.capacity), bookedRate: pct(w.booked, w.capacity) })),
    noShowMembers: [...noShowByMember.values()].sort((a, b) => b.count - a.count),
  };
};
