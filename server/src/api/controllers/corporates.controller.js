const mongoose = require("mongoose");
const Corporate = require("./../models/corporates");
const Member = require("./../models/members");
const sendError = require("./../utils/sendError");
const { membershipExpiries } = require("./../services/memberStatus");

const FIELDS = ["name", "contactPerson", "phone", "email", "address", "taxNumber", "discountPercent", "contractStart", "contractEnd", "notes", "isActive"];
const pick = (body = {}) => Object.fromEntries(FIELDS.filter((f) => f in body).map((f) => [f, body[f] === "" && /^contract/.test(f) ? null : body[f]]));
const fail = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err.code === 11000) return res.status(400).send({ message: "A company with this name already exists" });
    sendError(res, err);
  }
};

const find = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw fail(400, `Invalid id: ${id}`);
  const corporate = await Corporate.findById(id);
  if (!corporate) throw fail(404, "Company not found");
  return corporate;
};

// GET /api/corporates -> companies with how many employees are members, and how many train now
exports.list = handle(async (req, res) => {
  const [companies, counts] = await Promise.all([
    Corporate.find().sort({ name: 1 }).lean(),
    Member.aggregate([{ $match: { corporate: { $ne: null } } }, { $group: { _id: "$corporate", ids: { $push: "$_id" } } }]),
  ]);
  const expiries = await membershipExpiries(counts.flatMap((c) => c.ids));
  const byCompany = new Map(
    counts.map((c) => [String(c._id), { members: c.ids.length, activeMembers: c.ids.filter((id) => expiries.get(String(id))?.active).length }])
  );
  res.send(companies.map((c) => ({ ...c, members: 0, activeMembers: 0, ...byCompany.get(String(c._id)) })));
});

// GET /api/corporates/:id -> the company and its employees
exports.get = handle(async (req, res) => {
  const corporate = await find(req.params.id);
  const members = await Member.find({ corporate: corporate._id })
    .select("firstName lastName memberCode phoneNumber status employeeId profilePic")
    .sort({ firstName: 1 })
    .lean();
  const expiries = await membershipExpiries(members.map((m) => m._id));
  res.send({
    ...corporate.toObject(),
    employees: members.map((m) => {
      const e = expiries.get(String(m._id));
      return { ...m, membership: { active: Boolean(e?.active), frozen: Boolean(e?.frozen), expires: e?.expires || null, plan: e?.plan || null } };
    }),
  });
});

exports.create = handle(async (req, res) => {
  res.status(201).send(await Corporate.create(pick(req.body)));
});

exports.update = handle(async (req, res) => {
  const corporate = await find(req.params.id);
  corporate.set(pick(req.body));
  await corporate.save();
  res.send(corporate);
});

exports.remove = handle(async (req, res) => {
  await find(req.params.id);
  await Corporate.findByIdAndDelete(req.params.id); // the hook unlinks its employees
  res.send({ message: "deleted" });
});
