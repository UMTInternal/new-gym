const mongoose = require("mongoose");
const { PAYMENT_METHODS } = require("./payments");

const EXPENSE_CATEGORIES = [
  "rent",
  "electricity",
  "water",
  "salaries",
  "equipment_purchase",
  "equipment_repair",
  "supplements",
  "marketing",
  "maintenance",
  "vendor_payment",
  "other",
];

const ExpenseSchema = new mongoose.Schema(
  {
    date: { type: Date, required: [true, "Date is required"] },
    category: {
      type: String,
      enum: { values: EXPENSE_CATEGORIES, message: "Unknown expense category: {VALUE}" },
      required: [true, "Category is required"],
    },
    amount: { type: Number, required: [true, "Amount is required"], min: [0.01, "Amount must be more than 0"] },
    description: { type: String, trim: true },
    vendor: { type: String, trim: true },
    method: { type: String, enum: { values: PAYMENT_METHODS, message: "Unknown payment method: {VALUE}" }, default: "cash" },
    reference: { type: String, trim: true }, // bill / invoice number from the vendor
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

ExpenseSchema.index({ date: -1 });

const Expense = mongoose.model("expense", ExpenseSchema);

module.exports = Expense;
module.exports.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;
