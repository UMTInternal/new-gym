const Member = require("./../models/members");
const Trainer = require("./../models/trainers");
const SportType = require("./../models/sportTypes");
const Payment = require("./../models/payments");
const Notifications = require("./../models/notifications");
const Schedule = require("./../models/schedule");
const Attendance = require("./../models/attendance");
const { dayString } = require("./../services/memberStatus");
const sendError = require("./../utils/sendError");
const { syncExpiredMemberships } = require("./../services/membershipNotifications");

// Look up the sport for each aggregated row and drop rows whose sport no longer exists
const withSport = async (rows, valueKey, outKey) => {
  const resolved = await Promise.all(
    rows.map(async (row) => ({
      sport: row._id ? await SportType.findById(row._id) : null,
      [outKey]: row[valueKey],
    }))
  );
  return resolved.filter((row) => row.sport);
};

exports.getData = async (req, res) => {
  try {
    const now = new Date();
    const year = now.getFullYear();
    const oneMonthAgo = new Date(now);
    oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);

    const [membersCount, trainersCount, unpaidCount, membersPerMonth] = await Promise.all([
      Member.countDocuments({}),
      Trainer.countDocuments({}),
      Payment.countDocuments({ credit: { $gt: 0 } }),
      Member.countDocuments({ createdAt: { $gte: oneMonthAgo } }),
    ]);

    // New members per month of the current year: table[0] = January ... table[11] = December
    const table = new Array(12).fill(0);
    const monthlySubs = await Member.aggregate([
      { $match: { createdAt: { $gte: new Date(year, 0, 1), $lt: new Date(year + 1, 0, 1) } } },
      { $group: { _id: { $month: "$createdAt" }, subs: { $sum: 1 } } },
    ]);
    monthlySubs.forEach((item) => {
      table[item._id - 1] = item.subs;
    });

    const [incomeRows, memberRows, totals] = await Promise.all([
      Payment.aggregate([{ $group: { _id: "$sportType", income: { $sum: "$amount" } } }]),
      Payment.aggregate([{ $group: { _id: "$sportType", count: { $sum: 1 } } }]),
      Payment.aggregate([{ $group: { _id: null, total: { $sum: "$amount" } } }]),
    ]);
    const sportTypesByIncome = await withSport(incomeRows, "income", "income");
    const sportsByMembers = await withSport(memberRows, "count", "members");
    const totalIncome = totals[0]?.total || 0;

    await syncExpiredMemberships();
    const notifications = await Notifications.find({}).sort({ createdAt: -1 }).limit(20);

    // Today's classes. The schedule form stores `start` as a string in one of two shapes:
    // all-day events as a local date ("2026-11-26"), timed events as a UTC ISO timestamp.
    const pad = (n) => String(n).padStart(2, "0");
    const todayStr = `${year}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const startOfDay = new Date(year, now.getMonth(), now.getDate());
    const endOfDay = new Date(year, now.getMonth(), now.getDate() + 1);
    const todaySchedule = await Schedule.find({
      $or: [
        { daysOfWeek: now.getDay() }, // recurring weekly class
        { start: todayStr }, // all-day event
        { start: { $gte: startOfDay.toISOString(), $lt: endOfDay.toISOString() } }, // timed event
      ],
    })
      .populate("trainer")
      .populate("sportType");

    // Attendance: today's check-ins, who is still in the gym, and daily counts for the last 14 days
    const today = dayString(now);
    const twoWeeksAgo = new Date(year, now.getMonth(), now.getDate() - 13);
    const [checkedInToday, inGymNow, dailyRows] = await Promise.all([
      Attendance.countDocuments({ date: today }),
      Attendance.countDocuments({ date: today, checkIn: { $ne: null }, checkOut: null }),
      Attendance.aggregate([
        { $match: { date: { $gte: dayString(twoWeeksAgo), $lte: today } } },
        { $group: { _id: "$date", count: { $sum: 1 } } },
      ]),
    ]);
    const daily = new Map(dailyRows.map((r) => [r._id, r.count]));
    const attendanceTrend = Array.from({ length: 14 }, (_, i) => {
      const day = dayString(new Date(year, now.getMonth(), now.getDate() - 13 + i));
      return { date: day, count: daily.get(day) || 0 };
    });

    res.send({
      checkedInToday,
      inGymNow,
      attendanceTrend,
      membersCount,
      trainersCount,
      totalIncome,
      membersPerMonth,
      unpaidCount,
      year,
      table,
      sportTypesByIncome,
      notifications,
      todaySchedule,
      sportsByMembers,
    });
  } catch (err) {
    sendError(res, err);
  }
};
