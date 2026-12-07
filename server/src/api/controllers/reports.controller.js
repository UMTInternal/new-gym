const Payment = require("./../models/payments");
const Expense = require("./../models/expenses");
const sendError = require("./../utils/sendError");
const Settings = require("./../models/settings");
const R = require("./../services/reports");
const reportPdf = require("./../services/reportPdf");
const attendanceReport = require("./../services/attendanceReport");
const trainerReport = require("./../services/trainerReport");
const classReport = require("./../services/classReport");
const accountingReport = require("./../services/accountingReport");

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

// Everything in the overview report for a period
const buildSummary = async (query) => {
  const range = R.dayRange(query.from, query.to);
  const [finance, growth, attendance, snapshot, dues] = await Promise.all([
    R.finance(range),
    R.growth(range),
    R.attendance(range),
    R.memberSnapshot(),
    R.dues(),
  ]);
  const renewals = await R.pendingRenewals(snapshot);
  const { expiries, expiringIds, ...members } = snapshot;
  const { list, ...duesTotals } = dues;
  return {
    from: range.$gte,
    to: new Date(range.$lt.getTime() - 1),
    finance,
    growth,
    attendance,
    members: { ...members, pendingRenewals: renewals.count },
    dues: duesTotals,
    topDues: list.slice(0, 10),
  };
};

// GET /api/reports/summary?from=YYYY-MM-DD&to=YYYY-MM-DD  (default: this month)
exports.summary = handle(async (req, res) => {
  const { topDues, ...summary } = await buildSummary(req.query);
  res.send(summary);
});

// GET /api/reports/pdf?from=YYYY-MM-DD&to=YYYY-MM-DD  -> the overview as a downloadable PDF
exports.summaryPdf = handle(async (req, res) => {
  const [summary, settings] = await Promise.all([buildSummary(req.query), Settings.get()]);
  const pdf = reportPdf(summary, settings);
  const name = `report-${R.dayKey(summary.from)}-to-${R.dayKey(summary.to)}.pdf`;
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"` });
  res.send(pdf);
});

// GET /api/reports/dues  -> members who still owe money, with aging
exports.dues = handle(async (req, res) => {
  res.send(await R.dues());
});

// GET /api/reports/renewals  -> memberships that ended recently and were not renewed
exports.renewals = handle(async (req, res) => {
  res.send(await R.pendingRenewals(await R.memberSnapshot()));
});

// GET /api/reports/expiring  -> memberships ending within the warning period
exports.expiring = handle(async (req, res) => {
  const snapshot = await R.memberSnapshot();
  res.send({ days: snapshot.warningDays, list: await R.expiringList(snapshot) });
});

// GET /api/reports/daily-cash?date=YYYY-MM-DD  -> what came in and went out on one day
exports.dailyCash = handle(async (req, res) => {
  const date = req.query.date || undefined;
  const range = R.dayRange(date, date);
  const [payments, expenses] = await Promise.all([
    Payment.find({ date: range })
      .sort({ date: 1 })
      .populate("member", "firstName lastName memberCode")
      .populate("plan", "name")
      .populate("sportType", "name")
      .populate("recordedBy", "username"),
    Expense.find({ date: range }).sort({ date: 1 }),
  ]);
  const byMethod = {};
  payments.forEach((p) => {
    const m = p.method || "cash";
    byMethod[m] = Math.round(((byMethod[m] || 0) + p.amount) * 100) / 100;
  });
  const received = payments.filter((p) => p.amount > 0).reduce((s, p) => s + p.amount, 0);
  const refunded = -payments.filter((p) => p.amount < 0).reduce((s, p) => s + p.amount, 0);
  const spent = expenses.reduce((s, e) => s + e.amount, 0);
  const cashExpenses = expenses.filter((e) => e.method === "cash").reduce((s, e) => s + e.amount, 0);
  res.send({
    date: range.$gte,
    payments,
    expenses,
    byMethod,
    received: Math.round(received * 100) / 100,
    refunded: Math.round(refunded * 100) / 100,
    spent: Math.round(spent * 100) / 100,
    // cash that should be in the drawer: cash received - cash refunds - cash expenses
    cashInHand: Math.round(((byMethod.cash || 0) - cashExpenses) * 100) / 100,
  });
});

// GET /api/reports/attendance?from=YYYY-MM-DD&to=YYYY-MM-DD  -> visits by member, class, trainer, entrance and time
exports.attendance = handle(async (req, res) => {
  res.send(await attendanceReport.report(R.dayRange(req.query.from, req.query.to)));
});

// GET /api/reports/trainers?from&to  -> workload, sessions, feedback, revenue and client progress per trainer
exports.trainers = handle(async (req, res) => {
  res.send(await trainerReport.report(R.dayRange(req.query.from, req.query.to)));
});

// GET /api/reports/classes?from&to  -> class occupancy, utilization, rooms and no-show metrics
exports.classes = handle(async (req, res) => {
  res.send(await classReport.report(R.dayRange(req.query.from, req.query.to)));
});

// GET /api/reports/accounting?from&to  -> P&L, GST/tax, cash-flow, dues & reconciliation
exports.accounting = handle(async (req, res) => {
  res.send(await accountingReport.report(R.dayRange(req.query.from, req.query.to)));
});
