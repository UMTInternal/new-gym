const mongoose = require("mongoose");

// A discount code staff can enter when selling a membership
const CouponSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, "Coupon code is required"],
      trim: true,
      uppercase: true,
      unique: true,
      match: [/^[A-Z0-9_-]{3,30}$/, "Codes are 3-30 letters, digits, - or _"],
    },
    description: { type: String, trim: true },
    type: { type: String, enum: { values: ["percent", "amount"], message: "Type must be percent or amount" }, default: "percent" },
    value: { type: Number, required: [true, "Discount value is required"], min: [0.01, "The discount must be more than 0"] },
    validFrom: Date,
    validTo: Date, // inclusive: the code works until the end of this day
    maxUses: { type: Number, default: null, min: [1, "At least 1 use"] }, // null = unlimited
    usedCount: { type: Number, default: 0, min: 0 },
    perMemberLimit: { type: Number, default: 1, min: [1, "At least 1 use per member"] },
    newMembersOnly: { type: Boolean, default: false }, // only for a member's first membership
    plans: [{ type: mongoose.Schema.Types.ObjectId, ref: "plan" }], // empty = every plan
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

CouponSchema.pre("validate", function checkCoupon(next) {
  if (this.type === "percent" && this.value > 100) this.invalidate("value", "A percentage discount is at most 100%");
  if (this.validFrom && this.validTo && this.validTo < this.validFrom) this.invalidate("validTo", "The code cannot end before it starts");
  next();
});

module.exports = mongoose.model("coupon", CouponSchema);
