const mongoose = require("mongoose");

const BOOKING_STATUSES = ["booked", "waitlisted", "cancelled", "attended", "no_show"];

const ClassBookingSchema = new mongoose.Schema(
  {
    schedule: { type: mongoose.Schema.Types.ObjectId, ref: "schedule", required: true },
    date: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"],
    },
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: true },
    status: { type: String, enum: BOOKING_STATUSES, default: "booked" },
    waitlistPosition: { type: Number, min: 1 },
    bookedAt: { type: Date, default: Date.now },
    bookedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    bookedVia: { type: String, enum: ["member_portal", "staff"], default: "staff" },
    cancelledAt: { type: Date },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    lateCancel: { type: Boolean, default: false },
    checkedInAt: { type: Date },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    noShowMarkedAt: { type: Date },
    noShowMarkedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    promotedFromWaitlistAt: { type: Date },
    // Snapshot of class slot details at booking time for accurate utilization reports
    title: { type: String, trim: true },
    category: { type: String, trim: true },
    room: { type: String, trim: true },
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer" },
    startTime: { type: String, trim: true },
    endTime: { type: String, trim: true },
    capacity: { type: Number, min: 1 },
  },
  { timestamps: true }
);

ClassBookingSchema.index({ schedule: 1, date: 1, member: 1 }, { unique: true });
ClassBookingSchema.index({ schedule: 1, date: 1, status: 1 });
ClassBookingSchema.index({ member: 1, date: -1, status: 1 });
ClassBookingSchema.index({ date: 1, status: 1 });

const ClassBooking = mongoose.model("classBooking", ClassBookingSchema);

module.exports = ClassBooking;
module.exports.BOOKING_STATUSES = BOOKING_STATUSES;
