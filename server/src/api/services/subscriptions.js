const mongoose = require("mongoose");
const Payment = require("../models/payments");
const { nextNumber, taxSplit } = require("./billing");

const DAY = 24 * 60 * 60 * 1000;

const round2 = (n) => Math.round(n * 100) / 100;

exports.startOfDay = (date = new Date()) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

exports.addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

// date + a plan duration (calendar months/years, so "1 month" from Jan 31 is Mar 3 like setMonth)
exports.addDuration = (date, value, unit) => {
  const d = new Date(date);
  if (unit === "day") d.setDate(d.getDate() + value);
  else if (unit === "week") d.setDate(d.getDate() + 7 * value);
  else if (unit === "year") d.setFullYear(d.getFullYear() + value);
  else d.setMonth(d.getMonth() + value);
  return d;
};

// Whole days between two dates (rounded, so DST shifts don't matter)
exports.daysBetween = (from, to) => Math.round((new Date(to) - new Date(from)) / DAY);

exports.currentFreeze = (sub, now = new Date()) =>
  (sub.freezes || []).find((f) => f.start <= now && now < f.end) || null;

exports.usedFreezeDays = (sub) =>
  (sub.freezes || []).reduce((sum, f) => sum + exports.daysBetween(f.start, f.end), 0);

// What the membership is right now:
// cancelled | changed (replaced by an upgrade/downgrade) | upcoming | expired | frozen | active
exports.statusOf = (sub, now = new Date()) => {
  if (sub.status === "cancelled") return "cancelled";
  if (sub.status === "changed") return "changed";
  if (sub.startDate > now) return "upcoming";
  if (sub.endDate <= now) return "expired";
  if (exports.currentFreeze(sub, now)) return "frozen";
  return "active";
};

// Still running in some form: can be frozen, extended, changed, transferred or cancelled
exports.isOpen = (sub, now = new Date()) => ["active", "frozen", "upcoming"].includes(exports.statusOf(sub, now));

// Before tax: price + carried-over balance - discount
exports.basePrice = (sub) => round2(Math.max(0, (sub.price || 0) + (sub.carriedIn || 0) - (sub.discount || 0)));

// Tax on a membership. The carried-over amount was already taxed on the previous membership.
exports.taxOf = (sub) => {
  const taxedPart = Math.max(0, (sub.price || 0) - Math.min(sub.discount || 0, sub.price || 0));
  return taxSplit(taxedPart, sub.taxRate, sub.taxInclusive !== false);
};

// Amount due for the membership (tax included)
exports.netPrice = (sub) => {
  const base = exports.basePrice(sub);
  return sub.taxRate && sub.taxInclusive === false ? round2(base + exports.taxOf(sub).tax) : base;
};

// subscriptionId -> total paid
// subscriptionId -> total paid, net of refunds
exports.paidBySubscription = async (ids) => {
  const rows = await Payment.aggregate([
    { $match: { subscription: { $in: ids.map((id) => new mongoose.Types.ObjectId(String(id))) } } },
    { $group: { _id: "$subscription", paid: { $sum: "$amount" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.paid]));
};

// subscriptionId -> total refunded (positive number)
exports.refundedBySubscription = async (ids) => {
  const rows = await Payment.aggregate([
    { $match: { subscription: { $in: ids.map((id) => new mongoose.Types.ObjectId(String(id))) }, type: "refund" } },
    { $group: { _id: "$subscription", refunded: { $sum: "$amount" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), -r.refunded]));
};

exports.balanceOf = (sub, paid) => (sub.balanceWaived ? 0 : round2(Math.max(0, exports.netPrice(sub) - (paid || 0))));

// The membership as the API returns it: stored fields plus derived state and money
exports.present = (sub, paidMap, now = new Date(), refundMap = new Map()) => {
  const obj = typeof sub.toObject === "function" ? sub.toObject() : { ...sub };
  const paid = round2(paidMap.get(String(sub._id)) || 0);
  const freeze = exports.currentFreeze(sub, now);
  const instalments = (obj.instalments || []).map((inst) => {
    const due = new Date(inst.dueDate);
    const paidInst = inst.paidAmount || 0;
    const isPaid = paidInst >= inst.amount - 0.001 || inst.status === "paid";
    let status = inst.status || "pending";
    if (isPaid) status = "paid";
    else if (due < exports.startOfDay(now)) status = "overdue";
    else if (paidInst > 0) status = "partial";
    return { ...inst, status, remaining: round2(Math.max(0, inst.amount - paidInst)) };
  });
  return {
    ...obj,
    instalments,
    state: exports.statusOf(sub, now),
    net: exports.netPrice(sub),
    tax: exports.taxOf(sub).tax,
    paid,
    refunded: round2(refundMap.get(String(sub._id)) || 0),
    balance: exports.balanceOf(sub, paid),
    usedFreezeDays: exports.usedFreezeDays(sub),
    currentFreeze: freeze,
    daysLeft: Math.max(0, Math.ceil((sub.endDate - Math.max(now, sub.startDate)) / DAY)),
    // session packages
    sessionsUsed: (sub.sessions || []).length,
    sessionsLeft: sub.sessionsTotal ? Math.max(0, sub.sessionsTotal - (sub.sessions || []).length) : null,
  };
};

exports.presentMany = async (subs, now = new Date()) => {
  const ids = subs.map((s) => s._id);
  const [paidMap, refundMap] = await Promise.all([exports.paidBySubscription(ids), exports.refundedBySubscription(ids)]);
  return subs.map((s) => exports.present(s, paidMap, now, refundMap));
};

// Put the membership's outstanding balance on its latest payment (credit) and zero the rest,
// so the existing "credit" totals, dashboard counts and notifications stay correct.
exports.syncCredit = async (sub) => {
  const payments = await Payment.find({ subscription: sub._id }).sort({ date: 1, _id: 1 });
  const paid = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const balance = exports.balanceOf(sub, paid);
  await Promise.all(
    payments.map((p, i) => {
      const credit = i === payments.length - 1 ? balance : 0;
      if (p.credit === credit) return null;
      p.credit = credit;
      return p.save();
    })
  );
  return { paid: round2(paid), balance };
};

// Record money received for a membership (amount may be 0 to register an unpaid sale)
exports.recordPayment = async (sub, { amount, date, method, gateway, referenceId, note, by, type = "payment" }) => {
  const value = round2(Number(amount) || 0);
  const payment = await Payment.create({
    type,
    receiptNo: await nextNumber(type === "refund" ? "creditNote" : "receipt"),
    amount: type === "refund" ? -Math.abs(value) : value,
    credit: 0,
    months: 0,
    member: sub.member,
    subscription: sub._id,
    plan: sub.plan,
    sportType: sub.sportType,
    method: method || "cash",
    gateway: gateway || "manual",
    referenceId: referenceId ? String(referenceId).trim() : undefined,
    note,
    recordedBy: by,
    date: date ? new Date(date) : new Date(),
  });
  if (type === "payment" && value > 0 && Array.isArray(sub.instalments) && sub.instalments.length > 0) {
    let left = value;
    const sorted = [...sub.instalments].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    for (const inst of sorted) {
      if (left <= 0) break;
      const owed = round2(Math.max(0, inst.amount - (inst.paidAmount || 0)));
      if (owed <= 0) continue;
      const apply = Math.min(owed, left);
      inst.paidAmount = round2((inst.paidAmount || 0) + apply);
      left = round2(left - apply);
      if (inst.paidAmount >= inst.amount - 0.001) {
        inst.status = "paid";
        inst.paidAt = payment.date;
      } else {
        inst.status = "partial";
      }
    }
    await sub.save();
  }
  await exports.syncCredit(sub);
  return Payment.findById(payment._id);
};

// Value left on a membership being replaced: what was paid minus what was used.
// Positive = credit towards the new plan, negative = unpaid amount to carry over.
exports.carryOver = (sub, paid, now = new Date()) => {
  const net = exports.netPrice(sub);
  const total = sub.endDate - sub.startDate;
  const used = Math.min(Math.max(now - sub.startDate, 0), total);
  const usedValue = total > 0 ? (net * used) / total : net;
  return round2(Math.min(paid, net) - usedValue);
};
