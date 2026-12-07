import { differenceInCalendarDays, format } from "date-fns";

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const SESSION_KINDS = [
  { value: "pt", label: "Personal training" },
  { value: "assessment", label: "Fitness assessment" },
  { value: "consultation", label: "Consultation" },
  { value: "trial", label: "Trial session" },
];
export const kindLabel = (v) => SESSION_KINDS.find((k) => k.value === v)?.label || v;

export const SESSION_STATUS = {
  scheduled: { label: "Scheduled", color: "info" },
  completed: { label: "Completed", color: "success" },
  cancelled: { label: "Cancelled", color: "default" },
  no_show: { label: "No-show", color: "error" },
};

export const EMPLOYMENT = [
  { value: "full_time", label: "Full time" },
  { value: "part_time", label: "Part time" },
  { value: "freelance", label: "Freelance" },
];
export const employmentLabel = (v) => EMPLOYMENT.find((e) => e.value === v)?.label || v;

export const PAY_MODELS = [
  { value: "monthly", label: "Monthly salary" },
  { value: "hourly", label: "Hourly (from the attendance sheet)" },
  { value: "per_session", label: "Per session / class only" },
];

export const LEAVE_TYPES = [
  { value: "casual", label: "Casual" },
  { value: "sick", label: "Sick" },
  { value: "paid", label: "Paid / annual" },
  { value: "unpaid", label: "Unpaid" },
  { value: "other", label: "Other" },
];
export const leaveLabel = (v) => LEAVE_TYPES.find((l) => l.value === v)?.label || v;
export const LEAVE_STATUS = { pending: "warning", approved: "success", rejected: "default" };

export const ADJUSTMENT_KINDS = [
  { value: "incentive", label: "Incentive" },
  { value: "bonus", label: "Bonus" },
  { value: "deduction", label: "Deduction" },
  { value: "advance", label: "Salary advance (deducted)" },
];

export const SKILL_SUGGESTIONS = [
  "Strength training",
  "Weight loss",
  "Muscle gain",
  "Functional training",
  "HIIT",
  "Yoga",
  "Pilates",
  "Mobility",
  "Rehabilitation",
  "Sports conditioning",
  "Senior fitness",
  "Pre/post natal",
  "Nutrition coaching",
  "Boxing",
  "CrossFit",
  "Zumba",
];

// "Tue 7 Dec, 10:00"
export const fSessionTime = (d) => (d ? format(new Date(d), "EEE d MMM, HH:mm") : "—");
export const fClock = (d) => (d ? format(new Date(d), "HH:mm") : "—");
export const minutesBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);

// local "YYYY-MM-DD" / "HH:MM" for date and time inputs
export const dayInput = (d = new Date()) => format(new Date(d), "yyyy-MM-dd");
export const timeInput = (d = new Date()) => format(new Date(d), "HH:mm");
export const monthInput = (d = new Date()) => format(new Date(d), "yyyy-MM");

// A certificate's state: expired, expiring within 60 days, or fine
export function certState(cert) {
  if (!cert?.expiresOn) return null;
  const days = differenceInCalendarDays(new Date(cert.expiresOn), new Date());
  if (days < 0) return { color: "error", text: "Expired" };
  if (days <= 60) return { color: "warning", text: `Expires in ${days} day${days === 1 ? "" : "s"}` };
  return { color: "success", text: `Valid until ${format(new Date(cert.expiresOn), "d MMM yyyy")}` };
}

// "Mon 06:00-12:00, 16:00-21:00"
export const shiftsText = (shifts = []) =>
  WEEKDAYS.map((d, i) => {
    const day = shifts.filter((s) => s.day === i);
    return day.length ? `${d} ${day.map((s) => `${s.from}-${s.to}`).join(", ")}` : null;
  })
    .filter(Boolean)
    .join(" · ");

export const fRating = (r) => (r?.avg ? `${r.avg.toFixed(1)} ★ (${r.count})` : "No ratings yet");
