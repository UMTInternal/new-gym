export const MEAL_SLOTS = [
  { value: "breakfast", label: "Breakfast", time: "08:00" },
  { value: "mid_morning", label: "Mid-morning", time: "10:30" },
  { value: "lunch", label: "Lunch", time: "13:00" },
  { value: "afternoon_snack", label: "Afternoon snack", time: "16:30" },
  { value: "pre_workout", label: "Pre-workout", time: "17:30" },
  { value: "post_workout", label: "Post-workout", time: "19:00" },
  { value: "dinner", label: "Dinner", time: "20:00" },
  { value: "evening_snack", label: "Evening snack", time: "21:30" },
];

export const DIET_TYPES = [
  { value: "", label: "Balanced / Omnivore" },
  { value: "vegetarian", label: "Vegetarian" },
  { value: "vegan", label: "Vegan" },
  { value: "pescatarian", label: "Pescatarian" },
  { value: "high_protein", label: "High Protein" },
  { value: "keto", label: "Ketogenic" },
  { value: "low_carb", label: "Low Carb" },
  { value: "halal", label: "Halal" },
  { value: "gluten_free", label: "Gluten-Free" },
];

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const slotLabel = (value) => MEAL_SLOTS.find((s) => s.value === value)?.label || value || "Meal";

export const PLAN_STATUS = {
  draft: { text: "Draft", color: "default" },
  pending_review: { text: "Pending review", color: "warning" },
  approved: { text: "Approved", color: "info" },
  active: { text: "Active", color: "success" },
  completed: { text: "Completed", color: "default" },
  archived: { text: "Archived", color: "default" },
};

export const REVIEW_STATUS = {
  not_needed: { text: "Manual", color: "default" },
  pending: { text: "Awaiting nutritionist", color: "warning" },
  approved: { text: "Reviewed & approved", color: "success" },
  rejected: { text: "Changes requested", color: "error" },
};

export const formatDays = (days = []) => {
  if (!days || !days.length || days.length === 7) return "Every day";
  return days.map((d) => DAYS[d]).filter(Boolean).join(", ");
};
