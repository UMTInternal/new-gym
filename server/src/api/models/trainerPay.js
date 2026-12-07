const mongoose = require("mongoose");

const MONTH = [/^\d{4}-(0[1-9]|1[0-2])$/, "Month is YYYY-MM"];
const ADJUSTMENT_KINDS = ["bonus", "incentive", "deduction", "advance"];

// A one-off amount on a trainer's pay for a month (bonus, incentive, deduction, salary advance)
const PayAdjustmentSchema = new mongoose.Schema(
  {
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer", required: true },
    month: { type: String, required: true, match: MONTH },
    kind: { type: String, enum: ADJUSTMENT_KINDS, required: true },
    amount: { type: Number, required: [true, "Amount is required"], min: [0.01, "Amount must be more than 0"] },
    note: { type: String, trim: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);
PayAdjustmentSchema.index({ trainer: 1, month: 1 });

// A month's pay once it has been paid: a copy of the calculation, so later changes to rates,
// sessions or attendance never rewrite what was paid
const PayrollSchema = new mongoose.Schema(
  {
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer", required: true },
    trainerName: { type: String, trim: true },
    month: { type: String, required: true, match: MONTH },
    lines: [
      {
        _id: false,
        key: String,
        label: String,
        detail: String,
        amount: Number,
      },
    ],
    earnings: { type: Number, default: 0 },
    deductions: { type: Number, default: 0 },
    net: { type: Number, default: 0 },
    method: { type: String, trim: true },
    note: { type: String, trim: true },
    paidAt: { type: Date, default: Date.now },
    expense: { type: mongoose.Schema.Types.ObjectId, ref: "expense" },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);
PayrollSchema.index({ trainer: 1, month: 1 }, { unique: true });

exports.PayAdjustment = mongoose.model("payAdjustment", PayAdjustmentSchema);
exports.Payroll = mongoose.model("payroll", PayrollSchema);
exports.ADJUSTMENT_KINDS = ADJUSTMENT_KINDS;
