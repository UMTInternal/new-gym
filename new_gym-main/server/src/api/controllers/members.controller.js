const Member = require("./../models/members");
const sendError = require("./../utils/sendError");
const { lastVisits } = require("./../services/memberStatus");
const formatPhone = require("./../utils/formatNumber");

function pdfText(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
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
    "0 0 700 350 re f",
    "1 1 1 rg",
    "20 20 660 310 re f",
    "0.08 0.48 0.28 rg",
    `BT /F1 28 Tf 50 282 Td (${pdfText(member.firstName)} ${pdfText(member.lastName)}) Tj ET`,
    "0.2 0.2 0.2 rg",
    `BT /F1 16 Tf 50 220 Td (Member ID: ${pdfText(member.cin)}) Tj ET`,
    `BT /F1 16 Tf 50 180 Td (Birthday: ${pdfText(member.birthday)}) Tj ET`,
    `BT /F1 16 Tf 50 140 Td (Phone: ${pdfText(member.phoneNumber)}) Tj ET`,
    `BT /F1 16 Tf 50 100 Td (Gender: ${pdfText(member.gender)}) Tj ET`,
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
    const member = await Member.create(req.body);
    res.status(201).send(member);
  } catch (err) {
    sendError(res, err);
  }
};

exports.getAllMembers = async (req, res) => {
  try {
    const members = await Member.find().sort({ createdAt: -1 }).lean();
    const visits = await lastVisits();
    res.send(members.map((m) => ({ ...m, lastVisit: visits.get(String(m._id)) || null })));
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteMember = async (req, res) => {
  try {
    // payments and notifications are removed by the model's findOneAndDelete hook
    const member = await Member.findByIdAndDelete(req.params.id);
    if (!member) return res.status(404).send({ message: "Member not found" });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};

exports.getMember = async (req, res) => {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) return res.status(404).send({ message: "Member not found" });
    res.send(member);
  } catch (err) {
    sendError(res, err);
  }
};

exports.generateCard = async (req, res) => {
  try {
    const member = await Member.findById(req.params.id).lean();
    if (!member) return res.status(404).send({ message: "Member not found" });

    member.birthday = new Date(member.birthday).toLocaleDateString("en-US");
    member.phoneNumber = formatPhone(member.phoneNumber);
    const file = buildMemberCardPdf(member);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="member-${member.cin}.pdf"`,
      "Content-Length": file.length,
    });
    res.send(file);
  } catch (err) {
    sendError(res, err);
  }
};

exports.updateMember = async (req, res) => {
  try {
    const member = await Member.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!member) return res.status(404).send({ message: "Member not found" });
    res.send(member);
  } catch (err) {
    sendError(res, err);
  }
};
