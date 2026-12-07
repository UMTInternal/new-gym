const mongoose = require("mongoose");
const Product = require("../models/products");
const Supplier = require("../models/suppliers");
const StockMovement = require("../models/stockMovements");
const Purchase = require("../models/purchases");
const StoreSale = require("../models/storeSales");
const Payment = require("../models/payments");
const Expense = require("../models/expenses");
const Member = require("../models/members");
const { nextNumber, taxSplit } = require("./billing");

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v));
const fail = (status, message) => Object.assign(new Error(message), { status });
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function overview(now = new Date()) {
  const soon = new Date(now);
  soon.setDate(soon.getDate() + 45);

  const [products, suppliersCount, recentMovements, unpaidPurchases] = await Promise.all([
    Product.find({ isActive: { $ne: false } }).populate("supplier", "name").lean(),
    Supplier.countDocuments({ isActive: { $ne: false } }),
    StockMovement.find().sort({ date: -1, createdAt: -1 }).limit(15).lean(),
    Purchase.countDocuments({ paymentStatus: { $in: ["unpaid", "partial"] } }),
  ]);

  let totalUnits = 0;
  let costValue = 0;
  let retailValue = 0;
  const lowStock = [];
  const outOfStock = [];
  const expiringBatches = [];

  products.forEach((p) => {
    const qty = Number(p.qteStock) || 0;
    const cost = Number(p.costPrice) || 0;
    const price = Number(p.ourPrice) || 0;
    totalUnits += qty;
    costValue += qty * cost;
    retailValue += qty * price;
    const reorder = p.reorderLevel ?? 5;
    if (qty === 0) outOfStock.push(p);
    else if (qty <= reorder) lowStock.push(p);

    (p.batches || []).forEach((b) => {
      if (b.quantity > 0 && b.expiryDate) {
        const exp = new Date(b.expiryDate);
        if (exp <= soon) {
          expiringBatches.push({
            productId: p._id,
            productName: p.productName,
            sku: p.sku,
            batchNo: b.batchNo,
            expiryDate: b.expiryDate,
            quantity: b.quantity,
            expired: exp < now,
          });
        }
      }
    });
  });

  expiringBatches.sort((a, b) => new Date(a.expiryDate) - new Date(b.expiryDate));

  return {
    stats: {
      totalSkus: products.length,
      totalUnits,
      costValue: round2(costValue),
      retailValue: round2(retailValue),
      potentialMargin: round2(retailValue - costValue),
      lowStockCount: lowStock.length,
      outOfStockCount: outOfStock.length,
      expiringBatchesCount: expiringBatches.length,
      suppliersCount,
      unpaidPurchases,
    },
    lowStock: [...outOfStock, ...lowStock].slice(0, 30),
    expiringBatches: expiringBatches.slice(0, 30),
    recentMovements,
  };
}

async function adjustStock({ productId, type = "adjustment", quantityChange, unitCost, batchNo, expiryDate, note, user }) {
  if (!isId(productId)) throw fail(400, "Choose a product");
  const delta = Number(quantityChange);
  if (!Number.isFinite(delta) || delta === 0) throw fail(400, "Quantity change cannot be zero");
  const product = await Product.findById(productId);
  if (!product) throw fail(404, "Product not found");

  const nextQty = (product.qteStock || 0) + delta;
  if (nextQty < 0) throw fail(400, `Cannot reduce stock below 0 (current stock: ${product.qteStock})`);
  product.qteStock = nextQty;

  if (batchNo) {
    const cleanBatch = String(batchNo).trim();
    const existing = product.batches.find((b) => b.batchNo === cleanBatch);
    if (existing) {
      existing.quantity = Math.max(0, (existing.quantity || 0) + delta);
      if (expiryDate) existing.expiryDate = expiryDate;
    } else if (delta > 0) {
      product.batches.push({
        batchNo: cleanBatch,
        expiryDate: expiryDate || undefined,
        quantity: delta,
        costPrice: unitCost ?? product.costPrice,
      });
    }
  }
  await product.save();

  const movement = await StockMovement.create({
    product: product._id,
    productName: product.productName,
    sku: product.sku,
    type,
    quantityChange: delta,
    stockAfter: product.qteStock,
    unitCost: unitCost ?? product.costPrice ?? 0,
    unitPrice: product.ourPrice,
    batchNo: batchNo ? String(batchNo).trim() : undefined,
    expiryDate: expiryDate || undefined,
    referenceType: "manual",
    note: String(note || "").trim() || `Manual ${type}`,
    by: user?._id,
    byName: user?.username,
  });

  return { product, movement };
}

async function recordPurchase({ body, user }) {
  if (!isId(body.supplier)) throw fail(400, "Choose a supplier");
  const supplier = await Supplier.findById(body.supplier);
  if (!supplier) throw fail(404, "Supplier not found");
  if (!Array.isArray(body.items) || !body.items.length) throw fail(400, "Add at least one product");

  const items = [];
  let subtotal = 0;
  let taxTotal = 0;

  for (const row of body.items) {
    if (!isId(row.product)) throw fail(400, "Invalid product in purchase items");
    // eslint-disable-next-line no-await-in-loop
    const product = await Product.findById(row.product);
    if (!product) throw fail(404, "Product not found");
    const quantity = Number(row.quantity);
    const unitCost = Number(row.unitCost);
    const taxRate = Math.max(0, Number(row.taxRate) || 0);
    if (!Number.isFinite(quantity) || quantity < 1) throw fail(400, `Quantity for ${product.productName} must be at least 1`);
    if (!Number.isFinite(unitCost) || unitCost < 0) throw fail(400, `Unit cost for ${product.productName} must be non-negative`);

    const lineBase = round2(quantity * unitCost);
    const lineTax = round2((lineBase * taxRate) / 100);
    const lineTotal = round2(lineBase + lineTax);
    subtotal = round2(subtotal + lineBase);
    taxTotal = round2(taxTotal + lineTax);

    items.push({
      product: product._id,
      productName: product.productName,
      sku: product.sku,
      quantity,
      unitCost,
      taxRate,
      lineTotal,
      batchNo: row.batchNo ? String(row.batchNo).trim() : undefined,
      expiryDate: row.expiryDate || undefined,
      _docProduct: product,
    });
  }

  const discount = Math.max(0, Number(body.discount) || 0);
  const totalAmount = Math.max(0, round2(subtotal + taxTotal - discount));
  const paidAmount = Math.min(totalAmount, Math.max(0, Number(body.paidAmount ?? totalAmount) || 0));
  let paymentStatus = "unpaid";
  if (paidAmount >= totalAmount && totalAmount > 0) paymentStatus = "paid";
  else if (paidAmount > 0) paymentStatus = "partial";

  const purchaseNo = await nextNumber("purchase");
  const date = body.date ? new Date(body.date) : new Date();
  const paymentMethod = body.paymentMethod || "bank_transfer";

  let expenseId = null;
  if (paidAmount > 0) {
    const expense = await Expense.create({
      date,
      category: body.expenseCategory || "supplements",
      amount: paidAmount,
      description: `Stock purchase ${purchaseNo} (${items.map((i) => `${i.productName} x${i.quantity}`).join(", ")})`,
      vendor: supplier.name,
      method: paymentMethod,
      reference: body.vendorInvoiceNo || purchaseNo,
      recordedBy: user?._id,
    });
    expenseId = expense._id;
  }

  const purchase = await Purchase.create({
    purchaseNo,
    supplier: supplier._id,
    supplierName: supplier.name,
    vendorInvoiceNo: String(body.vendorInvoiceNo || "").trim(),
    date,
    items: items.map(({ _docProduct, ...rest }) => rest),
    subtotal,
    taxTotal,
    discount,
    totalAmount,
    paymentStatus,
    paidAmount,
    paymentMethod,
    expenses: expenseId ? [expenseId] : [],
    notes: String(body.notes || "").trim(),
    recordedBy: user?._id,
  });

  // Update inventory quantities, cost prices, batches & stock movements
  for (const item of items) {
    const product = item._docProduct;
    product.qteStock = (product.qteStock || 0) + item.quantity;
    if (item.unitCost > 0) product.costPrice = item.unitCost;
    if (item.batchNo || item.expiryDate) {
      product.trackBatches = true;
      const bNo = item.batchNo || `B-${purchaseNo}`;
      const existing = product.batches.find((b) => b.batchNo === bNo);
      if (existing) {
        existing.quantity += item.quantity;
        if (item.expiryDate) existing.expiryDate = item.expiryDate;
      } else {
        product.batches.push({
          batchNo: bNo,
          expiryDate: item.expiryDate || undefined,
          quantity: item.quantity,
          costPrice: item.unitCost,
          supplier: supplier._id,
          receivedAt: date,
        });
      }
    }
    // eslint-disable-next-line no-await-in-loop
    await product.save();
    // eslint-disable-next-line no-await-in-loop
    await StockMovement.create({
      product: product._id,
      productName: product.productName,
      sku: product.sku,
      type: "purchase",
      quantityChange: item.quantity,
      stockAfter: product.qteStock,
      unitCost: item.unitCost,
      batchNo: item.batchNo,
      expiryDate: item.expiryDate,
      supplier: supplier._id,
      referenceType: "purchase",
      referenceId: purchase._id,
      referenceNo: purchaseNo,
      note: `Purchase from ${supplier.name}`,
      by: user?._id,
      byName: user?.username,
      date,
    });
  }

  return Purchase.findById(purchase._id).populate("supplier", "name phone gstNumber").lean();
}

async function payPurchase({ purchaseId, body, user }) {
  if (!isId(purchaseId)) throw fail(400, "Invalid purchase");
  const purchase = await Purchase.findById(purchaseId);
  if (!purchase) throw fail(404, "Purchase not found");
  const remaining = round2(purchase.totalAmount - (purchase.paidAmount || 0));
  if (remaining <= 0) throw fail(400, "This purchase is already paid in full");

  const amount = round2(Number(body.amount ?? remaining));
  if (!(amount > 0) || amount > remaining + 0.001) {
    throw fail(400, `Payment must be between 0.01 and ${remaining}`);
  }
  const date = body.date ? new Date(body.date) : new Date();
  const method = body.method || purchase.paymentMethod || "bank_transfer";

  const expense = await Expense.create({
    date,
    category: "vendor_payment",
    amount,
    description: body.note || `Vendor payment for ${purchase.purchaseNo}`,
    vendor: purchase.supplierName,
    method,
    reference: body.reference || purchase.vendorInvoiceNo || purchase.purchaseNo,
    recordedBy: user?._id,
  });

  purchase.paidAmount = round2((purchase.paidAmount || 0) + amount);
  purchase.paymentStatus = purchase.paidAmount >= purchase.totalAmount - 0.001 ? "paid" : "partial";
  purchase.expenses.push(expense._id);
  await purchase.save();
  return purchase;
}

async function recordSale({ body, user }) {
  if (!Array.isArray(body.items) || !body.items.length) throw fail(400, "Add at least one item to sell");
  let memberDoc = null;
  if (body.member) {
    if (!isId(body.member)) throw fail(400, "Invalid member");
    memberDoc = await Member.findById(body.member).select("firstName lastName memberCode").lean();
    if (!memberDoc) throw fail(404, "Member not found");
  }

  const items = [];
  let subtotal = 0;
  let itemDiscountTotal = 0;
  let taxableTotal = 0;
  let taxTotal = 0;
  let costTotal = 0;

  for (const row of body.items) {
    if (!isId(row.product)) throw fail(400, "Invalid product in cart");
    // eslint-disable-next-line no-await-in-loop
    const product = await Product.findById(row.product);
    if (!product) throw fail(404, "Product not found");
    const quantity = Number(row.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) throw fail(400, `Quantity for ${product.productName} must be at least 1`);
    if ((product.qteStock || 0) < quantity) {
      throw fail(400, `Insufficient stock for ${product.productName} (only ${product.qteStock} available)`);
    }

    const unitPrice = row.unitPrice !== undefined && row.unitPrice !== "" ? Math.max(0, Number(row.unitPrice)) : product.ourPrice;
    const grossLine = round2(unitPrice * quantity);
    const lineDiscount = Math.min(grossLine, Math.max(0, Number(row.discount) || 0));
    const afterDiscount = round2(grossLine - lineDiscount);
    const taxRate = product.taxRate || 0;
    const taxInclusive = product.taxInclusive !== false;
    const split = taxSplit(afterDiscount, taxRate, taxInclusive);

    subtotal = round2(subtotal + grossLine);
    itemDiscountTotal = round2(itemDiscountTotal + lineDiscount);
    taxableTotal = round2(taxableTotal + split.taxable);
    taxTotal = round2(taxTotal + split.tax);
    costTotal = round2(costTotal + (product.costPrice || 0) * quantity);

    items.push({
      product: product._id,
      productName: product.productName,
      sku: product.sku,
      hsnCode: product.hsnCode,
      quantity,
      returnedQty: 0,
      unitPrice,
      unitCost: product.costPrice || 0,
      discount: lineDiscount,
      taxRate,
      taxInclusive,
      taxableValue: split.taxable,
      taxAmount: split.tax,
      lineTotal: split.total,
      batchNo: row.batchNo || undefined,
      _docProduct: product,
    });
  }

  const billDiscount = Math.max(0, Number(body.discount) || 0);
  const preBillTotal = round2(taxableTotal + taxTotal);
  const effectiveBillDiscount = Math.min(preBillTotal, billDiscount);
  // Proportionally scale taxable/tax if an overall bill discount was applied
  if (effectiveBillDiscount > 0 && preBillTotal > 0) {
    const factor = (preBillTotal - effectiveBillDiscount) / preBillTotal;
    taxableTotal = round2(taxableTotal * factor);
    taxTotal = round2(taxTotal * factor);
  }
  const totalAmount = round2(taxableTotal + taxTotal);
  const discountTotal = round2(itemDiscountTotal + effectiveBillDiscount);
  const date = body.date ? new Date(body.date) : new Date();
  const receiptNo = await nextNumber("storeReceipt");
  const paymentMethod = body.paymentMethod || "cash";
  const gateway = body.gateway || "manual";
  const referenceId = String(body.referenceId || "").trim();

  const sale = await StoreSale.create({
    receiptNo,
    member: memberDoc?._id,
    customerName: memberDoc ? `${memberDoc.firstName} ${memberDoc.lastName}` : String(body.customerName || "Walk-in Customer").trim(),
    date,
    items: items.map(({ _docProduct, ...rest }) => rest),
    subtotal,
    discountTotal,
    discountReason: String(body.discountReason || "").trim(),
    taxableTotal,
    taxTotal,
    totalAmount,
    costTotal,
    paymentMethod,
    gateway,
    referenceId,
    paidAmount: totalAmount,
    notes: String(body.notes || "").trim(),
    recordedBy: user?._id,
  });

  const payment = await Payment.create({
    amount: totalAmount,
    credit: 0,
    months: 0,
    member: memberDoc?._id,
    storeSale: sale._id,
    type: "payment",
    receiptNo,
    method: paymentMethod,
    gateway,
    referenceId,
    taxAmount: taxTotal,
    note: `Store sale ${receiptNo}: ${items.map((i) => `${i.productName} x${i.quantity}`).join(", ")}`,
    recordedBy: user?._id,
    date,
  });
  sale.payment = payment._id;
  await sale.save();

  // Deduct stock (and FEFO batches) + record StockMovement
  for (const item of items) {
    const product = item._docProduct;
    product.qteStock = Math.max(0, (product.qteStock || 0) - item.quantity);
    let rem = item.quantity;
    if (product.batches?.length) {
      const sorted = [...product.batches].sort((a, b) => new Date(a.expiryDate || "2999-12-31") - new Date(b.expiryDate || "2999-12-31"));
      for (const b of sorted) {
        if (rem <= 0) break;
        if (item.batchNo && b.batchNo !== item.batchNo) continue;
        const take = Math.min(b.quantity || 0, rem);
        b.quantity -= take;
        rem -= take;
      }
    }
    // eslint-disable-next-line no-await-in-loop
    await product.save();
    // eslint-disable-next-line no-await-in-loop
    await StockMovement.create({
      product: product._id,
      productName: product.productName,
      sku: product.sku,
      type: "sale",
      quantityChange: -item.quantity,
      stockAfter: product.qteStock,
      unitCost: item.unitCost,
      unitPrice: item.unitPrice,
      batchNo: item.batchNo,
      referenceType: "sale",
      referenceId: sale._id,
      referenceNo: receiptNo,
      note: `Sold to ${sale.customerName}`,
      by: user?._id,
      byName: user?.username,
      date,
    });
  }

  return StoreSale.findById(sale._id).populate("member", "firstName lastName memberCode").lean();
}

async function returnSale({ saleId, body, user }) {
  if (!isId(saleId)) throw fail(400, "Invalid sale id");
  const sale = await StoreSale.findById(saleId);
  if (!sale) throw fail(404, "Store sale not found");
  if (!Array.isArray(body.items) || !body.items.length) throw fail(400, "Select items to return");

  const restock = body.restock !== false;
  const refundMethod = body.refundMethod || sale.paymentMethod || "cash";
  const reason = String(body.reason || "").trim() || "Customer return";
  const returnItems = [];
  let refundTotal = 0;
  let refundTaxTotal = 0;

  for (const r of body.items) {
    const line = sale.items.find((i) => String(i.product) === String(r.product) || String(i._id) === String(r.itemId));
    if (!line) throw fail(400, "Item does not belong to this sale");
    const returnable = line.quantity - (line.returnedQty || 0);
    const qty = Number(r.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > returnable) {
      throw fail(400, `Return quantity for ${line.productName} must be between 1 and ${returnable}`);
    }
    const perUnitPaid = round2(line.lineTotal / line.quantity);
    const perUnitTax = round2((line.taxAmount || 0) / line.quantity);
    const refundAmount = round2(perUnitPaid * qty);
    const taxAmount = round2(perUnitTax * qty);
    const costAmount = round2((line.unitCost || 0) * qty);

    line.returnedQty = (line.returnedQty || 0) + qty;
    refundTotal = round2(refundTotal + refundAmount);
    refundTaxTotal = round2(refundTaxTotal + taxAmount);

    returnItems.push({
      product: line.product,
      productName: line.productName,
      quantity: qty,
      refundAmount,
      taxAmount,
      costAmount,
    });

    if (restock) {
      // eslint-disable-next-line no-await-in-loop
      const product = await Product.findById(line.product);
      if (product) {
        product.qteStock = (product.qteStock || 0) + qty;
        // eslint-disable-next-line no-await-in-loop
        await product.save();
        // eslint-disable-next-line no-await-in-loop
        await StockMovement.create({
          product: product._id,
          productName: product.productName,
          sku: product.sku,
          type: "return_in",
          quantityChange: qty,
          stockAfter: product.qteStock,
          unitCost: line.unitCost,
          unitPrice: line.unitPrice,
          referenceType: "sale",
          referenceId: sale._id,
          referenceNo: sale.receiptNo,
          note: `Return: ${reason}`,
          by: user?._id,
          byName: user?.username,
        });
      }
    }
  }

  const returnNo = await nextNumber("creditNote");
  const cnPayment = await Payment.create({
    amount: -refundTotal,
    credit: 0,
    months: 0,
    member: sale.member,
    storeSale: sale._id,
    type: "refund",
    receiptNo: returnNo,
    method: refundMethod,
    taxAmount: -refundTaxTotal,
    note: `Store return (${sale.receiptNo}): ${reason}`,
    recordedBy: user?._id,
    date: new Date(),
  });

  sale.returns.push({
    returnNo,
    date: new Date(),
    reason,
    items: returnItems,
    refundTotal,
    refundMethod,
    restocked: restock,
    creditNotePayment: cnPayment._id,
    by: user?._id,
    byName: user?.username,
  });

  const allReturned = sale.items.every((i) => (i.returnedQty || 0) >= i.quantity);
  sale.status = allReturned ? "returned" : "partial_return";
  await sale.save();

  return StoreSale.findById(sale._id).populate("member", "firstName lastName memberCode").lean();
}

async function report(range) {
  const [ov, sales, purchases, movements] = await Promise.all([
    overview(),
    StoreSale.find({ date: range }).lean(),
    Purchase.find({ date: range }).lean(),
    StockMovement.aggregate([
      { $match: { date: range } },
      { $group: { _id: "$type", count: { $sum: 1 }, units: { $sum: "$quantityChange" } } },
    ]),
  ]);

  let grossSales = 0;
  let discounts = 0;
  let taxCollected = 0;
  let netSalesBeforeReturns = 0;
  let returnsTotal = 0;
  let cogs = 0;
  let unitsSold = 0;
  const byProduct = new Map();

  sales.forEach((s) => {
    grossSales = round2(grossSales + (s.subtotal || 0));
    discounts = round2(discounts + (s.discountTotal || 0));
    taxCollected = round2(taxCollected + (s.taxTotal || 0));
    netSalesBeforeReturns = round2(netSalesBeforeReturns + (s.totalAmount || 0));
    cogs = round2(cogs + (s.costTotal || 0));

    (s.items || []).forEach((it) => {
      unitsSold += it.quantity;
      const key = String(it.product);
      if (!byProduct.has(key)) {
        byProduct.set(key, {
          productId: it.product,
          productName: it.productName,
          sku: it.sku || "",
          unitsSold: 0,
          returnedQty: 0,
          revenue: 0,
          cost: 0,
        });
      }
      const p = byProduct.get(key);
      p.unitsSold += it.quantity;
      p.returnedQty += it.returnedQty || 0;
      p.revenue = round2(p.revenue + (it.lineTotal || 0));
      p.cost = round2(p.cost + (it.unitCost || 0) * (it.quantity - (it.returnedQty || 0)));
    });

    (s.returns || []).forEach((ret) => {
      returnsTotal = round2(returnsTotal + (ret.refundTotal || 0));
      (ret.items || []).forEach((ri) => {
        taxCollected = round2(taxCollected - (ri.taxAmount || 0));
        cogs = round2(cogs - (ri.costAmount || 0));
      });
    });
  });

  const netSales = round2(netSalesBeforeReturns - returnsTotal);
  const grossProfit = round2(netSales - taxCollected - cogs);

  const bySupplier = new Map();
  let totalPurchased = 0;
  let totalPurchasePaid = 0;
  purchases.forEach((po) => {
    totalPurchased = round2(totalPurchased + po.totalAmount);
    totalPurchasePaid = round2(totalPurchasePaid + (po.paidAmount || 0));
    const key = String(po.supplier);
    if (!bySupplier.has(key)) bySupplier.set(key, { supplier: po.supplierName || "Supplier", orders: 0, total: 0, paid: 0 });
    const row = bySupplier.get(key);
    row.orders += 1;
    row.total = round2(row.total + po.totalAmount);
    row.paid = round2(row.paid + (po.paidAmount || 0));
  });

  return {
    valuation: ov.stats,
    lowStock: ov.lowStock,
    expiringBatches: ov.expiringBatches,
    sales: {
      count: sales.length,
      unitsSold,
      grossSales,
      discounts,
      returns: returnsTotal,
      taxCollected,
      netSales,
      cogs,
      grossProfit,
    },
    purchases: {
      count: purchases.length,
      totalPurchased,
      totalPaid: totalPurchasePaid,
      outstanding: round2(totalPurchased - totalPurchasePaid),
      bySupplier: [...bySupplier.values()].sort((a, b) => b.total - a.total),
    },
    topProducts: [...byProduct.values()]
      .map((p) => ({ ...p, profit: round2(p.revenue - p.cost) }))
      .sort((a, b) => b.revenue - a.revenue),
    movements,
  };
}

module.exports = {
  overview,
  adjustStock,
  recordPurchase,
  payPurchase,
  recordSale,
  returnSale,
  report,
};
