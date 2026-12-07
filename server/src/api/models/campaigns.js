const mongoose = require("mongoose");

const CampaignSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Campaign name is required"], trim: true },
    type: {
      type: String,
      enum: ["renewal", "win_back", "birthday", "promotion", "survey", "announcement"],
      default: "promotion",
    },
    channel: { type: String, enum: ["whatsapp", "sms", "email", "push"], default: "whatsapp" },
    audience: {
      type: String,
      enum: ["all_active", "expiring_soon", "expired", "inactive_30d", "birthday_today", "custom"],
      default: "all_active",
    },
    subject: { type: String, trim: true },
    messageTemplate: { type: String, required: [true, "Message template is required"], trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    status: { type: String, enum: ["draft", "scheduled", "sent"], default: "draft" },
    sentAt: { type: Date },
    stats: {
      targeted: { type: Number, default: 0 },
      consented: { type: Number, default: 0 },
      sent: { type: Number, default: 0 },
      skippedNoConsent: { type: Number, default: 0 },
      responses: { type: Number, default: 0 },
      conversions: { type: Number, default: 0 },
    },
    deliveries: [
      {
        member: { type: mongoose.Schema.Types.ObjectId, ref: "member" },
        memberName: String,
        channel: String,
        status: { type: String, enum: ["sent", "skipped_no_consent", "failed"] },
        sentAt: Date,
        responded: { type: Boolean, default: false },
        converted: { type: Boolean, default: false },
      },
    ],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

const SurveyFeedbackSchema = new mongoose.Schema(
  {
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: true },
    campaign: { type: mongoose.Schema.Types.ObjectId, ref: "campaign" },
    npsScore: { type: Number, min: 0, max: 10 },
    rating: { type: Number, min: 1, max: 5, required: true },
    category: {
      type: String,
      enum: ["general", "facilities", "trainers", "classes", "nutrition", "support"],
      default: "general",
    },
    comment: { type: String, trim: true, maxlength: 2000 },
    reviewRequested: { type: Boolean, default: false },
    status: { type: String, enum: ["submitted", "reviewed"], default: "submitted" },
    staffReply: { type: String, trim: true },
    repliedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    repliedAt: { type: Date },
  },
  { timestamps: true }
);

const Campaign = mongoose.model("campaign", CampaignSchema);
const SurveyFeedback = mongoose.model("surveyFeedback", SurveyFeedbackSchema);

module.exports = { Campaign, SurveyFeedback };
