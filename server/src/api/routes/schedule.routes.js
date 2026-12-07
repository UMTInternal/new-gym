const express = require("express");

const scheduleController = require("./../controllers/schedule.controller");

const router = express.Router();

router
  .route("/")
  .post(scheduleController.addSchedule)
  .get(scheduleController.getSchedules);

router.post("/:id/cancel-occurrence", scheduleController.cancelOccurrence);

router
  .route("/:id")
  .patch(scheduleController.updateSchedule)
  .delete(scheduleController.deleteSchedule);

module.exports = router;
