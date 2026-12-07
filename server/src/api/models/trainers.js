const mongoose = require('mongoose');
require('./sportTypes'); // registers the model that sportTypes populates
const Schedule = require('./schedule');

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// A certificate the trainer holds (CPR, personal training, yoga, ...)
const CertificationSchema = new mongoose.Schema({
  name: { type: String, trim: true, required: [true, "Certification name is required"] },
  issuer: { type: String, trim: true },
  number: { type: String, trim: true },
  issuedOn: { type: Date },
  expiresOn: { type: Date },
});

// One working block in the weekly roster, e.g. Monday 06:00-12:00 (a day can have several)
const ShiftSchema = new mongoose.Schema(
  {
    day: { type: Number, min: 0, max: 6, required: true }, // 0 = Sunday
    from: { type: String, match: [TIME, "Shift times are HH:MM"], required: true },
    to: { type: String, match: [TIME, "Shift times are HH:MM"], required: true },
  },
  { _id: false }
);

// How the trainer is paid (only staff with payroll.manage see or change it)
const PaySchema = new mongoose.Schema(
  {
    // monthly: fixed salary; hourly: hours on the attendance sheet x rate; per_session: no base pay
    model: { type: String, enum: ["monthly", "hourly", "per_session"], default: "monthly" },
    baseSalary: { type: Number, min: 0, default: 0 },
    hourlyRate: { type: Number, min: 0, default: 0 },
    sessionRate: { type: Number, min: 0, default: 0 }, // per completed personal-training session
    classRate: { type: Number, min: 0, default: 0 }, // per class taught
    commissionPercent: { type: Number, min: 0, max: 100, default: 0 }, // of PT package payments collected
    targetSessions: { type: Number, min: 0, default: 0 }, // incentive: sessions in a month ...
    targetBonus: { type: Number, min: 0, default: 0 }, // ... earn this bonus
  },
  { _id: false }
);

const TrainerSchema = new mongoose.Schema({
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
  email: {
    type: String,
    trim: true,
    lowercase: true,
    unique: true,
    validate: {
        validator: function(v) {
            // any TLD length (.com, .info, .local, ...)
            return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
        },
        message: "Please enter a valid email"
    },
    required: [true, "Email required"]
  },
  phoneNumber: {
    type: Number,
    required: true,
  },
  gender: {
    type: String,
    required: true,
  },
  isActive: {
    type: Boolean,
    default: true
  },
  cin: {
    type: String,
    unique: true
  },
  sportTypes: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "sportType"
    }
  ],
  // profile
  bio: { type: String, trim: true, maxlength: [1000, "The bio is at most 1000 characters"] },
  skills: [{ type: String, trim: true }], // strength training, yoga, rehab, ...
  experienceYears: { type: Number, min: 0, max: 70 },
  employmentType: { type: String, enum: ["full_time", "part_time", "freelance"], default: "full_time" },
  joinedOn: { type: Date },
  certifications: [CertificationSchema],
  // weekly roster: when the trainer works and can be booked
  shifts: [ShiftSchema],
  acceptingClients: { type: Boolean, default: true },
  maxClients: { type: Number, min: 0 }, // empty: no limit
  availabilityNote: { type: String, trim: true },
  pay: { type: PaySchema, default: () => ({}) },
  // the staff login of this trainer (sees "My schedule", clocks in, asks for leave)
  user: { type: mongoose.Schema.Types.ObjectId, ref: "user", unique: true, sparse: true },
});

TrainerSchema.path("shifts").validate(function (shifts) {
  return (shifts || []).every((s) => !s.from || !s.to || s.from < s.to);
}, "A shift has to end after it starts (split overnight shifts into two)");

// Runs for findByIdAndDelete: remove the trainer's scheduled classes, unassign their clients and
// drop sessions that had not taken place yet (completed sessions stay for the history)
TrainerSchema.post("findOneAndDelete", async function (doc) {
  if (!doc) return;
  await Schedule.deleteMany({ trainer: doc._id });
  await mongoose.model("member").updateMany({ trainer: doc._id }, { $unset: { trainer: 1 } });
  await mongoose.model("trainingSession").deleteMany({ trainer: doc._id, status: "scheduled" });
  // their attendance sheet, leave and unpaid adjustments (months already paid stay in payroll)
  await mongoose.model("trainerAttendance").deleteMany({ trainer: doc._id });
  await mongoose.model("trainerLeave").deleteMany({ trainer: doc._id });
  await mongoose.model("payAdjustment").deleteMany({ trainer: doc._id });
});

const Trainer = mongoose.model('trainer', TrainerSchema);

module.exports = Trainer;
module.exports.TIME = TIME;
