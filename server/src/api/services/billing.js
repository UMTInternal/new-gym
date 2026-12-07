const Counter = require("../models/counters");
const Settings = require("../models/settings");

const PREFIX_FIELD = {
  invoice: "invoicePrefix",
  receipt: "receiptPrefix",
  creditNote: "creditNotePrefix",
  storeReceipt: "storeReceiptPrefix",
};

const FALLBACK_PREFIX = {
  purchase: "PO-",
  storeReceipt: "STR-",
};

// Next document number, e.g. "INV-00042" (one sequence per kind, prefix from the settings)
exports.nextNumber = async (kind) => {
  const settings = await Settings.get();
  const seq = await Counter.next(kind);
  const prefix = settings[PREFIX_FIELD[kind]] || FALLBACK_PREFIX[kind] || "";
  return `${prefix}${String(seq).padStart(5, "0")}`;
};

const round2 = (n) => Math.round(n * 100) / 100;

// Split an amount into taxable value and tax, for a rate in % and inclusive / exclusive pricing.
// Inclusive: `amount` already contains the tax. Exclusive: tax comes on top of `amount`.
exports.taxSplit = (amount, rate, inclusive) => {
  const r = (rate || 0) / 100;
  if (!r) return { taxable: round2(amount), tax: 0, total: round2(amount) };
  if (inclusive) {
    const taxable = round2(amount / (1 + r));
    return { taxable, tax: round2(amount - taxable), total: round2(amount) };
  }
  const tax = round2(amount * r);
  return { taxable: round2(amount), tax, total: round2(amount + tax) };
};
