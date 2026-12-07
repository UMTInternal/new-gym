const mongoose = require("mongoose");

// A turnstile, door controller, RFID / QR reader, biometric terminal or kiosk that asks the API
// whether to let someone in. It signs in with its own key (only a hash is stored).
const KINDS = ["turnstile", "door", "rfid_reader", "qr_reader", "biometric", "kiosk"];

const AccessDeviceSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, required: [true, "Device name is required"], maxlength: 60 },
    kind: { type: String, enum: { values: KINDS, message: "Unknown device type: {VALUE}" }, default: "turnstile" },
    location: { type: String, trim: true, maxlength: 60 }, // e.g. "Main entrance"
    // in: entry only, out: exit only, both: a scan lets the member in, or out if they are inside
    direction: { type: String, enum: { values: ["in", "out", "both"], message: "Direction must be in, out or both" }, default: "both" },
    keyHash: { type: String, select: false },
    keyHint: { type: String }, // last characters of the key, to recognise it
    isActive: { type: Boolean, default: true },
    lastSeenAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model("accessDevice", AccessDeviceSchema);
module.exports.KINDS = KINDS;
