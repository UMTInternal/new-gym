const mongoose = require("mongoose");

const LEAD_SOURCES = ["website", "social", "walk_in", "call", "referral", "campaign", "other"];
const LEAD_STAGES = ["new", "contacted", "qualified", "trial_booked", "negotiation", "converted", "lost"];
const LOST_REASONS = ["price", "location", "timing", "joined_competitor", "not_interested", "unreachable", "other"];

const FollowUpSchema = new mongoose.Schema({
  date: { type: Date, default: Date.now },
  channel: { type: String, enum: ["call", "whatsapp", "sms", "email", "in_person"], default: "call" },
  note: { type: String, trim: true, required: true },
  outcome: { type: String, trim: true },
  by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  byName: { type: String, trim: true },
});

const LeadSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Lead name is required"], trim: true },
    phone: { type: String, required: [true, "Phone number is required"], trim: true },
    email: { type: String, trim: true, lowercase: true },
    gender: { type: String, trim: true },
    source: { type: String, enum: LEAD_SOURCES, default: "walk_in" },
    campaign: { type: String, trim: true },
    tags: [{ type: String, trim: true }],
    stage: { type: String, enum: LEAD_STAGES, default: "new", index: true },
    score: { type: Number, min: 0, max: 100, default: 40 },
    aiNextBestAction: { type: String, trim: true },
    interest: { type: String, trim: true },
    budget: { type: Number, min: 0 },
    notes: { type: String, trim: true },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "user", index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    nextFollowUpAt: { type: Date },
    trialSession: {
      date: { type: Date },
      trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer" },
      status: { type: String, enum: ["scheduled", "completed", "no_show", "cancelled"] },
      notes: { type: String, trim: true },
    },
    lostReason: { type: String, enum: [...LOST_REASONS, ""] },
    lostNotes: { type: String, trim: true },
    convertedMember: { type: mongoose.Schema.Types.ObjectId, ref: "member" },
    convertedAt: { type: Date },
    conversionValue: { type: Number, min: 0, default: 0 },
    consent: {
      whatsapp: { type: Boolean, default: true },
      sms: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
      call: { type: Boolean, default: true },
    },
    followUps: [FollowUpSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

LeadSchema.index({ stage: 1, createdAt: -1 });
LeadSchema.index({ assignedTo: 1, nextFollowUpAt: 1 });

const SalesTargetSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    month: { type: String, required: true, match: [/^\d{4}-\d{2}$/, "Month must be YYYY-MM"] },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    targetLeads: { type: Number, min: 0, default: 20 },
    targetConversions: { type: Number, min: 0, default: 8 },
    targetRevenue: { type: Number, min: 0, default: 50000 },
  },
  { timestamps: true }
);

SalesTargetSchema.index({ user: 1, month: 1 }, { unique: true });

const Lead = mongoose.model("lead", LeadSchema);
const SalesTarget = mongoose.model("salesTarget", SalesTargetSchema);

module.exports = { Lead, SalesTarget, LEAD_SOURCES, LEAD_STAGES, LOST_REASONS };
