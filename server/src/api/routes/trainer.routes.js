const express = require("express");

const trainerController = require("./../controllers/trainer.controller");
const { can } = require("./../middlewares/authJwt");

// leave and attendance sheets are HR records: reading them also needs trainers.manage
const hr = can("trainers.manage");

const router = express.Router();

router.route("/").get(trainerController.getAllTrainers).post(trainerController.addTrainer);

// roster, leave and attendance across trainers (before /:id)
router.get("/roster", trainerController.roster);
router.get("/leaves", hr, trainerController.leaves);
router.route("/leaves/:leaveId").patch(trainerController.updateLeave).delete(trainerController.removeLeave);
router.delete("/attendance/:recordId", trainerController.removeAttendance);

router.route("/:id").get(trainerController.getTrainer).patch(trainerController.updateTrainer).delete(trainerController.deleteTrainer);
router.get("/:id/overview", trainerController.overview);
router.route("/:id/attendance").get(hr, trainerController.attendance).post(trainerController.setAttendance);
router.post("/:id/clock", trainerController.clock);
router.post("/:id/leaves", trainerController.addLeave);

// the signed-in trainer's own page
router.me = express.Router();
router.me.get("/", trainerController.me);
router.me.post("/clock", trainerController.myClock);
router.me.post("/leaves", trainerController.myLeave);
router.me.delete("/leaves/:leaveId", trainerController.withdrawLeave);

module.exports = router;
