const mongoose = require("mongoose");
const Schedule = require("../models/schedule");
const ClassBooking = require("../models/classBookings");
const ClassAttendance = require("../models/classAttendance");
const Member = require("../models/members");
const Settings = require("../models/settings");
const Notification = require("../models/notifications");
const { dayString, isDayString, membershipExpiries, membershipOf } = require("./memberStatus");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fail = (status, message, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });

const addDaysStr = (dayStr, n) => {
  const d = new Date(`${dayStr}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayString(d);
};

const dateRangeList = (fromStr, toStr, maxDays = 60) => {
  const out = [];
  let cur = fromStr;
  while (cur <= toStr && out.length < maxDays) {
    out.push(cur);
    cur = addDaysStr(cur, 1);
  }
  return out;
};

// Parse one-time class start ISO / YYYY-MM-DD into { day, startTime, endTime }
const oneTimeInfo = (cls) => {
  if (!cls.start) return null;
  if (isDayString(cls.start)) return { day: cls.start, startTime: cls.startTime || "09:00", endTime: cls.endTime || "10:00", allDay: true };
  const s = new Date(cls.start);
  if (Number.isNaN(s.getTime())) return null;
  const e = cls.end ? new Date(cls.end) : null;
  const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return {
    day: dayString(s),
    startTime: hhmm(s),
    endTime: e && !Number.isNaN(e.getTime()) ? hhmm(e) : cls.endTime?.slice(0, 5) || "",
    allDay: false,
  };
};

// Returns { startAt, endAt, startTime, endTime } for a class occurrence on `date`
function slotTiming(cls, date) {
  const isRecurring = Array.isArray(cls.daysOfWeek) && cls.daysOfWeek.length > 0;
  let startTime = "";
  let endTime = "";
  if (isRecurring) {
    startTime = (cls.startTime || "09:00").slice(0, 5);
    endTime = (cls.endTime || "10:00").slice(0, 5);
  } else {
    const info = oneTimeInfo(cls);
    if (!info) return null;
    startTime = info.startTime;
    endTime = info.endTime || startTime;
  }
  const startAt = new Date(`${date}T${startTime || "09:00"}:00`);
  const endAt = endTime ? new Date(`${date}T${endTime}:00`) : new Date(startAt.getTime() + 3600000);
  return { startAt, endAt, startTime, endTime };
}

function runsOnDate(cls, date, weekday) {
  if (cls.status === "cancelled" || cls.status === "paused") return false;
  if (Array.isArray(cls.cancelledDates) && cls.cancelledDates.includes(date)) return false;
  if (Array.isArray(cls.daysOfWeek) && cls.daysOfWeek.length > 0) {
    if (cls.recurrenceEndDate && isDayString(cls.recurrenceEndDate) && date > cls.recurrenceEndDate) return false;
    return cls.daysOfWeek.includes(weekday);
  }
  const info = oneTimeInfo(cls);
  return info?.day === date;
}

const timesOverlap = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd;

async function slotsInRange({ from, to, category, trainer, room, memberId }) {
  const fromStr = isDayString(from) ? from : dayString();
  const toStr = isDayString(to) ? to : addDaysStr(fromStr, 6);
  const dates = dateRangeList(fromStr, toStr, 62);
  if (!dates.length) return [];

  const filter = { status: { $ne: "cancelled" } };
  if (category) filter.category = category;
  if (trainer && isId(trainer)) filter.trainer = trainer;
  if (room) filter.room = room;

  const [schedules, bookings, settings] = await Promise.all([
    Schedule.find(filter).populate("trainer", "firstName lastName profilePic").populate("sportType", "name").lean(),
    ClassBooking.find({ date: { $gte: dates[0], $lte: dates[dates.length - 1] } }).lean(),
    Settings.get(),
  ]);

  const bySlot = new Map();
  bookings.forEach((b) => {
    const key = `${b.schedule}:${b.date}`;
    if (!bySlot.has(key)) bySlot.set(key, []);
    bySlot.get(key).push(b);
  });

  const slots = [];
  for (const date of dates) {
    const weekday = new Date(`${date}T12:00:00`).getDay();
    for (const cls of schedules) {
      if (!runsOnDate(cls, date, weekday)) continue;
      const timing = slotTiming(cls, date);
      if (!timing) continue;

      const slotBookings = bySlot.get(`${cls._id}:${date}`) || [];
      const bookedCount = slotBookings.filter((b) => b.status === "booked" || b.status === "attended").length;
      const waitlistCount = slotBookings.filter((b) => b.status === "waitlisted").length;
      const attendedCount = slotBookings.filter((b) => b.status === "attended").length;
      const noShowCount = slotBookings.filter((b) => b.status === "no_show").length;
      const capacity = cls.capacity || 20;
      const spotsLeft = Math.max(0, capacity - bookedCount);
      const cancelWindowHours = cls.cancelWindowHours ?? settings.classCancelHours ?? 4;
      const bookingWindowDays = cls.bookingWindowDays ?? settings.classBookingWindowDays ?? 14;
      const cancelDeadline = new Date(timing.startAt.getTime() - cancelWindowHours * 3600000);

      let myBooking = null;
      if (memberId) {
        const mine = slotBookings.find((b) => String(b.member) === String(memberId));
        if (mine) {
          myBooking = {
            _id: mine._id,
            status: mine.status,
            waitlistPosition: mine.waitlistPosition || null,
            bookedAt: mine.bookedAt,
            promotedFromWaitlistAt: mine.promotedFromWaitlistAt || null,
            canCancel: ["booked", "waitlisted"].includes(mine.status) && (mine.status === "waitlisted" || Date.now() < cancelDeadline.getTime()),
            cancelDeadline,
          };
        }
      }

      slots.push({
        scheduleId: cls._id,
        date,
        title: cls.title || cls.sportType?.name || "Class",
        category: cls.category || "other",
        level: cls.level || "all",
        description: cls.description || "",
        sportType: cls.sportType || null,
        trainer: cls.trainer || null,
        room: cls.room || "Main Floor",
        recurring: Boolean(cls.daysOfWeek?.length),
        daysOfWeek: cls.daysOfWeek || [],
        startTime: timing.startTime,
        endTime: timing.endTime,
        startAt: timing.startAt,
        endAt: timing.endAt,
        capacity,
        bookedCount,
        waitlistCount,
        attendedCount,
        noShowCount,
        spotsLeft,
        isFull: spotsLeft === 0,
        waitlistEnabled: cls.waitlistEnabled !== false,
        waitlistLimit: cls.waitlistLimit ?? 10,
        cancelWindowHours,
        bookingWindowDays,
        cancelDeadline,
        myBooking,
      });
    }
  }

  return slots.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

async function renumberWaitlist(scheduleId, date) {
  const waitlisted = await ClassBooking.find({ schedule: scheduleId, date, status: "waitlisted" }).sort({ waitlistPosition: 1, bookedAt: 1 });
  for (let i = 0; i < waitlisted.length; i++) {
    if (waitlisted[i].waitlistPosition !== i + 1) {
      waitlisted[i].waitlistPosition = i + 1;
      // eslint-disable-next-line no-await-in-loop
      await waitlisted[i].save();
    }
  }
}

async function promoteNextWaitlisted(scheduleId, date) {
  const next = await ClassBooking.findOne({ schedule: scheduleId, date, status: "waitlisted" }).sort({ waitlistPosition: 1, bookedAt: 1 });
  if (!next) return null;
  next.status = "booked";
  next.waitlistPosition = undefined;
  next.promotedFromWaitlistAt = new Date();
  await next.save();
  await renumberWaitlist(scheduleId, date);

  const member = await Member.findById(next.member).select("firstName lastName").lean();
  if (member) {
    await Notification.create({
      title: "Waitlist spot confirmed",
      description: `${member.firstName} ${member.lastName} was promoted from the waitlist for ${next.title || "class"} on ${date} (${next.startTime || ""}).`,
      avatar: "/static/icons/ic_notification_chat.png",
      member: member._id,
      type: "class_waitlist_promoted",
      createdAt: new Date(),
      isUnRead: true,
    });
  }
  return next;
}

async function bookSlot({ scheduleId, date, memberId, userId, via = "staff", overrideLimits = false }) {
  if (!isId(scheduleId) || !isId(memberId)) throw fail(400, "Choose a class and a member");
  if (!isDayString(date)) throw fail(400, "Date must be in YYYY-MM-DD format");

  const [cls, member, settings] = await Promise.all([
    Schedule.findById(scheduleId).lean(),
    Member.findById(memberId).select("firstName lastName memberCode status").lean(),
    Settings.get(),
  ]);
  if (!cls) throw fail(404, "Class not found");
  if (!member) throw fail(404, "Member not found");
  if (member.status === "blocked") throw fail(403, `${member.firstName} ${member.lastName} is suspended and cannot book classes`);

  const weekday = new Date(`${date}T12:00:00`).getDay();
  if (!runsOnDate(cls, date, weekday)) throw fail(400, `${cls.title || "This class"} is not scheduled on ${date}`);

  const timing = slotTiming(cls, date);
  if (!timing) throw fail(400, "Class timing is invalid");
  const today = dayString();

  if (via === "member_portal" && timing.endAt.getTime() <= Date.now()) {
    throw fail(400, "This class slot has already ended");
  }

  // Check active duplicate booking
  const existing = await ClassBooking.findOne({ schedule: cls._id, date, member: member._id });
  if (existing && ["booked", "waitlisted", "attended"].includes(existing.status)) {
    throw fail(409, existing.status === "waitlisted" ? "Already on the waitlist for this class" : "Already booked in this class");
  }

  if (via === "member_portal" && !overrideLimits) {
    if (settings.blockWithoutMembership) {
      const expiries = await membershipExpiries([member._id]);
      const ms = membershipOf(expiries, member._id);
      if (!ms?.active || ms.frozen) {
        throw fail(403, "An active membership is required to book classes. Please contact the front desk.", "NO_VALID_MEMBERSHIP");
      }
    }

    const windowDays = cls.bookingWindowDays ?? settings.classBookingWindowDays ?? 14;
    if (date < today) throw fail(400, "Past classes cannot be booked");
    if (date > addDaysStr(today, windowDays)) {
      throw fail(400, `Classes can be booked up to ${windowDays} days in advance`);
    }

    // No-show restriction check
    const noShowLimit = settings.classNoShowLimit ?? 3;
    if (noShowLimit > 0) {
      const sinceNoShow = addDaysStr(today, -(settings.classNoShowWindowDays || 30));
      const noShows = await ClassBooking.countDocuments({
        member: member._id,
        status: "no_show",
        date: { $gte: sinceNoShow },
      });
      if (noShows >= noShowLimit) {
        throw fail(
          403,
          `Self-booking is paused after ${noShows} no-shows in the last ${settings.classNoShowWindowDays || 30} days. Please contact the front desk.`,
          "NO_SHOW_LIMIT"
        );
      }
    }

    // Active upcoming booking limit
    const maxActive = settings.classMaxActiveBookings ?? 6;
    if (maxActive > 0) {
      const activeCount = await ClassBooking.countDocuments({
        member: member._id,
        status: "booked",
        date: { $gte: today },
      });
      if (activeCount >= maxActive) {
        throw fail(400, `Booking limit reached: at most ${maxActive} upcoming class bookings allowed at a time`, "BOOKING_LIMIT");
      }
    }

    // Daily booking limit
    const maxDaily = settings.classMaxDailyBookings ?? 2;
    if (maxDaily > 0) {
      const dailyCount = await ClassBooking.countDocuments({
        member: member._id,
        status: "booked",
        date,
      });
      if (dailyCount >= maxDaily) {
        throw fail(400, `Daily limit reached: at most ${maxDaily} class bookings per day allowed`, "DAILY_BOOKING_LIMIT");
      }
    }
  }

  // Time-overlap guard on the same day for the member
  if (!overrideLimits) {
    const sameDay = await ClassBooking.find({ member: member._id, date, status: "booked", schedule: { $ne: cls._id } }).lean();
    for (const b of sameDay) {
      if (b.startTime && b.endTime && timesOverlap(timing.startTime, timing.endTime, b.startTime, b.endTime)) {
        throw fail(409, `Time conflict with another booked class (${b.title || "Class"} ${b.startTime}–${b.endTime})`);
      }
    }
  }

  // Capacity & waitlist evaluation
  const slotBookings = await ClassBooking.find({ schedule: cls._id, date, status: { $in: ["booked", "attended", "waitlisted"] } }).lean();
  const bookedCount = slotBookings.filter((b) => b.status === "booked" || b.status === "attended").length;
  const waitlistBookings = slotBookings.filter((b) => b.status === "waitlisted");
  const capacity = cls.capacity || 20;

  let status = "booked";
  let waitlistPosition;
  if (bookedCount >= capacity) {
    if (cls.waitlistEnabled === false) throw fail(409, "This class is full and waitlist is disabled", "CLASS_FULL");
    const wlLimit = cls.waitlistLimit ?? 10;
    if (wlLimit > 0 && waitlistBookings.length >= wlLimit) {
      throw fail(409, "This class and its waitlist are full", "WAITLIST_FULL");
    }
    status = "waitlisted";
    const maxPos = waitlistBookings.reduce((m, b) => Math.max(m, b.waitlistPosition || 0), 0);
    waitlistPosition = maxPos + 1;
  }

  const payload = {
    status,
    waitlistPosition,
    bookedAt: new Date(),
    bookedBy: userId,
    bookedVia: via,
    cancelledAt: undefined,
    cancelledBy: undefined,
    cancelReason: undefined,
    lateCancel: false,
    noShowMarkedAt: undefined,
    noShowMarkedBy: undefined,
    promotedFromWaitlistAt: undefined,
    title: cls.title,
    category: cls.category || "other",
    room: cls.room || "Main Floor",
    trainer: cls.trainer || undefined,
    startTime: timing.startTime,
    endTime: timing.endTime,
    capacity,
  };

  let booking;
  if (existing) {
    Object.assign(existing, payload);
    booking = await existing.save();
  } else {
    booking = await ClassBooking.create({ schedule: cls._id, date, member: member._id, ...payload });
  }

  return ClassBooking.findById(booking._id).populate("member", "firstName lastName memberCode profilePic phoneNumber").lean();
}

async function cancelBooking({ bookingId, memberId = null, userId, byMember = false, reason = "", force = false }) {
  if (!isId(bookingId)) throw fail(400, "Invalid booking");
  const query = { _id: bookingId };
  if (memberId) query.member = memberId;
  const booking = await ClassBooking.findOne(query);
  if (!booking) throw fail(404, "Booking not found");
  if (!["booked", "waitlisted"].includes(booking.status)) {
    throw fail(400, `Cannot cancel a booking that is already ${booking.status}`);
  }

  const [cls, settings] = await Promise.all([Schedule.findById(booking.schedule).lean(), Settings.get()]);
  const cancelHours = cls?.cancelWindowHours ?? settings.classCancelHours ?? 4;
  const startTime = booking.startTime || cls?.startTime?.slice(0, 5) || "09:00";
  const slotStart = new Date(`${booking.date}T${startTime}:00`);
  const insideWindow = !Number.isNaN(slotStart.getTime()) && slotStart.getTime() - Date.now() < cancelHours * 3600000;

  if (byMember && booking.status === "booked" && insideWindow && !force) {
    throw fail(
      400,
      `Classes can be cancelled in the app up to ${cancelHours} hours before they start. Please contact the front desk.`,
      "CANCEL_WINDOW_PASSED"
    );
  }

  const wasBooked = booking.status === "booked";
  const wasWaitlisted = booking.status === "waitlisted";

  booking.status = "cancelled";
  booking.cancelledAt = new Date();
  booking.cancelledBy = userId;
  booking.cancelReason = String(reason || "").trim() || (byMember ? "Cancelled by member" : "Cancelled by staff");
  booking.lateCancel = Boolean(wasBooked && insideWindow);
  booking.waitlistPosition = undefined;
  await booking.save();

  let promoted = null;
  if (wasBooked) {
    promoted = await promoteNextWaitlisted(booking.schedule, booking.date);
  } else if (wasWaitlisted) {
    await renumberWaitlist(booking.schedule, booking.date);
  }

  return { booking, promoted };
}

async function markAttendance({ bookingId, status, userId }) {
  if (!isId(bookingId)) throw fail(400, "Invalid booking");
  if (!["attended", "no_show", "booked"].includes(status)) throw fail(400, "Status must be attended, no_show or booked");
  const booking = await ClassBooking.findById(bookingId);
  if (!booking) throw fail(404, "Booking not found");

  booking.status = status;
  if (status === "attended") {
    booking.checkedInAt = new Date();
    booking.checkedInBy = userId;
    booking.noShowMarkedAt = undefined;
    booking.noShowMarkedBy = undefined;
    await ClassAttendance.findOneAndUpdate(
      { schedule: booking.schedule, date: booking.date, member: booking.member },
      {
        $setOnInsert: {
          schedule: booking.schedule,
          date: booking.date,
          member: booking.member,
          title: booking.title,
          trainer: booking.trainer,
          by: userId,
        },
      },
      { upsert: true, new: true }
    );
  } else if (status === "no_show") {
    booking.noShowMarkedAt = new Date();
    booking.noShowMarkedBy = userId;
    booking.checkedInAt = undefined;
    await ClassAttendance.deleteOne({ schedule: booking.schedule, date: booking.date, member: booking.member });
  } else {
    booking.checkedInAt = undefined;
    booking.noShowMarkedAt = undefined;
    await ClassAttendance.deleteOne({ schedule: booking.schedule, date: booking.date, member: booking.member });
  }

  await booking.save();
  return ClassBooking.findById(booking._id).populate("member", "firstName lastName memberCode profilePic phoneNumber").lean();
}

async function promoteBooking({ bookingId }) {
  if (!isId(bookingId)) throw fail(400, "Invalid booking");
  const booking = await ClassBooking.findById(bookingId);
  if (!booking) throw fail(404, "Booking not found");
  if (booking.status !== "waitlisted") throw fail(400, "Only waitlisted bookings can be promoted");

  booking.status = "booked";
  booking.waitlistPosition = undefined;
  booking.promotedFromWaitlistAt = new Date();
  await booking.save();
  await renumberWaitlist(booking.schedule, booking.date);
  return ClassBooking.findById(booking._id).populate("member", "firstName lastName memberCode profilePic phoneNumber").lean();
}

async function slotRoster(scheduleId, date) {
  if (!isId(scheduleId)) throw fail(400, "Invalid class");
  if (!isDayString(date)) throw fail(400, "Date must be in YYYY-MM-DD format");

  const cls = await Schedule.findById(scheduleId).populate("trainer", "firstName lastName profilePic").populate("sportType", "name").lean();
  if (!cls) throw fail(404, "Class not found");

  const bookings = await ClassBooking.find({ schedule: cls._id, date })
    .populate("member", "firstName lastName memberCode profilePic phoneNumber status")
    .sort({ status: 1, waitlistPosition: 1, bookedAt: 1 })
    .lean();

  const memberIds = bookings.map((b) => b.member?._id).filter(Boolean);
  const thirtyAgo = addDaysStr(dayString(), -30);
  const noShowCounts = memberIds.length
    ? await ClassBooking.aggregate([
        { $match: { member: { $in: memberIds }, status: "no_show", date: { $gte: thirtyAgo } } },
        { $group: { _id: "$member", count: { $sum: 1 } } },
      ])
    : [];
  const noShowMap = new Map(noShowCounts.map((r) => [String(r._id), r.count]));

  const enrich = (b) => ({ ...b, recentNoShows: b.member ? noShowMap.get(String(b.member._id)) || 0 : 0 });

  return {
    class: cls,
    date,
    timing: slotTiming(cls, date),
    capacity: cls.capacity || 20,
    booked: bookings.filter((b) => b.status === "booked").map(enrich),
    attended: bookings.filter((b) => b.status === "attended").map(enrich),
    waitlisted: bookings.filter((b) => b.status === "waitlisted").map(enrich),
    noShow: bookings.filter((b) => b.status === "no_show").map(enrich),
    cancelled: bookings.filter((b) => b.status === "cancelled").map(enrich),
  };
}

module.exports = {
  slotsInRange,
  bookSlot,
  cancelBooking,
  markAttendance,
  promoteBooking,
  slotRoster,
  runsOnDate,
  slotTiming,
  oneTimeInfo,
  addDaysStr,
  dateRangeList,
};
