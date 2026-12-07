const Payment = require("../models/payments");
const Attendance = require("../models/attendance");
const Subscription = require("../models/subscriptions");
const Settings = require("../models/settings");
const { statusOf } = require("./subscriptions");

const pad = (n) => String(n).padStart(2, "0");

// Local calendar day "YYYY-MM-DD" (the server and front desk share a timezone)
exports.dayString = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

exports.isDayString = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(new Date(`${value}T00:00:00`).getTime());

// memberId -> { expires, active, frozen, plan } for the given members (or all).
// Combines memberships (subscriptions, including shared couple/family ones) with
// legacy payments (payment date + months) recorded before membership plans existed.
exports.membershipExpiries = async (memberIds, now = new Date()) => {
  const result = new Map();
  const entry = (id) => {
    const key = String(id);
    if (!result.has(key)) result.set(key, { expires: null, active: false, frozen: false, plan: null });
    return result.get(key);
  };

  const match = { member: { $ne: null }, date: { $ne: null }, subscription: null, type: { $ne: "refund" } };
  if (memberIds) match.member = { $in: memberIds };
  const rows = await Payment.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$member",
        expires: {
          $max: {
            $dateAdd: { startDate: "$date", unit: "month", amount: { $ifNull: ["$months", 0] } },
          },
        },
      },
    },
  ]);
  rows.forEach((r) => {
    const e = entry(r._id);
    e.expires = r.expires;
    e.active = r.expires > now;
  });

  // add-ons (locker, towel...) do not let a member in
  const subFilter = { status: "active", startDate: { $lte: now }, "planSnapshot.grantsAccess": { $ne: false } };
  if (memberIds) subFilter.$or = [{ member: { $in: memberIds } }, { sharedWith: { $in: memberIds } }];
  const subs = await Subscription.find(subFilter).select("member sharedWith startDate endDate status freezes planSnapshot").lean();
  const wanted = memberIds ? new Set(memberIds.map(String)) : null;
  subs.forEach((sub) => {
    const state = statusOf(sub, now);
    [sub.member, ...(sub.sharedWith || [])].forEach((id) => {
      if (wanted && !wanted.has(String(id))) return;
      const e = entry(id);
      if (!e.expires || sub.endDate > e.expires) e.expires = sub.endDate;
      if (state === "active") {
        e.active = true;
        // with several running memberships, name the one that lasts longest (it gives the end date)
        if (!e.planEnd || sub.endDate > e.planEnd) {
          e.plan = sub.planSnapshot?.name || e.plan;
          e.planEnd = sub.endDate;
        }
      } else if (state === "frozen") {
        e.frozen = true;
        e.plan = e.plan || sub.planSnapshot?.name;
      }
    });
  });
  // a member with another running membership is not "frozen"; recently expired ones may be in grace
  const graceDays = (await Settings.get()).gracePeriodDays || 0;
  result.forEach((e) => {
    if (e.active) e.frozen = false;
    e.grace = Boolean(!e.active && !e.frozen && e.expires && graceDays > 0 && now - e.expires < graceDays * 86400000);
  });
  return result;
};

exports.membershipOf = (expiries, memberId) => {
  const e = expiries.get(String(memberId));
  if (!e) return { active: false, frozen: false, grace: false, expires: null, plan: null };
  return { active: e.active, frozen: e.frozen, grace: e.grace, expires: e.expires, plan: e.plan };
};

// memberId -> most recent attendance day "YYYY-MM-DD"
exports.lastVisits = async (memberIds) => {
  const match = memberIds ? { member: { $in: memberIds } } : {};
  const rows = await Attendance.aggregate([
    { $match: match },
    { $group: { _id: "$member", lastVisit: { $max: "$date" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.lastVisit]));
};
