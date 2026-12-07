const Payment = require("../models/payments");
const Member = require("../models/members");
const Subscription = require("../models/subscriptions");
const Attendance = require("../models/attendance");
const Plan = require("../models/plans");
const SportType = require("../models/sportTypes");
const Settings = require("../models/settings");
const { membershipExpiries, dayString } = require("./memberStatus");

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const round2 = (n) => Math.round((n || 0) * 100) / 100;
const fail = (status, message) => Object.assign(new Error(message), { status });

const parseDay = (value, label) => {
  if (!DAY_RE.test(value || "")) throw fail(400, `${label} must be a date in YYYY-MM-DD format`);
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) throw fail(400, `${label} is not a valid date`);
  return d;
};

// Mongo filter for dates on the local days from..to (inclusive). Defaults: this month.
exports.dayRange = (from, to) => {
  const now = new Date();
  const start = from ? parseDay(from, "From") : new Date(now.getFullYear(), now.getMonth(), 1);
  const endDay = to ? parseDay(to, "To") : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(endDay);
  end.setDate(end.getDate() + 1);
  if (end <= start) throw fail(400, "The end date must be on or after the start date");
  return { $gte: start, $lt: end };
};

// "YYYY-MM-DD" of a date in local time
exports.dayKey = (date) => dayString(new Date(date));

const days = (range) => {
  const out = [];
  for (let d = new Date(range.$gte); d < range.$lt; d.setDate(d.getDate() + 1)) out.push(dayString(d));
  return out;
};

// Money in and out over a period
exports.finance = async (range) => {
  const Expense = require("../models/expenses"); // eslint-disable-line global-require
  const [moneyRows, methodRows, planRows, dailyPay, expenseRows, dailyExp] = await Promise.all([
    Payment.aggregate([
      { $match: { date: range } },
      {
        $group: {
          _id: null,
          collected: { $sum: { $cond: [{ $gt: ["$amount", 0] }, "$amount", 0] } },
          refunds: { $sum: { $cond: [{ $lt: ["$amount", 0] }, "$amount", 0] } },
          payments: { $sum: { $cond: [{ $gt: ["$amount", 0] }, 1, 0] } },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { date: range, amount: { $gt: 0 } } },
      { $group: { _id: { $ifNull: ["$method", "cash"] }, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
      { $sort: { amount: -1 } },
    ]),
    Payment.aggregate([
      { $match: { date: range } },
      { $group: { _id: { plan: "$plan", sport: "$sportType" }, amount: { $sum: "$amount" }, count: { $sum: { $cond: [{ $gt: ["$amount", 0] }, 1, 0] } } } },
    ]),
    Payment.aggregate([
      { $match: { date: range } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$date", timezone: TZ } }, amount: { $sum: "$amount" } } },
    ]),
    Expense.aggregate([
      { $match: { date: range } },
      { $group: { _id: "$category", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
      { $sort: { amount: -1 } },
    ]),
    Expense.aggregate([
      { $match: { date: range } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$date", timezone: TZ } }, amount: { $sum: "$amount" } } },
    ]),
  ]);

  const [plans, sports] = await Promise.all([
    Plan.find({ _id: { $in: planRows.map((r) => r._id.plan).filter(Boolean) } }).select("name"),
    SportType.find({ _id: { $in: planRows.map((r) => r._id.sport).filter(Boolean) } }).select("name"),
  ]);
  const nameOf = (row) =>
    (row._id.plan && plans.find((p) => String(p._id) === String(row._id.plan))?.name) ||
    (row._id.sport && sports.find((s) => String(s._id) === String(row._id.sport))?.name) ||
    "Other";
  const byPlanMap = new Map();
  planRows.forEach((row) => {
    const name = nameOf(row);
    const e = byPlanMap.get(name) || { name, amount: 0, count: 0 };
    e.amount += row.amount;
    e.count += row.count;
    byPlanMap.set(name, e);
  });

  const m = moneyRows[0] || { collected: 0, refunds: 0, payments: 0 };
  const expenses = expenseRows.reduce((s, r) => s + r.amount, 0);
  const net = m.collected + m.refunds;
  const payByDay = new Map(dailyPay.map((r) => [r._id, r.amount]));
  const expByDay = new Map(dailyExp.map((r) => [r._id, r.amount]));
  return {
    collected: round2(m.collected),
    refunds: round2(-m.refunds),
    netRevenue: round2(net),
    payments: m.payments,
    expenses: round2(expenses),
    profit: round2(net - expenses),
    byMethod: methodRows.map((r) => ({ method: r._id, amount: round2(r.amount), count: r.count })),
    byPlan: [...byPlanMap.values()].map((r) => ({ ...r, amount: round2(r.amount) })).sort((a, b) => b.amount - a.amount),
    expensesByCategory: expenseRows.map((r) => ({ category: r._id, amount: round2(r.amount), count: r.count })),
    daily: days(range).map((date) => ({ date, revenue: round2(payByDay.get(date)), expenses: round2(expByDay.get(date)) })),
  };
};

// Members and memberships right now
exports.memberSnapshot = async (now = new Date()) => {
  const settings = await Settings.get();
  const [statusRows, expiries] = await Promise.all([
    Member.aggregate([{ $group: { _id: { $ifNull: ["$status", "active"] }, count: { $sum: 1 } } }]),
    membershipExpiries(undefined, now),
  ]);
  const status = Object.fromEntries(statusRows.map((r) => [r._id, r.count]));
  const soon = new Date(now);
  soon.setDate(soon.getDate() + (settings.expiryWarningDays ?? 7));
  let active = 0;
  let frozen = 0;
  let expired = 0;
  let grace = 0;
  const expiringIds = [];
  expiries.forEach((e, id) => {
    if (e.active) {
      active += 1;
      if (e.expires && e.expires <= soon) expiringIds.push(id);
    } else if (e.frozen) frozen += 1;
    else if (e.expires) {
      expired += 1;
      if (e.grace) grace += 1;
    }
  });
  const totalMembers = Object.values(status).reduce((s, n) => s + n, 0);
  return {
    totalMembers,
    activeMembers: status.active || 0,
    inactiveMembers: status.inactive || 0,
    blockedMembers: status.blocked || 0,
    activeMemberships: active,
    frozenMemberships: frozen,
    expiredMemberships: expired,
    inGracePeriod: grace,
    noMembership: totalMembers - active - frozen - expired,
    expiringSoon: expiringIds.length,
    renewalWindowDays: settings.renewalWindowDays ?? 90,
    expiringIds,
    expiries,
    warningDays: settings.expiryWarningDays ?? 7,
  };
};

// Members whose membership ends within the warning period (soonest first)
exports.expiringList = async (snapshot) => {
  const members = await Member.find({ _id: { $in: snapshot.expiringIds } })
    .select("firstName lastName memberCode phoneNumber profilePic")
    .lean();
  return members
    .map((m) => {
      const e = snapshot.expiries.get(String(m._id));
      return { member: m, expires: e.expires, plan: e.plan };
    })
    .sort((a, b) => a.expires - b.expires);
};

const DAY_MS = 86400000;
const AGING = [
  { label: "0-30 days", max: 30 },
  { label: "31-60 days", max: 60 },
  { label: "61-90 days", max: 90 },
  { label: "90+ days", max: Infinity },
];

// Outstanding dues per member (the latest payment of each sale carries what is still owed),
// with how long each has been owed: aging buckets and what counts as overdue.
exports.dues = async (now = new Date()) => {
  const settings = await Settings.get();
  const overdueDays = settings.duesOverdueDays ?? 30;
  const rows = await Payment.aggregate([
    { $match: { credit: { $gt: 0 }, member: { $ne: null } } },
    { $group: { _id: "$member", due: { $sum: "$credit" }, since: { $min: "$date" }, items: { $sum: 1 } } },
    { $sort: { due: -1 } },
  ]);
  const members = await Member.find({ _id: { $in: rows.map((r) => r._id) } })
    .select("firstName lastName memberCode phoneNumber")
    .lean();
  const list = rows
    .map((r) => {
      const daysOwed = r.since ? Math.max(0, Math.floor((now - new Date(r.since)) / DAY_MS)) : 0;
      return {
        member: members.find((m) => String(m._id) === String(r._id)),
        due: round2(r.due),
        since: r.since,
        items: r.items,
        daysOwed,
        overdue: daysOwed > overdueDays,
      };
    })
    .filter((r) => r.member);
  const aging = AGING.map((b) => ({ label: b.label, count: 0, amount: 0 }));
  list.forEach((r) => {
    const i = AGING.findIndex((b) => r.daysOwed <= b.max);
    aging[i].count += 1;
    aging[i].amount += r.due;
  });
  const overdue = list.filter((r) => r.overdue);
  return {
    total: round2(list.reduce((s, r) => s + r.due, 0)),
    count: list.length,
    overdueDays,
    overdueTotal: round2(overdue.reduce((s, r) => s + r.due, 0)),
    overdueCount: overdue.length,
    aging: aging.map((b) => ({ ...b, amount: round2(b.amount) })),
    list,
  };
};

// Memberships that ended within the renewal window and were not renewed (most recent first)
exports.pendingRenewals = async (snapshot, now = new Date()) => {
  const windowDays = snapshot.renewalWindowDays;
  const lapsed = [];
  snapshot.expiries.forEach((e, id) => {
    if (e.active || e.frozen || !e.expires) return;
    const daysAgo = Math.floor((now - new Date(e.expires)) / DAY_MS);
    if (daysAgo <= windowDays) lapsed.push({ id, expires: e.expires, grace: e.grace, daysAgo: Math.max(0, daysAgo) });
  });
  const ids = lapsed.map((l) => l.id);
  const [members, subs, upcoming] = await Promise.all([
    Member.find({ _id: { $in: ids } })
      .select("firstName lastName memberCode phoneNumber status")
      .lean(),
    // the plan of the membership that ended
    Subscription.find({ $or: [{ member: { $in: ids } }, { sharedWith: { $in: ids } }], status: "active", "planSnapshot.grantsAccess": { $ne: false } })
      .sort({ endDate: -1 })
      .select("member sharedWith planSnapshot.name endDate")
      .lean(),
    // already renewed, with the new membership starting later
    Subscription.find({ $or: [{ member: { $in: ids } }, { sharedWith: { $in: ids } }], status: "active", startDate: { $gt: now }, "planSnapshot.grantsAccess": { $ne: false } })
      .select("member sharedWith")
      .lean(),
  ]);
  const renewed = new Set(upcoming.flatMap((s) => [s.member, ...(s.sharedWith || [])].map(String)));
  const planOf = new Map();
  subs.forEach((s) =>
    [s.member, ...(s.sharedWith || [])].forEach((m) => {
      if (!planOf.has(String(m))) planOf.set(String(m), s.planSnapshot?.name || null);
    })
  );
  const list = lapsed
    .filter((l) => !renewed.has(l.id))
    .map((l) => ({
      member: members.find((m) => String(m._id) === l.id),
      plan: planOf.get(l.id) || null,
      expired: l.expires,
      daysAgo: l.daysAgo,
      inGrace: l.grace,
    }))
    .filter((r) => r.member)
    .sort((a, b) => b.expired - a.expired);
  return { days: windowDays, count: list.length, list };
};

// Visits over a period: totals, peak hours and weekdays
exports.attendance = async (range) => {
  const from = dayString(range.$gte);
  const last = new Date(range.$lt);
  last.setDate(last.getDate() - 1);
  const to = dayString(last);
  const match = { date: { $gte: from, $lte: to } };
  const [totals, hours, weekdays, daily] = await Promise.all([
    Attendance.aggregate([{ $match: match }, { $group: { _id: null, visits: { $sum: 1 }, members: { $addToSet: "$member" } } }]),
    Attendance.aggregate([
      { $match: { ...match, checkIn: { $ne: null } } },
      { $group: { _id: { $hour: { date: "$checkIn", timezone: TZ } }, count: { $sum: 1 } } },
    ]),
    Attendance.aggregate([
      { $match: match },
      { $group: { _id: { $dayOfWeek: { date: { $dateFromString: { dateString: "$date" } } } }, count: { $sum: 1 } } },
    ]),
    Attendance.aggregate([{ $match: match }, { $group: { _id: "$date", count: { $sum: 1 } } }]),
  ]);
  const t = totals[0] || { visits: 0, members: [] };
  const byHour = new Map(hours.map((h) => [h._id, h.count]));
  const byWeekday = new Map(weekdays.map((w) => [w._id, w.count]));
  const byDay = new Map(daily.map((d) => [d._id, d.count]));
  const peak = hours.reduce((best, h) => (!best || h.count > best.count ? h : best), null);
  return {
    visits: t.visits,
    uniqueMembers: t.members.length,
    peakHour: peak ? peak._id : null,
    hours: Array.from({ length: 24 }, (_, h) => ({ hour: h, count: byHour.get(h) || 0 })),
    // $dayOfWeek: 1 = Sunday
    weekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => ({ day, count: byWeekday.get(i + 1) || 0 })),
    daily: days(range).map((date) => ({ date, count: byDay.get(date) || 0 })),
  };
};

// New members and membership sales over a period
exports.growth = async (range) => {
  const [newMembers, sales, joinedRows] = await Promise.all([
    Member.countDocuments({ createdAt: range }),
    Subscription.aggregate([{ $match: { createdAt: range } }, { $group: { _id: "$origin", count: { $sum: 1 } } }]),
    Member.aggregate([
      { $match: { createdAt: range } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: TZ } }, count: { $sum: 1 } } },
    ]),
  ]);
  const joinedByDay = new Map(joinedRows.map((r) => [r._id, r.count]));
  const byOrigin = Object.fromEntries(sales.map((s) => [s._id, s.count]));
  const cancelled = await Subscription.countDocuments({ status: "cancelled", endedAt: range });
  return {
    newMembers,
    newMemberships: byOrigin.new || 0,
    renewals: byOrigin.renewal || 0,
    upgrades: byOrigin.upgrade || 0,
    downgrades: byOrigin.downgrade || 0,
    cancellations: cancelled,
    // new registrations per day
    daily: days(range).map((date) => ({ date, count: joinedByDay.get(date) || 0 })),
  };
};
