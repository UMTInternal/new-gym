const mongoose = require("mongoose");

const MEAL_SLOTS = [
  "breakfast",
  "mid_morning",
  "lunch",
  "afternoon_snack",
  "dinner",
  "evening_snack",
  "pre_workout",
  "post_workout",
];

const PLAN_STATUSES = ["draft", "pending_review", "approved", "active", "completed", "archived"];
const REVIEW_STATUSES = ["not_needed", "pending", "approved", "rejected"];
const PLAN_SOURCES = ["manual", "ai_assisted"];

const MealItemSchema = new mongoose.Schema({
  slot: { type: String, enum: MEAL_SLOTS, default: "breakfast" },
  time: { type: String, trim: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, "Meal time must be HH:MM"], default: "08:00" },
  // Empty means every day of the week; otherwise 0 (Sun) - 6 (Sat)
  daysOfWeek: [{ type: Number, min: 0, max: 6 }],
  name: { type: String, trim: true, required: [true, "Meal name is required"], maxlength: 160 },
  description: { type: String, trim: true, maxlength: 1000 },
  calories: { type: Number, min: 0, default: 0 },
  protein: { type: Number, min: 0, default: 0 },
  carbs: { type: Number, min: 0, default: 0 },
  fats: { type: Number, min: 0, default: 0 },
  fiber: { type: Number, min: 0, default: 0 },
  alternatives: { type: String, trim: true, maxlength: 500 },
});

const HistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    at: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 1000 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    byName: { type: String, trim: true },
  },
  { _id: false }
);

const DietPlanSchema = new mongoose.Schema(
  {
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: [true, "Choose a member"], index: true },
    nutritionist: { type: mongoose.Schema.Types.ObjectId, ref: "user", index: true },
    title: { type: String, trim: true, required: [true, "Plan title is required"], maxlength: 160 },
    goal: { type: String, trim: true, maxlength: 160 },
    startDate: { type: Date },
    endDate: { type: Date },
    status: { type: String, enum: PLAN_STATUSES, default: "draft" },
    source: { type: String, enum: PLAN_SOURCES, default: "manual" },
    // AI-generated suggestions must always be reviewed by a qualified professional before activation
    aiGenerated: { type: Boolean, default: false },
    aiPromptSummary: { type: String, trim: true, maxlength: 1000 },
    aiDisclaimer: {
      type: String,
      trim: true,
      default: "AI-generated suggestion. Must be reviewed and approved by a qualified nutritionist before use.",
    },
    reviewStatus: { type: String, enum: REVIEW_STATUSES, default: "not_needed" },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    reviewedByName: { type: String, trim: true },
    reviewedAt: { type: Date },
    reviewNotes: { type: String, trim: true, maxlength: 1000 },
    targets: {
      calories: { type: Number, min: 0, default: 2000 },
      protein: { type: Number, min: 0, default: 120 },
      carbs: { type: Number, min: 0, default: 220 },
      fats: { type: Number, min: 0, default: 65 },
      fiber: { type: Number, min: 0, default: 28 },
      waterLiters: { type: Number, min: 0, default: 2.5 },
    },
    meals: [MealItemSchema],
    notes: { type: String, trim: true, maxlength: 2000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    createdByName: { type: String, trim: true },
    history: [HistorySchema],
  },
  { timestamps: true }
);

DietPlanSchema.index({ member: 1, status: 1 });
DietPlanSchema.index({ reviewStatus: 1, status: 1 });

// Safety invariant: AI-generated plans cannot become active unless reviewed and approved
DietPlanSchema.pre("validate", function (next) {
  if (this.aiGenerated) {
    if (!this.reviewStatus || this.reviewStatus === "not_needed") {
      this.reviewStatus = "pending";
    }
    if (this.status === "active" && this.reviewStatus !== "approved") {
      this.invalidate("status", "AI-generated nutrition plans must be reviewed and approved by a qualified professional before activation.");
    }
    if (this.status === "approved" && this.reviewStatus !== "approved") {
      this.invalidate("status", "AI-generated nutrition plans must be approved by a qualified professional.");
    }
  }
  next();
});

const DietPlan = mongoose.model("dietPlan", DietPlanSchema);

module.exports = DietPlan;
module.exports.MEAL_SLOTS = MEAL_SLOTS;
module.exports.PLAN_STATUSES = PLAN_STATUSES;
module.exports.REVIEW_STATUSES = REVIEW_STATUSES;
module.exports.PLAN_SOURCES = PLAN_SOURCES;
