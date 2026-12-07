const express = require("express");
const controller = require("../controllers/nutrition.controller");
const { authJwt } = require("../middlewares");

const router = express.Router();
const view = authJwt.can("nutrition.view");
const manage = authJwt.can("nutrition.manage");
const review = authJwt.can("nutrition.review");

router.get("/nutritionists", view, controller.nutritionists);
router.get("/overview", view, controller.overview);
router.post("/assign", manage, controller.assignNutritionist);

router.get("/members/:memberId", view, controller.memberDetail);
router.patch("/members/:memberId/dietary", manage, controller.updateMemberDietary);
router.get("/progress/:memberId", view, controller.progress);

router.get("/plans", view, controller.listPlans);
router.post("/plans", manage, controller.createPlan);
router.post("/plans/ai-suggest", manage, controller.aiSuggest);
router.patch("/plans/:id", manage, controller.updatePlan);
router.delete("/plans/:id", manage, controller.deletePlan);
router.post("/plans/:id/submit-review", manage, controller.submitReview);
router.post("/plans/:id/review", review, controller.reviewPlan);

router.get("/logs", view, controller.getLogs);
router.post("/logs", manage, controller.saveLog);

module.exports = router;
