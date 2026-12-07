const express = require("express");
const controller = require("../controllers/crm.controller");
const { authJwt } = require("../middlewares");

const router = express.Router();
const view = authJwt.can("crm.view");
const manage = authJwt.can("crm.manage");

router.get("/leads", view, controller.listLeads);
router.post("/leads", manage, controller.createLead);
router.patch("/leads/:id", manage, controller.updateLead);
router.delete("/leads/:id", manage, controller.deleteLead);
router.post("/leads/:id/follow-up", manage, controller.addFollowUp);
router.post("/leads/:id/trial", manage, controller.bookTrial);
router.post("/leads/:id/convert", manage, controller.convertLead);
router.post("/leads/:id/ai-score", manage, controller.aiScoreLead);

router.get("/targets", view, controller.listTargets);
router.post("/targets", manage, controller.saveTarget);
router.get("/performance", view, controller.performance);

module.exports = router;
