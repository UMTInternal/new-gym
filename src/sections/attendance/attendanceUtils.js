import { format, formatDistanceToNowStrict } from "date-fns";

const pad = (n) => String(n).padStart(2, "0");

// Local calendar day "YYYY-MM-DD" (matches the server's attendance `date`)
export const dayString = (date = new Date()) =>
  `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const parseDay = (day) => new Date(`${day}T00:00:00`);

export const fTime = (value) => (value ? format(new Date(value), "HH:mm") : "");

// "1 h 25 min" between two times (end defaults to now)
export function fDuration(start, end = new Date()) {
  if (!start) return "";
  const minutes = Math.max(0, Math.round((new Date(end) - new Date(start)) / 60000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// "Today", "Yesterday", "5 days ago", or "Never"
export function fLastVisit(day, today = dayString()) {
  if (!day) return "Never";
  if (day === today) return "Today";
  const diffDays = Math.round((parseDay(today) - parseDay(day)) / 86400000);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 60) return `${diffDays} days ago`;
  return formatDistanceToNowStrict(parseDay(day), { addSuffix: true });
}

// Label + color for a member's membership status ({ active, frozen, grace, expires, plan } from the API)
export function membershipLabel(membership) {
  if (!membership?.expires) return { color: "default", text: "No membership" };
  if (membership.active) return { color: "success", text: "Active" };
  if (membership.frozen) return { color: "info", text: "Frozen" };
  if (membership.grace) return { color: "warning", text: "Grace period" };
  return { color: "error", text: "Expired" };
}

// How a member got in or out
export const ENTRY_METHODS = {
  staff: { label: "Desk", icon: "eva:person-outline" },
  manual: { label: "Marked present", icon: "eva:edit-outline" },
  qr: { label: "QR code", icon: "mdi:qrcode" },
  rfid: { label: "RFID card", icon: "mdi:card-account-details-outline" },
  biometric: { label: "Biometric", icon: "mdi:fingerprint" },
  code: { label: "Member ID", icon: "eva:hash-outline" },
  app: { label: "Member app", icon: "eva:smartphone-outline" },
  class: { label: "Class", icon: "eva:people-outline" },
};
export const methodLabel = (method) => ENTRY_METHODS[method]?.label || "Desk";

// Results in the access log
export const ACCESS_RESULTS = {
  allowed: { label: "Entry", color: "success" },
  exit: { label: "Exit", color: "default" },
  override: { label: "Override", color: "warning" },
  denied: { label: "Refused", color: "error" },
  duplicate: { label: "Duplicate", color: "error" },
  invalid: { label: "Unknown card", color: "error" },
};

// Refusals staff with the override permission can let through (with a reason)
export const OVERRIDABLE = ["NO_VALID_MEMBERSHIP", "OUTSIDE_PLAN_HOURS", "DUES_OVERDUE"];

export const REFUSAL_LABELS = {
  NO_VALID_MEMBERSHIP: "No valid membership",
  OUTSIDE_PLAN_HOURS: "Outside plan hours",
  DUES_OVERDUE: "Overdue dues",
  SUSPENDED: "Suspended",
  ALREADY_IN: "Already inside",
  UNKNOWN_CREDENTIAL: "Unknown card",
  EXIT_WITHOUT_ENTRY: "Exit without entry",
};
