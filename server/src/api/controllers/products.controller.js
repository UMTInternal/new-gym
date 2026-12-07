const Product = require("./../models/products");
const StockMovement = require("./../models/stockMovements");
const sendError = require("./../utils/sendError");

exports.addProduct = async (req, res) => {
  try {
    const product = await Product.create(req.body);
    if (product.qteStock > 0) {
      await StockMovement.create({
        product: product._id,
        productName: product.productName,
        sku: product.sku,
        type: "opening",
        quantityChange: product.qteStock,
        stockAfter: product.qteStock,
        unitCost: product.costPrice || 0,
        unitPrice: product.ourPrice,
        supplier: product.supplier || undefined,
        referenceType: "manual",
        note: "Initial opening stock",
        by: req.userId,
        byName: req.user?.username,
      });
    }
    res.status(201).send(await Product.findById(product._id).populate("supplier", "name phone"));
  } catch (err) {
    sendError(res, err);
  }
};

exports.getAllProducts = async (req, res) => {
  try {
    const products = await Product.find({}).populate("supplier", "name phone").sort({ productName: 1 });
    res.send(products);
  } catch (err) {
    sendError(res, err);
  }
};

exports.getProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id).populate("supplier", "name phone");
    if (!product) return res.status(404).send({ message: "Product not found" });
    res.send(product);
  } catch (err) {
    sendError(res, err);
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const prev = await Product.findById(req.params.id);
    if (!prev) return res.status(404).send({ message: "Product not found" });
    const body = { ...req.body };
    if (body.sku === "") body.sku = undefined;
    if (body.barcode === "") body.barcode = undefined;
    if (body.supplier === "") body.supplier = undefined;
    const product = await Product.findByIdAndUpdate(req.params.id, body, {
      new: true,
      runValidators: true,
    }).populate("supplier", "name phone");

    if (typeof body.qteStock === "number" && body.qteStock !== prev.qteStock) {
      await StockMovement.create({
        product: product._id,
        productName: product.productName,
        sku: product.sku,
        type: "adjustment",
        quantityChange: body.qteStock - prev.qteStock,
        stockAfter: product.qteStock,
        unitCost: product.costPrice || 0,
        unitPrice: product.ourPrice,
        referenceType: "manual",
        note: "Updated via product editor",
        by: req.userId,
        byName: req.user?.username,
      });
    }
    res.send(product);
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteProduct = async (req, res) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) return res.status(404).send({ message: "Product not found" });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};
