const mongoose = require("mongoose");

const OperatingHourSchema = new mongoose.Schema(
  {
    day: { type: Number, min: 0, max: 6, required: true },
    open: { type: String, default: "06:00" },
    close: { type: String, default: "22:00" },
    closed: { type: Boolean, default: false },
  },
  { _id: false }
);

const BranchSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Branch name is required"], trim: true },
    code: { type: String, trim: true, uppercase: true, unique: true, sparse: true },
    address: { type: String, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    taxNumber: { type: String, trim: true },
    manager: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    operatingHours: [OperatingHourSchema],
    allowCrossBranchMembers: { type: Boolean, default: true },
    isHeadquarters: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const BranchTransferSchema = new mongoose.Schema(
  {
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member", required: true },
    fromBranch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    toBranch: { type: mongoose.Schema.Types.ObjectId, ref: "branch", required: true },
    reason: { type: String, trim: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    byName: { type: String, trim: true },
    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const Branch = mongoose.model("branch", BranchSchema);
const BranchTransfer = mongoose.model("branchTransfer", BranchTransferSchema);

module.exports = { Branch, BranchTransfer };
