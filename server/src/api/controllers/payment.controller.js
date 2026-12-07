const mongoose = require("mongoose");
const Payment = require("./../models/payments");
const sendError = require("./../utils/sendError");
const { nextNumber } = require("./../services/billing");
const R = require("./../services/reports");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));

// Legacy / one-off payments (sport + months). Membership payments go through
// POST /api/subscriptions/:id/payments so the membership balance stays right.
exports.addPayment = async (req, res) => {
  try {
    if (req.body.subscription) {
      return res
        .status(400)
        .send({ message: "Record membership payments on the membership (POST /api/subscriptions/:id/payments)" });
    }
    const { amount, credit, months, sportType, member, date, method, gateway, referenceId, note } = req.body;
    const payment = await Payment.create({
      amount,
      credit,
      months,
      sportType,
      member,
      date,
      method,
      gateway: gateway || "manual",
      referenceId: referenceId ? String(referenceId).trim() : undefined,
      note,
      recordedBy: req.userId,
      receiptNo: await nextNumber("receipt"),
    });
    res.status(201).send(payment);
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/payment?member=<id>
exports.getPayments = async (req, res) => {
  try {
    const filter = {};
    if (req.query.member) {
      if (!isId(req.query.member)) {
        return res.status(400).send({ message: "Invalid member" });
      }
      filter.member = req.query.member;
    }
    const payments = await Payment.find(filter)
      .sort({ date: -1 })
      .populate("member", "firstName lastName memberCode cin profilePic phoneNumber")
      .populate("sportType")
      .populate("plan", "name category")
      .populate("subscription", "startDate endDate status planSnapshot")
      .populate("storeSale", "receiptNo totalAmount status")
      .populate("reconciledBy", "username");
    res.send(payments);
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/payment/reconciliation?from&to&method&gateway&reconciled
exports.reconciliation = async (req, res) => {
  try {
    const filter = {};
    if (req.query.from || req.query.to) filter.date = R.dayRange(req.query.from, req.query.to);
    if (req.query.method) filter.method = req.query.method;
    if (req.query.gateway) filter.gateway = req.query.gateway;
    if (req.query.reconciled === "true") filter.reconciled = true;
    else if (req.query.reconciled === "false") filter.reconciled = { $ne: true };

    const rows = await Payment.find(filter)
      .sort({ date: -1 })
      .limit(500)
      .populate("member", "firstName lastName memberCode")
      .populate("subscription", "invoiceNo planSnapshot")
      .populate("storeSale", "receiptNo")
      .populate("reconciledBy", "username")
      .lean();

    const round2 = (n) => Math.round((n || 0) * 100) / 100;
    const reconciledTotal = round2(rows.filter((r) => r.reconciled).reduce((s, r) => s + (r.amount || 0), 0));
    const unreconciledTotal = round2(rows.filter((r) => !r.reconciled).reduce((s, r) => s + (r.amount || 0), 0));

    res.send({
      summary: {
        totalCount: rows.length,
        reconciledCount: rows.filter((r) => r.reconciled).length,
        unreconciledCount: rows.filter((r) => !r.reconciled).length,
        reconciledTotal,
        unreconciledTotal,
      },
      rows,
    });
  } catch (err) {
    sendError(res, err);
  }
};

// PATCH /api/payment/:id/reconcile { reconciled: boolean, note?, referenceId?, gateway? }
exports.reconcile = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(400).send({ message: "Invalid payment id" });
    const payment = await Payment.findById(req.params.id);
    if (!payment) return res.status(404).send({ message: "Payment not found" });

    const reconciled = req.body.reconciled !== false;
    payment.reconciled = reconciled;
    payment.reconciledAt = reconciled ? new Date() : undefined;
    payment.reconciledBy = reconciled ? req.userId : undefined;
    if ("note" in req.body) payment.reconcileNote = String(req.body.note || "").trim();
    if ("referenceId" in req.body) payment.referenceId = String(req.body.referenceId || "").trim();
    if ("gateway" in req.body) payment.gateway = req.body.gateway;
    await payment.save();

    res.send(await Payment.findById(payment._id).populate("reconciledBy", "username"));
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/payment/reconcile-bulk { ids: [], reconciled?: true, note? }
exports.reconcileBulk = async (req, res) => {
  try {
    const ids = (req.body.ids || []).filter(isId);
    if (!ids.length) return res.status(400).send({ message: "Select at least one payment" });
    const reconciled = req.body.reconciled !== false;
    const update = reconciled
      ? { $set: { reconciled: true, reconciledAt: new Date(), reconciledBy: req.userId, ...(req.body.note ? { reconcileNote: String(req.body.note).trim() } : {}) } }
      : { $set: { reconciled: false }, $unset: { reconciledAt: 1, reconciledBy: 1 } };
    const result = await Payment.updateMany({ _id: { $in: ids } }, update);
    res.send({ updated: result.modifiedCount || 0 });
  } catch (err) {
    sendError(res, err);
  }
};
