const Payment = require("../models/payments");
const Notification = require("../models/notifications");

const addMonths = (date, months) => {
  const d = new Date(date);
  d.setMonth(d.getMonth() + (months || 0));
  return d;
};

// Create one notification for each member's latest payment per sport that has expired.
// Keyed by payment id, so a renewal (new payment) gets its own notification later on.
exports.syncExpiredMemberships = async () => {
  const latest = await Payment.aggregate([
    { $match: { member: { $ne: null }, date: { $ne: null } } },
    { $sort: { date: -1 } },
    {
      $group: {
        _id: { member: "$member", sportType: "$sportType" },
        payment: { $first: "$$ROOT" },
      },
    },
  ]);
  const now = new Date();
  const expired = latest
    .map((row) => row.payment)
    .filter((p) => addMonths(p.date, p.months) <= now);
  if (!expired.length) return;

  const alreadyNotified = new Set(
    (await Notification.find({ payment: { $in: expired.map((p) => p._id) } }, "payment")).map(
      (n) => String(n.payment)
    )
  );
  const toCreate = expired.filter((p) => !alreadyNotified.has(String(p._id)));
  if (!toCreate.length) return;

  const payments = await Payment.find({ _id: { $in: toCreate.map((p) => p._id) } })
    .populate("member")
    .populate("sportType");
  await Notification.insertMany(
    payments
      .filter((p) => p.member)
      .map((p) => {
        const sport = p.sportType ? `${p.sportType.name} ` : "";
        return {
          title: `${p.member.firstName} ${p.member.lastName}`,
          description:
            p.credit > 0
              ? `still has ${p.credit} DHS to pay`
              : `${sport}membership has ended`,
          avatar:
            p.credit > 0
              ? "/static/icons/ic_notification_credit.png"
              : "/static/icons/ic_notification_renew.png",
          member: p.member._id,
          payment: p._id,
          type: p.credit > 0 ? "payment_endedwith_credit" : "payment_ended",
          createdAt: now,
          isUnRead: true,
        };
      })
  );
};
