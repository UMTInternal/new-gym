// Access control: who may come in, recording entries and exits, and the audit log.
// Used by the front desk (staff check-in and card scans), access devices (turnstiles, RFID,
// biometric and QR readers) and the member app (self check-in).
const crypto = require("crypto");
const Member = require("../models/members");
const Attendance = require("../models/attendance");
const AccessLog = require("../models/accessLogs");
const AccessDevice = require("../models/accessDevices");
const Subscription = require("../models/subscriptions");
const Plan = require("../models/plans");
const Payment = require("../models/payments");
const Settings = require("../models/settings");
const Notification = require("../models/notifications");
const { dayString, membershipExpiries, membershipOf } = require("./memberStatus");
const S = require("./subscriptions");

const MEMBER_FIELDS = "memberCode firstName lastName cin phoneNumber profilePic isActive status blockedReason gender";
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MS = 86400000;

const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const nameOf = (m) => `${m.firstName} ${m.lastName}`;
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const minutesOf = (t) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
const startOfDay = (d = new Date()) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
// show only the end of a card / tag number in logs and alerts
const mask = (value) => {
  const v = String(value || "");
  return v.length > 4 ? `…${v.slice(-4)}` : v;
};

// ---------------------------------------------------------------------------
// Credentials

// Find the member a scanned / typed credential belongs to.
// type: qr | rfid | biometric | code | auto (desk scanner: QR, member ID, CIN or RFID number)
exports.resolveCredential = async (type, raw) => {
  const value = String(raw ?? "").trim();
  if (!value) return { member: null, method: type };
  const find = (filter) => Member.findOne(filter).select(MEMBER_FIELDS);
  const isQr = value.toUpperCase().startsWith(Member.QR_PREFIX);
  if (type === "qr" || isQr) {
    const token = isQr ? value.slice(Member.QR_PREFIX.length) : value;
    return { member: token ? await find({ cardToken: token }) : null, method: "qr" };
  }
  if (type === "rfid") return { member: await find({ rfidTag: value.toUpperCase() }), method: "rfid" };
  if (type === "biometric") return { member: await find({ biometricId: value }), method: "biometric" };
  // member ID or CIN (printed card barcode, or typed), then an RFID card read by a desk reader
  const byCode = await find({ $or: [{ memberCode: value.toUpperCase() }, { cin: value }] });
  if (byCode) return { member: byCode, method: "code" };
  if (type === "auto") {
    const byTag = await find({ rfidTag: value.toUpperCase() });
    if (byTag) return { member: byTag, method: "rfid" };
  }
  return { member: null, method: type === "auto" ? "code" : type };
};

// ---------------------------------------------------------------------------
// Rules

// Is `now` inside a plan's entry hours / days?
const planAllows = (plan, now) => {
  if (plan.accessDays?.length && !plan.accessDays.includes(now.getDay())) return false;
  if (!plan.accessFrom || !plan.accessTo) return true;
  const t = now.getHours() * 60 + now.getMinutes();
  const from = minutesOf(plan.accessFrom);
  const to = minutesOf(plan.accessTo);
  return from < to ? t >= from && t < to : t >= from || t < to; // overnight windows, e.g. 22:00-06:00
};

const planWindow = (plan) => {
  const parts = [];
  if (plan.accessFrom && plan.accessTo) parts.push(`${plan.accessFrom}-${plan.accessTo}`);
  if (plan.accessDays?.length) parts.push(plan.accessDays.map((d) => DAY_NAMES[d]).join(", "));
  return parts.join(" on ");
};

// The running memberships that let the member in; null when none restricts the time of entry
const outsidePlanHours = async (memberId, now) => {
  const subs = await Subscription.find({
    $or: [{ member: memberId }, { sharedWith: memberId }],
    status: "active",
    startDate: { $lte: now },
    endDate: { $gt: now },
    "planSnapshot.grantsAccess": { $ne: false },
  })
    .select("plan startDate endDate status freezes planSnapshot")
    .lean();
  const running = subs.filter((s) => S.statusOf(s, now) === "active");
  if (!running.length) return null;
  const plans = await Plan.find({ _id: { $in: running.map((s) => s.plan) } })
    .select("name accessFrom accessTo accessDays")
    .lean();
  const byId = new Map(plans.map((p) => [String(p._id), p]));
  const restricted = [];
  for (const sub of running) {
    const plan = byId.get(String(sub.plan));
    if (!plan || planAllows(plan, now)) return null; // a deleted plan or one open now lets them in
    restricted.push(plan);
  }
  const plan = restricted[0];
  return `can only come in ${planWindow(plan)} (${plan.name})`;
};

// Money owed for longer than the overdue limit
const overdueDues = async (memberId, settings, now) => {
  const limit = new Date(now.getTime() - (settings.duesOverdueDays ?? 30) * DAY_MS);
  const rows = await Payment.aggregate([
    { $match: { member: memberId, credit: { $gt: 0 } } },
    { $group: { _id: null, due: { $sum: "$credit" }, since: { $min: "$date" } } },
  ]);
  const r = rows[0];
  if (!r || !r.since || new Date(r.since) > limit) return null;
  return Math.round(r.due * 100) / 100;
};

// Can the member come in? { ok, code, reason, overridable, membership }
exports.evaluate = async (member, { now = new Date(), date = dayString(now), settings } = {}) => {
  const conf = settings || (await Settings.get());
  const membership = membershipOf(await membershipExpiries([member._id], now), member._id);
  const deny = (code, reason, overridable = true) => ({ ok: false, code, reason, overridable, membership });
  if (member.status === "blocked") {
    return deny("SUSPENDED", `is suspended${member.blockedReason ? `: ${member.blockedReason}` : ""}`, false);
  }
  // past days are only being marked present: the entry rules are for coming in now
  if (date !== dayString(now)) return { ok: true, membership };

  const valid = membership.active || membership.grace;
  if (conf.blockWithoutMembership && !valid) {
    let reason = "has no membership";
    if (membership.frozen) reason = "has a frozen membership";
    else if (membership.expires) reason = "has an expired membership";
    return deny("NO_VALID_MEMBERSHIP", reason);
  }
  if (membership.active) {
    const hours = await outsidePlanHours(member._id, now);
    if (hours) return deny("OUTSIDE_PLAN_HOURS", hours);
  }
  if (conf.blockOverdueDues) {
    const due = await overdueDues(member._id, conf, now);
    if (due) return deny("DUES_OVERDUE", `owes ${due} ${conf.currency || ""} unpaid for more than ${conf.duesOverdueDays ?? 30} days`.replace("  ", " "));
  }
  return { ok: true, membership };
};

// ---------------------------------------------------------------------------
// Audit log and alerts

const log = (entry) =>
  AccessLog.create({
    ...entry,
    memberName: entry.member ? nameOf(entry.member) : entry.memberName,
    member: entry.member?._id,
    device: entry.device?._id,
    deviceName: entry.device?.name,
  }).catch((err) => console.error("access log:", err.message));

// One staff notification per kind and member (or credential) a day
const alert = async ({ type, member, title, description }) => {
  const filter = { type, createdAt: { $gte: startOfDay() } };
  if (member) filter.member = member._id;
  else filter.description = description;
  if (await Notification.exists(filter)) return;
  await Notification.create({
    title,
    description,
    avatar: "/static/icons/ic_notification_credit.png",
    member: member?._id,
    type,
    createdAt: new Date(),
    isUnRead: true,
  });
};
exports.alert = alert;

// ---------------------------------------------------------------------------
// Entries and exits

const event = (type, opts, at) => ({ type, at, method: opts.method || "staff", device: opts.device?._id, by: opts.by });

// Let a member in. opts: { method, device, by, byName, override, overrideReason, canOverride, date, checkIn, now }
// Throws 403 (refused, with code), 409 (already in) or 400.
exports.enter = async (member, opts = {}) => {
  const now = opts.now || new Date();
  const date = opts.date || dayString(now);
  const today = date === dayString(now);
  const settings = await Settings.get();
  const who = { member, method: opts.method || "staff", device: opts.device, by: opts.by, byName: opts.byName };

  const verdict = await exports.evaluate(member, { now, date, settings });
  let override = false;
  if (!verdict.ok) {
    if (opts.override && verdict.overridable) {
      if (!opts.canOverride) throw fail(403, "You are not allowed to let members in past an access rule");
      if (!String(opts.overrideReason || "").trim()) throw fail(400, "Give a reason for the override; it is recorded");
      override = true;
    } else {
      await log({ ...who, result: "denied", code: verdict.code, reason: verdict.reason });
      throw fail(403, `${nameOf(member)} ${verdict.reason}`, {
        code: verdict.code,
        membership: verdict.membership,
        overridable: verdict.overridable,
      });
    }
  }

  let checkIn = opts.checkIn ? new Date(opts.checkIn) : null;
  if (!checkIn && today) checkIn = now;
  if (checkIn && Number.isNaN(checkIn.getTime())) throw fail(400, "Invalid check-in time");
  const overrideReason = override ? String(opts.overrideReason).trim() : undefined;

  let record = await Attendance.findOne({ member: member._id, date });
  let reentry = false;
  if (record) {
    const inside = !record.checkOut || !record.checkIn;
    if (inside) {
      if (!today) throw fail(409, `${nameOf(member)} is already checked in for ${date}`, { code: "ALREADY_IN" });
      // a second scan right after the first is a double tap, anything else may be a shared card
      const lastIn = [...(record.events || [])].reverse().find((e) => e.type === "in")?.at || record.checkIn;
      const doubleTap = lastIn && now - lastIn < (settings.duplicateScanMinutes ?? 2) * 60000;
      if (!doubleTap || who.method === "staff") {
        await log({ ...who, result: "duplicate", code: "ALREADY_IN", reason: "Already inside", attendance: record._id });
        if (who.method !== "staff") {
          await alert({
            type: "access_duplicate",
            member,
            title: nameOf(member),
            description: `tried to get in again while already inside${opts.device ? ` (${opts.device.name})` : ""}: possible shared card`,
          });
        }
      }
      const since = record.checkIn ? ` since ${hhmm(record.checkIn)}` : "";
      throw fail(409, `${nameOf(member)} is already checked in${since}`, { code: "ALREADY_IN", attendance: record });
    }
    // back after going out
    record.checkOut = undefined;
    record.events.push(event("in", who, checkIn));
    if (override) {
      record.override = true;
      record.overrideReason = [record.overrideReason, overrideReason].filter(Boolean).join("; ");
    }
    await record.save();
    reentry = true;
  } else {
    try {
      record = await Attendance.create({
        member: member._id,
        date,
        checkIn: checkIn || undefined,
        method: today ? who.method : "manual",
        events: checkIn ? [event("in", who, checkIn)] : [],
        recordedBy: opts.by,
        override,
        overrideReason,
      });
    } catch (err) {
      if (err.code === 11000) throw fail(409, `${nameOf(member)} is already checked in for ${date}`, { code: "ALREADY_IN" });
      throw err;
    }
  }

  await log({
    ...who,
    method: today ? who.method : "manual",
    result: override ? "override" : "allowed",
    code: override ? verdict.code : undefined,
    reason: override ? `${verdict.reason}. Override: ${overrideReason}` : reentry ? "Back in" : undefined,
    attendance: record._id,
  });
  if (override) {
    await Notification.create({
      title: nameOf(member),
      description: `let in by ${opts.byName || "staff"} although they ${verdict.reason}. Reason: ${overrideReason}`,
      avatar: "/static/icons/ic_notification_credit.png",
      member: member._id,
      type: "access_override",
      createdAt: now,
      isUnRead: true,
    });
  }
  return { attendance: record, member, membership: verdict.membership, reentry, override };
};

// Let a member out (never refused: nobody is kept inside). Records the exit on today's visit.
exports.leave = async (member, opts = {}) => {
  const now = opts.now || new Date();
  const who = { member, method: opts.method || "staff", device: opts.device, by: opts.by, byName: opts.byName };
  const record = await Attendance.findOne({ member: member._id, date: dayString(now) });
  if (!record || !record.checkIn || record.checkOut) {
    await log({ ...who, result: "exit", direction: "out", code: "EXIT_WITHOUT_ENTRY", reason: "Went out without a recorded entry" });
    return { attendance: record, member, exitOnly: true };
  }
  record.checkOut = opts.at ? new Date(opts.at) : now;
  if (record.checkOut < record.checkIn) throw fail(400, "Check-out cannot be before check-in");
  record.events.push(event("out", who, record.checkOut));
  await record.save();
  await log({ ...who, result: "exit", direction: "out", attendance: record._id });
  return { attendance: record, member };
};

// Is the member inside right now (checked in today and not out)?
exports.isInside = async (memberId, now = new Date()) =>
  Boolean(await Attendance.exists({ member: memberId, date: dayString(now), checkIn: { $ne: null }, checkOut: null }));

// A scanned credential at the desk or a device: in, out, or toggle ("both": out if inside)
exports.scan = async ({ type = "auto", value, direction = "both", ...opts }) => {
  const { member, method } = await exports.resolveCredential(type, value);
  const who = { ...opts, method };
  if (!member) {
    await log({ result: "invalid", method, device: opts.device, by: opts.by, byName: opts.byName, code: "UNKNOWN_CREDENTIAL", credential: mask(value), reason: "Card or code not recognised" });
    if (opts.device) {
      await alert({
        type: "access_invalid",
        title: "Unknown card",
        description: `An unknown ${method === "qr" ? "QR code" : "card"} (${mask(value)}) was used at ${opts.device.name}`,
      });
    }
    throw fail(404, "Card or code not recognised", { code: "UNKNOWN_CREDENTIAL" });
  }
  if (direction === "out") return { ...(await exports.leave(member, who)), direction: "out" };
  if (direction === "both" && (await exports.isInside(member._id))) {
    // a second tap right after coming in is not a way out
    const settings = await Settings.get();
    const record = await Attendance.findOne({ member: member._id, date: dayString() });
    const lastIn = [...(record?.events || [])].reverse().find((e) => e.type === "in")?.at || record?.checkIn;
    if (!(lastIn && Date.now() - lastIn < (settings.duplicateScanMinutes ?? 2) * 60000)) {
      return { ...(await exports.leave(member, who)), direction: "out" };
    }
  }
  return { ...(await exports.enter(member, who)), direction: "in" };
};

// ---------------------------------------------------------------------------
// Devices

const hashKey = (key) => crypto.createHash("sha256").update(String(key)).digest("hex");
exports.newDeviceKey = () => {
  const key = `gymdev_${crypto.randomBytes(24).toString("base64url")}`;
  return { key, keyHash: hashKey(key), keyHint: key.slice(-4) };
};

exports.deviceFromKey = async (key) => {
  if (!key) return null;
  const device = await AccessDevice.findOne({ keyHash: hashKey(key), isActive: true });
  if (device) await AccessDevice.updateOne({ _id: device._id }, { $set: { lastSeenAt: new Date() } });
  return device;
};

exports.MEMBER_FIELDS = MEMBER_FIELDS;
exports.mask = mask;
exports.planAllows = planAllows;
