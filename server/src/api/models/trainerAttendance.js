const mongoose = require("mongoose");

// A trainer's working day: when they clocked in and out, or that they were absent
const TrainerAttendanceSchema = new mongoose.Schema(
  {
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer", required: true },
    date: { type: String, required: true, match: [/^\d{4}-\d{2}-\d{2}$/, "Date is YYYY-MM-DD"] },
    status: { type: String, enum: ["present", "half_day", "absent"], default: "present" },
    checkIn: { type: Date },
    checkOut: { type: Date },
    note: { type: String, trim: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

TrainerAttendanceSchema.index({ trainer: 1, date: 1 }, { unique: true });
TrainerAttendanceSchema.index({ date: 1 });

TrainerAttendanceSchema.pre("validate", function (next) {
  if (this.checkIn && this.checkOut && this.checkOut <= this.checkIn) this.invalidate("checkOut", "Check-out has to be after check-in");
  next();
});

module.exports = mongoose.model("trainerAttendance", TrainerAttendanceSchema);
