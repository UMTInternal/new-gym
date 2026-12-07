const Payment = require("../models/payments");
const Notification = require("../models/notifications");
const Subscription = require("../models/subscriptions");
const Settings = require("../models/settings");
const { paidBySubscription, balanceOf, addDays } = require("./subscriptions");

// Warn this many days before a membership ends
const EXPIRY_WARNING_DAYS = 7;

const addMonths = (date, months) => {
  const d = new Date(date);
  d.setMonth(d.getMonth() + (months || 0));
  return d;
};

const fDay = (date) => new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

// Legacy payments (no membership plan): one notification for each member's latest payment
// per sport that has expired. Keyed by payment id, so a renewal gets its own notification later.
const syncLegacyPayments = async (now, currency) => {
  const latest = await Payment.aggregate([
    { $match: { member: { $ne: null }, date: { $ne: null }, subscription: null } },
    { $sort: { date: -1 } },
    {
      $group: {
        _id: { member: "$member", sportType: "$sportType" },
        payment: { $first: "$$ROOT" },
      },
    },
  ]);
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
              ? `still has ${p.credit} ${currency} to pay`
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

// Memberships: "expiring soon" a week before the end and "expired" once it has ended,
// one of each per membership, skipped when the member already has a later membership (renewed).
const syncSubscriptions = async (now, currency, warningDays) => {
  const soon = addDays(now, warningDays);
  const access = { "planSnapshot.grantsAccess": { $ne: false } }; // add-ons get no expiry notices
  const ending = await Subscription.find({ status: "active", endDate: { $lte: soon }, ...access })
    .populate("member", "firstName lastName")
    .lean();
  if (!ending.length) return;

  // members who already have a membership running past this one's end
  const renewed = await Subscription.find({
    status: "active",
    ...access,
    member: { $in: ending.map((s) => s.member?._id).filter(Boolean) },
  })
    .select("member endDate")
    .lean();
  const latestEnd = new Map();
  renewed.forEach((s) => {
    const key = String(s.member);
    if (!latestEnd.has(key) || s.endDate > latestEnd.get(key)) latestEnd.set(key, s.endDate);
  });

  const existing = await Notification.find({ subscription: { $in: ending.map((s) => s._id) } }, "subscription type").lean();
  const done = new Set(existing.map((n) => `${n.subscription}:${n.type}`));
  const paid = await paidBySubscription(ending.map((s) => s._id));

  const docs = [];
  ending.forEach((sub) => {
    if (!sub.member) return;
    if (latestEnd.get(String(sub.member._id)) > sub.endDate) return; // renewed
    const expired = sub.endDate <= now;
    const type = expired ? "membership_expired" : "membership_expiring";
    if (done.has(`${sub._id}:${type}`)) return;
    const balance = balanceOf(sub, paid.get(String(sub._id)));
    const plan = sub.planSnapshot?.name || "Membership";
    let description = expired ? `${plan} membership ended on ${fDay(sub.endDate)}` : `${plan} membership ends on ${fDay(sub.endDate)}`;
    if (balance > 0) description += ` (still owes ${balance} ${currency})`;
    docs.push({
      title: `${sub.member.firstName} ${sub.member.lastName}`,
      description,
      avatar: balance > 0 ? "/static/icons/ic_notification_credit.png" : "/static/icons/ic_notification_renew.png",
      member: sub.member._id,
      subscription: sub._id,
      type,
      createdAt: now,
      isUnRead: true,
    });
  });
  if (docs.length) await Notification.insertMany(docs);
};

exports.syncExpiredMemberships = async () => {
  const now = new Date();
  const settings = await Settings.get();
  const currency = settings.currency || "";
  await syncLegacyPayments(now, currency);
  await syncSubscriptions(now, currency, settings.expiryWarningDays ?? EXPIRY_WARNING_DAYS);
};

exports.EXPIRY_WARNING_DAYS = EXPIRY_WARNING_DAYS;
