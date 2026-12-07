const Plan = require("./../models/plans");
const Subscription = require("./../models/subscriptions");
const sendError = require("./../utils/sendError");

const FIELDS = [
  "name",
  "category",
  "durationValue",
  "durationUnit",
  "price",
  "sportType",
  "maxMembers",
  "maxFreezeDays",
  "sessions",
  "grantsAccess",
  "accessFrom",
  "accessTo",
  "accessDays",
  "company",
  "description",
  "isActive",
];

const pick = (body) => {
  const out = {};
  FIELDS.forEach((f) => {
    if (f in body) out[f] = body[f] === "" && ["sportType", "maxFreezeDays", "sessions", "accessFrom", "accessTo"].includes(f) ? null : body[f];
  });
  return out;
};

// GET /api/plans?active=true  -> plans with how many memberships use each
exports.getPlans = async (req, res) => {
  try {
    const filter = req.query.active === "true" ? { isActive: true } : {};
    const plans = await Plan.find(filter).sort({ isActive: -1, price: 1 }).populate("sportType", "name").lean();
    const counts = await Subscription.aggregate([
      { $match: { status: "active", endDate: { $gt: new Date() } } },
      { $group: { _id: "$plan", count: { $sum: 1 } } },
    ]);
    const byPlan = new Map(counts.map((c) => [String(c._id), c.count]));
    res.send(plans.map((p) => ({ ...p, activeMemberships: byPlan.get(String(p._id)) || 0 })));
  } catch (err) {
    sendError(res, err);
  }
};

exports.getPlan = async (req, res) => {
  try {
    const plan = await Plan.findById(req.params.id).populate("sportType", "name");
    if (!plan) return res.status(404).send({ message: "Plan not found" });
    res.send(plan);
  } catch (err) {
    sendError(res, err);
  }
};

exports.addPlan = async (req, res) => {
  try {
    const plan = await Plan.create(pick(req.body));
    res.status(201).send(plan);
  } catch (err) {
    sendError(res, err);
  }
};

exports.updatePlan = async (req, res) => {
  try {
    const plan = await Plan.findById(req.params.id);
    if (!plan) return res.status(404).send({ message: "Plan not found" });
    plan.set(pick(req.body));
    await plan.save();
    res.send(plan);
  } catch (err) {
    sendError(res, err);
  }
};

// A plan that was ever sold is kept for history: it can only be deactivated
exports.deletePlan = async (req, res) => {
  try {
    const used = await Subscription.exists({ plan: req.params.id });
    if (used) {
      return res.status(409).send({
        message: "This plan has memberships on record. Deactivate it instead so it can no longer be sold.",
      });
    }
    const plan = await Plan.findByIdAndDelete(req.params.id);
    if (!plan) return res.status(404).send({ message: "Plan not found" });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};
