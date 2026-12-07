const mongoose = require("mongoose");

// A member who attended one occurrence of a class (a schedule entry on a given day)
const ClassAttendanceSchema = new mongoose.Schema(
  {
    schedule: { type: mongoose.Schema.Types.ObjectId, ref: "schedule", required: true },
    date: { type: String, required: true, match: [/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"] },
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: true },
    // copied when marked, so reports still work if the class is edited or removed
    title: { type: String, trim: true },
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer" },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

ClassAttendanceSchema.index({ schedule: 1, date: 1, member: 1 }, { unique: true });
ClassAttendanceSchema.index({ date: 1 });

module.exports = mongoose.model("classAttendance", ClassAttendanceSchema);
