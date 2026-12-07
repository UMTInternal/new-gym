// Member app: logins for members (made by staff) and the member's own read-only portal.
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const db = require("../models/auth");
const Member = require("../models/members");
const Subscription = require("../models/subscriptions");
const Payment = require("../models/payments");
const Attendance = require("../models/attendance");
const Settings = require("../models/settings");
const S = require("../services/subscriptions");
const { dayString, membershipExpiries, membershipOf } = require("../services/memberStatus");
const { MEMBER_ROLE } = require("../../config/permissions");
const billing = require("./billing.controller");
const sendError = require("../utils/sendError");
const access = require("../services/access");
const { qrSvg } = require("./members.controller");
const TrainingSession = require("../models/trainingSessions");
const Notification = require("../models/notifications");
const Trainer = require("../models/trainers");
const ClassBooking = require("../models/classBookings");
const DietPlan = require("../models/dietPlans");
const Plan = require("../models/plans");
const SupportTicket = require("../models/supportTickets");
const { SurveyFeedback } = require("../models/campaigns");
const { nextNumber } = require("../services/billing");
const classesService = require("../services/classes");
const nutritionService = require("../services/nutrition");
const nutritionController = require("./nutrition.controller");

const User = db.user;
const Role = db.role;

const fail = (status, message) => Object.assign(new Error(message), { status });
const isId = (id) => mongoose.Types.ObjectId.isValid(String(id));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const loadMember = async (id) => {
  if (!isId(id)) throw fail(400, "Invalid member");
  const member = await Member.findById(id).select("firstName lastName email");
  if (!member) throw fail(404, "Member not found");
  return member;
};

const loginOf = (user) => (user ? { _id: user._id, username: user.username, email: user.email || "" } : null);

// ---------------------------------------------------------------------------
// Staff side: /api/member-logins/:memberId

// GET -> the member's login, or null
exports.getLogin = async (req, res) => {
  try {
    const member = await loadMember(req.params.memberId);
    res.json(loginOf(await User.findOne({ member: member._id })));
  } catch (err) {
    sendError(res, err);
  }
};

// POST { username, password, email? }  -> lets the member sign in to the member app
exports.createLogin = async (req, res) => {
  try {
    const member = await loadMember(req.params.memberId);
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    const email = String(req.body.email ?? member.email ?? "").trim().toLowerCase();
    if (username.length < 3) throw fail(400, "Username must be at least 3 characters");
    if (password.length < 6) throw fail(400, "Password must be at least 6 characters");
    if (email && !EMAIL.test(email)) throw fail(400, "Please enter a valid email address");
    if (await User.exists({ member: member._id })) throw fail(409, "This member already has a login");
    if (await User.exists({ username })) throw fail(409, "This username is already in use");
    if (email && (await User.exists({ email }))) throw fail(409, "This email is already used by another login");
    const role = await Role.findOne({ name: MEMBER_ROLE });
    if (!role) throw fail(500, "The member role is missing; restart the server to create it");
    const user = await User.create({
      username,
      email: email || undefined,
      password: bcrypt.hashSync(password, 8),
      roles: [role._id],
      member: member._id,
    });
    res.status(201).send(loginOf(user));
  } catch (err) {
    sendError(res, err);
  }
};

// PATCH { password }  -> set a new password (the member forgot theirs)
exports.resetPassword = async (req, res) => {
  try {
    const member = await loadMember(req.params.memberId);
    const password = String(req.body.password || "");
    if (password.length < 6) throw fail(400, "Password must be at least 6 characters");
    const user = await User.findOne({ member: member._id });
    if (!user) throw fail(404, "This member has no login");
    user.password = bcrypt.hashSync(password, 8);
    await user.save();
    res.send(loginOf(user));
  } catch (err) {
    sendError(res, err);
  }
};

// DELETE -> the member can no longer sign in
exports.removeLogin = async (req, res) => {
  try {
    const member = await loadMember(req.params.memberId);
    const result = await User.deleteOne({ member: member._id });
    if (!result.deletedCount) throw fail(404, "This member has no login");
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};

// ---------------------------------------------------------------------------
// Member side: /api/portal (the logged-in member only ever sees their own records)

const MEMBER_FIELDS =
  "memberCode firstName lastName email phoneNumber profilePic status blockedReason fitnessGoals goalNotes goalTargets dietary nutritionist measurements createdAt cardIssuedAt trainer branch loyaltyPoints loyaltyHistory workoutPlan aiConsent";

const SESSION_FIELDS = "trainer kind start end location notes status summary cancelReason cancelledByMember charged feedback";

// Everything the member app shows for one member (also what the member's AI assistant knows)
const overviewData = async (memberId) => {
  const member = await Member.findById(memberId).select(MEMBER_FIELDS).lean();
  if (!member) throw fail(404, "Your member record was not found. Please contact the gym.");

  const since = new Date();
  since.setDate(since.getDate() - 89);
  const monthStart = new Date();
  monthStart.setDate(1);

  const [subs, payments, visits, total, thisMonth, expiries, gym, trainer, upcoming, pastSessions, activePlans, notifications] = await Promise.all([
    Subscription.find({ $or: [{ member: memberId }, { sharedWith: memberId }] })
      .sort({ startDate: -1, createdAt: -1 })
      .populate("member", "firstName lastName")
      .populate("sharedWith", "firstName lastName"),
    Payment.find({ member: memberId }).sort({ date: -1 }).populate("subscription", "planSnapshot").populate("plan", "name").lean(),
    Attendance.find({ member: memberId, date: { $gte: dayString(since) } }).sort({ date: -1 }).select("date checkIn checkOut events method").lean(),
    Attendance.countDocuments({ member: memberId }),
    Attendance.countDocuments({ member: memberId, date: { $gte: dayString(monthStart) } }),
    membershipExpiries([memberId]),
    Settings.get(),
    member.trainer ? Trainer.findById(member.trainer).select("firstName lastName profilePic phoneNumber skills bio").lean() : null,
    TrainingSession.find({ member: memberId, status: "scheduled", end: { $gte: new Date() } })
      .sort({ start: 1 })
      .limit(20)
      .select(SESSION_FIELDS)
      .populate("trainer", "firstName lastName profilePic")
      .lean(),
    TrainingSession.find({ member: memberId, $or: [{ status: { $ne: "scheduled" } }, { end: { $lt: new Date() } }] })
      .sort({ start: -1 })
      .limit(15)
      .select(SESSION_FIELDS)
      .populate("trainer", "firstName lastName profilePic")
      .lean(),
    Plan.find({ isActive: true }).select("name category price durationValue durationUnit description").sort({ price: 1 }).lean(),
    Notification.find({ member: memberId }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);

  const memberships = (await S.presentMany(subs)).map((s) => ({
    _id: s._id,
    plan: s.planSnapshot?.name || "Membership",
    category: s.planSnapshot?.category,
    startDate: s.startDate,
    endDate: s.endDate,
    state: s.state,
    daysLeft: s.daysLeft,
    net: s.net,
    paid: s.paid,
    balance: s.balance,
    invoiceNo: s.invoiceNo,
    sessionsTotal: s.sessionsTotal || null,
    sessionsUsed: s.sessionsUsed,
    maxFreezeDays: s.planSnapshot?.maxFreezeDays,
    usedFreezeDays: s.usedFreezeDays,
    currentFreeze: s.currentFreeze ? { start: s.currentFreeze.start, end: s.currentFreeze.end } : null,
    holder: String(s.member?._id || s.member) === String(memberId),
    sharedWith: [s.member, ...(s.sharedWith || [])]
      .filter((m) => m && String(m._id) !== String(memberId))
      .map((m) => `${m.firstName || ""} ${m.lastName || ""}`.trim()),
  }));

  const { measurements = [], trainer: trainerId, ...profile } = member;
  return {
    trainer,
    sessions: { upcoming, past: pastSessions, cancelHours: gym.sessionCancelHours ?? 12 },
    member: {
      ...profile,
      measurements: [...measurements].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 12),
    },
    membership: membershipOf(expiries, memberId),
    owed: Math.round(memberships.filter((m) => m.holder).reduce((sum, m) => sum + (m.balance || 0), 0) * 100) / 100,
    memberships,
    payments: payments.map((p) => ({
      _id: p._id,
      date: p.date,
      amount: p.amount,
      type: p.type,
      method: p.method,
      receiptNo: p.receiptNo,
      for: p.subscription?.planSnapshot?.name || p.plan?.name || "",
    })),
    attendance: {
      total,
      thisMonth,
      last30: visits.filter((v) => v.date >= dayString(new Date(Date.now() - 29 * 864e5))).length,
      lastVisit: visits[0]?.date || null,
      visits,
    },
    gym: { gymName: gym.gymName, phone: gym.phone, email: gym.email, address: gym.address, currency: gym.currency },
    // self check-in from the app
    checkIn: {
      enabled: Boolean(gym.selfCheckIn),
      needsCode: Boolean(gym.selfCheckInCode),
      inside: Boolean(visits[0] && visits[0].date === dayString() && visits[0].checkIn && !visits[0].checkOut),
    },
    plans: activePlans,
    notifications,
  };
};
exports.overviewData = overviewData;

// GET /api/portal  -> everything the member app shows
exports.overview = async (req, res) => {
  try {
    res.send(await overviewData(req.user.member));
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/portal/invoices/:id/pdf  -> only for the member's own (or shared) memberships
exports.invoicePdf = async (req, res) => {
  try {
    const memberId = req.user.member;
    if (!isId(req.params.id)) throw fail(400, "Invalid id");
    const mine = await Subscription.exists({ _id: req.params.id, $or: [{ member: memberId }, { sharedWith: memberId }] });
    if (!mine) throw fail(404, "Invoice not found");
    return billing.invoicePdf(req, res);
  } catch (err) {
    return sendError(res, err);
  }
};

// GET /api/portal/receipts/:id/pdf  -> only for the member's own payments
exports.receiptPdf = async (req, res) => {
  try {
    if (!isId(req.params.id)) throw fail(400, "Invalid id");
    const mine = await Payment.exists({ _id: req.params.id, member: req.user.member });
    if (!mine) throw fail(404, "Receipt not found");
    return billing.receiptPdf(req, res);
  } catch (err) {
    return sendError(res, err);
  }
};

// ---------------------------------------------------------------------------
// Digital membership card and self check-in

// GET /api/portal/card/qr  -> the member's QR code (SVG) to show at the entrance
exports.cardQr = async (req, res) => {
  try {
    const member = await Member.findById(req.user.member).select("+cardToken");
    if (!member) throw fail(404, "Your member record was not found. Please contact the gym.");
    if (!member.cardToken) {
      member.cardToken = Member.newCardToken();
      member.cardIssuedAt = new Date();
      await member.save();
    }
    res.set({ "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
    res.send(await qrSvg(member));
  } catch (err) {
    sendError(res, err);
  }
};

const selfMember = async (req) => {
  const settings = await Settings.get();
  if (!settings.selfCheckIn) throw fail(403, "Check-in from the app is not available at this gym. Show your card at the desk.");
  const member = await Member.findById(req.user.member).select(access.MEMBER_FIELDS);
  if (!member) throw fail(404, "Your member record was not found. Please contact the gym.");
  return { member, settings };
};

const refusal = (res, err) =>
  err.code && typeof err.code === "string" ? res.status(err.status || 400).send({ message: err.message, code: err.code }) : sendError(res, err);

// POST /api/portal/check-in { code? }  -> the code shown at the desk, when the gym asks for one
exports.selfCheckIn = async (req, res) => {
  try {
    const { member, settings } = await selfMember(req);
    const expected = String(settings.selfCheckInCode || "").trim().toLowerCase();
    if (expected && String(req.body.code || "").trim().toLowerCase() !== expected) {
      throw fail(400, "Wrong check-in code. Use the code shown at the desk.");
    }
    const result = await access.enter(member, { method: "app" });
    res.status(201).send({ checkIn: result.attendance.checkIn, reentry: result.reentry, membership: result.membership });
  } catch (err) {
    refusal(res, err);
  }
};

// POST /api/portal/check-out
exports.selfCheckOut = async (req, res) => {
  try {
    const { member } = await selfMember(req);
    if (!(await access.isInside(member._id))) throw fail(400, "You are not checked in");
    const result = await access.leave(member, { method: "app" });
    res.send({ checkOut: result.attendance.checkOut });
  } catch (err) {
    refusal(res, err);
  }
};

// ---------------------------------------------------------------------------
// Training sessions from the member app

const ownSession = async (req) => {
  if (!mongoose.Types.ObjectId.isValid(String(req.params.id))) throw fail(404, "Session not found");
  const session = await TrainingSession.findOne({ _id: req.params.id, member: req.user.member });
  if (!session) throw fail(404, "Session not found");
  return session;
};

// POST /api/portal/sessions/:id/cancel { reason }  -> up to the gym's cut-off before it starts
exports.cancelSession = async (req, res) => {
  try {
    const session = await ownSession(req);
    if (session.status !== "scheduled") throw fail(400, "This session is not scheduled");
    const hours = (await Settings.get()).sessionCancelHours ?? 12;
    if (session.start - Date.now() < hours * 3600000) {
      throw fail(400, `Sessions can be cancelled in the app up to ${hours} hours before they start. Please call the gym.`);
    }
    const reason = String(req.body.reason || "").trim() || "Cancelled by the member";
    Object.assign(session, { status: "cancelled", cancelReason: reason, cancelledAt: new Date(), cancelledByMember: true });
    session.history.push({ action: "cancelled", note: `${reason} (from the member app)`, by: req.userId, byName: req.user.username });
    await session.save();
    const who = await Member.findById(req.user.member).select("firstName lastName");
    await Notification.create({
      title: "Session cancelled",
      description: `${who.firstName} ${who.lastName} cancelled their session of ${dayString(session.start)} ${session.start.toTimeString().slice(0, 5)}: ${reason}`,
      avatar: "/static/icons/ic_notification_chat.png",
      member: who._id,
      type: "session_cancelled",
      createdAt: new Date(),
      isUnRead: true,
    });
    res.send({ message: "cancelled" });
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/portal/sessions/:id/feedback { rating 1-5, comment? }  -> once completed, within 30 days
exports.sessionFeedback = async (req, res) => {
  try {
    const session = await ownSession(req);
    if (session.status !== "completed") throw fail(400, "You can rate a session once it is completed");
    if (Date.now() - session.start > 30 * 86400000) throw fail(400, "Sessions can be rated for 30 days");
    const rating = Number(req.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw fail(400, "Rating is 1 to 5 stars");
    session.feedback = { rating, comment: String(req.body.comment || "").slice(0, 1000), at: new Date(), fromMember: true };
    await session.save();
    res.send({ feedback: session.feedback });
  } catch (err) {
    sendError(res, err);
  }
};

// ---------------------------------------------------------------------------
// Group class timetable, self-booking, cancellation and waitlist

// GET /api/portal/classes?from=YYYY-MM-DD&to=YYYY-MM-DD&category=&room=
exports.classesTimetable = async (req, res) => {
  try {
    const memberId = req.user.member;
    const today = dayString();
    const settings = await Settings.get();
    const from = req.query.from || today;
    const to = req.query.to || classesService.addDaysStr(from, Math.min(13, (settings.classBookingWindowDays ?? 14) - 1));
    const sinceNoShow = classesService.addDaysStr(today, -(settings.classNoShowWindowDays || 30));

    const [slots, myBookings, recentNoShows] = await Promise.all([
      classesService.slotsInRange({
        from,
        to,
        category: req.query.category || undefined,
        room: req.query.room || undefined,
        memberId,
      }),
      ClassBooking.find({ member: memberId })
        .sort({ date: -1, startTime: -1 })
        .limit(60)
        .populate("trainer", "firstName lastName")
        .lean(),
      ClassBooking.countDocuments({ member: memberId, status: "no_show", date: { $gte: sinceNoShow } }),
    ]);

    res.send({
      from,
      to,
      slots,
      myBookings,
      rules: {
        bookingWindowDays: settings.classBookingWindowDays ?? 14,
        cancelHours: settings.classCancelHours ?? 4,
        maxActiveBookings: settings.classMaxActiveBookings ?? 6,
        maxDailyBookings: settings.classMaxDailyBookings ?? 2,
        noShowLimit: settings.classNoShowLimit ?? 3,
        noShowWindowDays: settings.classNoShowWindowDays ?? 30,
        recentNoShows,
      },
    });
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/portal/classes/book { schedule, date }
exports.bookClass = async (req, res) => {
  try {
    const booking = await classesService.bookSlot({
      scheduleId: req.body.schedule,
      date: req.body.date || dayString(),
      memberId: req.user.member,
      userId: req.userId,
      via: "member_portal",
      overrideLimits: false,
    });
    res.status(201).send(booking);
  } catch (err) {
    refusal(res, err);
  }
};

// POST /api/portal/classes/bookings/:id/cancel { reason? }
exports.cancelClassBooking = async (req, res) => {
  try {
    const result = await classesService.cancelBooking({
      bookingId: req.params.id,
      memberId: req.user.member,
      userId: req.userId,
      byMember: true,
      reason: req.body?.reason,
      force: false,
    });
    res.send(result);
  } catch (err) {
    refusal(res, err);
  }
};

// ---------------------------------------------------------------------------
// Diet & nutrition in the member app

// GET /api/portal/nutrition?date=YYYY-MM-DD&days=14
exports.nutritionOverview = async (req, res) => {
  try {
    const memberId = req.user.member;
    const date = nutritionService.normalizeDay(req.query.date);
    const [progress, pendingPlans, todayLog] = await Promise.all([
      nutritionService.memberProgress(memberId, req.query.days || 14),
      DietPlan.find({ member: memberId, reviewStatus: "pending" })
        .select("title goal aiGenerated reviewStatus status createdAt aiDisclaimer")
        .sort({ createdAt: -1 })
        .lean(),
      require("../models/nutritionLogs").findOne({ member: memberId, date }).lean(),
    ]);
    res.send({
      ...progress,
      pendingPlans,
      todayLog: todayLog || { member: memberId, date, entries: [], waterLiters: 0, totals: { calories: 0, protein: 0, carbs: 0, fats: 0, fiber: 0 } },
    });
  } catch (err) {
    sendError(res, err);
  }
};

// PATCH /api/portal/nutrition/preferences
exports.updateDietaryPreferences = async (req, res) => {
  try {
    const member = await Member.findById(req.user.member);
    if (!member) throw fail(404, "Member not found");
    const b = req.body || {};
    const list = (v) =>
      Array.isArray(v)
        ? v.map((s) => String(s).trim()).filter(Boolean)
        : typeof v === "string"
          ? v.split(",").map((s) => s.trim()).filter(Boolean)
          : undefined;
    const d = member.dietary ? member.dietary.toObject() : {};
    if ("dietType" in b) d.dietType = String(b.dietType || "").trim();
    ["allergies", "intolerances", "dislikes", "preferences"].forEach((k) => {
      if (k in b) d[k] = list(b[k]) || [];
    });
    if ("mealsPerDay" in b) d.mealsPerDay = Math.min(8, Math.max(1, Number(b.mealsPerDay) || 4));
    if ("notes" in b) d.notes = String(b.notes || "").trim();
    member.dietary = d;
    if (Array.isArray(b.fitnessGoals)) member.fitnessGoals = b.fitnessGoals.map((g) => String(g).trim()).filter(Boolean);
    if ("goalNotes" in b) member.goalNotes = String(b.goalNotes || "").trim();
    await member.save();
    res.send({ dietary: member.dietary, fitnessGoals: member.fitnessGoals, goalNotes: member.goalNotes });
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/portal/nutrition/logs
exports.saveNutritionLog = async (req, res) => {
  try {
    const log = await nutritionController.upsertLogForMember({
      memberId: req.user.member,
      body: req.body,
      userId: req.userId,
    });
    res.status(201).send(log);
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/portal/nutrition/ai-suggest { goal?, notes? }
// Always saved as pending_review; a qualified nutritionist must review & approve it before activation.
exports.requestAiNutritionPlan = async (req, res) => {
  try {
    const member = await Member.findById(req.user.member).lean();
    if (!member) throw fail(404, "Member not found");
    const plan = await nutritionService.suggestAiPlan({
      member,
      goal: req.body?.goal,
      notes: req.body?.notes,
      useAi: req.body?.useAi !== false,
      requestedBy: req.userId,
      requestedByName: req.user.username,
    });
    res.status(201).send({
      _id: plan._id,
      title: plan.title,
      status: plan.status,
      reviewStatus: plan.reviewStatus,
      aiDisclaimer: plan.aiDisclaimer,
    });
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/portal/pay { subscription, amount, method?, gateway?, referenceId? }
exports.onlinePayment = async (req, res) => {
  try {
    const memberId = req.user.member;
    const { subscription: subId, amount: rawAmount, method = "online", gateway = "razorpay", referenceId } = req.body || {};
    if (!isId(subId)) throw fail(400, "Valid subscription is required");
    const sub = await Subscription.findOne({ _id: subId, member: memberId });
    if (!sub) throw fail(404, "Membership not found");

    const amount = Math.round((Number(rawAmount) || 0) * 100) / 100;
    if (!(amount > 0)) throw fail(400, "Payment amount must be greater than 0");
    const paid = (await S.paidBySubscription([sub._id])).get(String(sub._id)) || 0;
    const balance = S.balanceOf(sub, paid);
    if (amount > balance + 0.001) {
      throw fail(400, balance > 0 ? `Amount exceeds remaining balance (${balance})` : "Membership is already paid in full");
    }

    const ref = referenceId || `ONL-${Date.now().toString(36).toUpperCase()}`;
    const payment = await S.recordPayment(sub, {
      amount,
      method,
      gateway,
      referenceId: ref,
      note: `Member portal payment (${gateway})`,
      by: req.userId,
    });
    sub.history.push({ action: "payment", note: `Online portal payment ${amount} via ${gateway}`, by: req.userId });
    await sub.save();

    res.status(201).send({ payment, remainingBalance: Math.round((balance - amount) * 100) / 100 });
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/portal/renew { plan, method?, gateway?, referenceId? }
exports.renewMembership = async (req, res) => {
  try {
    const memberId = req.user.member;
    const { plan: planId, method = "online", gateway = "razorpay", referenceId } = req.body || {};
    if (!isId(planId)) throw fail(400, "Choose a valid membership plan");
    const [member, plan, settings] = await Promise.all([
      Member.findById(memberId),
      Plan.findById(planId),
      Settings.get(),
    ]);
    if (!member) throw fail(404, "Member not found");
    if (!plan || !plan.isActive) throw fail(404, "Selected plan is unavailable");

    const latest = await Subscription.findOne({ member: member._id, status: "active" }).sort({ endDate: -1 }).lean();
    const start = latest && new Date(latest.endDate) > new Date() ? S.startOfDay(latest.endDate) : S.startOfDay(new Date());
    const end = S.addDuration(start, plan.durationValue, plan.durationUnit);

    const sub = new Subscription({
      taxRate: settings.taxRate || 0,
      taxInclusive: settings.taxInclusive !== false,
      member: member._id,
      branch: member.branch || undefined,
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
      endDate: end,
      price: plan.price,
      origin: "renewal",
      previous: latest?._id,
      createdBy: req.userId,
      history: [{ action: "renewal", note: "Self-renewed from Member Portal", by: req.userId }],
    });

    sub.invoiceNo = await nextNumber("invoice");
    await sub.save();
    const netAmount = S.netPrice(sub);
    const payment =
      netAmount > 0
        ? await S.recordPayment(sub, {
            amount: netAmount,
            method,
            gateway,
            referenceId: referenceId || `RNW-${Date.now().toString(36).toUpperCase()}`,
            note: `Self-renewal (${gateway})`,
            by: req.userId,
          })
        : null;

    await Notification.create({
      title: `${member.firstName} ${member.lastName}`,
      description: `Renewed ${plan.name} via Member Portal`,
      member: member._id,
      type: "renewal",
      createdAt: new Date(),
      isUnRead: true,
    }).catch(() => {});

    res.status(201).send({ subscription: sub, payment });
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/portal/notifications
exports.getNotifications = async (req, res) => {
  try {
    const memberId = req.user.member;
    if (req.query.markRead === "true") {
      await Notification.updateMany({ member: memberId, isUnRead: true }, { isUnRead: false });
    }
    const list = await Notification.find({ member: memberId }).sort({ createdAt: -1 }).limit(30).lean();
    res.send(list);
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/portal/support
exports.listSupportTickets = async (req, res) => {
  try {
    const tickets = await SupportTicket.find({ member: req.user.member })
      .populate("trainer", "firstName lastName")
      .sort({ updatedAt: -1 })
      .lean();
    res.send(tickets);
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/portal/support { subject, message, category?, trainer? }
exports.createSupportTicket = async (req, res) => {
  try {
    const member = await Member.findById(req.user.member).select("firstName lastName trainer").lean();
    if (!member) throw fail(404, "Member not found");
    const subject = String(req.body?.subject || "").trim();
    const text = String(req.body?.message || "").trim();
    if (!subject || !text) throw fail(400, "Subject and message are required");
    const ticket = await SupportTicket.create({
      member: member._id,
      trainer: req.body?.trainer || (req.body?.category === "trainer_chat" ? member.trainer : undefined),
      category: req.body?.category || "support",
      subject,
      messages: [
        {
          senderType: "member",
          senderName: `${member.firstName} ${member.lastName}`,
          text,
          at: new Date(),
        },
      ],
    });
    res.status(201).send(ticket);
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/portal/support/:id/reply { message }
exports.replySupportTicket = async (req, res) => {
  try {
    const ticket = await SupportTicket.findOne({ _id: req.params.id, member: req.user.member });
    if (!ticket) throw fail(404, "Ticket not found");
    const text = String(req.body?.message || "").trim();
    if (!text) throw fail(400, "Message is required");
    const member = await Member.findById(req.user.member).select("firstName lastName").lean();
    ticket.messages.push({
      senderType: "member",
      senderName: member ? `${member.firstName} ${member.lastName}` : "Member",
      text,
      at: new Date(),
    });
    if (ticket.status === "resolved") ticket.status = "open";
    await ticket.save();
    res.send(ticket);
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/portal/feedback { rating, npsScore?, category?, comment? }
exports.submitFeedback = async (req, res) => {
  try {
    const rating = Number(req.body?.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) throw fail(400, "Rating must be between 1 and 5");
    const doc = await SurveyFeedback.create({
      member: req.user.member,
      rating,
      npsScore: req.body?.npsScore !== undefined ? Number(req.body.npsScore) : undefined,
      category: req.body?.category || "general",
      comment: String(req.body?.comment || "").trim(),
      status: "submitted",
    });
    res.status(201).send(doc);
  } catch (err) {
    sendError(res, err);
  }
};

// PATCH /api/portal/privacy { allowAiSuggestions? }
exports.updatePrivacyConsent = async (req, res) => {
  try {
    const member = await Member.findById(req.user.member);
    if (!member) throw fail(404, "Member not found");
    if (req.body?.allowAiSuggestions !== undefined) {
      member.aiConsent = Boolean(req.body.allowAiSuggestions);
    }
    await member.save();
    res.send({ aiConsent: { allowAiSuggestions: Boolean(member.aiConsent) }, allowAiSuggestions: Boolean(member.aiConsent) });
  } catch (err) {
    sendError(res, err);
  }
};
