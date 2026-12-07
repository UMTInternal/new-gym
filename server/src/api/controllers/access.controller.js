const mongoose = require("mongoose");
const AccessDevice = require("./../models/accessDevices");
const AccessLog = require("./../models/accessLogs");
const sendError = require("./../utils/sendError");
const access = require("./../services/access");

const FIELDS = ["name", "kind", "location", "direction", "isActive"];
const pick = (body = {}) => Object.fromEntries(FIELDS.filter((f) => f in body).map((f) => [f, body[f]]));
const isId = (id) => mongoose.Types.ObjectId.isValid(String(id));

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

const findDevice = async (id) => {
  if (!isId(id)) throw Object.assign(new Error("Invalid device"), { status: 400 });
  const device = await AccessDevice.findById(id);
  if (!device) throw Object.assign(new Error("Device not found"), { status: 404 });
  return device;
};

// ---------------------------------------------------------------------------
// Managing devices (staff with settings.manage)

// GET /api/access/devices  -> devices with today's entries
exports.list = handle(async (req, res) => {
  const devices = await AccessDevice.find().sort({ name: 1 }).lean();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const counts = await AccessLog.aggregate([
    { $match: { at: { $gte: start }, device: { $in: devices.map((d) => d._id) } } },
    { $group: { _id: { device: "$device", result: "$result" }, count: { $sum: 1 } } },
  ]);
  res.send(
    devices.map((d) => {
      const mine = counts.filter((c) => String(c._id.device) === String(d._id));
      const sum = (results) => mine.filter((c) => results.includes(c._id.result)).reduce((n, c) => n + c.count, 0);
      return { ...d, today: { entries: sum(["allowed", "override"]), exits: sum(["exit"]), refused: sum(["denied", "duplicate", "invalid"]) } };
    })
  );
});

// POST /api/access/devices  -> the device with its key (shown only now)
exports.create = handle(async (req, res) => {
  const { key, keyHash, keyHint } = access.newDeviceKey();
  const device = await AccessDevice.create({ ...pick(req.body), keyHash, keyHint });
  const out = device.toObject();
  delete out.keyHash;
  res.status(201).send({ ...out, key });
});

exports.update = handle(async (req, res) => {
  const device = await findDevice(req.params.id);
  device.set(pick(req.body));
  await device.save();
  res.send(device);
});

// POST /api/access/devices/:id/key  -> a new key; the old one stops working
exports.newKey = handle(async (req, res) => {
  const device = await findDevice(req.params.id);
  const { key, keyHash, keyHint } = access.newDeviceKey();
  device.keyHash = keyHash;
  device.keyHint = keyHint;
  await device.save();
  res.send({ _id: device._id, name: device.name, keyHint, key });
});

exports.remove = handle(async (req, res) => {
  const device = await findDevice(req.params.id);
  await AccessDevice.deleteOne({ _id: device._id });
  res.send({ message: "deleted" });
});

// ---------------------------------------------------------------------------
// Called by the devices themselves, with their key in the X-Device-Key header

const deviceAuth = async (req, res, next) => {
  try {
    const device = await access.deviceFromKey(req.get("x-device-key"));
    if (!device) return res.status(401).send({ allow: false, message: "Unknown or disabled device key" });
    req.device = device;
    return next();
  } catch (err) {
    return sendError(res, err);
  }
};
exports.deviceAuth = deviceAuth;

// GET /api/access/ping  -> lets a device check its key and connection
exports.ping = (req, res) => res.send({ ok: true, device: req.device.name, direction: req.device.direction, time: new Date() });

// POST /api/access/scan { type: qr|rfid|biometric|code, value, direction?: in|out }
// Always answers 200 with { allow, direction, message, member? }: open the gate only when allow is true.
exports.scan = async (req, res) => {
  const device = req.device;
  const type = ["qr", "rfid", "biometric", "code"].includes(req.body?.type) ? req.body.type : "auto";
  let direction = device.direction;
  if (direction === "both" && ["in", "out"].includes(req.body?.direction)) direction = req.body.direction;
  try {
    const result = await access.scan({ type, value: req.body?.value, direction, device });
    const m = result.member;
    const name = `${m.firstName} ${m.lastName}`;
    let message = result.direction === "out" ? `Goodbye ${m.firstName}` : `Welcome ${m.firstName}`;
    if (result.direction === "in" && result.membership && !result.membership.active) {
      if (result.membership.grace) message += " (membership ended: grace period)";
      else if (!result.membership.expires) message += " (no membership)";
      else message += " (membership expired)";
    }
    res.send({
      allow: true,
      direction: result.direction,
      message,
      member: { id: m._id, name, memberCode: m.memberCode, photo: typeof m.profilePic === "string" ? m.profilePic : undefined },
    });
  } catch (err) {
    if (err.status && err.status < 500) {
      return res.send({ allow: false, code: err.code || "REFUSED", message: err.message });
    }
    console.error("access scan:", err);
    return res.status(500).send({ allow: false, code: "ERROR", message: "Could not check access; try again" });
  }
};
