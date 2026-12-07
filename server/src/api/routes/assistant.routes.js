const express = require("express");
const controller = require("./../controllers/assistant.controller");

// AI assistant (mounted at /api/assistant): staff and member logins
const router = express.Router();
router.get("/status", controller.status);
router.post("/chat", controller.chat);
router.get("/insights", controller.insights);
router.post("/draft-workout", controller.draftWorkout);
router.post("/approve-workout", controller.approveWorkout);

module.exports = router;
