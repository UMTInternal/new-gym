const mongoose = require("mongoose");

const CLASS_CATEGORIES = ["yoga", "zumba", "crossfit", "spinning", "pilates", "hiit", "boxing", "strength", "other"];
const CLASS_LEVELS = ["all", "beginner", "intermediate", "advanced"];
const CLASS_STATUSES = ["active", "paused", "cancelled"];

const scheduleSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      trim: true,
      required: [true, "Class title is required"],
    },
    category: {
      type: String,
      enum: { values: CLASS_CATEGORIES, message: "Unknown class category: {VALUE}" },
      default: "other",
    },
    sportType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "sportType",
    },
    trainer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "trainer",
    },
    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "branch",
    },
    room: {
      type: String,
      trim: true,
      default: "Main Floor",
    },
    capacity: {
      type: Number,
      min: [1, "Capacity must be at least 1"],
      max: [500, "Capacity is at most 500"],
      default: 20,
    },
    waitlistEnabled: {
      type: Boolean,
      default: true,
    },
    waitlistLimit: {
      type: Number,
      min: 0,
      max: 100,
      default: 10,
    },
    level: {
      type: String,
      enum: CLASS_LEVELS,
      default: "all",
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    bookingWindowDays: {
      type: Number,
      min: 1,
      max: 90,
    },
    cancelWindowHours: {
      type: Number,
      min: 0,
      max: 168,
    },
    status: {
      type: String,
      enum: CLASS_STATUSES,
      default: "active",
    },
    start: {
      type: String,
    },
    end: {
      type: String,
    },
    startTime: {
      type: String,
    },
    endTime: {
      type: String,
    },
    daysOfWeek: {
      type: [Number],
    },
    recurrenceEndDate: {
      type: String, // optional YYYY-MM-DD end date for recurring classes
    },
    cancelledDates: {
      type: [String], // YYYY-MM-DD dates for single cancelled occurrences of a recurring class
      default: [],
    },
  },
  { timestamps: true }
);

const Schedule = mongoose.model("schedule", scheduleSchema);

module.exports = Schedule;
module.exports.CLASS_CATEGORIES = CLASS_CATEGORIES;
module.exports.CLASS_LEVELS = CLASS_LEVELS;
module.exports.CLASS_STATUSES = CLASS_STATUSES;
