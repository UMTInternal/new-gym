const mongoose = require("mongoose");

const MessageSchema = new mongoose.Schema({
  senderType: { type: String, enum: ["member", "staff"], required: true },
  senderName: { type: String, trim: true },
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  at: { type: Date, default: Date.now },
});

const SupportTicketSchema = new mongoose.Schema(
  {
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: true, index: true },
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer" },
    category: { type: String, enum: ["support", "trainer_chat", "renewal", "billing", "freeze"], default: "support" },
    subject: { type: String, required: [true, "Subject is required"], trim: true, maxlength: 200 },
    status: { type: String, enum: ["open", "in_progress", "resolved", "closed"], default: "open" },
    messages: [MessageSchema],
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("supportTicket", SupportTicketSchema);
