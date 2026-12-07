const mongoose = require("mongoose");
const { AuditLog, WebhookConfig } = require("../models/auditLogs");
const AccessLog = require("../models/accessLogs");
const Member = require("../models/members");
const Plan = require("../models/plans");
const Subscription = require("../models/subscriptions");
const Payment = require("../models/payments");
const Expense = require("../models/expenses");
const Product = require("../models/products");
const { Lead } = require("../models/leads");
const { Employee } = require("../models/employees");
const { Branch } = require("../models/branches");
const { Campaign, SurveyFeedback } = require("../models/campaigns");
const SupportTicket = require("../models/supportTickets");
const Settings = require("../models/settings");
const { deliverWebhook } = require("../services/audit");
const sendError = require("../utils/sendError");

const csvEscape = (v) => {
  const s = v === null || v === undefined ? "" : String(v);
  return `"${s.replace(/"/g, '""')}"`;
};

const toCsv = (headers, rows) => {
  const lines = [headers.map((h) => csvEscape(h.label)).join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(h.get(row))).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
};

exports.listAuditLogs = async (req, res) => {
  try {
    const { resource, method, limit = 100 } = req.query;
    const filter = {};
    if (resource) filter.resource = resource;
    if (method) filter.method = method.toUpperCase();
    const logs = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(Number(limit) || 100, 300))
      .lean();
    res.json(logs);
  } catch (err) {
    sendError(res, err, "Could not load audit logs");
  }
};

exports.downloadBackup = async (req, res) => {
  try {
    const [members, plans, subscriptions, payments, expenses, products, leads, employees, branches, campaigns, surveys, settings] =
      await Promise.all([
        Member.find().lean(),
        Plan.find().lean(),
        Subscription.find().lean(),
        Payment.find().lean(),
        Expense.find().lean(),
        Product.find().lean(),
        Lead.find().lean(),
        Employee.find().lean(),
        Branch.find().lean(),
        Campaign.find().lean(),
        SurveyFeedback.find().lean(),
        Settings.findOne({ key: "main" }).lean(),
      ]);

    const snapshot = {
      exportedAt: new Date().toISOString(),
      exportedBy: req.user?.username || "admin",
      version: "2.0",
      collections: {
        members,
        plans,
        subscriptions,
        payments,
        expenses,
        products,
        leads,
        employees,
        branches,
        campaigns,
        surveys,
        settings: settings ? [settings] : [],
      },
    };
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="gym-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  } catch (err) {
    sendError(res, err, "Could not create backup");
  }
};

exports.restoreBackup = async (req, res) => {
  try {
    const { collections, dryRun = false } = req.body || {};
    if (!collections || typeof collections !== "object") {
      return res.status(400).json({ message: "Backup JSON must contain a collections object" });
    }
    const modelMap = {
      branches: Branch,
      plans: Plan,
      members: Member,
      products: Product,
      leads: Lead,
      employees: Employee,
      expenses: Expense,
      subscriptions: Subscription,
      payments: Payment,
      campaigns: Campaign,
      surveys: SurveyFeedback,
    };

    const summary = {};
    for (const [key, Model] of Object.entries(modelMap)) {
      const items = Array.isArray(collections[key]) ? collections[key] : [];
      let inserted = 0;
      let skipped = 0;
      for (const doc of items) {
        if (!doc || !doc._id || !mongoose.Types.ObjectId.isValid(String(doc._id))) {
          skipped += 1;
          continue;
        }
        const exists = await Model.exists({ _id: doc._id });
        if (exists) {
          skipped += 1;
        } else {
          if (!dryRun) {
            await Model.collection.insertOne({ ...doc, _id: new mongoose.Types.ObjectId(String(doc._id)) });
          }
          inserted += 1;
        }
      }
      summary[key] = { totalInBackup: items.length, restored: inserted, skippedExistingOrInvalid: skipped };
    }

    res.json({ dryRun: Boolean(dryRun), restoredAt: new Date().toISOString(), summary });
  } catch (err) {
    sendError(res, err, "Could not restore backup");
  }
};

exports.exportExcel = async (req, res) => {
  try {
    const entity = String(req.query.entity || "members").toLowerCase();
    let csv = "";

    if (entity === "members") {
      const rows = await Member.find().sort({ createdAt: -1 }).lean();
      csv = toCsv(
        [
          { label: "Member Code", get: (r) => r.memberCode },
          { label: "First Name", get: (r) => r.firstName },
          { label: "Last Name", get: (r) => r.lastName },
          { label: "Phone", get: (r) => r.phoneNumber },
          { label: "Email", get: (r) => r.email || "" },
          { label: "Status", get: (r) => r.status },
          { label: "Loyalty Points", get: (r) => r.loyaltyPoints || 0 },
          { label: "Created At", get: (r) => r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 10) : "" },
        ],
        rows
      );
    } else if (entity === "payments") {
      const rows = await Payment.find().populate("member", "firstName lastName memberCode").sort({ date: -1 }).lean();
      csv = toCsv(
        [
          { label: "Receipt No", get: (r) => r.receiptNo || "" },
          { label: "Date", get: (r) => r.date ? new Date(r.date).toISOString().slice(0, 10) : "" },
          { label: "Member", get: (r) => (r.member ? `${r.member.firstName} ${r.member.lastName}` : "") },
          { label: "Amount", get: (r) => r.amount },
          { label: "Type", get: (r) => r.type },
          { label: "Method", get: (r) => r.method },
          { label: "Gateway", get: (r) => r.gateway || "manual" },
          { label: "Reference ID", get: (r) => r.referenceId || "" },
          { label: "Reconciled", get: (r) => (r.reconciled ? "Yes" : "No") },
        ],
        rows
      );
    } else if (entity === "expenses") {
      const rows = await Expense.find().sort({ date: -1 }).lean();
      csv = toCsv(
        [
          { label: "Date", get: (r) => r.date ? new Date(r.date).toISOString().slice(0, 10) : "" },
          { label: "Category", get: (r) => r.category },
          { label: "Vendor", get: (r) => r.vendor || "" },
          { label: "Amount", get: (r) => r.amount },
          { label: "Method", get: (r) => r.method },
          { label: "Description", get: (r) => r.description || "" },
        ],
        rows
      );
    } else if (entity === "leads") {
      const rows = await Lead.find().sort({ createdAt: -1 }).lean();
      csv = toCsv(
        [
          { label: "Name", get: (r) => `${r.firstName} ${r.lastName || ""}`.trim() },
          { label: "Phone", get: (r) => r.phone },
          { label: "Email", get: (r) => r.email || "" },
          { label: "Source", get: (r) => r.source },
          { label: "Stage", get: (r) => r.stage },
          { label: "Score", get: (r) => r.score },
          { label: "Lost Reason", get: (r) => r.lostReason || "" },
        ],
        rows
      );
    } else {
      return res.status(400).json({ message: `Unsupported export entity: ${entity}` });
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="gym-${entity}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  } catch (err) {
    sendError(res, err, "Could not export Excel CSV");
  }
};

exports.runRetention = async (req, res) => {
  try {
    const settings = await Settings.get();
    const days = Math.max(30, Number(req.body?.days || settings.security?.dataRetentionDays || 365));
    const cutoff = new Date(Date.now() - days * 86400000);
    const [auditResult, accessResult] = await Promise.all([
      AuditLog.deleteMany({ createdAt: { $lt: cutoff } }),
      AccessLog.deleteMany({ at: { $lt: cutoff } }),
    ]);
    res.json({
      retentionDays: days,
      cutoff: cutoff.toISOString(),
      purgedAuditLogs: auditResult.deletedCount || 0,
      purgedAccessLogs: accessResult.deletedCount || 0,
    });
  } catch (err) {
    sendError(res, err, "Could not run retention policy");
  }
};

exports.listWebhooks = async (req, res) => {
  try {
    const hooks = await WebhookConfig.find().sort({ createdAt: -1 }).lean();
    res.json(hooks);
  } catch (err) {
    sendError(res, err, "Could not load webhooks");
  }
};

exports.createWebhook = async (req, res) => {
  try {
    const hook = await WebhookConfig.create(req.body || {});
    res.status(201).json(hook);
  } catch (err) {
    sendError(res, err, "Could not create webhook");
  }
};

exports.updateWebhook = async (req, res) => {
  try {
    const hook = await WebhookConfig.findByIdAndUpdate(req.params.id, req.body || {}, { new: true, runValidators: true });
    if (!hook) return res.status(404).json({ message: "Webhook not found" });
    res.json(hook);
  } catch (err) {
    sendError(res, err, "Could not update webhook");
  }
};

exports.deleteWebhook = async (req, res) => {
  try {
    const hook = await WebhookConfig.findByIdAndDelete(req.params.id);
    if (!hook) return res.status(404).json({ message: "Webhook not found" });
    res.json({ deleted: true });
  } catch (err) {
    sendError(res, err, "Could not delete webhook");
  }
};

exports.testWebhook = async (req, res) => {
  try {
    const hook = await WebhookConfig.findById(req.params.id);
    if (!hook) return res.status(404).json({ message: "Webhook not found" });
    const result = await deliverWebhook(hook, "gym.test_ping", {
      triggeredBy: req.user?.username || "admin",
      webhookName: hook.name,
    });
    res.json({ hook, delivery: result });
  } catch (err) {
    sendError(res, err, "Could not test webhook");
  }
};

exports.listSupportTickets = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    const tickets = await SupportTicket.find(filter)
      .populate("member", "firstName lastName memberCode phoneNumber")
      .populate("trainer", "firstName lastName")
      .sort({ updatedAt: -1 })
      .lean();
    res.json(tickets);
  } catch (err) {
    sendError(res, err, "Could not load support tickets");
  }
};

exports.updateSupportTicket = async (req, res) => {
  try {
    const ticket = await SupportTicket.findByIdAndUpdate(
      req.params.id,
      { ...(req.body?.status ? { status: req.body.status } : {}) },
      { new: true }
    );
    if (!ticket) return res.status(404).json({ message: "Ticket not found" });
    res.json(ticket);
  } catch (err) {
    sendError(res, err, "Could not update ticket");
  }
};

exports.replySupportTicket = async (req, res) => {
  try {
    const ticket = await SupportTicket.findById(req.params.id);
    if (!ticket) return res.status(404).json({ message: "Ticket not found" });
    const text = String(req.body?.message || "").trim();
    if (!text) return res.status(400).json({ message: "Reply message is required" });
    ticket.messages.push({
      senderType: "staff",
      senderName: req.user?.username || "Staff",
      text,
      at: new Date(),
    });
    if (req.body?.status) ticket.status = req.body.status;
    else if (ticket.status === "open") ticket.status = "in_progress";
    await ticket.save();
    res.json(ticket);
  } catch (err) {
    sendError(res, err, "Could not reply to support ticket");
  }
};
