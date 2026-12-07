const mongoose = require("mongoose");

const DAY = [/^\d{4}-\d{2}-\d{2}$/, "Dates are YYYY-MM-DD"];
const LEAVE_TYPES = ["casual", "sick", "paid", "unpaid", "other"];

// Time off asked for by (or for) a trainer; "unpaid" days are taken off a monthly salary
const TrainerLeaveSchema = new mongoose.Schema(
  {
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer", required: true },
    from: { type: String, required: [true, "First day is required"], match: DAY },
    to: { type: String, required: [true, "Last day is required"], match: DAY }, // inclusive
    type: { type: String, enum: LEAVE_TYPES, default: "casual" },
    reason: { type: String, trim: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    decisionNote: { type: String, trim: true },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    decidedAt: { type: Date },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

TrainerLeaveSchema.index({ trainer: 1, from: 1 });

TrainerLeaveSchema.pre("validate", function (next) {
  if (this.from && this.to && this.to < this.from) this.invalidate("to", "The last day cannot be before the first day");
  next();
});

module.exports = mongoose.model("trainerLeave", TrainerLeaveSchema);
module.exports.LEAVE_TYPES = LEAVE_TYPES;
