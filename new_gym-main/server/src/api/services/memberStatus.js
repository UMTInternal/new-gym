const Payment = require("../models/payments");
const Attendance = require("../models/attendance");

const pad = (n) => String(n).padStart(2, "0");

// Local calendar day "YYYY-MM-DD" (the server and front desk share a timezone)
exports.dayString = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

exports.isDayString = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(new Date(`${value}T00:00:00`).getTime());

// memberId -> latest membership expiry (payment date + months), for the given members (or all)
exports.membershipExpiries = async (memberIds) => {
  const match = { member: { $ne: null }, date: { $ne: null } };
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
  return new Map(rows.map((r) => [String(r._id), r.expires]));
};

exports.membershipOf = (expiries, memberId, now = new Date()) => {
  const expires = expiries.get(String(memberId)) || null;
  return { active: Boolean(expires && expires > now), expires };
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
