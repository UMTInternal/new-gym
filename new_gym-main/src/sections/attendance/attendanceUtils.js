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

// Label + color for a member's membership status ({ active, expires } from the API)
export function membershipLabel(membership) {
  if (!membership?.expires) return { color: "default", text: "No payment" };
  if (membership.active) return { color: "success", text: "Active" };
  return { color: "error", text: "Expired" };
}
