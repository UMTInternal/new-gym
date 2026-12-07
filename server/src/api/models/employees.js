const mongoose = require("mongoose");

const EmployeeDocSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  category: { type: String, trim: true, default: "contract" },
  notes: { type: String, trim: true },
  uploadedAt: { type: Date, default: Date.now },
});

const EmployeeSchema = new mongoose.Schema(
  {
    employeeCode: { type: String, trim: true, unique: true, sparse: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "user", unique: true, sparse: true },
    trainer: { type: mongoose.Schema.Types.ObjectId, ref: "trainer" },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    fullName: { type: String, required: [true, "Employee name is required"], trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    department: {
      type: String,
      enum: ["management", "sales", "front_desk", "training", "nutrition", "finance", "operations"],
      default: "operations",
    },
    designation: { type: String, trim: true },
    employmentType: { type: String, enum: ["full_time", "part_time", "contract", "freelance"], default: "full_time" },
    joinedOn: { type: Date, default: Date.now },
    status: { type: String, enum: ["active", "on_leave", "terminated"], default: "active" },
    salary: {
      baseSalary: { type: Number, min: 0, default: 0 },
      allowance: { type: Number, min: 0, default: 0 },
      bankAccount: { type: String, trim: true },
      taxId: { type: String, trim: true },
    },
    shifts: [
      {
        day: { type: Number, min: 0, max: 6 },
        from: String,
        to: String,
      },
    ],
    emergencyContact: {
      name: { type: String, trim: true },
      phone: { type: String, trim: true },
    },
    documents: [EmployeeDocSchema],
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

const HolidaySchema = new mongoose.Schema(
  {
    date: { type: String, required: true, match: [/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"] },
    name: { type: String, required: [true, "Holiday name is required"], trim: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "branch" },
    paid: { type: Boolean, default: true },
    description: { type: String, trim: true },
  },
  { timestamps: true }
);

const PerformanceReviewSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: "employee", required: true },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    reviewerName: { type: String, trim: true },
    period: { type: String, required: [true, "Review period is required"], trim: true },
    reviewDate: { type: Date, default: Date.now },
    rating: { type: Number, required: true, min: 1, max: 5 },
    kpis: [
      {
        metric: String,
        target: String,
        achieved: String,
        score: { type: Number, min: 1, max: 5 },
      },
    ],
    strengths: { type: String, trim: true },
    improvements: { type: String, trim: true },
    goals: { type: String, trim: true },
    status: { type: String, enum: ["draft", "finalized"], default: "finalized" },
  },
  { timestamps: true }
);

const Employee = mongoose.model("employee", EmployeeSchema);
const Holiday = mongoose.model("holiday", HolidaySchema);
const PerformanceReview = mongoose.model("performanceReview", PerformanceReviewSchema);

module.exports = { Employee, Holiday, PerformanceReview };
