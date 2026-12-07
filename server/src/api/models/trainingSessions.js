const mongoose = require("mongoose");

const SESSION_KINDS = ["pt", "assessment", "consultation", "trial"];
const SESSION_STATUSES = ["scheduled", "completed", "cancelled", "no_show"];

const HistorySchema = new mongoose.Schema(
  {
    action: { type: String, required: true }, // booked, rescheduled, completed, cancelled, no-show, reopened
    at: { type: Date, default: Date.now },
    note: { type: String, trim: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    byName: { type: String, trim: true },
  },
  { _id: false }
);

// A booked one-to-one session between a trainer and a member (personal training, fitness
// assessment, ...). Completing one that belongs to a package uses a session of the package.
const TrainingSessionSchema = new mongoose.Schema(
  {
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer", required: [true, "Choose a trainer"] },
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: [true, "Choose a member"] },
    // the session package this session is taken from (none: free / paid separately)
    subscription: { type: mongoose.Schema.Types.ObjectId, ref: "subscription" },
    kind: { type: String, enum: SESSION_KINDS, default: "pt" },
    start: { type: Date, required: [true, "Start time is required"] },
    end: { type: Date, required: [true, "End time is required"] },
    location: { type: String, trim: true },
    notes: { type: String, trim: true }, // plan for the session
    status: { type: String, enum: SESSION_STATUSES, default: "scheduled" },
    // what was done, written when the session is completed (the client's progress)
    summary: { type: String, trim: true },
    completedAt: { type: Date },
    cancelReason: { type: String, trim: true },
    cancelledAt: { type: Date },
    cancelledByMember: { type: Boolean, default: false },
    // a late cancellation or no-show that still used a session of the package
    charged: { type: Boolean, default: false },
    // the session entry on the package this one used up
    packageSession: { type: mongoose.Schema.Types.ObjectId },
    rescheduled: { type: Number, default: 0 },
    feedback: {
      rating: { type: Number, min: 1, max: 5 },
      comment: { type: String, trim: true, maxlength: 1000 },
      at: { type: Date },
      fromMember: { type: Boolean },
    },
    history: [HistorySchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

TrainingSessionSchema.index({ trainer: 1, start: 1 });
TrainingSessionSchema.index({ member: 1, start: -1 });
TrainingSessionSchema.index({ start: 1, status: 1 });

TrainingSessionSchema.pre("validate", function (next) {
  if (this.start && this.end && this.end <= this.start) this.invalidate("end", "The session has to end after it starts");
  next();
});

const TrainingSession = mongoose.model("trainingSession", TrainingSessionSchema);

module.exports = TrainingSession;
module.exports.SESSION_KINDS = SESSION_KINDS;
module.exports.SESSION_STATUSES = SESSION_STATUSES;
