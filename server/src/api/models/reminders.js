const mongoose = require("mongoose");

// A reminder staff sent to a member (by WhatsApp, SMS, email or a call)
const ReminderSchema = new mongoose.Schema({
  member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: true },
  kind: { type: String, enum: { values: ["renewal", "expired", "payment"], message: "Unknown reminder kind: {VALUE}" }, required: true },
  // what the reminder was about (e.g. "renewal:<member>:2026-12-14"), so it is not offered twice
  key: { type: String, required: true },
  channel: { type: String, enum: { values: ["whatsapp", "sms", "email", "call", "other"], message: "Unknown channel: {VALUE}" }, default: "other" },
  message: { type: String, trim: true, maxlength: 1000 },
  sentAt: { type: Date, default: Date.now },
  by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  byName: { type: String, trim: true },
});

ReminderSchema.index({ key: 1 });
ReminderSchema.index({ member: 1, sentAt: -1 });

module.exports = mongoose.model("reminder", ReminderSchema);
