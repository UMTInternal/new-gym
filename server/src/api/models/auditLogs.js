const mongoose = require("mongoose");

const AuditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    actorName: { type: String, trim: true },
    action: { type: String, required: true, trim: true, index: true },
    resource: { type: String, trim: true },
    resourceId: { type: String, trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    method: { type: String, trim: true },
    path: { type: String, trim: true },
    statusCode: { type: Number },
    ip: { type: String, trim: true },
    detail: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true }
);

AuditLogSchema.index({ createdAt: -1 });

const WebhookConfigSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Webhook name is required"], trim: true },
    category: { type: String, enum: ["payment", "messaging", "access_device", "accounting"], default: "payment" },
    url: { type: String, required: [true, "Endpoint URL is required"], trim: true },
    secret: { type: String, trim: true },
    events: [{ type: String, trim: true }],
    isActive: { type: Boolean, default: true },
    lastTriggeredAt: { type: Date },
    lastStatus: { type: String, trim: true },
  },
  { timestamps: true }
);

const AuditLog = mongoose.model("auditLog", AuditLogSchema);
const WebhookConfig = mongoose.model("webhookConfig", WebhookConfigSchema);

module.exports = { AuditLog, WebhookConfig };
