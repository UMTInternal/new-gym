const mongoose = require("mongoose");

const BatchSchema = new mongoose.Schema({
  batchNo: { type: String, trim: true, required: [true, "Batch number is required"] },
  expiryDate: { type: Date },
  quantity: { type: Number, min: 0, default: 0 },
  costPrice: { type: Number, min: 0 },
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: "supplier" },
  receivedAt: { type: Date, default: Date.now },
});

const ProductsSchema = new mongoose.Schema(
  {
    productName: {
      type: String,
      required: [true, "Product name is required"],
      trim: true,
    },
    sku: {
      type: String,
      trim: true,
      uppercase: true,
      unique: true,
      sparse: true,
    },
    barcode: {
      type: String,
      trim: true,
      unique: true,
      sparse: true,
    },
    brand: {
      type: String,
      trim: true,
    },
    unit: {
      type: String,
      trim: true,
      default: "pcs",
    },
    profilePic: {
      type: Object,
    },
    originalPrice: {
      type: Number,
      min: 0,
    },
    costPrice: {
      type: Number,
      min: 0,
      default: 0,
    },
    colors: {
      type: Array,
      default: [],
    },
    ourPrice: {
      type: Number,
      required: [true, "Selling price is required"],
      min: [0, "Selling price cannot be negative"],
    },
    taxRate: {
      type: Number,
      min: [0, "Tax rate cannot be negative"],
      max: [100, "Tax rate is at most 100%"],
      default: 0,
    },
    taxInclusive: {
      type: Boolean,
      default: true,
    },
    hsnCode: {
      type: String,
      trim: true,
    },
    gender: {
      type: String,
      trim: true,
    },
    category: {
      type: String,
      trim: true,
    },
    qteStock: {
      type: Number,
      required: true,
      min: [0, "Stock cannot be negative"],
      default: 0,
    },
    reorderLevel: {
      type: Number,
      min: 0,
      default: 5,
    },
    trackBatches: {
      type: Boolean,
      default: false,
    },
    batches: [BatchSchema],
    supplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "supplier",
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

ProductsSchema.pre("save", function cleanEmptyCodes() {
  if (this.sku === "") this.sku = undefined;
  if (this.barcode === "") this.barcode = undefined;
});

const Product = mongoose.model("products", ProductsSchema);

module.exports = Product;
