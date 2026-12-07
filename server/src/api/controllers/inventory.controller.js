const mongoose = require("mongoose");
const Supplier = require("../models/suppliers");
const StockMovement = require("../models/stockMovements");
const Purchase = require("../models/purchases");
const StoreSale = require("../models/storeSales");
const Settings = require("../models/settings");
const sendError = require("../utils/sendError");
const inventory = require("../services/inventory");
const R = require("../services/reports");
const PdfDoc = require("../services/pdf");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fail = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/inventory/overview
exports.overview = handle(async (req, res) => {
  res.send(await inventory.overview());
});

// Suppliers CRUD
exports.listSuppliers = handle(async (req, res) => {
  res.send(await Supplier.find().sort({ name: 1 }).lean());
});

exports.createSupplier = handle(async (req, res) => {
  const supplier = await Supplier.create(req.body);
  res.status(201).send(supplier);
});

exports.updateSupplier = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid supplier id");
  const supplier = await Supplier.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!supplier) throw fail(404, "Supplier not found");
  res.send(supplier);
});

exports.deleteSupplier = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid supplier id");
  const supplier = await Supplier.findByIdAndDelete(req.params.id);
  if (!supplier) throw fail(404, "Supplier not found");
  res.send({ message: "deleted" });
});

// GET /api/inventory/movements
exports.listMovements = handle(async (req, res) => {
  const filter = {};
  if (req.query.product && isId(req.query.product)) filter.product = req.query.product;
  if (req.query.type) filter.type = req.query.type;
  const rows = await StockMovement.find(filter)
    .sort({ date: -1, createdAt: -1 })
    .limit(300)
    .populate("supplier", "name")
    .lean();
  res.send(rows);
});

// POST /api/inventory/adjust
exports.adjustStock = handle(async (req, res) => {
  const result = await inventory.adjustStock({
    productId: req.body.product,
    type: req.body.type || "adjustment",
    quantityChange: req.body.quantityChange,
    unitCost: req.body.unitCost,
    batchNo: req.body.batchNo,
    expiryDate: req.body.expiryDate,
    note: req.body.note,
    user: { _id: req.userId, username: req.user?.username },
  });
  res.status(201).send(result);
});

// Purchases
exports.listPurchases = handle(async (req, res) => {
  const filter = {};
  if (req.query.supplier && isId(req.query.supplier)) filter.supplier = req.query.supplier;
  const rows = await Purchase.find(filter).sort({ date: -1, createdAt: -1 }).limit(200).populate("supplier", "name phone").lean();
  res.send(rows);
});

exports.createPurchase = handle(async (req, res) => {
  const purchase = await inventory.recordPurchase({
    body: req.body,
    user: { _id: req.userId, username: req.user?.username },
  });
  res.status(201).send(purchase);
});

exports.payPurchase = handle(async (req, res) => {
  const purchase = await inventory.payPurchase({
    purchaseId: req.params.id,
    body: req.body,
    user: { _id: req.userId, username: req.user?.username },
  });
  res.send(purchase);
});

// Store sales & returns
exports.listSales = handle(async (req, res) => {
  const filter = {};
  if (req.query.member && isId(req.query.member)) filter.member = req.query.member;
  if (req.query.from || req.query.to) filter.date = R.dayRange(req.query.from, req.query.to);
  const rows = await StoreSale.find(filter)
    .sort({ date: -1, createdAt: -1 })
    .limit(300)
    .populate("member", "firstName lastName memberCode")
    .lean();
  res.send(rows);
});

exports.createSale = handle(async (req, res) => {
  const sale = await inventory.recordSale({
    body: req.body,
    user: { _id: req.userId, username: req.user?.username },
  });
  res.status(201).send(sale);
});

exports.returnSale = handle(async (req, res) => {
  const sale = await inventory.returnSale({
    saleId: req.params.id,
    body: req.body,
    user: { _id: req.userId, username: req.user?.username },
  });
  res.send(sale);
});

// GET /api/inventory/sales/:id/pdf  -> GST-ready store receipt / tax invoice PDF
exports.salePdf = handle(async (req, res) => {
  if (!isId(req.params.id)) throw fail(400, "Invalid sale id");
  const [sale, settings] = await Promise.all([
    StoreSale.findById(req.params.id).populate("member", "firstName lastName memberCode phoneNumber email").lean(),
    Settings.get(),
  ]);
  if (!sale) throw fail(404, "Store sale not found");

  const cur = settings.currency || "";
  const fDay = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "");
  const money = (n) => `${(Math.round((n || 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

  const doc = new PdfDoc();
  doc.rect(0, 0, doc.width, 6, { fill: [21, 122, 72] });
  doc.text(40, 50, settings.gymName || "Gym", { size: 20, bold: true, color: [21, 122, 72] });
  let y = 68;
  [settings.address, [settings.phone, settings.email].filter(Boolean).join("  |  "), settings.taxNumber && `${settings.taxName || "GST"} No: ${settings.taxNumber}`]
    .filter(Boolean)
    .forEach((line) => {
      doc.text(40, y, line, { size: 9, color: [110, 110, 110] });
      y += 13;
    });
  doc.text(doc.width - 40, 50, sale.taxTotal > 0 ? "TAX RECEIPT" : "STORE RECEIPT", { size: 18, bold: true, align: "right" });
  doc.text(doc.width - 40, 70, `No. ${sale.receiptNo}`, { size: 10, align: "right" });
  doc.text(doc.width - 40, 84, `Date: ${fDay(sale.date)}`, { size: 10, color: [110, 110, 110], align: "right" });
  doc.line(40, 114, doc.width - 40, 114);

  doc.text(40, 134, "CUSTOMER", { size: 8, bold: true, color: [110, 110, 110] });
  doc.text(40, 149, sale.customerName || "Walk-in Customer", { size: 12, bold: true });
  if (sale.member?.memberCode) doc.text(40, 165, `Member ID: ${sale.member.memberCode}`, { size: 9, color: [110, 110, 110] });

  y = 195;
  doc.rect(40, y, doc.width - 80, 22, { fill: [237, 245, 240] });
  doc.text(50, y + 15, "Item", { size: 9, bold: true });
  doc.text(280, y + 15, "Qty", { size: 9, bold: true });
  doc.text(350, y + 15, "Price", { size: 9, bold: true });
  doc.text(doc.width - 50, y + 15, "Total", { size: 9, bold: true, align: "right" });
  y += 38;

  (sale.items || []).forEach((it) => {
    doc.text(50, y, `${it.productName}${it.sku ? ` (${it.sku})` : ""}`, { size: 9, bold: true });
    doc.text(280, y, String(it.quantity), { size: 9 });
    doc.text(350, y, money(it.unitPrice), { size: 9 });
    doc.text(doc.width - 50, y, money(it.lineTotal), { size: 9, align: "right" });
    y += 16;
  });

  y += 10;
  doc.line(300, y, doc.width - 40, y);
  y += 18;
  if (sale.discountTotal > 0) {
    doc.text(310, y, "Discount", { size: 9, color: [110, 110, 110] });
    doc.text(doc.width - 50, y, `- ${money(sale.discountTotal)}`, { size: 9, align: "right" });
    y += 15;
  }
  if (sale.taxTotal > 0) {
    doc.text(310, y, "Taxable value", { size: 9, color: [110, 110, 110] });
    doc.text(doc.width - 50, y, money(sale.taxableTotal), { size: 9, align: "right" });
    y += 15;
    if (settings.splitTax) {
      const half = Math.round((sale.taxTotal / 2) * 100) / 100;
      doc.text(310, y, "CGST", { size: 9, color: [110, 110, 110] });
      doc.text(doc.width - 50, y, money(half), { size: 9, align: "right" });
      y += 15;
      doc.text(310, y, "SGST", { size: 9, color: [110, 110, 110] });
      doc.text(doc.width - 50, y, money(Math.round((sale.taxTotal - half) * 100) / 100), { size: 9, align: "right" });
      y += 15;
    } else {
      doc.text(310, y, settings.taxName || "Tax", { size: 9, color: [110, 110, 110] });
      doc.text(doc.width - 50, y, money(sale.taxTotal), { size: 9, align: "right" });
      y += 15;
    }
  }
  doc.text(310, y + 2, "Total Paid", { size: 11, bold: true });
  doc.text(doc.width - 50, y + 2, money(sale.totalAmount), { size: 11, bold: true, align: "right" });

  const buf = doc.toBuffer();
  res.set({ "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${sale.receiptNo}.pdf"`, "Content-Length": buf.length });
  res.send(buf);
});

// GET /api/inventory/reports?from&to
exports.reports = handle(async (req, res) => {
  res.send(await inventory.report(R.dayRange(req.query.from, req.query.to)));
});
