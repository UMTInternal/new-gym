import { format } from "date-fns";
import { fNumber } from "../../utils/formatNumber";
import { currency } from "../../utils/api";

export const PLAN_CATEGORIES = [
  { value: "standard", label: "Standard" },
  { value: "personal_training", label: "Personal training" },
  { value: "couple", label: "Couple" },
  { value: "family", label: "Family" },
  { value: "student", label: "Student" },
  { value: "corporate", label: "Corporate" },
  { value: "trial", label: "Trial" },
  { value: "group_class", label: "Group classes" },
  { value: "addon", label: "Add-on" },
  { value: "custom", label: "Custom" },
];

// Plans whose memberships are usually given a trainer
export const TRAINER_CATEGORIES = ["personal_training", "group_class"];

export const categoryLabel = (value) => PLAN_CATEGORIES.find((c) => c.value === value)?.label || value || "—";

// Quick picks for the plan form
export const DURATION_PRESETS = [
  { label: "Daily", value: 1, unit: "day" },
  { label: "Weekly", value: 1, unit: "week" },
  { label: "Monthly", value: 1, unit: "month" },
  { label: "Quarterly", value: 3, unit: "month" },
  { label: "Half-yearly", value: 6, unit: "month" },
  { label: "Yearly", value: 1, unit: "year" },
];

export const DURATION_UNITS = [
  { value: "day", label: "Days" },
  { value: "week", label: "Weeks" },
  { value: "month", label: "Months" },
  { value: "year", label: "Years" },
];

export function fDuration(value, unit) {
  if (!value || !unit) return "—";
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}

export const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "online", label: "Online" },
  { value: "other", label: "Other" },
];

export const methodLabel = (value) => PAYMENT_METHODS.find((m) => m.value === value)?.label || value || "—";

export const PAYMENT_GATEWAYS = [
  { value: "manual", label: "Manual / Counter" },
  { value: "razorpay", label: "Razorpay" },
  { value: "stripe", label: "Stripe" },
  { value: "paytm", label: "Paytm" },
  { value: "phonepe", label: "PhonePe" },
  { value: "cashfree", label: "Cashfree" },
  { value: "pos_terminal", label: "POS Card Terminal" },
  { value: "other", label: "Other gateway" },
];

export const gatewayLabel = (value) => PAYMENT_GATEWAYS.find((g) => g.value === value)?.label || value || "Manual / Counter";

export const fMoney = (n) => `${fNumber(Math.round((n || 0) * 100) / 100)} ${currency()}`;

export const fDay = (date) => (date ? format(new Date(date), "d MMM yyyy") : "—");

// state from the API: active | frozen | upcoming | expired | cancelled | changed
const STATES = {
  active: { color: "success", text: "Active" },
  frozen: { color: "info", text: "Frozen" },
  upcoming: { color: "primary", text: "Upcoming" },
  expired: { color: "error", text: "Expired" },
  cancelled: { color: "default", text: "Cancelled" },
  changed: { color: "default", text: "Replaced" },
};

export const stateLabel = (state) => STATES[state] || { color: "default", text: state || "—" };

export const isOpenState = (state) => ["active", "frozen", "upcoming"].includes(state);

// Member status (active / inactive / suspended)
export const MEMBER_STATUSES = [
  { value: "active", label: "Active", color: "success" },
  { value: "inactive", label: "Inactive", color: "default" },
  // stored as "blocked"; staff see it as suspended
  { value: "blocked", label: "Suspended", color: "error" },
];

// One status per member for lists and filters: suspended / inactive come from the member,
// frozen / expired / active from their membership
export const MEMBER_STATES = [
  { value: "active", label: "Active", color: "success" },
  { value: "frozen", label: "Frozen", color: "info" },
  { value: "expired", label: "Expired", color: "warning" },
  { value: "none", label: "No membership", color: "default" },
  { value: "inactive", label: "Inactive", color: "default" },
  { value: "blocked", label: "Suspended", color: "error" },
];

export const memberState = (member) => {
  const status = member?.status || (member?.isActive === false ? "inactive" : "active");
  let value = "none";
  if (status !== "active") value = status;
  else if (member?.membership?.active) value = "active";
  else if (member?.membership?.frozen) value = "frozen";
  else if (member?.membership?.expires) value = "expired";
  return MEMBER_STATES.find((s) => s.value === value) || MEMBER_STATES[3];
};

export const CONSENT_TYPES = [
  { value: "terms", label: "Membership terms & conditions", required: true },
  { value: "waiver", label: "Liability waiver", required: true },
  { value: "health", label: "Health declaration (PAR-Q)", required: true },
  { value: "photo", label: "Photos & media" },
  { value: "data", label: "Use of personal data", required: true },
  { value: "marketing", label: "Marketing messages" },
];
export const consentTypeLabel = (value) => CONSENT_TYPES.find((c) => c.value === value)?.label || value;

export const CONSENT_METHODS = [
  { value: "paper", label: "Signed on paper" },
  { value: "digital", label: "Signed digitally" },
  { value: "verbal", label: "Verbal" },
];
export const consentMethodLabel = (value) => CONSENT_METHODS.find((c) => c.value === value)?.label || value || "—";

export const CONTACT_CHANNELS = [
  { value: "sms", label: "SMS" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "call", label: "Phone call" },
];

export const FAMILY_RELATIONS = ["Spouse", "Partner", "Child", "Parent", "Sibling", "Other"];

export const memberStatusLabel = (member) => {
  const status = member?.status || (member?.isActive === false ? "inactive" : "active");
  return MEMBER_STATUSES.find((s) => s.value === status) || MEMBER_STATUSES[0];
};

export const FITNESS_GOALS = [
  "Weight loss",
  "Muscle gain",
  "General fitness",
  "Endurance",
  "Strength",
  "Flexibility",
  "Rehabilitation",
  "Sports performance",
];

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

export const DOCUMENT_CATEGORIES = [
  { value: "id_proof", label: "ID proof" },
  { value: "medical", label: "Medical certificate" },
  { value: "contract", label: "Contract / waiver" },
  { value: "photo", label: "Photo" },
  { value: "other", label: "Other" },
];

export const documentCategoryLabel = (value) => DOCUMENT_CATEGORIES.find((c) => c.value === value)?.label || "Other";

export const EXPENSE_CATEGORIES = [
  { value: "rent", label: "Rent" },
  { value: "electricity", label: "Electricity" },
  { value: "water", label: "Water" },
  { value: "salaries", label: "Staff salaries" },
  { value: "equipment_purchase", label: "Equipment purchase" },
  { value: "equipment_repair", label: "Equipment repair" },
  { value: "supplements", label: "Supplement purchases" },
  { value: "marketing", label: "Marketing" },
  { value: "maintenance", label: "Maintenance & cleaning" },
  { value: "vendor_payment", label: "Vendor payment" },
  { value: "other", label: "Other" },
];

export const expenseCategoryLabel = (value) => EXPENSE_CATEGORIES.find((c) => c.value === value)?.label || value || "—";

const pad2 = (n) => String(n).padStart(2, "0");
// "YYYY-MM-DD" for a local date (what the reports API expects)
export const isoDay = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

// Quick date ranges for reports and lists
export function rangePreset(name, now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const today = new Date(y, m, now.getDate());
  switch (name) {
    case "today":
      return [today, today];
    case "7d":
      return [new Date(y, m, now.getDate() - 6), today];
    case "lastMonth":
      return [new Date(y, m - 1, 1), new Date(y, m, 0)];
    case "quarter":
      return [new Date(y, Math.floor(m / 3) * 3, 1), today];
    case "year":
      return [new Date(y, 0, 1), today];
    default: // this month
      return [new Date(y, m, 1), today];
  }
}
