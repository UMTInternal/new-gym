const express = require("express");

const attendanceController = require("./../controllers/attendance.controller");

const router = express.Router();

router.route("/").post(attendanceController.checkIn);
router.post("/scan", attendanceController.scan);
router.route("/day").get(attendanceController.getDay);
router.get("/log", attendanceController.log);
router.route("/classes").get(attendanceController.classes).post(attendanceController.addClassAttendee);
router.delete("/classes/:id", attendanceController.removeClassAttendee);
router.route("/member/:id").get(attendanceController.memberHistory);
router.route("/:id").patch(attendanceController.update).delete(attendanceController.remove);

module.exports = router;
