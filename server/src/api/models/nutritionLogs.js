const mongoose = require("mongoose");
const { MEAL_SLOTS } = require("./dietPlans");

const LoggedMealSchema = new mongoose.Schema({
  slot: { type: String, enum: MEAL_SLOTS, default: "breakfast" },
  time: { type: String, trim: true, default: "08:00" },
  name: { type: String, trim: true, required: [true, "Food or meal name is required"], maxlength: 160 },
  calories: { type: Number, min: 0, default: 0 },
  protein: { type: Number, min: 0, default: 0 },
  carbs: { type: Number, min: 0, default: 0 },
  fats: { type: Number, min: 0, default: 0 },
  fiber: { type: Number, min: 0, default: 0 },
  plannedMealId: { type: mongoose.Schema.Types.ObjectId },
  completed: { type: Boolean, default: true },
  notes: { type: String, trim: true, maxlength: 500 },
  loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  loggedAt: { type: Date, default: Date.now },
});

const NutritionLogSchema = new mongoose.Schema(
  {
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: true },
    dietPlan: { type: mongoose.Schema.Types.ObjectId, ref: "dietPlan" },
    date: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"],
    },
    entries: [LoggedMealSchema],
    waterLiters: { type: Number, min: 0, max: 20, default: 0 },
    notes: { type: String, trim: true, maxlength: 1000 },
    totals: {
      calories: { type: Number, default: 0 },
      protein: { type: Number, default: 0 },
      carbs: { type: Number, default: 0 },
      fats: { type: Number, default: 0 },
      fiber: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

NutritionLogSchema.index({ member: 1, date: 1 }, { unique: true });

NutritionLogSchema.pre("save", function computeTotals() {
  const active = (this.entries || []).filter((e) => e.completed !== false);
  const sum = (k) => Math.round(active.reduce((s, e) => s + (Number(e[k]) || 0), 0) * 10) / 10;
  this.totals = {
    calories: sum("calories"),
    protein: sum("protein"),
    carbs: sum("carbs"),
    fats: sum("fats"),
    fiber: sum("fiber"),
  };
});

module.exports = mongoose.model("nutritionLog", NutritionLogSchema);
