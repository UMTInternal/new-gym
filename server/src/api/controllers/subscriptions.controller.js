const mongoose = require("mongoose");
const Subscription = require("./../models/subscriptions");
const Plan = require("./../models/plans");
const Member = require("./../models/members");
const Payment = require("./../models/payments");
const Notification = require("./../models/notifications");
const sendError = require("./../utils/sendError");
const S = require("./../services/subscriptions");
const Settings = require("./../models/settings");
// the currency set in Gym settings, for messages and history notes
const currency = async () => (await Settings.get()).currency || "";
const { nextNumber } = require("./../services/billing");
const Trainer = require("./../models/trainers");
const { checkCoupon, reserveCoupon, releaseCoupon, referralOffer } = require("./../services/offers");

const MEMBER_FIELDS = "firstName lastName memberCode cin profilePic status phoneNumber";
const PLAN_FIELDS = "name category price durationValue durationUnit maxMembers maxFreezeDays sessions grantsAccess isActive";

// An error the client caused: sendError turns err.status into the HTTP status
const fail = (status, message) => Object.assign(new Error(message), { status });

const isId = (value) => mongoose.Types.ObjectId.isValid(String(value));

const parseDate = (value, fallback, label) => {
  if (value === undefined || value === null || value === "") return fallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw fail(400, `Invalid ${label}`);
  return d;
};

const parseAmount = (value, label, { required = false } = {}) => {
  if (value === undefined || value === null || value === "") {
    if (required) throw fail(400, `${label} is required`);
    return 0;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw fail(400, `${label} must be a positive number`);
  return Math.round(n * 100) / 100;
};

const parseDays = (value, max) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) throw fail(400, `Days must be a whole number between 1 and ${max}`);
  return n;
};

const fullName = (m) => `${m.firstName} ${m.lastName}`;

const populated = (query) =>
  query
    .populate("member", MEMBER_FIELDS)
    .populate("sharedWith", MEMBER_FIELDS)
    .populate("plan", PLAN_FIELDS)
    .populate("sportType", "name")
    .populate("trainer", "firstName lastName")
    .populate("sessions.trainer", "firstName lastName");

const sendOne = async (res, id, status = 200) => {
  const sub = await populated(Subscription.findById(id));
  const [presented] = await S.presentMany([sub]);
  res.status(status).send(presented);
};

const loadSub = async (id) => {
  if (!isId(id)) throw fail(400, `Invalid id: ${id}`);
  const sub = await Subscription.findById(id);
  if (!sub) throw fail(404, "Membership not found");
  return sub;
};

const requireOpen = (sub, action) => {
  if (!S.isOpen(sub)) {
    throw fail(400, `Only a running or upcoming membership can be ${action} (this one is ${S.statusOf(sub)})`);
  }
};

// A plan that can be sold right now
const loadPlan = async (id) => {
  if (!id) throw fail(400, "Choose a plan");
  if (!isId(id)) throw fail(400, `Invalid plan: ${id}`);
  const plan = await Plan.findById(id);
  if (!plan) throw fail(404, "Plan not found");
  if (!plan.isActive) throw fail(400, `The plan "${plan.name}" is no longer offered`);
  return plan;
};

const loadMember = async (id, label = "Member") => {
  if (!id) throw fail(400, `${label} is required`);
  if (!isId(id)) throw fail(400, `Invalid ${label.toLowerCase()}: ${id}`);
  const member = await Member.findById(id);
  if (!member) throw fail(404, `${label} not found`);
  if (member.status === "blocked") throw fail(400, `${fullName(member)} is suspended and cannot hold a membership`);
  return member;
};

// Couple / family memberships: the other members covered, within the plan's size
const resolveSharedWith = async (plan, holderId, ids = []) => {
  const unique = [...new Set((ids || []).map(String))].filter((id) => id !== String(holderId));
  if (unique.length > plan.maxMembers - 1) {
    throw fail(
      400,
      plan.maxMembers === 1
        ? `The plan "${plan.name}" is for one person only`
        : `The plan "${plan.name}" covers at most ${plan.maxMembers} people`
    );
  }
  const members = await Promise.all(unique.map((id) => loadMember(id, "Shared member")));
  return members.map((m) => m._id);
};

const checkTrial = async (plan, memberId) => {
  if (plan.category !== "trial") return;
  const had = await Subscription.exists({ member: memberId, "planSnapshot.category": "trial" });
  if (had) throw fail(409, "This member has already used a trial membership");
};

const discountFrom = (body, gross) => {
  let discount = parseAmount(body.discount, "Discount");
  if (body.discountPercent !== undefined && body.discountPercent !== "") {
    const pct = Number(body.discountPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) throw fail(400, "Discount percent must be between 0 and 100");
    discount += Math.round(gross * pct) / 100;
  }
  return discount;
};

// A new membership (not saved). Tax rules are copied from the settings at the time of sale.
const newSubscription = async ({ member, plan, startDate, sharedWith, discount, discountReason, carriedIn, origin, previous, notes, by, note, extra = {} }) => {
  const start = S.startOfDay(startDate);
  const settings = await Settings.get();
  return new Subscription({
    taxRate: settings.taxRate || 0,
    taxInclusive: settings.taxInclusive !== false,
    member,
    sharedWith,
    plan: plan._id,
    planSnapshot: {
      name: plan.name,
      category: plan.category,
      durationValue: plan.durationValue,
      durationUnit: plan.durationUnit,
      maxFreezeDays: plan.maxFreezeDays,
      sessions: plan.sessions || null,
      grantsAccess: plan.grantsAccess !== false,
    },
    sessionsTotal: plan.sessions || null,
    sportType: plan.sportType,
    startDate: start,
    endDate: S.addDuration(start, plan.durationValue, plan.durationUnit),
    price: plan.price,
    carriedIn: carriedIn || 0,
    discount: Math.min(discount || 0, plan.price + (carriedIn || 0)),
    discountReason,
    origin,
    previous,
    notes,
    createdBy: by,
    history: [{ action: origin === "new" ? "created" : origin, note, by }],
    ...extra,
  });
};

// Optional trainer for a package (personal training, classes)
const parseTrainer = async (id) => {
  if (!id) return undefined;
  if (!isId(id)) throw fail(400, `Invalid trainer: ${id}`);
  if (!(await Trainer.exists({ _id: id }))) throw fail(404, "Trainer not found");
  return id;
};

// Coupon and referral discounts on top of the manual discount. Returns the amount to add,
// the reasons for the invoice and what to store on the membership.
const prepareOffers = async (body, plan, member, origin) => {
  const reasons = [];
  let amount = 0;
  let coupon = null;
  let referral = null;
  if (body.couponCode) {
    coupon = await checkCoupon(body.couponCode, plan, member._id);
    amount += coupon.amount;
    reasons.push(`Coupon ${coupon.coupon.code}`);
  }
  if (origin === "new" && body.applyReferral !== false) {
    referral = await referralOffer(member, plan);
    if (referral?.amount > 0) {
      amount += referral.amount;
      reasons.push(`Referral discount ${referral.percent}%`);
    }
  }
  return {
    amount,
    reasons,
    coupon,
    referral,
    fields: {
      ...(coupon ? { coupon: { code: coupon.coupon.code, discount: coupon.amount } } : {}),
      ...(referral ? { referral: { referrer: referral.referrer, discount: referral.amount } } : {}),
    },
  };
};

// The referrer of a member's first membership gets free days on their running membership
const rewardReferrer = async (referral, member, by) => {
  const settings = await Settings.get();
  const days = settings.referralRewardDays || 0;
  const referrer = await Member.findById(referral.referrer).select("firstName lastName");
  if (!referrer) return;
  let description = `referred ${fullName(member)}`;
  if (days > 0) {
    const target = await Subscription.findOne({
      $or: [{ member: referrer._id }, { sharedWith: referrer._id }],
      status: "active",
      endDate: { $gt: new Date() },
      "planSnapshot.grantsAccess": { $ne: false },
    }).sort({ endDate: -1 });
    if (target) {
      target.endDate = S.addDays(target.endDate, days);
      target.history.push({ action: "extended", note: `+${days} days: referral reward for ${fullName(member)}`, by });
      await target.save();
      description += ` and got ${days} free days`;
    } else {
      description += `: give them ${days} free days on their next membership`;
    }
  }
  await Notification.create({
    title: fullName(referrer),
    description,
    avatar: "/static/icons/ic_notification_renew.png",
    member: referrer._id,
    type: "referral",
    createdAt: new Date(),
    isUnRead: true,
  });
};

// Save a sale: reserve the coupon, number the invoice, take the first payment, reward the referrer.
// Anything that fails undoes the sale.
const saveSale = async (sub, offers, payment, by, member) => {
  await sub.validate();
  if (offers.coupon) await reserveCoupon(offers.coupon.coupon);
  try {
    sub.invoiceNo = await nextNumber("invoice");
    await sub.save();
    await recordInitialPayment(sub, payment, by);
  } catch (err) {
    if (offers.coupon) await releaseCoupon(offers.coupon.coupon.code);
    if (!sub.isNew) await Subscription.deleteOne({ _id: sub._id }); // don't leave a half-made sale behind
    throw err;
  }
  if (offers.referral) await rewardReferrer(offers.referral, member, by).catch(() => {});
};

const sellExtras = async (body, offers) => ({
  ...offers.fields,
  trainer: await parseTrainer(body.trainer),
  autoRenew: body.autoRenew === true,
});

// The first payment that comes with a sale (body.payment = { amount, method, gateway, referenceId, date })
const recordInitialPayment = async (sub, payment = {}, by) => {
  const amount = parseAmount(payment.amount, "Amount paid");
  if (amount > S.netPrice(sub) + 0.001) throw fail(400, `Amount paid cannot exceed ${S.netPrice(sub)} ${await currency()}`);
  // record the sale even when nothing was paid yet, so the amount owed shows up as credit
  if (amount > 0 || S.netPrice(sub) > 0) {
    await S.recordPayment(sub, {
      amount,
      method: payment.method,
      gateway: payment.gateway,
      referenceId: payment.referenceId,
      date: payment.date,
      by,
      note: payment.note,
    });
  }
};

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/subscriptions?member=<id>&state=active
exports.list = handle(async (req, res) => {
  const filter = {};
  if (req.query.member) {
    if (!isId(req.query.member)) throw fail(400, "Invalid member");
    filter.$or = [{ member: req.query.member }, { sharedWith: req.query.member }];
  }
  const subs = await populated(Subscription.find(filter).sort({ startDate: -1, createdAt: -1 }));
  let out = await S.presentMany(subs);
  if (req.query.state) out = out.filter((s) => s.state === req.query.state);
  res.send(out);
});

exports.get = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  await sendOne(res, sub._id);
});

// POST /api/subscriptions { member, plan, startDate?, sharedWith?, discount?, discountPercent?,
//                           discountReason?, notes?, payment?: { amount, method, date } }
exports.create = handle(async (req, res) => {
  const member = await loadMember(req.body.member);
  const plan = await loadPlan(req.body.plan);
  await checkTrial(plan, member._id);
  const sharedWith = await resolveSharedWith(plan, member._id, req.body.sharedWith);
  const offers = await prepareOffers(req.body, plan, member, "new");
  const sub = await newSubscription({
    member: member._id,
    plan,
    startDate: parseDate(req.body.startDate, new Date(), "start date"),
    sharedWith,
    discount: discountFrom(req.body, plan.price) + offers.amount,
    discountReason: [req.body.discountReason, ...offers.reasons].filter(Boolean).join("; "),
    origin: "new",
    notes: req.body.notes,
    by: req.userId,
    extra: await sellExtras(req.body, offers),
  });
  await saveSale(sub, offers, req.body.payment, req.userId, member);
  await sendOne(res, sub._id, 201);
});

// POST /api/subscriptions/:id/payments { amount, method?, gateway?, referenceId?, date?, note? }
exports.addPayment = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  const amount = parseAmount(req.body.amount, "Amount", { required: true });
  if (!(amount > 0)) throw fail(400, "Amount must be more than 0");
  const paid = (await S.paidBySubscription([sub._id])).get(String(sub._id)) || 0;
  const balance = S.balanceOf(sub, paid);
  if (amount > balance + 0.001) {
    throw fail(400, balance > 0 ? `Amount exceeds the balance of ${balance} ${await currency()}` : "This membership is already paid in full");
  }
  await S.recordPayment(sub, { ...req.body, amount, by: req.userId });
  sub.history.push({ action: "payment", note: `${amount} ${await currency()} received`, by: req.userId });
  await sub.save();
  await sendOne(res, sub._id, 201);
});

// POST /api/subscriptions/:id/instalments { count?, firstDueDate?, intervalDays?, instalments?: [{ dueDate, amount, note? }] }
exports.setInstalments = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  const paid = (await S.paidBySubscription([sub._id])).get(String(sub._id)) || 0;
  const balance = S.balanceOf(sub, paid);
  if (balance <= 0) throw fail(400, "This membership has no remaining balance for instalments");

  let items = [];
  if (Array.isArray(req.body.instalments) && req.body.instalments.length > 0) {
    items = req.body.instalments.map((row, idx) => {
      const dueDate = parseDate(row.dueDate, null, `instalment #${idx + 1} due date`);
      if (!dueDate) throw fail(400, `Instalment #${idx + 1} due date is required`);
      const amount = parseAmount(row.amount, `Instalment #${idx + 1} amount`, { required: true });
      if (!(amount > 0)) throw fail(400, "Each instalment must be greater than 0");
      return { dueDate, amount, paidAmount: 0, status: "pending", note: String(row.note || "").trim() };
    });
    const sum = Math.round(items.reduce((s, x) => s + x.amount, 0) * 100) / 100;
    if (Math.abs(sum - balance) > 0.05) {
      throw fail(400, `Instalment total (${sum}) must match the remaining balance (${balance})`);
    }
  } else {
    const count = Number(req.body.count);
    if (!Number.isInteger(count) || count < 2 || count > 24) throw fail(400, "Choose between 2 and 24 instalments");
    const first = parseDate(req.body.firstDueDate, S.addDays(new Date(), 30), "first due date");
    const interval = Math.max(1, Math.min(90, parseInt(req.body.intervalDays, 10) || 30));
    const each = Math.floor((balance / count) * 100) / 100;
    let allocated = 0;
    for (let i = 0; i < count; i++) {
      const amount = i === count - 1 ? Math.round((balance - allocated) * 100) / 100 : each;
      allocated = Math.round((allocated + amount) * 100) / 100;
      items.push({
        dueDate: S.addDays(first, i * interval),
        amount,
        paidAmount: 0,
        status: "pending",
        note: `Instalment ${i + 1} of ${count}`,
      });
    }
  }

  sub.instalments = items;
  sub.history.push({ action: "instalments", note: `Scheduled ${items.length} instalments for balance ${balance} ${await currency()}`, by: req.userId });
  await sub.save();
  await sendOne(res, sub._id);
});

// POST /api/subscriptions/:id/renew { plan?, startDate?, sharedWith?, discount..., payment? }
// Starts the next period when the current one ends (or today if it already ended)
exports.renew = handle(async (req, res) => {
  const old = await loadSub(req.params.id);
  if (old.status === "changed") throw fail(400, "This membership was replaced by a plan change; renew the new one");
  const member = await loadMember(old.member);
  const plan = await loadPlan(req.body.plan || old.plan);
  await checkTrial(plan, member._id);
  const now = new Date();
  const defaultStart = old.status === "active" && old.endDate > now ? old.endDate : now;
  const sharedWith = await resolveSharedWith(plan, member._id, req.body.sharedWith ?? old.sharedWith);
  const offers = await prepareOffers(req.body, plan, member, "renewal");
  const sub = await newSubscription({
    member: member._id,
    plan,
    startDate: parseDate(req.body.startDate, defaultStart, "start date"),
    sharedWith,
    discount: discountFrom(req.body, plan.price) + offers.amount,
    discountReason: [req.body.discountReason, ...offers.reasons].filter(Boolean).join("; "),
    origin: "renewal",
    previous: old._id,
    notes: req.body.notes,
    by: req.userId,
    note: `Renewal of ${old.planSnapshot?.name || "membership"}`,
    extra: await sellExtras({ trainer: old.trainer, autoRenew: old.autoRenew, ...req.body }, offers),
  });
  await saveSale(sub, offers, req.body.payment, req.userId, member);
  // the new period carries the auto-renewal on
  if (old.autoRenew) old.autoRenew = false;
  old.history.push({ action: "renewed", note: `Renewed as ${plan.name} from ${sub.startDate.toDateString()}`, by: req.userId });
  await old.save();
  await sendOne(res, sub._id, 201);
});

// POST /api/subscriptions/:id/change-plan { plan, discount?, discountReason?, payment?, note? }
// Upgrade / downgrade from today: what was paid for the unused days becomes a credit on the
// new membership; an unpaid amount for the days already used is carried over.
exports.changePlan = handle(async (req, res) => {
  const old = await loadSub(req.params.id);
  requireOpen(old, "changed");
  const plan = await loadPlan(req.body.plan);
  if (String(plan._id) === String(old.plan)) throw fail(400, "Choose a different plan (use renew or extend for the same plan)");
  const member = await loadMember(old.member);
  const sharedWith = await resolveSharedWith(plan, member._id, req.body.sharedWith ?? old.sharedWith.slice(0, plan.maxMembers - 1));

  const now = new Date();
  const paid = (await S.paidBySubscription([old._id])).get(String(old._id)) || 0;
  const carry = S.carryOver(old, paid, now);
  const credit = Math.max(0, carry);
  const carriedIn = Math.max(0, -carry);
  const origin = plan.price >= old.price ? "upgrade" : "downgrade";
  const offers = await prepareOffers(req.body, plan, member, origin);
  const extra = discountFrom(req.body, plan.price) + offers.amount;
  const notes = [];
  if (credit > 0) notes.push(`${credit} ${await currency()} credit from ${old.planSnapshot?.name}`);
  if (carriedIn > 0) notes.push(`${carriedIn} ${await currency()} unpaid carried over from ${old.planSnapshot?.name}`);
  const unusedCredit = Math.max(0, credit + extra - (plan.price + carriedIn));
  if (unusedCredit > 0) notes.push(`${Math.round(unusedCredit * 100) / 100} ${await currency()} credit exceeds the new price and is not applied`);

  const sub = await newSubscription({
    member: member._id,
    plan,
    startDate: now,
    sharedWith,
    discount: credit + extra,
    discountReason: [credit > 0 ? "Credit from previous plan" : null, req.body.discountReason, ...offers.reasons].filter(Boolean).join("; "),
    carriedIn,
    origin,
    previous: old._id,
    notes: req.body.note,
    by: req.userId,
    note: [`From ${old.planSnapshot?.name}`, ...notes].join(". "),
    extra: await sellExtras({ trainer: old.trainer, autoRenew: old.autoRenew, ...req.body }, offers),
  });
  await saveSale(sub, offers, req.body.payment, req.userId, member);
  old.autoRenew = false;

  old.status = "changed";
  old.endedAt = now;
  old.balanceWaived = true; // its balance moved to the new membership
  old.history.push({ action: origin === "upgrade" ? "upgraded" : "downgraded", note: `Changed to ${plan.name}. ${notes.join(". ")}`.trim(), by: req.userId });
  await old.save();
  await S.syncCredit(old);
  await sendOne(res, sub._id, 201);
});

// POST /api/subscriptions/:id/extend { days, reason? }  (goodwill days, compensation...)
exports.extend = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  if (["cancelled", "changed"].includes(sub.status)) throw fail(400, `A ${sub.status} membership cannot be extended`);
  const days = parseDays(req.body.days, 3650);
  sub.endDate = S.addDays(sub.endDate, days);
  sub.history.push({ action: "extended", note: `+${days} day${days === 1 ? "" : "s"}${req.body.reason ? `: ${req.body.reason}` : ""}`, by: req.userId });
  await sub.save();
  await sendOne(res, sub._id);
});

// POST /api/subscriptions/:id/freeze { days, startDate?, reason? }
// The member can't use the gym during the freeze and the end date moves back by the same days.
exports.freeze = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  requireOpen(sub, "frozen");
  const days = parseDays(req.body.days, 365);
  const today = S.startOfDay();
  const start = S.startOfDay(parseDate(req.body.startDate, today, "freeze start date"));
  if (start < today) throw fail(400, "A freeze cannot start in the past");
  if (start >= sub.endDate) throw fail(400, "The freeze must start before the membership ends");
  if (start < S.startOfDay(sub.startDate)) throw fail(400, "The freeze cannot start before the membership starts");

  const allowed = sub.planSnapshot?.maxFreezeDays;
  const used = S.usedFreezeDays(sub);
  if (allowed === 0) throw fail(400, `The plan "${sub.planSnapshot.name}" does not allow freezing`);
  if (typeof allowed === "number" && used + days > allowed) {
    throw fail(400, `Only ${Math.max(0, allowed - used)} freeze day(s) left on this membership (plan allows ${allowed})`);
  }
  const end = S.addDays(start, days);
  if (sub.freezes.some((f) => f.start < end && start < f.end)) throw fail(400, "This overlaps an existing freeze");

  sub.freezes.push({ start, end, reason: req.body.reason });
  sub.endDate = S.addDays(sub.endDate, days);
  sub.history.push({
    action: "frozen",
    note: `${days} day${days === 1 ? "" : "s"} from ${start.toDateString()}${req.body.reason ? `: ${req.body.reason}` : ""}`,
    by: req.userId,
  });
  await sub.save();
  await sendOne(res, sub._id);
});

// POST /api/subscriptions/:id/unfreeze  -> ends the current (or cancels the next) freeze today;
// the unused freeze days are taken off the end date again.
exports.unfreeze = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  const now = new Date();
  const freeze = sub.freezes.filter((f) => f.end > now).sort((a, b) => a.start - b.start)[0];
  if (!freeze) throw fail(400, "This membership has no current or planned freeze");
  const today = S.startOfDay(now);
  const cut = freeze.start > today ? freeze.start : today;
  const removed = S.daysBetween(cut, freeze.end);
  if (cut <= freeze.start) sub.freezes.pull(freeze._id);
  else freeze.end = cut;
  sub.endDate = S.addDays(sub.endDate, -removed);
  sub.history.push({ action: "unfrozen", note: `${removed} unused freeze day${removed === 1 ? "" : "s"} returned`, by: req.userId });
  await sub.save();
  await sendOne(res, sub._id);
});

// POST /api/subscriptions/:id/cancel { reason?, waiveBalance? }
exports.cancel = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  requireOpen(sub, "cancelled");
  sub.status = "cancelled";
  sub.endedAt = new Date();
  sub.cancelReason = req.body.reason;
  if (req.body.waiveBalance) sub.balanceWaived = true;
  sub.history.push({
    action: "cancelled",
    note: [req.body.reason, req.body.waiveBalance ? "remaining balance waived" : null].filter(Boolean).join("; "),
    by: req.userId,
  });
  await sub.save();
  await S.syncCredit(sub);
  await sendOne(res, sub._id);
});

// POST /api/subscriptions/:id/transfer { toMember, reason? }
// Hands the rest of the membership to another member (payments stay with the payer).
exports.transfer = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  requireOpen(sub, "transferred");
  const to = await loadMember(req.body.toMember, "Member to transfer to");
  if (String(to._id) === String(sub.member)) throw fail(400, "The membership already belongs to this member");
  const from = await Member.findById(sub.member).select("firstName lastName");
  sub.member = to._id;
  sub.sharedWith = sub.sharedWith.filter((id) => String(id) !== String(to._id));
  sub.history.push({
    action: "transferred",
    note: `From ${from ? fullName(from) : "a deleted member"} to ${fullName(to)}${req.body.reason ? `: ${req.body.reason}` : ""}`,
    by: req.userId,
  });
  await sub.save();
  await sendOne(res, sub._id);
});

// POST /api/subscriptions/:id/refund { amount, method?, reason? }
// Money given back on a cancelled membership: recorded as a negative payment with a credit-note number.
exports.refund = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  if (sub.status !== "cancelled") throw fail(400, "Cancel the membership before refunding it");
  const amount = parseAmount(req.body.amount, "Amount", { required: true });
  if (!(amount > 0)) throw fail(400, "Amount must be more than 0");
  const paid = (await S.paidBySubscription([sub._id])).get(String(sub._id)) || 0;
  if (amount > paid + 0.001) throw fail(400, paid > 0 ? `At most ${paid} can be refunded` : "Nothing was paid on this membership");
  sub.balanceWaived = true; // nothing is owed on a refunded membership
  await S.recordPayment(sub, { amount, type: "refund", method: req.body.method, note: req.body.reason, by: req.userId });
  sub.history.push({ action: "refunded", note: `${amount} refunded${req.body.reason ? `: ${req.body.reason}` : ""}`, by: req.userId });
  await sub.save();
  await S.syncCredit(sub);
  await sendOne(res, sub._id, 201);
});

// DELETE /api/subscriptions/:id  (admin: remove a membership entered by mistake, with its payments)
exports.remove = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  await releaseCoupon(sub.coupon?.code); // a sale entered by mistake gives the coupon use back
  await Payment.deleteMany({ subscription: sub._id });
  await Notification.deleteMany({ subscription: sub._id });
  await Subscription.updateMany({ previous: sub._id }, { $unset: { previous: 1 } });
  await Subscription.deleteOne({ _id: sub._id });
  res.send({ message: "deleted" });
});

// ---------------------------------------------------------------------------
// Session packages (personal training, class packs)

// POST /api/subscriptions/:id/sessions { date?, note?, trainer? }  -> uses one session
exports.useSession = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  if (!sub.sessionsTotal) throw fail(400, "This membership is not a session package");
  const state = S.statusOf(sub);
  if (state !== "active") throw fail(400, `Sessions can only be used on an active package (this one is ${state})`);
  if (sub.sessions.length >= sub.sessionsTotal) throw fail(400, `All ${sub.sessionsTotal} sessions have been used`);
  const date = parseDate(req.body.date, new Date(), "session date");
  if (date > new Date(Date.now() + 60000)) throw fail(400, "A session cannot be logged in the future");
  sub.sessions.push({
    date,
    note: req.body.note,
    trainer: (await parseTrainer(req.body.trainer)) || sub.trainer,
    by: req.userId,
    byName: req.user?.username,
  });
  sub.history.push({ action: "session", note: `Session ${sub.sessions.length} of ${sub.sessionsTotal}${req.body.note ? `: ${req.body.note}` : ""}`, by: req.userId });
  await sub.save();
  await sendOne(res, sub._id, 201);
});

// DELETE /api/subscriptions/:id/sessions/:sessionId  -> a session logged by mistake
exports.removeSession = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  const session = sub.sessions.id(req.params.sessionId);
  if (!session) throw fail(404, "Session not found");
  if (session.trainingSession) throw fail(400, "This session came from a booked training session; reopen that session instead");
  sub.sessions.pull(session._id);
  sub.history.push({ action: "session removed", note: `Session of ${session.date.toDateString()} removed`, by: req.userId });
  await sub.save();
  await sendOne(res, sub._id);
});

// PATCH /api/subscriptions/:id { autoRenew?, trainer?, notes? }
exports.update = handle(async (req, res) => {
  const sub = await loadSub(req.params.id);
  if ("autoRenew" in req.body) {
    const on = req.body.autoRenew === true;
    if (on && !S.isOpen(sub)) throw fail(400, "Only a running or upcoming membership can renew automatically");
    if (on !== sub.autoRenew) sub.history.push({ action: on ? "auto-renew on" : "auto-renew off", by: req.userId });
    sub.autoRenew = on;
  }
  if ("trainer" in req.body) sub.trainer = (await parseTrainer(req.body.trainer)) || null;
  if ("notes" in req.body) sub.notes = req.body.notes;
  await sub.save();
  await sendOne(res, sub._id);
});

// ---------------------------------------------------------------------------
// Automatic renewal: a day before a membership with autoRenew ends, the next period is created
// on the same plan with its invoice (owed until paid). Runs from the scheduler; also on demand.

exports.runAutoRenewals = async (now = new Date()) => {
  const due = await Subscription.find({ status: "active", autoRenew: true, endDate: { $gt: S.addDays(now, -30), $lte: S.addDays(now, 1) } }); // catch up after downtime, not forever
  const cur = await currency();
  const results = { renewed: 0, stopped: 0 };
  // eslint-disable-next-line no-restricted-syntax
  for (const old of due) {
    // eslint-disable-next-line no-await-in-loop
    if (await Subscription.exists({ previous: old._id })) {
      old.autoRenew = false; // already renewed by hand
      // eslint-disable-next-line no-await-in-loop
      await old.save();
      // eslint-disable-next-line no-continue
      continue;
    }
    try {
      /* eslint-disable no-await-in-loop */
      const member = await loadMember(old.member);
      const plan = await loadPlan(old.plan);
      const sharedWith = await resolveSharedWith(plan, member._id, old.sharedWith);
      const sub = await newSubscription({
        member: member._id,
        plan,
        startDate: old.endDate,
        sharedWith,
        discount: 0,
        origin: "renewal",
        previous: old._id,
        note: `Renewed automatically from ${old.planSnapshot?.name || "membership"}`,
        extra: { autoRenew: true, trainer: old.trainer },
      });
      await saveSale(sub, { amount: 0 }, {}, null, member);
      old.autoRenew = false;
      old.history.push({ action: "renewed", note: `Renewed automatically as ${plan.name} from ${sub.startDate.toDateString()}` });
      await old.save();
      const net = S.netPrice(sub);
      await Notification.create({
        title: fullName(member),
        description: `${plan.name} renewed automatically from ${sub.startDate.toDateString()}${net > 0 ? ` (${net} ${cur} to pay)` : ""}`,
        avatar: "/static/icons/ic_notification_renew.png",
        member: member._id,
        subscription: sub._id,
        type: "auto_renewed",
        createdAt: now,
        isUnRead: true,
      });
      results.renewed += 1;
    } catch (err) {
      // the plan was retired, the member suspended or deleted...: stop renewing and tell the staff
      old.autoRenew = false;
      old.history.push({ action: "auto-renew off", note: `Could not renew automatically: ${err.message}` });
      await old.save();
      await Notification.create({
        title: "Automatic renewal failed",
        description: `${old.planSnapshot?.name || "Membership"}: ${err.message}`,
        avatar: "/static/icons/ic_notification_credit.png",
        member: old.member,
        subscription: old._id,
        type: "auto_renew_failed",
        createdAt: now,
        isUnRead: true,
      });
      results.stopped += 1;
      /* eslint-enable no-await-in-loop */
    }
  }
  return results;
};

// POST /api/subscriptions/auto-renew/run  -> run the automatic renewals now
exports.autoRenewNow = handle(async (req, res) => {
  res.send(await exports.runAutoRenewals());
});
