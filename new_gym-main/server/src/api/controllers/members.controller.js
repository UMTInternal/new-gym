const Member = require("./../models/members");
const sendError = require("./../utils/sendError");
const { lastVisits } = require("./../services/memberStatus");
const formatPhone = require("./../utils/formatNumber");

const pdf = require("pdf-creator-node");
const fs = require("fs");
const path = require("path");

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

    const cardHTML = fs.readFileSync(
      path.join(__dirname, "..", "..", "views", "card.html"),
      "utf8"
    );
    const file = await pdf.create(
      { html: cardHTML, data: { user: member }, type: "buffer" },
      { height: "350", width: "700", orientation: "landscape" }
    );
    res.header("content-type", "application/pdf");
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
