const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const QRCode = require("qrcode");
const Member = require("./../models/members");
const Corporate = require("./../models/corporates");
const Subscription = require("./../models/subscriptions");
const Trainer = require("./../models/trainers");
const Settings = require("./../models/settings");
const sendError = require("./../utils/sendError");
const { lastVisits, membershipExpiries, membershipOf } = require("./../services/memberStatus");
const formatPhone = require("./../utils/formatNumber");
const { DOCUMENTS_DIR } = require("./../../config/paths");

// Fields staff may set through POST / PATCH. memberCode, measurements and documents
// have their own endpoints; profilePic is set by the picture upload.
const EDITABLE = [
  "firstName",
  "lastName",
  "birthday",
  "phoneNumber",
  "email",
  "address",
  "gender",
  "status",
  "blockedReason",
  "hasPaid",
  "cin",
  "emergencyContact",
  "medical",
  "fitnessGoals",
  "goalNotes",
  "goalTargets",
  "dietary",
  "nutritionist",
  "communication",
  "familyHead",
  "familyRelation",
  "corporate",
  "employeeId",
  "referredBy",
  "rfidTag",
  "biometricId",
  "branch",
  "accessibleBranches",
  "crossBranchAccess",
  "aiConsent",
];
const COMMUNICATION = ["sms", "whatsapp", "email", "call", "reminders", "promotions", "language", "preferredTime", "doNotContact"];

// Health information is sensitive: only roles with members.health may see or change it
const redact = (req, member) => {
  if (req.can && !req.can("members.health")) {
    const { medical, ...rest } = member;
    return rest;
  }
  return member;
};

const pick = (body = {}, req = {}) => {
  const out = {};
  EDITABLE.forEach((f) => {
    if (f in body) out[f] = body[f];
  });
  // older clients send only isActive
  if (!("status" in body) && typeof body.isActive === "boolean") out.status = body.isActive ? "active" : "inactive";
  // "suspended" is what staff see; it is stored as "blocked"
  if (out.status === "suspended") out.status = "blocked";
  if (out.communication && typeof out.communication === "object") {
    out.communication = Object.fromEntries(COMMUNICATION.filter((k) => k in body.communication).map((k) => [k, body.communication[k]]));
  }
  // empty values unlink the family / company
  ["familyHead", "corporate", "referredBy"].forEach((f) => {
    if (f in out && !out[f]) out[f] = null;
  });
  if (out.familyHead === null) out.familyRelation = "";
  if (out.corporate === null) out.employeeId = "";
  if (Array.isArray(out.fitnessGoals)) out.fitnessGoals = out.fitnessGoals.map((g) => String(g).trim()).filter(Boolean);
  if ("nutritionist" in out && !out.nutritionist) out.nutritionist = null;
  if (out.status && out.status !== "blocked") out.blockedReason = "";
  if (req.can && !req.can("members.health")) delete out.medical;
  return out;
};

const fail = (status, message) => Object.assign(new Error(message), { status });

const findMember = async (id) => {
  if (!mongoose.Types.ObjectId.isValid(String(id))) throw fail(400, `Invalid id: ${id}`);
  const member = await Member.findById(id);
  if (!member) throw fail(404, "Member not found");
  return member;
};

// Check the family and company links before saving. Families are one level deep: linking
// to someone who is already a dependent links to their primary member instead.
const checkLinks = async (changes, memberId) => {
  if (changes.familyHead) {
    if (!mongoose.Types.ObjectId.isValid(String(changes.familyHead))) throw fail(400, "Invalid primary family member");
    let head = await Member.findById(changes.familyHead).select("familyHead");
    if (!head) throw fail(400, "The primary family member was not found");
    if (head.familyHead) head = await Member.findById(head.familyHead).select("familyHead");
    if (!head) throw fail(400, "The primary family member was not found");
    if (memberId && String(head._id) === String(memberId)) throw fail(400, "A member cannot be their own family's primary member");
    if (memberId && (await Member.exists({ familyHead: memberId }))) {
      throw fail(400, "This member is the primary member of a family; unlink their family members first");
    }
    changes.familyHead = head._id;
  }
  if (changes.referredBy) {
    if (!mongoose.Types.ObjectId.isValid(String(changes.referredBy))) throw fail(400, "Invalid referrer");
    if (memberId && String(changes.referredBy) === String(memberId)) throw fail(400, "A member cannot refer themselves");
    if (!(await Member.exists({ _id: changes.referredBy }))) throw fail(400, "The referring member was not found");
  }
  if (changes.corporate) {
    if (!mongoose.Types.ObjectId.isValid(String(changes.corporate))) throw fail(400, "Invalid company");
    if (!(await Corporate.exists({ _id: changes.corporate }))) throw fail(400, "The company was not found");
  }
  return changes;
};

// The member's family: the primary member and everyone linked to them (without the member)
const familyOf = async (member) => {
  const headId = member.familyHead || member._id;
  const people = await Member.find({ $or: [{ _id: headId }, { familyHead: headId }] })
    .select("firstName lastName memberCode profilePic familyHead familyRelation status")
    .lean();
  if (people.length < 2) return [];
  return people
    .filter((p) => String(p._id) !== String(member._id))
    .map((p) => ({ ...p, primary: !p.familyHead }))
    .sort((a, b) => Number(b.primary) - Number(a.primary));
};

const staffName = (req) => req.user?.username || "";

// Who referred the member, who they referred, and whether their first membership gets the referral offer
const referralInfo = async (member) => {
  const settings = await Settings.get();
  const [referrer, referred, hadMembership] = await Promise.all([
    member.referredBy ? Member.findById(member.referredBy).select("firstName lastName memberCode").lean() : null,
    Member.find({ referredBy: member._id }).select("firstName lastName memberCode createdAt").sort({ createdAt: -1 }).lean(),
    Subscription.exists({ member: member._id }),
  ]);
  const percent = settings.referralDiscountPercent || 0;
  return {
    referredBy: referrer,
    referred,
    // the next sale is this member's first one, so the referral offer applies
    offer: referrer && !hadMembership ? { discountPercent: percent, rewardDays: settings.referralRewardDays || 0 } : null,
  };
};

function pdfText(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

// The QR code as filled squares in PDF drawing commands, bottom-left corner at (x, y)
function qrPdf(text, x, y, size) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const quiet = 2;
  const cell = size / (n + quiet * 2);
  const cmds = ["1 1 1 rg", `${x} ${y} ${size} ${size} re f`, "0 0 0 rg"];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) {
        const px = x + (c + quiet) * cell;
        const py = y + size - (r + quiet + 1) * cell;
        cmds.push(`${px.toFixed(2)} ${py.toFixed(2)} ${cell.toFixed(2)} ${cell.toFixed(2)} re f`);
      }
    }
  }
  return cmds.join("\n");
}

function buildMemberCardPdf(member) {
  const width = 700;
  const height = 350;
  const stream = [
    "0.08 0.48 0.28 rg",
    "0 0 700 350 re f",
    "1 1 1 rg",
    "20 20 660 310 re f",
    "0.08 0.48 0.28 rg",
    `BT /F1 28 Tf 50 282 Td (${pdfText(member.firstName)} ${pdfText(member.lastName)}) Tj ET`,
    `BT /F1 20 Tf 470 282 Td (${pdfText(member.memberCode)}) Tj ET`,
    "0.2 0.2 0.2 rg",
    `BT /F1 16 Tf 50 220 Td (Member ID: ${pdfText(member.memberCode)}) Tj ET`,
    `BT /F1 16 Tf 50 190 Td (CIN: ${pdfText(member.cin)}) Tj ET`,
    `BT /F1 16 Tf 50 160 Td (Birthday: ${pdfText(member.birthday)}) Tj ET`,
    `BT /F1 16 Tf 50 130 Td (Phone: ${pdfText(member.phoneNumber)}) Tj ET`,
    `BT /F1 16 Tf 50 100 Td (Membership: ${pdfText(member.membershipText)}) Tj ET`,
    ...(member.qrText
      ? [qrPdf(member.qrText, 500, 70, 160), "0.4 0.4 0.4 rg", "BT /F1 10 Tf 527 55 Td (Scan at the entrance) Tj ET"]
      : []),
  ].join("\n");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += object;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "binary");
}

exports.addMember = async (req, res) => {
  try {
    const member = await Member.create(await checkLinks(pick(req.body, req)));
    res.status(201).send(redact(req, member.toObject()));
  } catch (err) {
    sendError(res, err);
  }
};

// Members with their last visit and current membership ({ active, frozen, expires, plan })
exports.getAllMembers = async (req, res) => {
  try {
    const members = await Member.find()
      .select("-measurements -documents -notes -consents")
      .populate("corporate", "name discountPercent")
      .sort({ createdAt: -1 })
      .lean();
    const [visits, expiries] = await Promise.all([lastVisits(), membershipExpiries()]);
    res.send(
      members.map((m) => ({
        ...redact(req, m),
        lastVisit: visits.get(String(m._id)) || null,
        membership: membershipOf(expiries, m._id),
      }))
    );
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteMember = async (req, res) => {
  try {
    // payments, memberships, attendance, notifications and documents go with the model's hook
    const member = await Member.findByIdAndDelete(req.params.id);
    if (!member) return res.status(404).send({ message: "Member not found" });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};

exports.getMember = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    const [visits, expiries, family, corporate, referral, trainer, nutritionist] = await Promise.all([
      lastVisits([member._id]),
      membershipExpiries([member._id]),
      familyOf(member),
      member.corporate ? Corporate.findById(member.corporate).select("name discountPercent isActive contractEnd").lean() : null,
      referralInfo(member),
      member.trainer ? Trainer.findById(member.trainer).select("firstName lastName profilePic phoneNumber skills isActive").lean() : null,
      member.nutritionist ? mongoose.model("user").findById(member.nutritionist).select("username email").lean() : null,
    ]);
    res.send({
      ...redact(req, member.toObject()),
      corporate: corporate || null,
      family,
      referral,
      trainer: trainer || null,
      nutritionist: nutritionist || null,
      lastVisit: visits.get(String(member._id)) || null,
      membership: membershipOf(expiries, member._id),
    });
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/members/:id/trainer { trainer: id | null, force? }  -> assign or remove the member's trainer.
// A trainer who takes no new clients or is at their limit needs force (409 with overridable).
exports.assignTrainer = async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) return res.status(404).send({ message: "Member not found" });
    if (!req.body.trainer) {
      member.trainer = undefined;
      await member.save();
      return res.send({ trainer: null });
    }
    if (!mongoose.Types.ObjectId.isValid(String(req.body.trainer))) return res.status(400).send({ message: "Invalid trainer" });
    const trainer = await Trainer.findById(req.body.trainer).select("firstName lastName profilePic phoneNumber skills isActive acceptingClients maxClients");
    if (!trainer) return res.status(404).send({ message: "Trainer not found" });
    const name = `${trainer.firstName} ${trainer.lastName}`;
    if (!trainer.isActive) return res.status(400).send({ message: `${name} is not active`, code: "TRAINER_INACTIVE" });
    if (String(member.trainer) !== String(trainer._id) && req.body.force !== true) {
      if (trainer.acceptingClients === false) {
        return res.status(409).send({ message: `${name} is not taking new clients`, code: "NOT_ACCEPTING", overridable: true });
      }
      if (trainer.maxClients) {
        const clients = await Member.countDocuments({ trainer: trainer._id, status: { $ne: "inactive" } });
        if (clients >= trainer.maxClients) {
          return res.status(409).send({ message: `${name} already has ${clients} of ${trainer.maxClients} clients`, code: "TRAINER_FULL", overridable: true });
        }
      }
    }
    member.trainer = trainer._id;
    await member.save();
    const { acceptingClients, maxClients, ...shown } = trainer.toObject();
    return res.send({ trainer: shown });
  } catch (err) {
    return sendError(res, err);
  }
};

exports.generateCard = async (req, res) => {
  try {
    const member = await Member.findById(req.params.id).select("+cardToken").lean();
    if (!member) return res.status(404).send({ message: "Member not found" });
    if (member.cardToken) member.qrText = `${Member.QR_PREFIX}${member.cardToken}`;

    const membership = membershipOf(await membershipExpiries([member._id]), member._id);
    member.birthday = new Date(member.birthday).toLocaleDateString("en-US");
    member.phoneNumber = formatPhone(member.phoneNumber);
    member.membershipText = membership.expires
      ? `${membership.plan || "Membership"} until ${new Date(membership.expires).toLocaleDateString("en-US")}`
      : "none";
    const file = buildMemberCardPdf(member);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="member-${member.memberCode || member.cin}.pdf"`,
      "Content-Length": file.length,
    });
    res.send(file);
  } catch (err) {
    sendError(res, err);
  }
};

exports.updateMember = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    const { communication, ...changes } = await checkLinks(pick(req.body, req), member._id);
    member.set(changes);
    // communication preferences change one by one, keeping the others
    if (communication) Object.entries(communication).forEach(([k, v]) => member.set(`communication.${k}`, v));
    await member.save();
    res.send(redact(req, member.toObject()));
  } catch (err) {
    sendError(res, err);
  }
};

// ---------------------------------------------------------------------------
// Body measurements

const MEASURES = ["weight", "height", "bodyFat", "chest", "waist", "hips", "arms", "thighs"];

// POST /api/members/:id/measurements { date?, weight?, height?, ..., notes? }
exports.addMeasurement = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    const entry = { date: req.body.date || new Date(), notes: req.body.notes, recordedBy: req.userId };
    MEASURES.forEach((f) => {
      if (req.body[f] !== undefined && req.body[f] !== null && req.body[f] !== "") entry[f] = Number(req.body[f]);
    });
    if (!MEASURES.some((f) => entry[f] !== undefined)) throw fail(400, "Enter at least one measurement");
    member.measurements.push(entry);
    member.measurements.sort((a, b) => new Date(a.date) - new Date(b.date));
    await member.save();
    res.status(201).send(member.measurements);
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteMeasurement = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    const entry = member.measurements.id(req.params.measurementId);
    if (!entry) throw fail(404, "Measurement not found");
    member.measurements.pull(entry._id);
    await member.save();
    res.send(member.measurements);
  } catch (err) {
    sendError(res, err);
  }
};

// ---------------------------------------------------------------------------
// Documents (ID proofs, medical certificates, contracts...). Files live outside the public
// folders and can only be downloaded with a login token.

// POST /api/members/:id/documents  multipart: file, name?, category?
exports.addDocument = async (req, res) => {
  try {
    if (!req.file) throw fail(400, "No file uploaded");
    let member;
    try {
      member = await findMember(req.params.id);
    } catch (err) {
      fs.promises.unlink(req.file.path).catch(() => {});
      throw err;
    }
    member.documents.push({
      name: (req.body.name || req.file.originalname).trim().slice(0, 120),
      category: req.body.category || "other",
      fileName: req.file.filename,
      mimeType: req.file.mimetype,
      size: req.file.size,
      uploadedBy: req.userId,
    });
    await member.save();
    res.status(201).send(member.documents);
  } catch (err) {
    sendError(res, err);
  }
};

exports.downloadDocument = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    const doc = member.documents.id(req.params.documentId);
    if (!doc) throw fail(404, "Document not found");
    const file = path.join(DOCUMENTS_DIR, path.basename(doc.fileName));
    if (!fs.existsSync(file)) throw fail(404, "The file for this document is missing");
    const ext = path.extname(doc.fileName);
    const downloadName = `${doc.name.replace(/[^\w .-]/g, "_")}${doc.name.toLowerCase().endsWith(ext) ? "" : ext}`;
    res.set({
      "Content-Type": doc.mimeType || "application/octet-stream",
      "Content-Disposition": `inline; filename="${downloadName}"`,
      "X-Content-Type-Options": "nosniff",
    });
    res.sendFile(file);
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteDocument = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    const doc = member.documents.id(req.params.documentId);
    if (!doc) throw fail(404, "Document not found");
    const file = path.join(DOCUMENTS_DIR, path.basename(doc.fileName));
    member.documents.pull(doc._id);
    await member.save();
    fs.promises.unlink(file).catch(() => {});
    res.send(member.documents);
  } catch (err) {
    sendError(res, err);
  }
};

// ---------------------------------------------------------------------------
// Staff notes

const sendNotes = (res, member, status = 200) => res.status(status).send(member.notes);

// POST /api/members/:id/notes { text, pinned? }  -> all notes
exports.addNote = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    const text = String(req.body.text || "").trim();
    if (!text) throw fail(400, "Write the note first");
    member.notes.push({ text, pinned: Boolean(req.body.pinned), by: req.userId, byName: staffName(req) });
    await member.save();
    sendNotes(res, member, 201);
  } catch (err) {
    sendError(res, err);
  }
};

// PATCH /api/members/:id/notes/:noteId { text?, pinned? }
exports.updateNote = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    const note = member.notes.id(req.params.noteId);
    if (!note) throw fail(404, "Note not found");
    if ("text" in req.body) {
      const text = String(req.body.text || "").trim();
      if (!text) throw fail(400, "A note cannot be empty");
      note.text = text;
    }
    if ("pinned" in req.body) note.pinned = Boolean(req.body.pinned);
    await member.save();
    sendNotes(res, member);
  } catch (err) {
    sendError(res, err);
  }
};

// DELETE /api/members/:id/notes/:noteId
exports.deleteNote = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    const note = member.notes.id(req.params.noteId);
    if (!note) throw fail(404, "Note not found");
    member.notes.pull(note._id);
    await member.save();
    sendNotes(res, member);
  } catch (err) {
    sendError(res, err);
  }
};

// ---------------------------------------------------------------------------
// Consent records (append-only: a withdrawal is a new record with granted: false)

// POST /api/members/:id/consents { type, granted, method?, date?, note? }  -> all consent records
exports.addConsent = async (req, res) => {
  try {
    const member = await findMember(req.params.id);
    if (typeof req.body.granted !== "boolean") throw fail(400, "Say whether consent was given (granted: true or false)");
    const date = req.body.date ? new Date(req.body.date) : new Date();
    if (Number.isNaN(date.getTime())) throw fail(400, "Invalid date");
    if (date > new Date(Date.now() + 60000)) throw fail(400, "The consent date cannot be in the future");
    member.consents.push({
      type: req.body.type,
      granted: req.body.granted,
      method: req.body.method || "paper",
      date,
      note: req.body.note,
      recordedBy: req.userId,
      recordedByName: staffName(req),
    });
    // a marketing answer also sets the promotions preference
    if (req.body.type === "marketing") member.set("communication.promotions", req.body.granted);
    await member.save();
    res.status(201).send(member.consents);
  } catch (err) {
    sendError(res, err);
  }
};

// ---------------------------------------------------------------------------
// Access card: QR code and credentials

// The member's QR code as an SVG image (shown on the profile and the digital card)
exports.qrSvg = (member) =>
  QRCode.toString(`${Member.QR_PREFIX}${member.cardToken}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" });

// GET /api/members/:id/qr
exports.getQr = async (req, res) => {
  try {
    const member = await Member.findById(req.params.id).select("+cardToken");
    if (!member) return res.status(404).send({ message: "Member not found" });
    if (!member.cardToken) {
      member.cardToken = Member.newCardToken();
      member.cardIssuedAt = new Date();
      await member.save();
    }
    // ?format=text: what the code holds, for printing cards elsewhere or loading into a reader
    if (req.query.format === "text") return res.send({ qr: `${Member.QR_PREFIX}${member.cardToken}`, cardIssuedAt: member.cardIssuedAt });
    res.set({ "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
    return res.send(await exports.qrSvg(member));
  } catch (err) {
    return sendError(res, err);
  }
};

// POST /api/members/:id/card/reissue  -> a new QR code; the old card and screenshots stop working
exports.reissueCard = async (req, res) => {
  try {
    const member = await Member.findById(req.params.id).select("+cardToken");
    if (!member) return res.status(404).send({ message: "Member not found" });
    member.cardToken = Member.newCardToken();
    member.cardIssuedAt = new Date();
    await member.save();
    res.send({ cardIssuedAt: member.cardIssuedAt });
  } catch (err) {
    sendError(res, err);
  }
};
