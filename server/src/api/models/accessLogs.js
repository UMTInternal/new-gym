const mongoose = require("mongoose");

// Every attempt to get in or out: by staff at the desk, a scanned card, a device or the member app.
// Kept as the audit trail for refused entries, duplicates, unknown cards and overrides.
const RESULTS = ["allowed", "override", "denied", "duplicate", "invalid", "exit"];
const METHODS = ["staff", "manual", "qr", "rfid", "biometric", "code", "app", "class"];

const AccessLogSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now },
  member: { type: mongoose.Schema.Types.ObjectId, ref: "member" },
  memberName: { type: String, trim: true }, // kept when the member is deleted
  result: { type: String, enum: RESULTS, required: true },
  direction: { type: String, enum: ["in", "out"], default: "in" },
  method: { type: String, enum: METHODS, default: "staff" },
  device: { type: mongoose.Schema.Types.ObjectId, ref: "accessDevice" },
  deviceName: { type: String, trim: true },
  code: { type: String, trim: true }, // e.g. NO_VALID_MEMBERSHIP, ALREADY_IN, UNKNOWN_CREDENTIAL
  reason: { type: String, trim: true },
  credential: { type: String, trim: true }, // masked card / tag number for unknown credentials
  attendance: { type: mongoose.Schema.Types.ObjectId, ref: "attendance" },
  by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  byName: { type: String, trim: true },
});

AccessLogSchema.index({ at: -1 });
AccessLogSchema.index({ member: 1, at: -1 });
AccessLogSchema.index({ result: 1, at: -1 });

module.exports = mongoose.model("accessLog", AccessLogSchema);
module.exports.RESULTS = RESULTS;
module.exports.METHODS = METHODS;
