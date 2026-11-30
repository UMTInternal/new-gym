const express = require("express");

const attendanceController = require("./../controllers/attendance.controller");

const router = express.Router();

router.route("/").post(attendanceController.checkIn);
router.route("/day").get(attendanceController.getDay);
router.route("/member/:id").get(attendanceController.memberHistory);
router.route("/:id").patch(attendanceController.update).delete(attendanceController.remove);

module.exports = router;
