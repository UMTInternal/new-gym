const express = require("express");
const controller = require("../controllers/classes.controller");
const { authJwt } = require("../middlewares");

const router = express.Router();

// Viewing timetable & rosters is open to staff with classes, attendance, or members view;
// managing bookings/attendance allows classes.manage or attendance.manage.
const canBook = (req, res, next) => {
  if (req.can("classes.manage") || req.can("attendance.manage")) return next();
  return res.status(403).send({ message: "You don't have permission to manage class bookings" });
};

router.get("/rooms", controller.rooms);
router.get("/timetable", controller.timetable);
router.get("/slot", controller.slotRoster);
router.get("/member/:memberId", controller.memberBookings);

router.post("/book", canBook, controller.book);
router.post("/bookings/:id/cancel", canBook, controller.cancel);
router.patch("/bookings/:id/status", canBook, controller.markStatus);
router.post("/bookings/:id/promote", canBook, controller.promote);
router.post("/slot/mark-no-shows", canBook, controller.markRemainingNoShows);

module.exports = router;
