const mongoose = require("mongoose");

// Gym-wide configuration: one document with _id "gym"
const SettingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "gym" },
    gymName: { type: String, trim: true, default: "Pocket Gym" },
    address: { type: String, trim: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    email: { type: String, trim: true, default: "" },
    // country calling code added to local phone numbers in WhatsApp links (e.g. 91)
    phoneCountryCode: { type: String, trim: true, default: "", match: [/^\d{0,4}$/, "Country code is 1-4 digits, without +"] },
    currency: { type: String, trim: true, default: "INR", maxlength: 8 },
    // tax (e.g. GST): rate in %, and whether plan prices already include it
    taxName: { type: String, trim: true, default: "GST", maxlength: 20 },
    taxNumber: { type: String, trim: true, default: "" }, // e.g. GSTIN
    taxRate: { type: Number, default: 0, min: [0, "Tax rate cannot be negative"], max: [100, "Tax rate is at most 100%"] },
    taxInclusive: { type: Boolean, default: true },
    // split the tax in two halves on invoices (CGST + SGST)
    splitTax: { type: Boolean, default: false },
    invoicePrefix: { type: String, trim: true, default: "INV-", maxlength: 12 },
    receiptPrefix: { type: String, trim: true, default: "RCT-", maxlength: 12 },
    creditNotePrefix: { type: String, trim: true, default: "CN-", maxlength: 12 },
    storeReceiptPrefix: { type: String, trim: true, default: "STR-", maxlength: 12 },
    supportedGateways: {
      type: [String],
      default: ["manual", "razorpay", "stripe", "paytm", "phonepe", "pos_terminal"],
    },
    invoiceFooter: { type: String, trim: true, default: "Thank you for training with us!", maxlength: 300 },
    // days before the end of a membership when a reminder is raised
    expiryWarningDays: { type: Number, default: 7, min: 0, max: 60 },
    // days after the end of a membership during which the member may still check in (with a warning)
    gracePeriodDays: { type: Number, default: 0, min: 0, max: 60 },
    // money still owed this many days after the sale counts as overdue in reports
    duesOverdueDays: { type: Number, default: 30, min: [1, "Overdue after at least 1 day"], max: [365, "Overdue after at most 365 days"] },
    // referral offer: discount on the new member's first membership, free days for the referrer
    referralDiscountPercent: { type: Number, default: 0, min: [0, "Discount cannot be negative"], max: [100, "Discount is at most 100%"] },
    referralRewardDays: { type: Number, default: 0, min: [0, "Days cannot be negative"], max: [365, "At most 365 days"] },
    // reminder messages; placeholders: {name} {plan} {date} {amount} {gym}
    renewalReminderTemplate: {
      type: String,
      trim: true,
      maxlength: 600,
      default: "Hi {name}, your {plan} membership at {gym} ends on {date}. Renew now to keep training without a break!",
    },
    expiredReminderTemplate: {
      type: String,
      trim: true,
      maxlength: 600,
      default: "Hi {name}, your {plan} membership at {gym} ended on {date}. We miss you! Renew today and get back on track.",
    },
    paymentReminderTemplate: {
      type: String,
      trim: true,
      maxlength: 600,
      default: "Hi {name}, this is a reminder from {gym}: {amount} is still due on your membership. Thank you!",
    },
    // memberships that ended within this many days without a renewal are "pending renewals"
    renewalWindowDays: { type: Number, default: 90, min: [1, "Renewal window is at least 1 day"], max: [365, "Renewal window is at most 365 days"] },
    // refuse check-in without a valid membership (staff with attendance.override can still let them in)
    blockWithoutMembership: { type: Boolean, default: false },
    // refuse check-in while the member owes money past the overdue limit (duesOverdueDays)
    blockOverdueDues: { type: Boolean, default: false },
    // members may check themselves in from the member app; with a code, they must enter the code shown at the desk
    selfCheckIn: { type: Boolean, default: false },
    selfCheckInCode: { type: String, trim: true, default: "", maxlength: [12, "The check-in code is at most 12 characters"] },
    // a second check-in within this many minutes at a device is a double tap, not an alert
    duplicateScanMinutes: { type: Number, default: 2, min: 0, max: 60 },
    // members may cancel a training session from the member app up to this many hours before it starts
    sessionCancelHours: { type: Number, default: 12, min: 0, max: 168 },
    // the usual length of a training session in minutes (booking default)
    sessionMinutes: { type: Number, default: 60, min: 15, max: 240 },
    // group class booking & slot rules
    classRooms: {
      type: [String],
      default: ["Studio A", "Studio B", "Spin Room", "CrossFit Box", "Main Floor"],
    },
    classBookingWindowDays: { type: Number, default: 14, min: 1, max: 90 },
    classCancelHours: { type: Number, default: 4, min: 0, max: 168 },
    classMaxActiveBookings: { type: Number, default: 6, min: 0, max: 50 },
    classMaxDailyBookings: { type: Number, default: 2, min: 0, max: 20 },
    classNoShowLimit: { type: Number, default: 3, min: 0, max: 30 },
    classNoShowWindowDays: { type: Number, default: 30, min: 1, max: 365 },
    // Security, password policy, privacy & AI governance
    security: {
      minPasswordLength: { type: Number, default: 6, min: 6, max: 32 },
      requireUppercase: { type: Boolean, default: false },
      requireNumber: { type: Boolean, default: false },
      maxFailedLogins: { type: Number, default: 10, min: 0, max: 50 },
      mfaEnabledForStaff: { type: Boolean, default: false },
      dataRetentionDays: { type: Number, default: 365, min: 30, max: 3650 },
      privacyPolicyText: {
        type: String,
        trim: true,
        default: "Member personal, health and payment data is processed only with consent and retained according to gym retention rules.",
      },
      aiEnabled: { type: Boolean, default: true },
      aiRequireHumanReview: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

const Settings = mongoose.model("settings", SettingsSchema);

let cache = null;
let cachedAt = 0;

// The settings (cached for a few seconds; created with defaults on first use)
Settings.get = async () => {
  if (cache && Date.now() - cachedAt < 5000) return cache;
  const doc =
    (await Settings.findById("gym").lean()) ||
    (await Settings.findOneAndUpdate({ _id: "gym" }, { $setOnInsert: { _id: "gym" } }, { upsert: true, new: true }).lean());
  cache = doc;
  cachedAt = Date.now();
  return doc;
};

Settings.clearCache = () => {
  cache = null;
};

module.exports = Settings;
