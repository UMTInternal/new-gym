const mongoose = require("mongoose");
const { PAYMENT_METHODS, PAYMENT_GATEWAYS } = require("./payments");

const SaleItemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: "products", required: true },
  productName: { type: String, trim: true },
  sku: { type: String, trim: true },
  hsnCode: { type: String, trim: true },
  quantity: { type: Number, required: true, min: [1, "Quantity must be at least 1"] },
  returnedQty: { type: Number, default: 0, min: 0 },
  unitPrice: { type: Number, required: true, min: 0 },
  unitCost: { type: Number, default: 0, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  taxRate: { type: Number, default: 0, min: 0 },
  taxInclusive: { type: Boolean, default: true },
  taxableValue: { type: Number, default: 0, min: 0 },
  taxAmount: { type: Number, default: 0, min: 0 },
  lineTotal: { type: Number, required: true, min: 0 },
  batchNo: { type: String, trim: true },
});

const ReturnRecordSchema = new mongoose.Schema({
  returnNo: { type: String, trim: true },
  date: { type: Date, default: Date.now },
  reason: { type: String, trim: true },
  items: [
    {
      product: { type: mongoose.Schema.Types.ObjectId, ref: "products" },
      productName: { type: String, trim: true },
      quantity: { type: Number, required: true, min: 1 },
      refundAmount: { type: Number, required: true, min: 0 },
      taxAmount: { type: Number, default: 0, min: 0 },
      costAmount: { type: Number, default: 0, min: 0 },
    },
  ],
  refundTotal: { type: Number, required: true, min: 0 },
  refundMethod: { type: String, enum: PAYMENT_METHODS, default: "cash" },
  restocked: { type: Boolean, default: true },
  creditNotePayment: { type: mongoose.Schema.Types.ObjectId, ref: "payment" },
  by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  byName: { type: String, trim: true },
});

const StoreSaleSchema = new mongoose.Schema(
  {
    receiptNo: { type: String, index: true },
    member: { type: mongoose.Schema.Types.ObjectId, ref: "member" },
    customerName: { type: String, trim: true, default: "Walk-in Customer" },
    date: { type: Date, default: Date.now },
    items: { type: [SaleItemSchema], validate: [(v) => Array.isArray(v) && v.length > 0, "Add at least one item"] },
    subtotal: { type: Number, min: 0, default: 0 },
    discountTotal: { type: Number, min: 0, default: 0 },
    discountReason: { type: String, trim: true },
    taxableTotal: { type: Number, min: 0, default: 0 },
    taxTotal: { type: Number, min: 0, default: 0 },
    totalAmount: { type: Number, min: 0, required: true },
    costTotal: { type: Number, min: 0, default: 0 },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: "cash" },
    gateway: { type: String, enum: PAYMENT_GATEWAYS, default: "manual" },
    referenceId: { type: String, trim: true },
    paidAmount: { type: Number, min: 0, default: 0 },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: "payment" },
    status: { type: String, enum: ["completed", "partial_return", "returned"], default: "completed" },
    returns: [ReturnRecordSchema],
    notes: { type: String, trim: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
  },
  { timestamps: true }
);

StoreSaleSchema.index({ date: -1 });
StoreSaleSchema.index({ member: 1, date: -1 });

module.exports = mongoose.model("storeSale", StoreSaleSchema);
