const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const mongoose = require("mongoose");
const Payment = require("./payments");
const Notifications = require("./notifications");
const Counter = require("./counters");
const { DOCUMENTS_DIR } = require("../../config/paths");

const MEMBER_STATUSES = ["active", "inactive", "blocked"];
const formatMemberCode = (seq) => `MBR-${String(seq).padStart(5, "0")}`;
// secret in the member's QR code (digital / printed card); a new one makes the old card useless
const newCardToken = () => crypto.randomBytes(15).toString("base64url");
// what a QR code holds: a prefix so scanned text is recognised, then the token
const QR_PREFIX = "PGM:";

const MeasurementSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now },
  weight: { type: Number, min: 0 }, // kg
  height: { type: Number, min: 0 }, // cm
  bodyFat: { type: Number, min: 0, max: 100 }, // %
  chest: { type: Number, min: 0 }, // cm
  waist: { type: Number, min: 0 },
  hips: { type: Number, min: 0 },
  arms: { type: Number, min: 0 },
  thighs: { type: Number, min: 0 },
  notes: { type: String, trim: true },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
});

const DocumentSchema = new mongoose.Schema({
  name: { type: String, trim: true, required: true },
  category: { type: String, trim: true, default: "other" }, // id_proof, medical, contract, other
  fileName: { type: String, required: true }, // stored file in DOCUMENTS_DIR (never served statically)
  mimeType: String,
  size: Number,
  uploadedAt: { type: Date, default: Date.now },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
});

// Staff notes about the member
const NoteSchema = new mongoose.Schema({
  text: { type: String, trim: true, required: [true, "Note text is required"], maxlength: [2000, "Notes are at most 2000 characters"] },
  pinned: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
  by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  byName: { type: String, trim: true },
});

// Consent records are append-only: the latest record of a type is the member's current answer
const CONSENT_TYPES = ["terms", "waiver", "health", "photo", "data", "marketing"];
const CONSENT_METHODS = ["paper", "digital", "verbal"];
const ConsentSchema = new mongoose.Schema({
  type: { type: String, required: true, enum: { values: CONSENT_TYPES, message: "Unknown consent type: {VALUE}" } },
  granted: { type: Boolean, required: true },
  method: { type: String, enum: { values: CONSENT_METHODS, message: "Unknown consent method: {VALUE}" }, default: "paper" },
  date: { type: Date, default: Date.now },
  note: { type: String, trim: true, maxlength: 500 },
  createdAt: { type: Date, default: Date.now },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  recordedByName: { type: String, trim: true },
});

const MemberSchema = new mongoose.Schema({
  // gym-issued member ID, generated on creation (e.g. "MBR-00042")
  memberCode: {
    type: String,
    unique: true,
    sparse: true,
  },
  firstName: {
    type: String,
    required: true,
    trim: true,
  },
  lastName: {
    type: String,
    required: true,
    trim: true,
  },
  profilePic: {
    type: Object,
  },
  birthday: {
    type: Date,
    required: true,
  },
  phoneNumber: {
    type: Number,
    required: true,
  },
  email: {
    type: String,
    trim: true,
    lowercase: true,
    validate: {
      validator: (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
      message: "Please enter a valid email",
    },
  },
  address: { type: String, trim: true },
  gender: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: { values: MEMBER_STATUSES, message: "Status must be active, inactive or blocked" },
    default: "active",
  },
  blockedReason: { type: String, trim: true },
  // kept in sync with status (status === "active") for older code and clients
  isActive: {
    type: Boolean,
    default: true,
  },
  hasPaid: {
    type: Boolean,
    default: true,
  },
  cin: {
    type: String,
    unique: true,
  },
  emergencyContact: {
    name: { type: String, trim: true },
    relationship: { type: String, trim: true },
    phone: { type: String, trim: true },
  },
  medical: {
    bloodGroup: { type: String, trim: true },
    conditions: { type: String, trim: true },
    allergies: { type: String, trim: true },
    medications: { type: String, trim: true },
    injuries: { type: String, trim: true },
    notes: { type: String, trim: true },
  },
  fitnessGoals: [{ type: String, trim: true }],
  // the trainer looking after this member (personal trainer / fitness coach)
  trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer", index: true },
  // the qualified nutritionist looking after this member's diet & meal plans
  nutritionist: { type: mongoose.Schema.Types.ObjectId, ref: "user", index: true },
  goalNotes: { type: String, trim: true },
  goalTargets: {
    targetWeight: { type: Number, min: 0 },
    targetBodyFat: { type: Number, min: 0, max: 100 },
    weeklyWorkouts: { type: Number, min: 0, max: 21 },
    targetDate: { type: Date },
  },
  dietary: {
    dietType: { type: String, trim: true, default: "" },
    allergies: [{ type: String, trim: true }],
    intolerances: [{ type: String, trim: true }],
    dislikes: [{ type: String, trim: true }],
    preferences: [{ type: String, trim: true }],
    mealsPerDay: { type: Number, min: 1, max: 8, default: 4 },
    calorieTarget: { type: Number, min: 0 },
    proteinTarget: { type: Number, min: 0 },
    carbsTarget: { type: Number, min: 0 },
    fatsTarget: { type: Number, min: 0 },
    waterTargetLiters: { type: Number, min: 0 },
    notes: { type: String, trim: true, maxlength: 2000 },
  },
  measurements: [MeasurementSchema],
  documents: [DocumentSchema],
  notes: [NoteSchema],
  consents: [ConsentSchema],
  // how the gym may contact the member
  communication: {
    sms: { type: Boolean, default: true },
    whatsapp: { type: Boolean, default: true },
    email: { type: Boolean, default: true },
    call: { type: Boolean, default: true },
    reminders: { type: Boolean, default: true }, // renewal, payment and class reminders
    promotions: { type: Boolean, default: false }, // offers and news
    language: { type: String, trim: true },
    preferredTime: { type: String, trim: true }, // e.g. "evenings"
    doNotContact: { type: Boolean, default: false },
  },
  // family profile: dependents point at the primary member of the family
  familyHead: { type: mongoose.Schema.Types.ObjectId, ref: "member" },
  familyRelation: { type: String, trim: true }, // e.g. spouse, child (relation to the primary member)
  // corporate profile: the company the member works for
  corporate: { type: mongoose.Schema.Types.ObjectId, ref: "corporate" },
  employeeId: { type: String, trim: true },
  // the member who brought them in (referral offer)
  referredBy: { type: mongoose.Schema.Types.ObjectId, ref: "member" },
  // multi-branch membership & access rules
  branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch", index: true },
  accessibleBranches: [{ type: mongoose.Schema.Types.ObjectId, ref: "branch" }],
  crossBranchAccess: { type: Boolean, default: true },
  // loyalty & retention
  loyaltyPoints: { type: Number, default: 0, min: 0 },
  loyaltyHistory: [
    {
      points: Number,
      type: { type: String, enum: ["earn", "redeem", "referral", "bonus"], default: "earn" },
      reason: String,
      date: { type: Date, default: Date.now },
      by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    },
  ],
  // workout plan summary / AI-drafted plan assigned to member (reviewed by trainer)
  workoutPlan: {
    title: String,
    goal: String,
    daysPerWeek: Number,
    sessions: [mongoose.Schema.Types.Mixed],
    notes: String,
    schedule: String,
    aiGenerated: { type: Boolean, default: false },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    reviewedByName: String,
    reviewedAt: Date,
    updatedAt: Date,
  },
  aiConsent: { type: Boolean, default: true },
  // access credentials: QR card secret (never listed), RFID card / tag number, ID enrolled on a biometric device
  cardToken: { type: String, unique: true, sparse: true, select: false },
  cardIssuedAt: { type: Date },
  rfidTag: { type: String, trim: true, uppercase: true, unique: true, sparse: true, maxlength: [64, "RFID tag is at most 64 characters"] },
  biometricId: { type: String, trim: true, unique: true, sparse: true, maxlength: [64, "Biometric ID is at most 64 characters"] },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

MemberSchema.pre("save", async function assignMemberCode() {
  if (this.isModified("status") || this.isNew) this.isActive = this.status === "active";
  if (this.isNew && !this.memberCode) {
    this.memberCode = formatMemberCode(await Counter.next("member"));
  }
  if (this.isNew && !this.cardToken) {
    this.cardToken = newCardToken();
    this.cardIssuedAt = new Date();
  }
  // an emptied credential is removed (keeps the unique indexes sparse)
  ["rfidTag", "biometricId"].forEach((f) => {
    if (this[f] === "") this[f] = undefined;
  });
});

// Runs for findByIdAndDelete / findOneAndDelete: remove everything that belongs to the member
MemberSchema.post("findOneAndDelete", async function (doc) {
  if (!doc) return;
  await Payment.deleteMany({ member: doc._id });
  await Notifications.deleteMany({ member: doc._id });
  // attendance and subscriptions require nothing from here, so look the models up lazily
  await mongoose.model("attendance").deleteMany({ member: doc._id });
  await mongoose.model("subscription").deleteMany({ member: doc._id });
  await mongoose.model("subscription").updateMany({ sharedWith: doc._id }, { $pull: { sharedWith: doc._id } });
  await mongoose.model("user").deleteMany({ member: doc._id }); // the member's app login
  await mongoose.model("trainingSession").deleteMany({ member: doc._id });
  await mongoose.model("dietPlan").deleteMany({ member: doc._id });
  await mongoose.model("nutritionLog").deleteMany({ member: doc._id });
  await mongoose.model("classBooking").deleteMany({ member: doc._id });
  await mongoose.model("classAttendance").deleteMany({ member: doc._id });
  // family members of a deleted primary member stay, without the family link
  await mongoose.model("member").updateMany({ familyHead: doc._id }, { $unset: { familyHead: 1, familyRelation: 1 } });
  (doc.documents || []).forEach((d) => {
    fs.promises.unlink(path.join(DOCUMENTS_DIR, d.fileName)).catch(() => {});
  });
});

const Member = mongoose.model("member", MemberSchema);

module.exports = Member;
module.exports.MEMBER_STATUSES = MEMBER_STATUSES;
module.exports.CONSENT_TYPES = CONSENT_TYPES;
module.exports.CONSENT_METHODS = CONSENT_METHODS;
module.exports.formatMemberCode = formatMemberCode;
module.exports.newCardToken = newCardToken;
module.exports.QR_PREFIX = QR_PREFIX;
