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
const R = require("./../services/reports");

// Owner KPIs: members, memberships, renewals, today's and this month's money, dues.
// `range` is the period picked on the dashboard (default: this month).
const ownerKpis = async (req, range, isDefaultRange) => {
  const today = dayString();
  const money = req.can("payments.view");
  const [snapshot, todayMoney, month, dues, period, growth, visits] = await Promise.all([
    R.memberSnapshot(),
    money ? R.finance(R.dayRange(today, today)) : null,
    money ? R.finance(R.dayRange()) : null,
    money ? R.dues() : null,
    money && !isDefaultRange ? R.finance(range) : null,
    R.growth(range),
    R.attendance(range),
  ]);
  const renewals = await R.pendingRenewals(snapshot);
  const { expiries, expiringIds, ...members } = snapshot;
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const p = isDefaultRange ? month : period;
  const showRevenue = req.can("reports.view");
  const showExpenses = req.can("expenses.view");
  return {
    kpis: {
      ...members,
      pendingRenewals: renewals.count,
      newThisMonth: await Member.countDocuments({ createdAt: { $gte: monthStart } }),
      // money is only sent to roles that may see payments
      todayCollections: todayMoney?.netRevenue ?? null,
      monthRevenue: showRevenue ? month?.netRevenue ?? null : null,
      monthExpenses: showExpenses ? month?.expenses ?? null : null,
      monthProfit: showRevenue ? month?.profit ?? null : null,
      pendingDues: dues?.total ?? null,
      membersWithDues: dues?.count ?? null,
      overdueDues: dues?.overdueTotal ?? null,
      overdueCount: dues?.overdueCount ?? null,
      overdueDays: dues?.overdueDays ?? null,
    },
    // the picked period
    period: {
      from: range.$gte,
      to: new Date(range.$lt.getTime() - 1),
      newMembers: growth.newMembers,
      newMemberships: growth.newMemberships,
      renewals: growth.renewals,
      cancellations: growth.cancellations,
      joinedDaily: growth.daily,
      visits: visits.visits,
      uniqueMembers: visits.uniqueMembers,
      peakHour: visits.peakHour,
      hours: visits.hours,
      weekdays: visits.weekdays,
      visitsDaily: visits.daily,
      revenue: showRevenue ? p?.netRevenue ?? null : null,
      expenses: showExpenses ? p?.expenses ?? null : null,
      profit: showRevenue ? p?.profit ?? null : null,
      // revenue and expenses per day, for roles that may see both
      moneyDaily: showRevenue && showExpenses && p ? p.daily : null,
    },
  };
};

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
    // ?from=YYYY-MM-DD&to=YYYY-MM-DD picks the period (default: this month); bad dates -> 400
    const isDefaultRange = !req.query.from && !req.query.to;
    const range = R.dayRange(req.query.from, req.query.to);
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

    const { kpis, period } = await ownerKpis(req, range, isDefaultRange);
    res.send({
      kpis,
      period,
      checkedInToday,
      inGymNow,
      attendanceTrend,
      membersCount,
      trainersCount,
      // money only for roles that may see payments
      totalIncome: req.can("payments.view") ? totalIncome : null,
      membersPerMonth,
      unpaidCount,
      year,
      table,
      sportTypesByIncome: req.can("payments.view") ? sportTypesByIncome : [],
      notifications,
      todaySchedule,
      sportsByMembers,
    });
  } catch (err) {
    sendError(res, err);
  }
};
