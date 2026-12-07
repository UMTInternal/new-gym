// Coupons and referral offers applied when a membership is sold
const Coupon = require("../models/coupons");
const Subscription = require("../models/subscriptions");
const Settings = require("../models/settings");

const round2 = (n) => Math.round((n || 0) * 100) / 100;
const fail = (status, message) => Object.assign(new Error(message), { status });

const endOfDay = (d) => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
};

// Has the member held a membership before (as the holder)?
const hadMembership = (memberId) => Subscription.exists({ member: memberId });

// Check a code for a plan and member; returns { coupon, amount } or throws a 400 with the reason
exports.checkCoupon = async (code, plan, memberId, now = new Date()) => {
  const clean = String(code || "").trim().toUpperCase();
  if (!clean) throw fail(400, "Enter a coupon code");
  const coupon = await Coupon.findOne({ code: clean });
  if (!coupon || !coupon.isActive) throw fail(400, `The coupon ${clean} is not valid`);
  if (coupon.validFrom && now < coupon.validFrom) throw fail(400, `The coupon ${clean} is not valid yet`);
  if (coupon.validTo && now > endOfDay(coupon.validTo)) throw fail(400, `The coupon ${clean} has expired`);
  if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) throw fail(400, `The coupon ${clean} has been used up`);
  if (coupon.plans?.length && !coupon.plans.some((p) => String(p) === String(plan._id))) {
    throw fail(400, `The coupon ${clean} does not apply to the ${plan.name} plan`);
  }
  if (memberId) {
    if (coupon.newMembersOnly && (await hadMembership(memberId))) throw fail(400, `The coupon ${clean} is only for a first membership`);
    const used = await Subscription.countDocuments({ member: memberId, "coupon.code": clean });
    if (used >= (coupon.perMemberLimit || 1)) throw fail(400, `This member has already used the coupon ${clean}`);
  }
  const amount = coupon.type === "percent" ? round2((plan.price * coupon.value) / 100) : Math.min(coupon.value, plan.price);
  return { coupon, amount: round2(amount) };
};

// Count one use, unless the code was used up meanwhile (atomic)
exports.reserveCoupon = async (coupon) => {
  const filter = { _id: coupon._id };
  if (coupon.maxUses) filter.usedCount = { $lt: coupon.maxUses };
  const updated = await Coupon.findOneAndUpdate(filter, { $inc: { usedCount: 1 } });
  if (!updated) throw fail(400, `The coupon ${coupon.code} has been used up`);
};

exports.releaseCoupon = async (code) => {
  if (code) await Coupon.updateOne({ code, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } });
};

// Referral discount for a member's first membership: { referrer, percent, amount } or null
exports.referralOffer = async (member, plan) => {
  if (!member.referredBy) return null;
  const settings = await Settings.get();
  const percent = settings.referralDiscountPercent || 0;
  if (!(percent > 0) && !(settings.referralRewardDays > 0)) return null;
  if (await hadMembership(member._id)) return null;
  return { referrer: member.referredBy, percent, amount: round2((plan.price * percent) / 100) };
};
