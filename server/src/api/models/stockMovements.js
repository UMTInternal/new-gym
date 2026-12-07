const mongoose = require("mongoose");

const MOVEMENT_TYPES = ["purchase", "sale", "return_in", "return_out", "adjustment", "damage", "expired", "opening"];

const StockMovementSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "products", required: true, index: true },
    productName: { type: String, trim: true },
    sku: { type: String, trim: true },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    quantityChange: { type: Number, required: true },
    stockAfter: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, min: 0 },
    unitPrice: { type: Number, min: 0 },
    batchNo: { type: String, trim: true },
    expiryDate: { type: Date },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "supplier" },
    referenceType: { type: String, trim: true },
    referenceId: { type: mongoose.Schema.Types.ObjectId },
    referenceNo: { type: String, trim: true },
    note: { type: String, trim: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    byName: { type: String, trim: true },
    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

StockMovementSchema.index({ date: -1 });
StockMovementSchema.index({ product: 1, date: -1 });

const StockMovement = mongoose.model("stockMovement", StockMovementSchema);

module.exports = StockMovement;
module.exports.MOVEMENT_TYPES = MOVEMENT_TYPES;
