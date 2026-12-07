const express = require("express");
const controller = require("./../controllers/reminders.controller");

const router = express.Router();
router.get("/", controller.due);
router.get("/log", controller.log);
router.post("/sent", controller.markSent);
module.exports = router;
