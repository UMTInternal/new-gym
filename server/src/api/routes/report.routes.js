const express = require("express");
const controller = require("./../controllers/reports.controller");

const router = express.Router();
router.get("/summary", controller.summary);
router.get("/pdf", controller.summaryPdf);
router.get("/dues", controller.dues);
router.get("/renewals", controller.renewals);
router.get("/expiring", controller.expiring);
router.get("/daily-cash", controller.dailyCash);
router.get("/attendance", controller.attendance);
router.get("/trainers", controller.trainers);
router.get("/classes", controller.classes);
router.get("/accounting", controller.accounting);
module.exports = router;
