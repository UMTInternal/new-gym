const Payment = require("../models/payments");
const Subscription = require("../models/subscriptions");
const StoreSale = require("../models/storeSales");
const Purchase = require("../models/purchases");
const Expense = require("../models/expenses");
const Settings = require("../models/settings");
const R = require("./reports");
const S = require("./subscriptions");
const { taxSplit } = require("./billing");

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

exports.report = async (range) => {
  const [settings, payments, subsCreated, storeSales, expenses, purchases, dues, subsWithInstalments] = await Promise.all([
    Settings.get(),
    Payment.find({ date: range }).lean(),
    Subscription.find({ createdAt: range, status: { $ne: "changed" } }).lean(),
    StoreSale.find({ date: range }).lean(),
    Expense.find({ date: range }).lean(),
    Purchase.find({ date: range }).lean(),
    R.dues(),
    Subscription.find({ status: "active", "instalments.0": { $exists: true } })
      .populate("member", "firstName lastName memberCode phoneNumber")
      .lean(),
  ]);

  // 1. Cash-flow inflows & outflows (on cash-collected basis)
  let membershipCollected = 0;
  let membershipRefunds = 0;
  let storeCollected = 0;
  let storeRefunds = 0;
  let otherCollected = 0;
  const inflowsByMethod = new Map();
  const inflowsByGateway = new Map();

  let reconciledCount = 0;
  let reconciledTotal = 0;
  let unreconciledCount = 0;
  let unreconciledTotal = 0;

  let membershipTaxCollected = 0;
  let storeTaxCollected = 0;
  let refundTaxAdjustment = 0;

  const subIds = [...new Set(payments.map((p) => p.subscription).filter(Boolean).map(String))];
  const subMap = new Map(
    (await Subscription.find({ _id: { $in: subIds } }).select("taxRate taxInclusive").lean()).map((s) => [String(s._id), s])
  );

  payments.forEach((p) => {
    const amt = Number(p.amount) || 0;
    const method = p.method || "cash";
    const gateway = p.gateway || "manual";

    if (p.reconciled) {
      reconciledCount += 1;
      reconciledTotal = round2(reconciledTotal + amt);
    } else {
      unreconciledCount += 1;
      unreconciledTotal = round2(unreconciledTotal + amt);
    }

    if (amt >= 0) {
      inflowsByMethod.set(method, round2((inflowsByMethod.get(method) || 0) + amt));
      inflowsByGateway.set(gateway, round2((inflowsByGateway.get(gateway) || 0) + amt));
    }

    if (p.storeSale) {
      if (p.type === "refund" || amt < 0) {
        storeRefunds = round2(storeRefunds + Math.abs(amt));
        refundTaxAdjustment = round2(refundTaxAdjustment + Math.abs(p.taxAmount || 0));
      } else {
        storeCollected = round2(storeCollected + amt);
        storeTaxCollected = round2(storeTaxCollected + (p.taxAmount || 0));
      }
    } else if (p.subscription) {
      const sub = subMap.get(String(p.subscription));
      if (p.type === "refund" || amt < 0) {
        membershipRefunds = round2(membershipRefunds + Math.abs(amt));
        if (sub?.taxRate) refundTaxAdjustment = round2(refundTaxAdjustment + taxSplit(Math.abs(amt), sub.taxRate, true).tax);
      } else {
        membershipCollected = round2(membershipCollected + amt);
        if (sub?.taxRate) membershipTaxCollected = round2(membershipTaxCollected + taxSplit(amt, sub.taxRate, true).tax);
      }
    } else if (amt >= 0) {
      otherCollected = round2(otherCollected + amt);
    } else {
      membershipRefunds = round2(membershipRefunds + Math.abs(amt));
    }
  });

  // 2. Store COGS & sales metrics
  let storeCogs = 0;
  let storeDiscounts = 0;
  storeSales.forEach((s) => {
    storeDiscounts = round2(storeDiscounts + (s.discountTotal || 0));
    storeCogs = round2(storeCogs + (s.costTotal || 0));
    (s.returns || []).forEach((ret) => {
      (ret.items || []).forEach((ri) => {
        storeCogs = round2(storeCogs - (ri.costAmount || 0));
      });
    });
  });

  // 3. Operating expenses by category
  const expByCat = new Map();
  let totalExpenses = 0;
  let vendorPaymentsTotal = 0;
  expenses.forEach((e) => {
    const amt = Number(e.amount) || 0;
    totalExpenses = round2(totalExpenses + amt);
    if (e.category === "vendor_payment" || e.category === "supplements") vendorPaymentsTotal = round2(vendorPaymentsTotal + amt);
    expByCat.set(e.category, round2((expByCat.get(e.category) || 0) + amt));
  });

  // 4. Accrual billed memberships in period
  let membershipsBilledGross = 0;
  let membershipsBilledDiscount = 0;
  let membershipsBilledTax = 0;
  subsCreated.forEach((s) => {
    membershipsBilledGross = round2(membershipsBilledGross + (s.price || 0) + (s.carriedIn || 0));
    membershipsBilledDiscount = round2(membershipsBilledDiscount + (s.discount || 0));
    membershipsBilledTax = round2(membershipsBilledTax + S.taxOf(s).tax);
  });

  const totalCollected = round2(membershipCollected + storeCollected + otherCollected);
  const totalRefunds = round2(membershipRefunds + storeRefunds);
  const netCashIn = round2(totalCollected - totalRefunds);
  const netCashFlow = round2(netCashIn - totalExpenses);

  const netTaxCollected = round2(membershipTaxCollected + storeTaxCollected - refundTaxAdjustment);
  const netRevenueExTax = round2(netCashIn - netTaxCollected);
  const grossProfit = round2(netRevenueExTax - storeCogs);
  // Note: store inventory purchases paid via Expense ("supplements") are cash outflows, whereas COGS reflects cost of goods sold.
  // In P&L we report both Operating Expenses (excluding inventory purchase outlays when COGS is deducted, OR clearly itemized).
  const nonInventoryExpenses = round2(totalExpenses - (expByCat.get("supplements") || 0));
  const netProfit = round2(grossProfit - nonInventoryExpenses);

  const splitHalf = settings.splitTax ? round2(netTaxCollected / 2) : 0;

  // 5. Upcoming & overdue instalments
  const now = new Date();
  const instalments = [];
  subsWithInstalments.forEach((sub) => {
    (sub.instalments || []).forEach((inst) => {
      const rem = round2(Math.max(0, inst.amount - (inst.paidAmount || 0)));
      if (rem <= 0 || inst.status === "paid") return;
      const due = new Date(inst.dueDate);
      instalments.push({
        subscriptionId: sub._id,
        invoiceNo: sub.invoiceNo,
        member: sub.member,
        plan: sub.planSnapshot?.name || "Membership",
        dueDate: inst.dueDate,
        amount: inst.amount,
        remaining: rem,
        overdue: due < S.startOfDay(now),
      });
    });
  });
  instalments.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

  // 6. Supplier payables (unpaid/partial purchase orders)
  const payables = await Purchase.find({ paymentStatus: { $in: ["unpaid", "partial"] } })
    .sort({ date: -1 })
    .populate("supplier", "name phone")
    .lean();

  const dailyFinance = await R.finance(range);

  return {
    from: range.$gte,
    to: new Date(range.$lt.getTime() - 1),
    currency: settings.currency || "INR",
    taxConfig: {
      taxName: settings.taxName || "GST",
      taxNumber: settings.taxNumber || "",
      splitTax: Boolean(settings.splitTax),
    },
    pnl: {
      membershipCollected,
      membershipRefunds,
      storeCollected,
      storeRefunds,
      storeDiscounts,
      otherCollected,
      grossReceipts: totalCollected,
      totalRefunds,
      netReceipts: netCashIn,
      netTaxCollected,
      netRevenueExTax,
      storeCogs,
      grossProfit,
      operatingExpenses: nonInventoryExpenses,
      totalCashExpenses: totalExpenses,
      netProfit,
      marginPercent: netRevenueExTax > 0 ? round2((netProfit / netRevenueExTax) * 100) : 0,
      expensesByCategory: [...expByCat.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    },
    tax: {
      membershipsBilledTax,
      membershipTaxCollected,
      storeTaxCollected,
      refundTaxAdjustment,
      netTaxCollected,
      cgst: settings.splitTax ? splitHalf : 0,
      sgst: settings.splitTax ? round2(netTaxCollected - splitHalf) : 0,
      billedGross: membershipsBilledGross,
      billedDiscount: membershipsBilledDiscount,
    },
    cashFlow: {
      inflows: totalCollected,
      outflows: round2(totalRefunds + totalExpenses),
      refundOutflows: totalRefunds,
      expenseOutflows: totalExpenses,
      vendorPaymentsTotal,
      netCashFlow,
      byMethod: [...inflowsByMethod.entries()].map(([method, amount]) => ({ method, amount })).sort((a, b) => b.amount - a.amount),
      byGateway: [...inflowsByGateway.entries()].map(([gateway, amount]) => ({ gateway, amount })).sort((a, b) => b.amount - a.amount),
      daily: dailyFinance.daily,
    },
    outstanding: {
      duesTotal: dues.total,
      duesCount: dues.count,
      overdueTotal: dues.overdueTotal,
      instalmentsDueCount: instalments.length,
      instalmentsDueTotal: round2(instalments.reduce((s, i) => s + i.remaining, 0)),
      instalmentsOverdueCount: instalments.filter((i) => i.overdue).length,
      instalments: instalments.slice(0, 50),
      supplierPayablesCount: payables.length,
      supplierPayablesTotal: round2(payables.reduce((s, p) => s + Math.max(0, p.totalAmount - (p.paidAmount || 0)), 0)),
    },
    reconciliation: {
      reconciledCount,
      reconciledTotal,
      unreconciledCount,
      unreconciledTotal,
    },
    purchasesCount: purchases.length,
  };
};
