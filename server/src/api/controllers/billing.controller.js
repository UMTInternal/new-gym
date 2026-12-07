const mongoose = require("mongoose");
const Subscription = require("./../models/subscriptions");
const Payment = require("./../models/payments");
const Settings = require("./../models/settings");
const sendError = require("./../utils/sendError");
const PdfDoc = require("./../services/pdf");
const S = require("./../services/subscriptions");
const { nextNumber, taxSplit } = require("./../services/billing");
const formatPhone = require("./../utils/formatNumber");

const fail = (status, message) => Object.assign(new Error(message), { status });
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fDay = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "");
const money = (n, currency) =>
  `${(Math.round((n || 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
const METHODS = { cash: "Cash", upi: "UPI", card: "Card", bank_transfer: "Bank transfer", online: "Online", other: "Other" };

const GREEN = [21, 122, 72];
const GREY = [110, 110, 110];
const DARK = [33, 33, 33];

const MEMBER_FIELDS = "firstName lastName memberCode phoneNumber email address";

// Gym name, contact details and tax number at the top of every document
function header(doc, settings, title, number, date) {
  doc.rect(0, 0, doc.width, 6, { fill: GREEN });
  doc.text(40, 50, settings.gymName || "Gym", { size: 20, bold: true, color: GREEN });
  let y = 68;
  [settings.address, [settings.phone, settings.email].filter(Boolean).join("  |  ")]
    .filter(Boolean)
    .forEach((line) => {
      doc.text(40, y, line, { size: 9, color: GREY });
      y += 13;
    });
  if (settings.taxNumber) doc.text(40, y, `${settings.taxName || "Tax"} No: ${settings.taxNumber}`, { size: 9, color: GREY });
  doc.text(doc.width - 40, 50, title, { size: 18, bold: true, color: DARK, align: "right" });
  doc.text(doc.width - 40, 70, `No. ${number}`, { size: 10, color: DARK, align: "right" });
  doc.text(doc.width - 40, 84, `Date: ${fDay(date)}`, { size: 10, color: GREY, align: "right" });
  doc.line(40, 112, doc.width - 40, 112);
}

function billTo(doc, member, y, label = "Bill to") {
  doc.text(40, y, label.toUpperCase(), { size: 8, bold: true, color: GREY });
  if (!member) {
    doc.text(40, y + 15, "Deleted member", { size: 11, bold: true });
    return y + 30;
  }
  doc.text(40, y + 15, `${member.firstName} ${member.lastName}`, { size: 12, bold: true });
  let cy = y + 30;
  [member.memberCode && `Member ID: ${member.memberCode}`, member.phoneNumber && formatPhone(member.phoneNumber), member.email, member.address]
    .filter(Boolean)
    .forEach((line) => {
      doc.text(40, cy, line, { size: 9, color: GREY });
      cy += 13;
    });
  return cy;
}

function footer(doc, settings, note) {
  doc.line(40, doc.height - 70, doc.width - 40, doc.height - 70);
  if (note) doc.text(40, doc.height - 55, note, { size: 8, color: GREY });
  if (settings.invoiceFooter) doc.text(doc.width / 2, doc.height - 40, settings.invoiceFooter, { size: 9, color: GREY, align: "center" });
}

// Tax lines (one, or CGST + SGST halves)
function taxLines(settings, rate, tax) {
  if (!rate || !tax) return [];
  if (settings.splitTax) {
    const half = Math.round((tax / 2) * 100) / 100;
    return [
      [`CGST (${rate / 2}%)`, half],
      [`SGST (${rate / 2}%)`, Math.round((tax - half) * 100) / 100],
    ];
  }
  return [[`${settings.taxName || "Tax"} (${rate}%)`, tax]];
}

const sendPdf = (res, buffer, filename) => {
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename="${filename}"`,
    "Content-Length": buffer.length,
  });
  res.send(buffer);
};

// GET /api/billing/invoices/:id/pdf  (id = membership)
exports.invoicePdf = async (req, res) => {
  try {
    if (!isId(req.params.id)) throw fail(400, "Invalid id");
    const sub = await Subscription.findById(req.params.id).populate("member", MEMBER_FIELDS).populate("sharedWith", "firstName lastName");
    if (!sub) throw fail(404, "Membership not found");
    if (!sub.invoiceNo) {
      // memberships sold before invoices existed get their number on first use
      sub.invoiceNo = await nextNumber("invoice");
      await Subscription.updateOne({ _id: sub._id }, { $set: { invoiceNo: sub.invoiceNo } });
    }
    const settings = await Settings.get();
    const cur = settings.currency || "";
    const payments = await Payment.find({ subscription: sub._id }).sort({ date: 1 });
    const paid = payments.reduce((s, p) => s + (p.amount || 0), 0);
    const net = S.netPrice(sub);
    const tax = S.taxOf(sub);

    const doc = new PdfDoc();
    header(doc, settings, tax.tax ? "TAX INVOICE" : "INVOICE", sub.invoiceNo, sub.createdAt || sub.startDate);
    let y = billTo(doc, sub.member, 135);

    // items table
    y = Math.max(y, 200) + 10;
    doc.rect(40, y, doc.width - 80, 22, { fill: [237, 245, 240] });
    doc.text(50, y + 15, "Description", { size: 9, bold: true });
    doc.text(330, y + 15, "Period", { size: 9, bold: true });
    doc.text(doc.width - 50, y + 15, "Amount", { size: 9, bold: true, align: "right" });
    y += 40;
    const plan = sub.planSnapshot || {};
    doc.text(50, y, `${plan.name || "Membership"} membership`, { size: 10, bold: true });
    doc.text(330, y, `${fDay(sub.startDate)} - ${fDay(sub.endDate)}`, { size: 9 });
    doc.text(doc.width - 50, y, money(sub.price, cur), { size: 10, align: "right" });
    y += 14;
    const desc = [
      plan.durationValue && `${plan.durationValue} ${plan.durationUnit}${plan.durationValue === 1 ? "" : "s"}`,
      sub.sharedWith?.length ? `also covers ${sub.sharedWith.map((m) => `${m.firstName} ${m.lastName}`).join(", ")}` : null,
    ].filter(Boolean);
    if (desc.length) {
      doc.text(50, y, desc.join(" - "), { size: 8, color: GREY });
      y += 14;
    }
    if (sub.carriedIn) {
      y += 6;
      doc.text(50, y, "Unpaid balance carried over from previous membership", { size: 9 });
      doc.text(doc.width - 50, y, money(sub.carriedIn, cur), { size: 10, align: "right" });
      y += 14;
    }
    if (sub.discount) {
      y += 6;
      doc.text(50, y, `Discount${sub.discountReason ? ` (${sub.discountReason})` : ""}`, { size: 9 });
      doc.text(doc.width - 50, y, `- ${money(sub.discount, cur)}`, { size: 10, align: "right" });
      y += 14;
    }
    y += 10;
    doc.line(300, y, doc.width - 40, y);
    y += 18;

    const totals = [];
    if (tax.tax) {
      totals.push([`Taxable value`, tax.taxable + (sub.carriedIn || 0)]);
      taxLines(settings, sub.taxRate, tax.tax).forEach((t) => totals.push(t));
    }
    totals.forEach(([label, value]) => {
      doc.text(310, y, label, { size: 9, color: GREY });
      doc.text(doc.width - 50, y, money(value, cur), { size: 9, align: "right" });
      y += 15;
    });
    doc.text(310, y + 2, "Total", { size: 11, bold: true });
    doc.text(doc.width - 50, y + 2, money(net, cur), { size: 11, bold: true, align: "right" });
    y += 20;
    doc.text(310, y, "Paid", { size: 9, color: GREY });
    doc.text(doc.width - 50, y, money(paid, cur), { size: 9, align: "right" });
    y += 15;
    const balance = S.balanceOf(sub, paid);
    doc.text(310, y, sub.balanceWaived && balance === 0 && net > paid ? "Balance (written off)" : "Balance due", { size: 10, bold: true, color: balance > 0 ? [180, 83, 9] : DARK });
    doc.text(doc.width - 50, y, money(balance, cur), { size: 10, bold: true, align: "right", color: balance > 0 ? [180, 83, 9] : DARK });
    y += 35;

    if (payments.length) {
      doc.text(40, y, "PAYMENTS", { size: 8, bold: true, color: GREY });
      y += 16;
      payments.forEach((p) => {
        doc.text(40, y, fDay(p.date), { size: 9 });
        doc.text(130, y, p.receiptNo || "", { size: 9 });
        doc.text(230, y, p.type === "refund" ? "Refund" : METHODS[p.method] || p.method || "", { size: 9 });
        doc.text(doc.width - 50, y, money(p.amount, cur), { size: 9, align: "right" });
        y += 14;
      });
    }
    if (sub.status === "cancelled") {
      y += 10;
      doc.text(40, y, `This membership was cancelled on ${fDay(sub.endedAt)}.`, { size: 9, color: [180, 30, 30] });
    }
    footer(doc, settings, tax.tax ? `Prices ${sub.taxInclusive ? "include" : "exclude"} ${settings.taxName || "tax"}.` : "");
    sendPdf(res, doc.toBuffer(), `${sub.invoiceNo}.pdf`);
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/billing/receipts/:id/pdf  (id = payment; refunds print as a credit note)
exports.receiptPdf = async (req, res) => {
  try {
    if (!isId(req.params.id)) throw fail(400, "Invalid id");
    const payment = await Payment.findById(req.params.id)
      .populate("member", MEMBER_FIELDS)
      .populate("subscription", "invoiceNo planSnapshot startDate endDate taxRate taxInclusive")
      .populate("sportType", "name");
    if (!payment) throw fail(404, "Payment not found");
    const refund = payment.type === "refund";
    if (!payment.receiptNo) {
      payment.receiptNo = await nextNumber(refund ? "creditNote" : "receipt");
      await Payment.updateOne({ _id: payment._id }, { $set: { receiptNo: payment.receiptNo } });
    }
    const settings = await Settings.get();
    const cur = settings.currency || "";
    const doc = new PdfDoc(595, 500);
    header(doc, settings, refund ? "CREDIT NOTE" : "RECEIPT", payment.receiptNo, payment.date);
    let y = billTo(doc, payment.member, 135, refund ? "Refunded to" : "Received from");
    y = Math.max(y, 195) + 10;

    const sub = payment.subscription;
    const forText = sub
      ? `${sub.planSnapshot?.name || "Membership"} membership (${fDay(sub.startDate)} - ${fDay(sub.endDate)})`
      : `${payment.sportType?.name || "Payment"}${payment.months ? ` - ${payment.months} month${payment.months === 1 ? "" : "s"}` : ""}`;
    const rows = [
      ["For", forText],
      sub?.invoiceNo && ["Invoice", sub.invoiceNo],
      ["Method", METHODS[payment.method] || payment.method],
      payment.note && ["Note", payment.note],
    ].filter(Boolean);
    rows.forEach(([label, value]) => {
      doc.text(40, y, label, { size: 9, color: GREY });
      y = doc.paragraph(130, y, value, doc.width - 170, { size: 10 });
      y += 4;
    });

    y += 10;
    doc.rect(40, y, doc.width - 80, 44, { fill: [237, 245, 240] });
    doc.text(55, y + 27, refund ? "Amount refunded" : "Amount received", { size: 11, bold: true });
    doc.text(doc.width - 55, y + 28, money(Math.abs(payment.amount), cur), { size: 16, bold: true, align: "right", color: GREEN });
    y += 62;
    if (!refund && sub && sub.taxRate) {
      const t = taxSplit(Math.abs(payment.amount), sub.taxRate, true);
      doc.text(40, y, `Includes ${settings.taxName || "tax"} of ${money(t.tax, cur)}`, { size: 9, color: GREY });
      y += 14;
    }
    if (!refund && payment.credit > 0) doc.text(40, y, `Balance still due after this payment: ${money(payment.credit, cur)}`, { size: 9, color: [180, 83, 9] });
    footer(doc, settings);
    sendPdf(res, doc.toBuffer(), `${payment.receiptNo}.pdf`);
  } catch (err) {
    sendError(res, err);
  }
};
