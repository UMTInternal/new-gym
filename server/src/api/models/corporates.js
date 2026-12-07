const mongoose = require("mongoose");

// A company whose employees train at the gym (corporate membership deals)
const CorporateSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Company name is required"], trim: true, unique: true },
    contactPerson: { type: String, trim: true },
    phone: { type: String, trim: true },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      validate: { validator: (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), message: "Please enter a valid email" },
    },
    address: { type: String, trim: true },
    taxNumber: { type: String, trim: true }, // e.g. GSTIN, for invoices to the company
    // default discount on memberships sold to its employees
    discountPercent: { type: Number, default: 0, min: [0, "Discount cannot be negative"], max: [100, "Discount is at most 100%"] },
    contractStart: Date,
    contractEnd: Date,
    notes: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

CorporateSchema.pre("validate", function checkContract(next) {
  if (this.contractStart && this.contractEnd && this.contractEnd < this.contractStart) {
    this.invalidate("contractEnd", "The contract cannot end before it starts");
  }
  next();
});

// Runs for findByIdAndDelete: employees stay members, without the company
CorporateSchema.post("findOneAndDelete", async (doc) => {
  if (!doc) return;
  await mongoose.model("member").updateMany({ corporate: doc._id }, { $unset: { corporate: 1, employeeId: 1 } });
});

const Corporate = mongoose.model("corporate", CorporateSchema);

module.exports = Corporate;
