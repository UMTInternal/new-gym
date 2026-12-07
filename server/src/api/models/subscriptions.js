const mongoose = require("mongoose");

const FreezeSchema = new mongoose.Schema({
  start: { type: Date, required: true },
  end: { type: Date, required: true }, // exclusive
  reason: { type: String, trim: true },
  createdAt: { type: Date, default: Date.now },
});

const InstalmentSchema = new mongoose.Schema({
  dueDate: { type: Date, required: true },
  amount: { type: Number, required: true, min: [0.01, "Instalment amount must be positive"] },
  paidAmount: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: ["pending", "partial", "paid", "overdue"], default: "pending" },
  paidAt: { type: Date },
  note: { type: String, trim: true },
});

// One personal-training or class session used from a package
const SessionSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now },
  note: { type: String, trim: true },
  trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer" },
  by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  byName: { type: String, trim: true },
  // set when the session came from a booked training session (see trainingSessions)
  trainingSession: { type: mongoose.Schema.Types.ObjectId, ref: "trainingSession" },
});

const HistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true }, // created, renewed, upgraded, frozen, ...
    date: { type: Date, default: Date.now },
    note: { type: String, trim: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { _id: false }
);

// One membership a member holds on a plan, from startDate until endDate (exclusive).
// `status` is the stored state; "frozen", "expired" and "upcoming" are derived from the dates
// (see services/subscriptions.js statusOf).
const SubscriptionSchema = new mongoose.Schema(
  {
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: [true, "Member is required"] },
    // other members covered by a couple / family membership
    sharedWith: [{ type: mongoose.Schema.Types.ObjectId, ref: "member" }],
    plan: { type: mongoose.Schema.Types.ObjectId, ref: "plan", required: [true, "Plan is required"] },
    // copy of the plan at sale time, so editing or deleting a plan never rewrites history
    planSnapshot: {
      name: String,
      category: String,
      durationValue: Number,
      durationUnit: String,
      maxFreezeDays: Number,
      sessions: Number,
      grantsAccess: Boolean,
    },
    // session packages: sessions bought and the ones used
    sessionsTotal: { type: Number, default: null },
    sessions: [SessionSchema],
    // personal trainer / class coach for this package
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer" },
    // offers applied at sale time (their amounts are part of `discount`)
    coupon: { code: String, discount: Number },
    referral: {
      referrer: { type: mongoose.Schema.Types.ObjectId, ref: "member" },
      discount: Number,
    },
    // create the next period (and its invoice) automatically when this one ends
    autoRenew: { type: Boolean, default: false },
    sportType: { type: mongoose.Schema.Types.ObjectId, ref: "sportType" },
    startDate: { type: Date, required: [true, "Start date is required"] },
    endDate: { type: Date, required: [true, "End date is required"] },
    price: { type: Number, required: true, min: [0, "Price cannot be negative"] },
    discount: { type: Number, default: 0, min: [0, "Discount cannot be negative"] },
    discountReason: { type: String, trim: true },
    // tax at the time of sale (from the gym settings): rate in %, and whether the price includes it
    taxRate: { type: Number, default: 0, min: 0 },
    taxInclusive: { type: Boolean, default: true },
    invoiceNo: { type: String, index: true },
    // unpaid amount carried over from the previous membership on a plan change
    carriedIn: { type: Number, default: 0, min: 0 },
    // the remaining balance was written off (e.g. on cancellation or a plan change)
    balanceWaived: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["active", "cancelled", "changed"],
      default: "active",
    },
    // how this membership started
    origin: {
      type: String,
      enum: ["new", "renewal", "upgrade", "downgrade"],
      default: "new",
    },
    previous: { type: mongoose.Schema.Types.ObjectId, ref: "subscription" },
    freezes: [FreezeSchema],
    instalments: [InstalmentSchema],
    endedAt: Date, // when it was cancelled or replaced by a plan change
    cancelReason: { type: String, trim: true },
    notes: { type: String, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    history: [HistorySchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

SubscriptionSchema.index({ member: 1, startDate: -1 });
SubscriptionSchema.index({ sharedWith: 1 });
SubscriptionSchema.index({ status: 1, endDate: 1 });

SubscriptionSchema.pre("validate", function checkDates(next) {
  if (this.startDate && this.endDate && this.endDate <= this.startDate) {
    this.invalidate("endDate", "End date must be after the start date");
  }
  if (this.discount > this.price + (this.carriedIn || 0)) {
    this.invalidate("discount", "Discount cannot exceed the price");
  }
  next();
});

const Subscription = mongoose.model("subscription", SubscriptionSchema);

module.exports = Subscription;
