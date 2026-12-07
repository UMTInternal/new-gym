// Who should be reminded today: memberships ending soon, recently ended ones and unpaid dues,
// with a ready-to-send message. Members who asked not to be contacted are left out.
const Member = require("../models/members");
const Reminder = require("../models/reminders");
const Subscription = require("../models/subscriptions");
const Settings = require("../models/settings");
const R = require("./reports");
const S = require("./subscriptions");

const DAY = 86400000;
const CHANNELS = ["whatsapp", "sms", "email", "call"];
const fDay = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const dayKey = (d) => R.dayKey(d);

const template = (settings, field) => settings[field] || Settings.schema.path(field).defaultValue;

const fill = (text, values) => text.replace(/\{(name|plan|date|amount|gym)\}/g, (m, k) => values[k] ?? "");

// The channels a member may be contacted on, given their details and preferences
const channelsOf = (m) => {
  const prefs = m.communication || {};
  return CHANNELS.filter((c) => prefs[c] !== false && (c === "email" ? Boolean(m.email) : Boolean(m.phoneNumber)));
};

exports.due = async (now = new Date()) => {
  const settings = await Settings.get();
  const money = (n) => `${Math.round(n * 100) / 100} ${settings.currency || ""}`.trim();
  const gym = settings.gymName || "the gym";
  const snapshot = await R.memberSnapshot(now);
  const [expiring, lapsed, dues] = await Promise.all([R.expiringList(snapshot), R.pendingRenewals(snapshot, now), R.dues(now)]);

  const ids = [...expiring, ...lapsed.list, ...dues.list].map((x) => x.member._id);
  const [members, sentKeys, recentPayment, instSubs] = await Promise.all([
    Member.find({ _id: { $in: ids } }).select("firstName lastName memberCode phoneNumber email communication status").lean(),
    Reminder.distinct("key", { member: { $in: ids }, kind: { $in: ["renewal", "expired"] } }),
    // payment reminders: at most one a week per member
    Reminder.distinct("member", { kind: "payment", member: { $in: ids }, sentAt: { $gt: new Date(now - 7 * DAY) } }),
    Subscription.find({ member: { $in: ids }, status: "active", "instalments.0": { $exists: true } })
      .select("member instalments")
      .lean(),
  ]);
  const nextInstByMember = new Map();
  instSubs.forEach((sub) => {
    const due = (sub.instalments || [])
      .filter((i) => (i.paidAmount || 0) < i.amount - 0.001 && i.status !== "paid")
      .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))[0];
    if (due && !nextInstByMember.has(String(sub.member))) nextInstByMember.set(String(sub.member), due);
  });
  const byId = new Map(members.map((m) => [String(m._id), m]));
  const sent = new Set(sentKeys);
  const paidRecently = new Set(recentPayment.map(String));
  let optedOut = 0;

  const item = (kind, key, m, detail, values) => {
    const member = byId.get(String(m._id));
    if (!member || member.status === "blocked") return null;
    const prefs = member.communication || {};
    if (prefs.doNotContact || prefs.reminders === false) {
      optedOut += 1;
      return null;
    }
    const text = template(settings, `${kind}ReminderTemplate`);
    return {
      kind,
      key,
      member: { _id: member._id, firstName: member.firstName, lastName: member.lastName, memberCode: member.memberCode, phoneNumber: member.phoneNumber, email: member.email },
      detail,
      message: fill(text, { name: member.firstName, gym, ...values }),
      channels: channelsOf(member),
      language: prefs.language || "",
      preferredTime: prefs.preferredTime || "",
    };
  };

  const renewal = expiring
    .map((e) => {
      const key = `renewal:${e.member._id}:${dayKey(e.expires)}`;
      if (sent.has(key)) return null;
      return item("renewal", key, e.member, `${e.plan || "Membership"} ends ${fDay(e.expires)}`, { plan: e.plan || "", date: fDay(e.expires) });
    })
    .filter(Boolean);
  const expired = lapsed.list
    .map((e) => {
      const key = `expired:${e.member._id}:${dayKey(e.expired)}`;
      if (sent.has(key)) return null;
      return item("expired", key, e.member, `${e.plan || "Membership"} ended ${fDay(e.expired)} (${e.daysAgo} days ago)`, {
        plan: e.plan || "",
        date: fDay(e.expired),
      });
    })
    .filter(Boolean);
  const payment = dues.list
    .filter((d) => !paidRecently.has(String(d.member._id)))
    .map((d) => {
      const nextInst = nextInstByMember.get(String(d.member._id));
      const instNote = nextInst
        ? ` · next instalment ${money(Math.max(0, nextInst.amount - (nextInst.paidAmount || 0)))} due ${fDay(nextInst.dueDate)}`
        : "";
      return item(
        "payment",
        `payment:${d.member._id}:${dayKey(now)}`,
        d.member,
        `${money(d.due)} owed for ${d.daysOwed} days${d.overdue ? " (overdue)" : ""}${instNote}`,
        { amount: money(d.due) }
      );
    })
    .filter(Boolean);
  return { renewal, expired, payment, optedOut };
};

exports.CHANNELS = CHANNELS;
