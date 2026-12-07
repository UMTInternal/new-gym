const mongoose = require("mongoose");
const Expense = require("./../models/expenses");
const sendError = require("./../utils/sendError");
const { dayRange } = require("./../services/reports");

const FIELDS = ["date", "category", "amount", "description", "vendor", "method", "reference"];
const pick = (body) => Object.fromEntries(FIELDS.filter((f) => f in body).map((f) => [f, body[f]]));
const fail = (status, message) => Object.assign(new Error(message), { status });

// GET /api/expenses?from=YYYY-MM-DD&to=YYYY-MM-DD&category=rent
exports.list = async (req, res) => {
  try {
    const filter = {};
    if (req.query.from || req.query.to) filter.date = dayRange(req.query.from, req.query.to);
    if (req.query.category) filter.category = req.query.category;
    res.send(await Expense.find(filter).sort({ date: -1, createdAt: -1 }).populate("recordedBy", "username"));
  } catch (err) {
    sendError(res, err);
  }
};

exports.add = async (req, res) => {
  try {
    const expense = await Expense.create({ ...pick(req.body), recordedBy: req.userId });
    res.status(201).send(expense);
  } catch (err) {
    sendError(res, err);
  }
};

const find = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw fail(400, `Invalid id: ${id}`);
  const expense = await Expense.findById(id);
  if (!expense) throw fail(404, "Expense not found");
  return expense;
};

exports.update = async (req, res) => {
  try {
    const expense = await find(req.params.id);
    expense.set(pick(req.body));
    await expense.save();
    res.send(expense);
  } catch (err) {
    sendError(res, err);
  }
};

exports.remove = async (req, res) => {
  try {
    const expense = await find(req.params.id);
    await Expense.deleteOne({ _id: expense._id });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};
