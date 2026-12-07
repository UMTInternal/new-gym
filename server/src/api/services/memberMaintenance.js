const Member = require("../models/members");
const Counter = require("../models/counters");

// One-off upgrades for members created before member IDs and statuses existed (idempotent).
exports.backfillMembers = async () => {
  // status from the old isActive flag
  await Member.updateMany({ status: { $exists: false }, isActive: false }, { $set: { status: "inactive" } });
  await Member.updateMany({ status: { $exists: false } }, { $set: { status: "active", isActive: true } });

  // member IDs in sign-up order, continuing the sequence
  const missing = await Member.find({ memberCode: { $exists: false } }).sort({ createdAt: 1 }).select("_id");
  for (const m of missing) {
    // eslint-disable-next-line no-await-in-loop
    const seq = await Counter.next("member");
    // eslint-disable-next-line no-await-in-loop
    await Member.updateOne({ _id: m._id }, { $set: { memberCode: Member.formatMemberCode(seq) } });
  }
  if (missing.length) console.log(`assigned member IDs to ${missing.length} existing member(s)`);

  // a QR card secret for members created before digital cards
  const noCard = await Member.find({ cardToken: { $exists: false } }).select("_id");
  for (const m of noCard) {
    // eslint-disable-next-line no-await-in-loop
    await Member.updateOne({ _id: m._id }, { $set: { cardToken: Member.newCardToken(), cardIssuedAt: new Date() } });
  }
  if (noCard.length) console.log(`issued QR cards to ${noCard.length} existing member(s)`);
};
