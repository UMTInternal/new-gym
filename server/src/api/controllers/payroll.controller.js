// Trainer pay: salary, session pay, class pay, commission, incentives and adjustments per month
const mongoose = require("mongoose");
const Trainer = require("../models/trainers");
const Expense = require("../models/expenses");
const { PAYMENT_METHODS } = require("../models/payments");
const { PayAdjustment, Payroll, ADJUSTMENT_KINDS } = require("../models/trainerPay");
const sendError = require("../utils/sendError");
const T = require("../services/trainers");

const { fail } = T;
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fullName = (p) => (p ? `${p.firstName || ""} ${p.lastName || ""}`.trim() : "");

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

const monthOf = (req) => {
  const month = req.query.month || req.body?.month || T.thisMonth();
  T.monthRange(month); // validates
  return month;
};

const TRAINER_FIELDS = "firstName lastName profilePic isActive employmentType pay";

// GET /api/payroll?month=YYYY-MM  -> every trainer's pay for the month
exports.month = handle(async (req, res) => {
  const month = monthOf(req);
  const paidIds = await Payroll.find({ month }).distinct("trainer");
  const trainers = await Trainer.find({ $or: [{ isActive: true }, { _id: { $in: paidIds } }] }).select(TRAINER_FIELDS).sort({ firstName: 1 });
  const rows = await Promise.all(trainers.map(async (t) => ({ trainer: t, ...(await T.payFor(t, month)) })));
  const sum = (f) => T.round2(rows.reduce((s, r) => s + (r[f] || 0), 0));
  res.send({
    month,
    rows,
    totals: { earnings: sum("earnings"), deductions: sum("deductions"), net: sum("net"), paid: T.round2(rows.filter((r) => r.paid).reduce((s, r) => s + r.net, 0)) },
  });
});

// GET /api/payroll/:trainerId?month=YYYY-MM  -> one trainer's payslip
exports.one = handle(async (req, res) => {
  const trainer = await T.loadTrainer(req.params.trainerId);
  res.send({ trainer: { _id: trainer._id, firstName: trainer.firstName, lastName: trainer.lastName, pay: trainer.pay }, ...(await T.payFor(trainer, monthOf(req))) });
});

const unpaid = async (trainerId, month) => {
  if (await Payroll.exists({ trainer: trainerId, month })) throw fail(400, `${month} is already paid; undo the payment to change it`);
};

// POST /api/payroll/:trainerId/adjustments { month, kind, amount, note }
exports.addAdjustment = handle(async (req, res) => {
  const trainer = await T.loadTrainer(req.params.trainerId);
  const month = monthOf(req);
  if (!ADJUSTMENT_KINDS.includes(req.body.kind)) throw fail(400, "Kind is bonus, incentive, deduction or advance");
  await unpaid(trainer._id, month);
  const adjustment = await PayAdjustment.create({ trainer: trainer._id, month, kind: req.body.kind, amount: Number(req.body.amount), note: req.body.note, by: req.userId });
  res.status(201).send(adjustment);
});

// DELETE /api/payroll/adjustments/:id
exports.removeAdjustment = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid id");
  const adjustment = await PayAdjustment.findById(req.params.id);
  if (!adjustment) throw fail(404, "Not found");
  await unpaid(adjustment.trainer, adjustment.month);
  await adjustment.deleteOne();
  res.send({ message: "deleted" });
});

// POST /api/payroll/:trainerId/pay { month, method?, note?, date? }
// Freezes the payslip and records the salary as an expense
exports.pay = handle(async (req, res) => {
  const trainer = await T.loadTrainer(req.params.trainerId);
  const month = monthOf(req);
  await unpaid(trainer._id, month);
  const method = req.body.method || "bank_transfer";
  if (!PAYMENT_METHODS.includes(method)) throw fail(400, "Unknown payment method");
  const slip = await T.payFor(trainer, month);
  if (slip.net <= 0) throw fail(400, "There is nothing to pay for this month");
  const date = req.body.date ? new Date(req.body.date) : new Date();
  if (Number.isNaN(date.getTime())) throw fail(400, "Invalid date");
  const expense = await Expense.create({
    date,
    category: "salaries",
    amount: slip.net,
    description: `Salary ${month}: ${fullName(trainer)}`,
    vendor: fullName(trainer),
    method,
    reference: `PAY-${month}-${String(trainer._id).slice(-6).toUpperCase()}`,
    recordedBy: req.userId,
  });
  try {
    const payroll = await Payroll.create({
      trainer: trainer._id,
      trainerName: fullName(trainer),
      month,
      lines: slip.lines.map(({ key, label, detail, amount }) => ({ key, label, detail, amount })),
      earnings: slip.earnings,
      deductions: slip.deductions,
      net: slip.net,
      method,
      note: req.body.note,
      paidAt: date,
      expense: expense._id,
      by: req.userId,
    });
    res.status(201).send(payroll);
  } catch (err) {
    await Expense.deleteOne({ _id: expense._id });
    if (err.code === 11000) throw fail(409, `${month} is already paid`);
    throw err;
  }
});

// DELETE /api/payroll/:trainerId/pay?month=YYYY-MM  -> paid by mistake: removes the expense too
exports.unpay = handle(async (req, res) => {
  const month = monthOf(req);
  const payroll = await Payroll.findOneAndDelete({ trainer: isId(req.params.trainerId) ? req.params.trainerId : null, month });
  if (!payroll) throw fail(404, "This month is not paid");
  if (payroll.expense) await Expense.deleteOne({ _id: payroll.expense });
  res.send({ message: "deleted" });
});

// GET /api/payroll/history/:trainerId  -> months paid
exports.history = handle(async (req, res) => {
  if (!isId(req.params.trainerId)) throw fail(400, "Invalid id");
  res.send(await Payroll.find({ trainer: req.params.trainerId }).sort({ month: -1 }).limit(36).lean());
});

