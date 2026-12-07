const mongoose = require("mongoose");
const { Employee, Holiday, PerformanceReview } = require("../models/employees");
const Trainer = require("../models/trainers");
const TrainerAttendance = require("../models/trainerAttendance");
const TrainerLeave = require("../models/trainerLeaves");
const { Payroll } = require("../models/trainerPay");
const Counter = require("../models/counters");
const sendError = require("../utils/sendError");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fail = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

exports.listEmployees = handle(async (req, res) => {
  const filter = {};
  if (req.query.branch && isId(req.query.branch)) filter.branch = req.query.branch;
  if (req.query.department) filter.department = req.query.department;
  const rows = await Employee.find(filter)
    .sort({ fullName: 1 })
    .populate("user", "username email")
    .populate("trainer", "firstName lastName")
    .populate("branch", "name code")
    .lean();
  res.send(rows);
});

exports.createEmployee = handle(async (req, res) => {
  const b = req.body || {};
  const seq = await Counter.next("employee");
  const emp = await Employee.create({
    ...b,
    employeeCode: b.employeeCode || `EMP-${String(seq).padStart(4, "0")}`,
    user: isId(b.user) ? b.user : undefined,
    trainer: isId(b.trainer) ? b.trainer : undefined,
    branch: isId(b.branch) ? b.branch : undefined,
  });
  res.status(201).send(await Employee.findById(emp._id).populate("user", "username email").populate("branch", "name code"));
});

exports.updateEmployee = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid employee id");
  const b = { ...req.body };
  ["user", "trainer", "branch"].forEach((k) => {
    if (k in b && !b[k]) b[k] = undefined;
  });
  const emp = await Employee.findByIdAndUpdate(req.params.id, b, { new: true, runValidators: true })
    .populate("user", "username email")
    .populate("branch", "name code");
  if (!emp) throw fail(404, "Employee not found");
  res.send(emp);
});

exports.deleteEmployee = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid employee id");
  const emp = await Employee.findByIdAndDelete(req.params.id);
  if (!emp) throw fail(404, "Employee not found");
  res.send({ message: "deleted" });
});

exports.addDocument = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid employee id");
  const emp = await Employee.findById(req.params.id);
  if (!emp) throw fail(404, "Employee not found");
  if (!String(req.body.name || "").trim()) throw fail(400, "Document name is required");
  emp.documents.push({
    name: String(req.body.name).trim(),
    category: req.body.category || "contract",
    notes: String(req.body.notes || "").trim(),
    uploadedAt: new Date(),
  });
  await emp.save();
  res.status(201).send(emp.documents);
});

exports.listHolidays = handle(async (req, res) => {
  const rows = await Holiday.find().sort({ date: 1 }).populate("branch", "name code").lean();
  res.send(rows);
});

exports.createHoliday = handle(async (req, res) => {
  const b = req.body || {};
  const holiday = await Holiday.create({
    date: b.date,
    name: b.name,
    branch: isId(b.branch) ? b.branch : undefined,
    paid: b.paid !== false,
    description: b.description,
  });
  res.status(201).send(await Holiday.findById(holiday._id).populate("branch", "name code"));
});

exports.deleteHoliday = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid holiday id");
  const h = await Holiday.findByIdAndDelete(req.params.id);
  if (!h) throw fail(404, "Holiday not found");
  res.send({ message: "deleted" });
});

exports.listReviews = handle(async (req, res) => {
  const filter = {};
  if (req.query.employee && isId(req.query.employee)) filter.employee = req.query.employee;
  const rows = await PerformanceReview.find(filter)
    .sort({ reviewDate: -1 })
    .populate("employee", "fullName employeeCode department designation")
    .populate("reviewer", "username")
    .lean();
  res.send(rows);
});

exports.createReview = handle(async (req, res) => {
  const b = req.body || {};
  if (!isId(b.employee)) throw fail(400, "Choose an employee");
  if (!(await Employee.exists({ _id: b.employee }))) throw fail(404, "Employee not found");
  const review = await PerformanceReview.create({
    ...b,
    reviewer: req.userId,
    reviewerName: req.user?.username,
  });
  res.status(201).send(
    await PerformanceReview.findById(review._id).populate("employee", "fullName employeeCode department designation")
  );
});

exports.deleteReview = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid review id");
  const r = await PerformanceReview.findByIdAndDelete(req.params.id);
  if (!r) throw fail(404, "Review not found");
  res.send({ message: "deleted" });
});

exports.reports = handle(async (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const [employees, trainers, holidays, leaves, payrolls, reviews, attendance] = await Promise.all([
    Employee.find().populate("branch", "name").lean(),
    Trainer.find({ isActive: true }).select("firstName lastName employmentType").lean(),
    Holiday.find({ date: { $regex: `^${month}` } }).lean(),
    TrainerLeave.find({ from: { $regex: `^${month}` } }).populate("trainer", "firstName lastName").lean(),
    Payroll.find({ month }).lean(),
    PerformanceReview.find().sort({ reviewDate: -1 }).limit(100).populate("employee", "fullName department").lean(),
    TrainerAttendance.find({ date: { $regex: `^${month}` } }).lean(),
  ]);

  const byDepartment = new Map();
  employees.forEach((e) => {
    const d = e.department || "operations";
    byDepartment.set(d, (byDepartment.get(d) || 0) + 1);
  });

  const avgRating = reviews.length ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10 : null;

  res.send({
    month,
    summary: {
      totalEmployees: employees.length,
      activeEmployees: employees.filter((e) => e.status === "active").length,
      activeTrainers: trainers.length,
      holidaysThisMonth: holidays.length,
      leavesThisMonth: leaves.length,
      attendanceRecords: attendance.length,
      payrollPaidCount: payrolls.length,
      payrollTotalNet: Math.round(payrolls.reduce((s, p) => s + (p.net || 0), 0) * 100) / 100,
      avgReviewRating: avgRating,
      reviewsCount: reviews.length,
    },
    byDepartment: [...byDepartment.entries()].map(([department, count]) => ({ department, count })),
    holidays,
    leaves,
    reviews: reviews.slice(0, 20),
  });
});
