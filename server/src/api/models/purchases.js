const mongoose = require("mongoose");
const { PAYMENT_METHODS } = require("./payments");

const PurchaseItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: "products", required: true },
  productName: { type: String, trim: true },
  sku: { type: String, trim: true },
  quantity: { type: Number, required: true, min: [1, "Quantity must be at least 1"] },
  unitCost: { type: Number, required: true, min: 0 },
  taxRate: { type: Number, min: 0, max: 100, default: 0 },
  lineTotal: { type: Number, min: 0, default: 0 },
  batchNo: { type: String, trim: true },
  expiryDate: { type: Date },
});

const PurchaseSchema = new mongoose.Schema(
  {
    purchaseNo: { type: String, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "supplier", required: [true, "Choose a supplier"] },
    supplierName: { type: String, trim: true },
    vendorInvoiceNo: { type: String, trim: true },
    date: { type: Date, default: Date.now },
    items: { type: [PurchaseItemSchema], validate: [(v) => Array.isArray(v) && v.length > 0, "Add at least one item"] },
    subtotal: { type: Number, min: 0, default: 0 },
    taxTotal: { type: Number, min: 0, default: 0 },
    discount: { type: Number, min: 0, default: 0 },
    totalAmount: { type: Number, min: 0, required: true },
    paymentStatus: { type: String, enum: ["paid", "partial", "unpaid"], default: "paid" },
    paidAmount: { type: Number, min: 0, default: 0 },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: "bank_transfer" },
    expenses: [{ type: mongoose.Schema.Types.ObjectId, ref: "expense" }],
    notes: { type: String, trim: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

PurchaseSchema.index({ date: -1 });
PurchaseSchema.index({ supplier: 1, date: -1 });

module.exports = mongoose.model("purchase", PurchaseSchema);
