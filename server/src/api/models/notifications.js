const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
  title: {
    type: String,
    trim: true,
  },
  description: {
    type: String,
    trim: true,
  },
  avatar: {
    type: String,
  },
  member: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "member",
  },
  // the membership this notification is about (one per subscription and type)
  subscription: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "subscription",
  },
  // the payment whose expiry triggered this notification (one notification per payment)
  payment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "payment",
  },
  type: {
    type: String,
  },
  createdAt: {
    type: Date,
  },
  isUnRead: {
    type: Boolean,
  },
});

const Notification = mongoose.model("notification", notificationSchema);

module.exports = Notification;
