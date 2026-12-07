const mongoose = require("mongoose");
const { Lead, SalesTarget, LEAD_STAGES } = require("../models/leads");
const Member = require("../models/members");
const Trainer = require("../models/trainers");
const db = require("../models/auth");
const sendError = require("../utils/sendError");

const User = db.user;
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fail = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

function computeLeadScore(lead) {
  let score = 25;
  const srcPts = { referral: 25, walk_in: 22, call: 18, website: 15, social: 12, campaign: 12, other: 8 };
  const stagePts = { new: 5, contacted: 15, qualified: 30, trial_booked: 40, negotiation: 50, converted: 100, lost: 0 };
  score += srcPts[lead.source] || 10;
  score += stagePts[lead.stage] || 0;
  if (lead.followUps?.length) score += Math.min(15, lead.followUps.length * 4);
  if (lead.trialSession?.status === "completed") score += 10;
  if (lead.budget > 0) score += 5;
  score = Math.min(100, Math.max(0, score));

  let nextBestAction = "Call within 24h to qualify goals and offer a trial pass.";
  if (lead.stage === "contacted") nextBestAction = "Schedule a complimentary trial session or gym tour.";
  else if (lead.stage === "qualified") nextBestAction = "Book a trial session with a matching trainer.";
  else if (lead.stage === "trial_booked") nextBestAction = "Send trial reminder and prepare membership comparison options.";
  else if (lead.stage === "negotiation") nextBestAction = "Present limited-time offer or instalment option to close.";
  else if (lead.stage === "converted") nextBestAction = "Onboard member with fitness assessment and diet consultation.";
  else if (lead.stage === "lost") nextBestAction = "Add to 60-day win-back campaign if contact consent allows.";

  return { score, nextBestAction };
}

// Public webhook / website form capture (POST /api/crm/webhook)
exports.captureWebhook = handle(async (req, res) => {
  const b = req.body || {};
  if (!String(b.name || "").trim() || !String(b.phone || "").trim()) {
    throw fail(400, "Lead name and phone are required");
  }
  const scored = computeLeadScore({ source: b.source || "website", stage: "new", budget: b.budget });
  const lead = await Lead.create({
    name: String(b.name).trim(),
    phone: String(b.phone).trim(),
    email: b.email ? String(b.email).trim().toLowerCase() : undefined,
    source: b.source || "website",
    campaign: b.campaign,
    interest: b.interest,
    notes: b.notes,
    tags: Array.isArray(b.tags) ? b.tags : [],
    branch: isId(b.branch) ? b.branch : undefined,
    score: scored.score,
    aiNextBestAction: scored.nextBestAction,
    consent: b.consent || { whatsapp: true, sms: true, email: true, call: true },
  });
  res.status(201).send(lead);
});

exports.listLeads = handle(async (req, res) => {
  const filter = {};
  if (req.query.stage) filter.stage = req.query.stage;
  if (req.query.source) filter.source = req.query.source;
  if (req.query.assignedTo && isId(req.query.assignedTo)) filter.assignedTo = req.query.assignedTo;
  if (req.query.branch && isId(req.query.branch)) filter.branch = req.query.branch;
  const leads = await Lead.find(filter)
    .sort({ updatedAt: -1 })
    .populate("assignedTo", "username email")
    .populate("branch", "name code")
    .populate("trialSession.trainer", "firstName lastName")
    .populate("convertedMember", "firstName lastName memberCode")
    .lean();
  res.send(leads);
});

exports.createLead = handle(async (req, res) => {
  const b = req.body || {};
  const scored = computeLeadScore({ source: b.source || "walk_in", stage: b.stage || "new", budget: b.budget });
  const lead = await Lead.create({
    ...b,
    assignedTo: isId(b.assignedTo) ? b.assignedTo : req.userId,
    branch: isId(b.branch) ? b.branch : undefined,
    score: b.score ?? scored.score,
    aiNextBestAction: scored.nextBestAction,
    createdBy: req.userId,
  });
  res.status(201).send(
    await Lead.findById(lead._id).populate("assignedTo", "username email").populate("branch", "name code")
  );
});

exports.updateLead = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid lead id");
  const lead = await Lead.findById(req.params.id);
  if (!lead) throw fail(404, "Lead not found");
  const b = req.body || {};
  const fields = ["name", "phone", "email", "gender", "source", "campaign", "tags", "stage", "interest", "budget", "notes", "assignedTo", "branch", "nextFollowUpAt", "lostReason", "lostNotes", "consent"];
  fields.forEach((f) => {
    if (f in b) {
      if ((f === "assignedTo" || f === "branch") && !b[f]) lead[f] = undefined;
      else lead[f] = b[f];
    }
  });
  const scored = computeLeadScore(lead);
  lead.score = scored.score;
  lead.aiNextBestAction = scored.nextBestAction;
  await lead.save();
  res.send(
    await Lead.findById(lead._id)
      .populate("assignedTo", "username email")
      .populate("branch", "name code")
      .populate("trialSession.trainer", "firstName lastName")
      .populate("convertedMember", "firstName lastName memberCode")
  );
});

exports.deleteLead = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid lead id");
  const lead = await Lead.findByIdAndDelete(req.params.id);
  if (!lead) throw fail(404, "Lead not found");
  res.send({ message: "deleted" });
});

exports.addFollowUp = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid lead id");
  const lead = await Lead.findById(req.params.id);
  if (!lead) throw fail(404, "Lead not found");
  const channel = req.body.channel || "call";
  if (["whatsapp", "sms", "email", "call"].includes(channel) && lead.consent?.[channel] === false) {
    throw fail(403, `Lead opted out of ${channel.toUpperCase()} outreach`);
  }
  if (!String(req.body.note || "").trim()) throw fail(400, "Enter follow-up notes");
  lead.followUps.push({
    channel,
    note: String(req.body.note).trim(),
    outcome: String(req.body.outcome || "").trim(),
    by: req.userId,
    byName: req.user?.username,
    date: new Date(),
  });
  if (req.body.nextFollowUpAt) lead.nextFollowUpAt = new Date(req.body.nextFollowUpAt);
  if (lead.stage === "new") lead.stage = "contacted";
  const scored = computeLeadScore(lead);
  lead.score = scored.score;
  lead.aiNextBestAction = scored.nextBestAction;
  await lead.save();
  res.status(201).send(await Lead.findById(lead._id).populate("assignedTo", "username email").populate("branch", "name code"));
});

exports.bookTrial = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid lead id");
  const lead = await Lead.findById(req.params.id);
  if (!lead) throw fail(404, "Lead not found");
  const date = new Date(req.body.date || Date.now() + 86400000);
  if (Number.isNaN(date.getTime())) throw fail(400, "Invalid trial date");
  if (req.body.trainer && isId(req.body.trainer)) {
    if (!(await Trainer.exists({ _id: req.body.trainer }))) throw fail(404, "Trainer not found");
  }
  lead.trialSession = {
    date,
    trainer: isId(req.body.trainer) ? req.body.trainer : undefined,
    status: req.body.status || "scheduled",
    notes: String(req.body.notes || "").trim(),
  };
  if (lead.stage !== "converted" && lead.stage !== "lost") lead.stage = "trial_booked";
  const scored = computeLeadScore(lead);
  lead.score = scored.score;
  lead.aiNextBestAction = scored.nextBestAction;
  await lead.save();
  res.send(await Lead.findById(lead._id).populate("assignedTo", "username email").populate("trialSession.trainer", "firstName lastName"));
});

exports.convertLead = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid lead id");
  const lead = await Lead.findById(req.params.id);
  if (!lead) throw fail(404, "Lead not found");
  if (lead.convertedMember) {
    return res.send({ lead, member: await Member.findById(lead.convertedMember).lean() });
  }

  const parts = String(lead.name || "").trim().split(/\s+/);
  const firstName = parts[0] || "Member";
  const lastName = parts.slice(1).join(" ") || "-";
  const phoneDigits = Number(String(lead.phone || "").replace(/\D/g, "")) || 9999999999;

  const member = await Member.create({
    firstName,
    lastName,
    birthday: req.body.birthday ? new Date(req.body.birthday) : new Date("1995-01-01"),
    phoneNumber: phoneDigits,
    email: lead.email || undefined,
    gender: req.body.gender || lead.gender || "other",
    cin: req.body.cin || `LEAD-${Date.now().toString().slice(-7)}`,
    branch: lead.branch || undefined,
    fitnessGoals: lead.interest ? [lead.interest] : [],
    goalNotes: lead.notes || "",
    communication: {
      whatsapp: lead.consent?.whatsapp !== false,
      sms: lead.consent?.sms !== false,
      email: lead.consent?.email !== false,
      call: lead.consent?.call !== false,
    },
  });

  lead.stage = "converted";
  lead.convertedMember = member._id;
  lead.convertedAt = new Date();
  lead.conversionValue = Number(req.body.conversionValue) || 0;
  lead.score = 100;
  await lead.save();

  res.status(201).send({ lead, member });
});

exports.aiScoreLead = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid lead id");
  const lead = await Lead.findById(req.params.id);
  if (!lead) throw fail(404, "Lead not found");
  const { score, nextBestAction } = computeLeadScore(lead);
  lead.score = score;
  lead.aiNextBestAction = nextBestAction;
  await lead.save();
  res.send({ _id: lead._id, score, aiNextBestAction: nextBestAction });
});

exports.listTargets = handle(async (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const rows = await SalesTarget.find({ month }).populate("user", "username email").populate("branch", "name").lean();
  res.send(rows);
});

exports.saveTarget = handle(async (req, res) => {
  const { user, month, targetLeads, targetConversions, targetRevenue, branch } = req.body || {};
  if (!isId(user)) throw fail(400, "Choose a staff user");
  const m = month || new Date().toISOString().slice(0, 7);
  const doc = await SalesTarget.findOneAndUpdate(
    { user, month: m },
    {
      $set: {
        user,
        month: m,
        branch: isId(branch) ? branch : undefined,
        targetLeads: Math.max(0, Number(targetLeads) || 0),
        targetConversions: Math.max(0, Number(targetConversions) || 0),
        targetRevenue: Math.max(0, Number(targetRevenue) || 0),
      },
    },
    { upsert: true, new: true }
  ).populate("user", "username email");
  res.status(201).send(doc);
});

exports.performance = handle(async (req, res) => {
  const month = req.query.month || new Date().toISOString().slice(0, 7);
  const start = new Date(`${month}-01T00:00:00`);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);

  const [allLeads, monthLeads, targets, staff] = await Promise.all([
    Lead.find().lean(),
    Lead.find({ createdAt: { $gte: start, $lt: end } }).lean(),
    SalesTarget.find({ month }).populate("user", "username").lean(),
    User.find({ member: { $exists: false } }).select("username email").lean(),
  ]);

  const byStage = LEAD_STAGES.map((stage) => ({
    stage,
    count: allLeads.filter((l) => l.stage === stage).length,
  }));

  const sourceMap = new Map();
  allLeads.forEach((l) => {
    const s = sourceMap.get(l.source) || { source: l.source, total: 0, converted: 0 };
    s.total += 1;
    if (l.stage === "converted") s.converted += 1;
    sourceMap.set(l.source, s);
  });

  const lostMap = new Map();
  allLeads
    .filter((l) => l.stage === "lost")
    .forEach((l) => {
      const k = l.lostReason || "other";
      lostMap.set(k, (lostMap.get(k) || 0) + 1);
    });

  const staffPerf = staff.map((u) => {
    const mine = monthLeads.filter((l) => String(l.assignedTo) === String(u._id));
    const converted = allLeads.filter((l) => String(l.assignedTo) === String(u._id) && l.stage === "converted" && l.convertedAt >= start && l.convertedAt < end);
    const tgt = targets.find((t) => String(t.user?._id || t.user) === String(u._id));
    return {
      user: u,
      leads: mine.length,
      conversions: converted.length,
      revenue: converted.reduce((s, l) => s + (l.conversionValue || 0), 0),
      targetLeads: tgt?.targetLeads || 0,
      targetConversions: tgt?.targetConversions || 0,
      targetRevenue: tgt?.targetRevenue || 0,
    };
  });

  const convertedLeadsCount = allLeads.filter((l) => l.stage === "converted").length;
  const trialsBookedCount = allLeads.filter((l) => l.stage === "trial_booked" || Boolean(l.trialSession?.date)).length;
  const filteredStaff = staffPerf.filter((s) => s.leads > 0 || s.conversions > 0 || s.targetLeads > 0);

  res.send({
    month,
    totalLeads: allLeads.length,
    convertedCount: convertedLeadsCount,
    convertedLeads: convertedLeadsCount,
    trialsBooked: trialsBookedCount,
    conversionRate: allLeads.length ? Math.round((convertedLeadsCount / allLeads.length) * 1000) / 10 : 0,
    byStage,
    bySource: [...sourceMap.values()].map((s) => ({ ...s, count: s.total })),
    lostReasons: [...lostMap.entries()].map(([reason, count]) => ({ reason, count })),
    staffPerformance: filteredStaff,
    byStaff: filteredStaff.map((s) => ({
      userId: s.user._id,
      username: s.user.username,
      leads: s.leads,
      converted: s.conversions,
      revenue: s.revenue,
    })),
  });
});
