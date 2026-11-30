const mongoose = require("mongoose");
const Payment = require("./payments");
const Notifications = require("./notifications");

const MemberSchema = new mongoose.Schema({
  firstName: {
    type: String,
    required: true,
  },
  lastName: {
    type: String,
    required: true,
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
  gender: {
    type: String,
    required: true,
  },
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
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Runs for findByIdAndDelete / findOneAndDelete: remove the member's payments and notifications
MemberSchema.post("findOneAndDelete", async function (doc) {
  if (!doc) return;
  await Payment.deleteMany({ member: doc._id });
  await Notifications.deleteMany({ member: doc._id });
  // attendance.js requires nothing from here, so look the model up lazily
  await mongoose.model("attendance").deleteMany({ member: doc._id });
});

const Member = mongoose.model("member", MemberSchema);

module.exports = Member;
