const mongoose = require("mongoose");
const Coupon = require("./../models/coupons");
const Plan = require("./../models/plans");
const sendError = require("./../utils/sendError");
const { checkCoupon } = require("./../services/offers");

const FIELDS = ["code", "description", "type", "value", "validFrom", "validTo", "maxUses", "perMemberLimit", "newMembersOnly", "plans", "isActive"];
const NULLABLE = ["validFrom", "validTo", "maxUses"];
const pick = (body = {}) =>
  Object.fromEntries(FIELDS.filter((f) => f in body).map((f) => [f, body[f] === "" && NULLABLE.includes(f) ? null : body[f]]));
const fail = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err.code === 11000) return res.status(400).send({ message: "A coupon with this code already exists" });
    sendError(res, err);
  }
};

const find = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw fail(400, `Invalid id: ${id}`);
  const coupon = await Coupon.findById(id);
  if (!coupon) throw fail(404, "Coupon not found");
  return coupon;
};

exports.list = handle(async (req, res) => {
  res.send(await Coupon.find().sort({ isActive: -1, createdAt: -1 }).populate("plans", "name"));
});

// GET /api/coupons/check?code=SUMMER&plan=<id>&member=<id>  -> { code, amount, description } or 400 with the reason
exports.check = handle(async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(String(req.query.plan))) throw fail(400, "Choose a plan first");
  const plan = await Plan.findById(req.query.plan);
  if (!plan) throw fail(404, "Plan not found");
  const member = mongoose.Types.ObjectId.isValid(String(req.query.member)) ? req.query.member : null;
  const { coupon, amount } = await checkCoupon(req.query.code, plan, member);
  res.send({ code: coupon.code, amount, type: coupon.type, value: coupon.value, description: coupon.description || "" });
});

exports.create = handle(async (req, res) => {
  res.status(201).send(await Coupon.create(pick(req.body)));
});

exports.update = handle(async (req, res) => {
  const coupon = await find(req.params.id);
  coupon.set(pick(req.body));
  await coupon.save();
  res.send(coupon);
});

exports.remove = handle(async (req, res) => {
  const coupon = await find(req.params.id);
  await Coupon.deleteOne({ _id: coupon._id }); // memberships keep the code they were sold with
  res.send({ message: "deleted" });
});
