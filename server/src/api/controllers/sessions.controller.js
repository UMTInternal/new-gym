// Training sessions: one-to-one sessions between a trainer and a member
const mongoose = require("mongoose");
const TrainingSession = require("../models/trainingSessions");
const { SESSION_KINDS } = require("../models/trainingSessions");
const Trainer = require("../models/trainers");
const Settings = require("../models/settings");
const sendError = require("../utils/sendError");
const TS = require("../services/trainingSessions");
const { fail } = require("../services/trainers");
const { dayString } = require("../services/memberStatus");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err.code && typeof err.code === "string" && err.status) {
      return res.status(err.status).send({ message: err.message, code: err.code, overridable: Boolean(err.overridable) });
    }
    sendError(res, err);
  }
};

const parseDate = (value, label) => {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) throw fail(400, `Invalid ${label}`);
  return d;
};

// start + end, or start + minutes (default: the gym's usual session length)
const times = async (body, current) => {
  const start = body.start !== undefined ? parseDate(body.start, "start time") : current?.start;
  let end;
  if (body.end !== undefined) end = parseDate(body.end, "end time");
  else if (body.minutes !== undefined) {
    const minutes = Number(body.minutes);
    if (!Number.isFinite(minutes) || minutes < 10 || minutes > 480) throw fail(400, "A session lasts 10 minutes to 8 hours");
    end = new Date(start.getTime() + minutes * 60000);
  } else if (current) end = new Date(start.getTime() + (current.end - current.start));
  else end = new Date(start.getTime() + ((await Settings.get()).sessionMinutes || 60) * 60000);
  if (end <= start) throw fail(400, "The session has to end after it starts");
  return { start, end };
};

const loadTrainer = async (id) => {
  if (!isId(id)) throw fail(400, "Choose a trainer");
  const trainer = await Trainer.findById(id);
  if (!trainer) throw fail(404, "Trainer not found");
  return trainer;
};

const load = async (id) => {
  if (!isId(id)) throw fail(400, "Invalid session");
  const session = await TrainingSession.findById(id);
  if (!session) throw fail(404, "Session not found");
  return session;
};

const send = async (res, id, status = 200) => {
  const session = await TrainingSession.findById(id).populate(TS.POPULATE);
  res.status(status).send(TS.shape(session));
};

const note = (session, action, req, text) => session.history.push({ action, note: text, by: req.userId, byName: req.user?.username });
const when = (d) => `${dayString(d)} ${new Date(d).toTimeString().slice(0, 5)}`;

// GET /api/sessions?from&to&trainer&member&status&mine=1
exports.list = handle(async (req, res) => {
  const q = {};
  if (req.query.from || req.query.to) {
    q.start = {};
    if (req.query.from) q.start.$gte = new Date(`${req.query.from}T00:00:00`);
    if (req.query.to) q.start.$lt = new Date(new Date(`${req.query.to}T00:00:00`).getTime() + 86400000);
  }
  if (req.query.trainer && isId(req.query.trainer)) q.trainer = req.query.trainer;
  if (req.query.member && isId(req.query.member)) q.member = req.query.member;
  if (req.query.subscription && isId(req.query.subscription)) q.subscription = req.query.subscription;
  if (req.query.status) q.status = { $in: String(req.query.status).split(",") };
  if (req.query.mine) {
    const me = await Trainer.findOne({ user: req.userId }).select("_id");
    if (!me) return res.send([]);
    q.trainer = me._id;
  }
  const sessions = await TrainingSession.find(q).sort({ start: 1 }).limit(1000).populate(TS.POPULATE);
  res.send(sessions.map(TS.shape));
});

exports.getOne = handle(async (req, res) => {
  await load(req.params.id);
  await send(res, req.params.id);
});

// POST /api/sessions { trainer, member, start, end|minutes, subscription?, kind?, location?, notes?, force? }
exports.create = handle(async (req, res) => {
  const b = req.body;
  const trainer = await loadTrainer(b.trainer);
  if (!isId(b.member)) throw fail(400, "Choose a member");
  const { start, end } = await times(b);
  if (end < new Date(Date.now() - 7 * 86400000)) throw fail(400, "Sessions more than a week old cannot be booked; log them on the package instead");
  if (b.kind && !SESSION_KINDS.includes(b.kind)) throw fail(400, "Unknown session type");
  await TS.checkBooking({ trainer, memberId: b.member, start, end, force: b.force === true });
  if (b.subscription) await TS.checkPackage(b.subscription, b.member, start);
  const session = new TrainingSession({
    trainer: trainer._id,
    member: b.member,
    subscription: b.subscription || undefined,
    kind: b.kind || "pt",
    start,
    end,
    location: b.location,
    notes: b.notes,
    createdBy: req.userId,
  });
  note(session, "booked", req, b.force ? "Booked outside the trainer's usual hours" : undefined);
  await session.save();
  await send(res, session._id, 201);
});

// PATCH /api/sessions/:id { start?, end?|minutes?, trainer?, kind?, location?, notes?, force? }
// Moving the time or changing the trainer is a reschedule (recorded in the history)
exports.update = handle(async (req, res) => {
  const session = await load(req.params.id);
  const b = req.body;
  const moving = b.start !== undefined || b.end !== undefined || b.minutes !== undefined || (b.trainer && String(b.trainer) !== String(session.trainer));
  if (moving) {
    if (session.status !== "scheduled") throw fail(400, "Only a scheduled session can be moved; reopen it first");
    const trainer = await loadTrainer(b.trainer || session.trainer);
    const { start, end } = await times(b, session);
    await TS.checkBooking({ trainer, memberId: session.member, start, end, except: session._id, force: b.force === true });
    if (session.subscription) await TS.checkPackage(session.subscription, session.member, start, session._id);
    const changes = [];
    if (start.getTime() !== session.start.getTime() || end.getTime() !== session.end.getTime()) changes.push(`from ${when(session.start)} to ${when(start)}`);
    if (String(trainer._id) !== String(session.trainer)) {
      const old = await Trainer.findById(session.trainer).select("firstName lastName");
      changes.push(`trainer ${old ? `${old.firstName} ${old.lastName}` : "?"} -> ${trainer.firstName} ${trainer.lastName}`);
    }
    if (changes.length) {
      session.rescheduled += 1;
      note(session, "rescheduled", req, [changes.join("; "), b.reason].filter(Boolean).join(". "));
    }
    Object.assign(session, { start, end, trainer: trainer._id });
  }
  if (b.kind !== undefined) {
    if (!SESSION_KINDS.includes(b.kind)) throw fail(400, "Unknown session type");
    session.kind = b.kind;
  }
  ["location", "notes", "summary"].forEach((f) => {
    if (b[f] !== undefined) session[f] = b[f];
  });
  await session.save();
  await send(res, session._id);
});

// POST /api/sessions/:id/complete { summary? }  -> uses a session of the package
exports.complete = handle(async (req, res) => {
  const session = await load(req.params.id);
  if (session.status !== "scheduled") throw fail(400, `This session is already ${session.status.replace("_", "-")}`);
  if (session.start > new Date(Date.now() + 15 * 60000)) throw fail(400, "A session can be completed once it has started");
  if (req.body.summary !== undefined) session.summary = req.body.summary;
  await TS.chargePackage(session, `Training session${session.summary ? `: ${session.summary}` : ""}`, req.user);
  session.status = "completed";
  session.completedAt = new Date();
  note(session, "completed", req, session.summary);
  await session.save();
  await send(res, session._id);
});

// POST /api/sessions/:id/cancel { reason, charge? }  -> charge: a late cancellation uses a session
exports.cancel = handle(async (req, res) => {
  const session = await load(req.params.id);
  if (session.status !== "scheduled") throw fail(400, `Only a scheduled session can be cancelled (this one is ${session.status.replace("_", "-")})`);
  const reason = String(req.body.reason || "").trim();
  if (!reason) throw fail(400, "Give a reason for the cancellation");
  if (req.body.charge === true) {
    if (!session.subscription) throw fail(400, "Only a session from a package can be charged");
    await TS.chargePackage(session, `Late cancellation: ${reason}`, req.user);
    session.charged = true;
  }
  Object.assign(session, { status: "cancelled", cancelReason: reason, cancelledAt: new Date(), cancelledByMember: req.body.byMember === true });
  note(session, "cancelled", req, `${reason}${session.charged ? " (session charged)" : ""}`);
  await session.save();
  await send(res, session._id);
});

// POST /api/sessions/:id/no-show { charge? }
exports.noShow = handle(async (req, res) => {
  const session = await load(req.params.id);
  if (session.status !== "scheduled") throw fail(400, `This session is already ${session.status.replace("_", "-")}`);
  if (session.start > new Date()) throw fail(400, "A session can be marked as a no-show once it has started");
  if (req.body.charge === true) {
    if (!session.subscription) throw fail(400, "Only a session from a package can be charged");
    await TS.chargePackage(session, "No-show", req.user);
    session.charged = true;
  }
  session.status = "no_show";
  note(session, "no-show", req, session.charged ? "Session charged" : undefined);
  await session.save();
  await send(res, session._id);
});

// POST /api/sessions/:id/reopen  -> back to scheduled; the package gets its session back
exports.reopen = handle(async (req, res) => {
  const session = await load(req.params.id);
  if (session.status === "scheduled") throw fail(400, "This session is already scheduled");
  await TS.refundPackage(session, req.user);
  note(session, "reopened", req, `Was ${session.status.replace("_", "-")}`);
  Object.assign(session, { status: "scheduled", charged: false, completedAt: undefined, cancelledAt: undefined, cancelReason: undefined, cancelledByMember: false });
  await session.save();
  await send(res, session._id);
});

// POST /api/sessions/:id/feedback { rating 1-5, comment? }  -> recorded by staff for the member
exports.feedback = handle(async (req, res) => {
  const session = await load(req.params.id);
  if (session.status !== "completed") throw fail(400, "Feedback is for completed sessions");
  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw fail(400, "Rating is 1 to 5");
  session.feedback = { rating, comment: req.body.comment, at: new Date(), fromMember: false };
  await session.save();
  await send(res, session._id);
});

// DELETE /api/sessions/:id  -> booked by mistake (not once it used a package session)
exports.remove = handle(async (req, res) => {
  const session = await load(req.params.id);
  if (session.packageSession) throw fail(400, "This session used a session of the package; reopen it first");
  await session.deleteOne();
  res.send({ message: "deleted" });
});
