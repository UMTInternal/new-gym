export const CLASS_CATEGORIES = [
  { value: "yoga", label: "Yoga", color: "success" },
  { value: "zumba", label: "Zumba", color: "secondary" },
  { value: "crossfit", label: "CrossFit", color: "error" },
  { value: "spinning", label: "Spinning", color: "info" },
  { value: "pilates", label: "Pilates", color: "primary" },
  { value: "hiit", label: "HIIT", color: "warning" },
  { value: "boxing", label: "Boxing", color: "error" },
  { value: "strength", label: "Strength", color: "primary" },
  { value: "other", label: "Group class", color: "default" },
];

export const CLASS_LEVELS = [
  { value: "all", label: "All levels" },
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];

export const categoryInfo = (value) => CLASS_CATEGORIES.find((c) => c.value === value) || CLASS_CATEGORIES[CLASS_CATEGORIES.length - 1];

export const BOOKING_STATUS = {
  booked: { text: "Booked", color: "info" },
  waitlisted: { text: "Waitlisted", color: "warning" },
  attended: { text: "Attended", color: "success" },
  no_show: { text: "No-show", color: "error" },
  cancelled: { text: "Cancelled", color: "default" },
};
