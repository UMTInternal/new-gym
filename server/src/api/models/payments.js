const mongoose = require("mongoose");

const PAYMENT_METHODS = ["cash", "upi", "card", "bank_transfer", "online", "other"];
const PAYMENT_GATEWAYS = ["manual", "razorpay", "stripe", "paytm", "phonepe", "cashfree", "pos_terminal", "other"];

const paymentSchema = new mongoose.Schema({
  amount: {
    type: Number,
  },
  // amount still owed. For a membership payment this is the membership's balance after it;
  // only the latest payment of a membership carries it, so summing `credit` never double counts.
  credit: {
    type: Number,
  },
  // legacy payments: the membership lasts `months` from `date`. Membership payments use 0:
  // their period comes from the linked subscription.
  months: {
    type: Number,
  },
  sportType: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "sportType",
  },
  member: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "member",
  },
  subscription: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "subscription",
  },
  plan: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "plan",
  },
  storeSale: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "storeSale",
  },
  // "refund" payments carry a negative amount and a credit-note number
  type: {
    type: String,
    enum: ["payment", "refund"],
    default: "payment",
  },
  // receipt number (credit-note number for refunds)
  receiptNo: {
    type: String,
    index: true,
  },
  method: {
    type: String,
    enum: { values: PAYMENT_METHODS, message: "Unknown payment method: {VALUE}" },
    default: "cash",
  },
  gateway: {
    type: String,
    enum: { values: PAYMENT_GATEWAYS, message: "Unknown payment gateway: {VALUE}" },
    default: "manual",
  },
  referenceId: {
    type: String,
    trim: true,
  },
  reconciled: {
    type: Boolean,
    default: false,
  },
  reconciledAt: {
    type: Date,
  },
  reconciledBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "user",
  },
  reconcileNote: {
    type: String,
    trim: true,
  },
  taxAmount: {
    type: Number,
    default: 0,
  },
  note: {
    type: String,
    trim: true,
  },
  recordedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "user",
  },
  branch: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "branch",
  },
  date: {
    type: Date,
  },
});

paymentSchema.index({ subscription: 1, date: 1 });
paymentSchema.index({ date: -1, reconciled: 1 });

const Payment = mongoose.model("payment", paymentSchema);

module.exports = Payment;
module.exports.PAYMENT_METHODS = PAYMENT_METHODS;
module.exports.PAYMENT_GATEWAYS = PAYMENT_GATEWAYS;
