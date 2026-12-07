const mongoose = require("mongoose");
const { Campaign, SurveyFeedback } = require("../models/campaigns");
const Member = require("../models/members");
const Attendance = require("../models/attendance");
const R = require("../services/reports");
const { dayString, lastVisits } = require("../services/memberStatus");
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

exports.retention = handle(async (req, res) => {
  const now = new Date();
  const [snapshot, members, visits] = await Promise.all([
    R.memberSnapshot(now),
    Member.find({ status: "active" })
      .select("firstName lastName memberCode birthday phoneNumber email loyaltyPoints communication createdAt")
      .lean(),
    lastVisits(),
  ]);

  const cutoff21 = dayString(new Date(now.getTime() - 21 * 86400000));
  const todayMD = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const inactive = [];
  const birthdays = [];
  members.forEach((m) => {
    const exp = snapshot.expiries.get(String(m._id));
    const lv = visits.get(String(m._id)) || null;
    if (exp?.active && (!lv || lv < cutoff21)) {
      inactive.push({ member: m, lastVisit: lv, plan: exp.plan });
    }
    if (m.birthday) {
      const b = new Date(m.birthday);
      const md = `${String(b.getMonth() + 1).padStart(2, "0")}-${String(b.getDate()).padStart(2, "0")}`;
      if (md === todayMD) birthdays.push(m);
    }
  });

  const loyaltyLeaders = [...members]
    .filter((m) => (m.loyaltyPoints || 0) > 0)
    .sort((a, b) => (b.loyaltyPoints || 0) - (a.loyaltyPoints || 0))
    .slice(0, 20);

  res.send({
    inactiveCount: inactive.length,
    inactive: inactive.slice(0, 50),
    birthdaysToday: birthdays,
    expiringCount: snapshot.expiringSoon,
    expiredCount: snapshot.expiredMemberships,
    loyaltyLeaders,
  });
});

exports.listCampaigns = handle(async (req, res) => {
  const rows = await Campaign.find().sort({ createdAt: -1 }).select("-deliveries").lean();
  res.send(rows);
});

exports.createCampaign = handle(async (req, res) => {
  const c = await Campaign.create({ ...req.body, createdBy: req.userId });
  res.status(201).send(c);
});

exports.deleteCampaign = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid campaign id");
  const c = await Campaign.findByIdAndDelete(req.params.id);
  if (!c) throw fail(404, "Campaign not found");
  res.send({ message: "deleted" });
});

exports.sendCampaign = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid campaign id");
  const campaign = await Campaign.findById(req.params.id);
  if (!campaign) throw fail(404, "Campaign not found");

  const now = new Date();
  const snapshot = await R.memberSnapshot(now);
  const members = await Member.find({ status: "active", ...(campaign.branch ? { branch: campaign.branch } : {}) })
    .select("firstName lastName phoneNumber email birthday communication")
    .lean();
  const visits = await lastVisits();
  const cutoff = dayString(new Date(now.getTime() - 21 * 86400000));
  const todayMD = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const targets = members.filter((m) => {
    const exp = snapshot.expiries.get(String(m._id));
    if (campaign.audience === "expiring_soon") return Boolean(snapshot.expiringIds.includes(String(m._id)));
    if (campaign.audience === "expired") return Boolean(exp && !exp.active && !exp.frozen);
    if (campaign.audience === "inactive_30d") {
      const lv = visits.get(String(m._id));
      return Boolean(exp?.active && (!lv || lv < cutoff));
    }
    if (campaign.audience === "birthday_today") {
      if (!m.birthday) return false;
      const b = new Date(m.birthday);
      return `${String(b.getMonth() + 1).padStart(2, "0")}-${String(b.getDate()).padStart(2, "0")}` === todayMD;
    }
    return true;
  });

  const isPromo = ["promotion", "win_back"].includes(campaign.type);
  const ch = campaign.channel === "push" ? "email" : campaign.channel;
  const deliveries = [];
  let sent = 0;
  let skippedNoConsent = 0;

  targets.forEach((m) => {
    const comm = m.communication || {};
    const hasContact = ch === "email" ? Boolean(m.email) : Boolean(m.phoneNumber);
    const consentOk =
      !comm.doNotContact &&
      comm[ch] !== false &&
      (isPromo ? comm.promotions !== false : comm.reminders !== false) &&
      hasContact;

    if (consentOk) {
      sent += 1;
      deliveries.push({ member: m._id, memberName: `${m.firstName} ${m.lastName}`, channel: campaign.channel, status: "sent", sentAt: now });
    } else {
      skippedNoConsent += 1;
      deliveries.push({ member: m._id, memberName: `${m.firstName} ${m.lastName}`, channel: campaign.channel, status: "skipped_no_consent", sentAt: now });
    }
  });

  campaign.status = "sent";
  campaign.sentAt = now;
  campaign.deliveries = deliveries.slice(0, 500);
  campaign.stats = {
    targeted: targets.length,
    consented: sent,
    sent,
    skippedNoConsent,
    responses: campaign.stats?.responses || 0,
    conversions: campaign.stats?.conversions || 0,
  };
  await campaign.save();
  res.send(campaign);
});

exports.trackCampaign = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid campaign id");
  const campaign = await Campaign.findById(req.params.id);
  if (!campaign) throw fail(404, "Campaign not found");
  if (req.body.responses !== undefined) campaign.stats.responses = Math.max(0, Number(req.body.responses) || 0);
  if (req.body.conversions !== undefined) campaign.stats.conversions = Math.max(0, Number(req.body.conversions) || 0);
  await campaign.save();
  res.send(campaign);
});

exports.loyalty = handle(async (req, res) => {
  const { member: memberId, points, type = "earn", reason } = req.body || {};
  if (!isId(memberId)) throw fail(400, "Choose a member");
  const pts = Number(points);
  if (!Number.isFinite(pts) || pts <= 0) throw fail(400, "Points must be greater than 0");
  const member = await Member.findById(memberId);
  if (!member) throw fail(404, "Member not found");

  if (type === "redeem") {
    if ((member.loyaltyPoints || 0) < pts) throw fail(400, "Insufficient loyalty points");
    member.loyaltyPoints -= pts;
  } else {
    member.loyaltyPoints = (member.loyaltyPoints || 0) + pts;
  }
  member.loyaltyHistory.push({ points: pts, type, reason: String(reason || "").trim() || type, by: req.userId, date: new Date() });
  await member.save();
  res.send({ memberId: member._id, loyaltyPoints: member.loyaltyPoints, loyaltyHistory: member.loyaltyHistory.slice(-10) });
});

exports.listSurveys = handle(async (req, res) => {
  const rows = await SurveyFeedback.find()
    .sort({ createdAt: -1 })
    .limit(200)
    .populate("member", "firstName lastName memberCode")
    .populate("repliedBy", "username")
    .lean();
  res.send(rows);
});

exports.createSurvey = handle(async (req, res) => {
  if (!isId(req.body.member)) throw fail(400, "Choose a member");
  const s = await SurveyFeedback.create(req.body);
  res.status(201).send(await SurveyFeedback.findById(s._id).populate("member", "firstName lastName memberCode"));
});

exports.replySurvey = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid survey id");
  const s = await SurveyFeedback.findById(req.params.id);
  if (!s) throw fail(404, "Feedback not found");
  if ("staffReply" in req.body) s.staffReply = String(req.body.staffReply || "").trim();
  if ("reviewRequested" in req.body) s.reviewRequested = Boolean(req.body.reviewRequested);
  s.status = "reviewed";
  s.repliedBy = req.userId;
  s.repliedAt = new Date();
  await s.save();
  res.send(await SurveyFeedback.findById(s._id).populate("member", "firstName lastName memberCode").populate("repliedBy", "username"));
});

exports.analytics = handle(async (req, res) => {
  const [campaigns, surveys] = await Promise.all([Campaign.find().lean(), SurveyFeedback.find().lean()]);
  const sentCampaigns = campaigns.filter((c) => c.status === "sent");
  const totalTargeted = sentCampaigns.reduce((s, c) => s + (c.stats?.targeted || 0), 0);
  const totalSent = sentCampaigns.reduce((s, c) => s + (c.stats?.sent || 0), 0);
  const totalResponses = sentCampaigns.reduce((s, c) => s + (c.stats?.responses || 0), 0);
  const totalConversions = sentCampaigns.reduce((s, c) => s + (c.stats?.conversions || 0), 0);

  const avgRating = surveys.length ? Math.round((surveys.reduce((s, x) => s + x.rating, 0) / surveys.length) * 10) / 10 : 0;
  const npsList = surveys.filter((s) => typeof s.npsScore === "number");
  const promoters = npsList.filter((s) => s.npsScore >= 9).length;
  const detractors = npsList.filter((s) => s.npsScore <= 6).length;
  const nps = npsList.length ? Math.round(((promoters - detractors) / npsList.length) * 100) : 0;

  res.send({
    campaignsCount: campaigns.length,
    sentCount: sentCampaigns.length,
    totalTargeted,
    totalSent,
    totalResponses,
    totalConversions,
    responseRate: totalSent ? Math.round((totalResponses / totalSent) * 1000) / 10 : 0,
    conversionRate: totalSent ? Math.round((totalConversions / totalSent) * 1000) / 10 : 0,
    surveysCount: surveys.length,
    avgRating,
    nps,
  });
});
