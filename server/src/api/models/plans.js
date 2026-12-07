const mongoose = require("mongoose");

const PLAN_CATEGORIES = [
  "standard",
  "personal_training",
  "couple",
  "family",
  "student",
  "corporate",
  "trial",
  "group_class",
  "addon",
  "custom",
];
const DURATION_UNITS = ["day", "week", "month", "year"];

// A membership plan the gym sells, e.g. "Quarterly" = 3 months, "Day pass" = 1 day.
const PlanSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Plan name is required"], trim: true },
    category: {
      type: String,
      enum: { values: PLAN_CATEGORIES, message: "Unknown plan category: {VALUE}" },
      default: "standard",
    },
    durationValue: {
      type: Number,
      required: [true, "Duration is required"],
      min: [1, "Duration must be at least 1"],
      max: [3650, "Duration is too long"],
    },
    durationUnit: {
      type: String,
      enum: { values: DURATION_UNITS, message: "Duration unit must be day, week, month or year" },
      default: "month",
    },
    price: { type: Number, required: [true, "Price is required"], min: [0, "Price cannot be negative"] },
    // optional: the sport this plan gives access to (none = whole gym)
    sportType: { type: mongoose.Schema.Types.ObjectId, ref: "sportType" },
    // how many people share one membership (couple = 2, family = 2+)
    maxMembers: { type: Number, default: 1, min: [1, "At least one member"], max: [10, "At most 10 members"] },
    // freeze days allowed per membership: null = no limit, 0 = freezing not allowed
    maxFreezeDays: { type: Number, default: null, min: [0, "Freeze days cannot be negative"] },
    // session packs (personal training, group classes): sessions included; null = unlimited
    sessions: { type: Number, default: null, min: [1, "A package has at least 1 session"], max: [1000, "At most 1000 sessions"] },
    // false for add-ons (locker, towel, sauna...): holding one does not let the member in
    grantsAccess: { type: Boolean, default: true },
    // entry only at these times (e.g. an off-peak plan): "HH:MM" (empty = any time), weekdays 0 = Sunday (empty = every day)
    accessFrom: { type: String, default: null, match: [/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM for the entry hours"] },
    accessTo: { type: String, default: null, match: [/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM for the entry hours"] },
    accessDays: { type: [{ type: Number, min: 0, max: 6 }], default: undefined },
    // corporate plans: the company the plan was negotiated with
    company: { type: String, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    branchPricing: [{ branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" }, price: { type: Number, min: 0 } }],
    description: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

PlanSchema.pre("validate", function sharedPlanSize(next) {
  if (this.category === "couple") this.maxMembers = 2;
  // add-ons never give gym entry on their own
  if (this.category === "addon") this.grantsAccess = false;
  if (Boolean(this.accessFrom) !== Boolean(this.accessTo)) this.invalidate("accessTo", "Give both the start and the end of the entry hours");
  if (this.accessFrom && this.accessFrom === this.accessTo) this.invalidate("accessTo", "The entry hours cannot start and end at the same time");
  if (Array.isArray(this.accessDays)) this.accessDays = [...new Set(this.accessDays)].sort();
  if (this.category === "family" && this.maxMembers < 2) {
    this.invalidate("maxMembers", "A family plan must allow at least 2 members");
  }
  next();
});

const Plan = mongoose.model("plan", PlanSchema);

module.exports = Plan;
module.exports.PLAN_CATEGORIES = PLAN_CATEGORIES;
module.exports.DURATION_UNITS = DURATION_UNITS;
