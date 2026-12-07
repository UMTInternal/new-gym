const mongoose = require("mongoose");

// Each time the member came in or went out that day (first in = checkIn, last out = checkOut)
const EventSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["in", "out"], required: true },
    at: { type: Date, default: Date.now },
    method: { type: String, default: "staff" }, // staff, manual, qr, rfid, biometric, code, app
    device: { type: mongoose.Schema.Types.ObjectId, ref: "accessDevice" },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { _id: false }
);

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
    // how the member got in first that day
    method: { type: String, default: "staff" },
    events: [EventSchema],
    // let in without a valid membership by a staff member allowed to override (audit)
    override: { type: Boolean, default: false },
    overrideReason: { type: String, trim: true },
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
