const mongoose = require("mongoose");

// One record per member per day: the member was present on `date`.
// checkIn/checkOut are optional so staff can also mark a past day as "present" without times.
const AttendanceSchema = new mongoose.Schema(
  {
    member: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "member",
      required: [true, "Member is required"],
    },
    // Local calendar day of the visit, "YYYY-MM-DD"
    date: {
      type: String,
      required: [true, "Date is required"],
      match: [/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"],
    },
    checkIn: { type: Date },
    checkOut: { type: Date },
    // staff account that recorded the check-in
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "user",
    },
  },
  { timestamps: true }
);

AttendanceSchema.index({ member: 1, date: 1 }, { unique: true });
AttendanceSchema.index({ date: 1 });

const Attendance = mongoose.model("attendance", AttendanceSchema);

module.exports = Attendance;
