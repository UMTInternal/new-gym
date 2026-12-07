const mongoose = require("mongoose");

const User = mongoose.model(
  "user",
  new mongoose.Schema({
    username: String,
    email: String,
    password: String,
    roles: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "role",
      },
    ],
    // member app logins: the member this account belongs to
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", index: true, sparse: true },
    // multi-branch assignment & access restrictions
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    allowedBranches: [{ type: mongoose.Schema.Types.ObjectId, ref: "branch" }],
    // optional TOTP MFA & login security tracking
    mfaEnabled: { type: Boolean, default: false },
    mfaSecret: { type: String, select: false },
    failedLoginAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date },
    lastLoginAt: { type: Date },
  })
);
module.exports = User;
