const express = require("express");
const controller = require("../controllers/marketing.controller");
const { authJwt } = require("../middlewares");

const router = express.Router();
const canMarketing = authJwt.can("marketing.manage");

router.get("/retention", canMarketing, controller.retention);
router.get("/analytics", canMarketing, controller.analytics);

router.get("/campaigns", canMarketing, controller.listCampaigns);
router.post("/campaigns", canMarketing, controller.createCampaign);
router.post("/campaigns/:id/send", canMarketing, controller.sendCampaign);
router.post("/campaigns/:id/track", canMarketing, controller.trackCampaign);
router.delete("/campaigns/:id", canMarketing, controller.deleteCampaign);

router.post("/loyalty", canMarketing, controller.loyalty);

router.get("/surveys", canMarketing, controller.listSurveys);
router.post("/surveys", canMarketing, controller.createSurvey);
router.patch("/surveys/:id/reply", canMarketing, controller.replySurvey);

module.exports = router;
