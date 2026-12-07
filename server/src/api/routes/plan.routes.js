const express = require("express");
const planController = require("./../controllers/plans.controller");
const { guard } = require("./../middlewares/authJwt");

const router = express.Router();

// Everyone at the desk can see plans; changing them needs plans.manage
router.use(guard(null, "plans.manage"));

router.route("/").get(planController.getPlans).post(planController.addPlan);

router
  .route("/:id")
  .get(planController.getPlan)
  .patch(planController.updatePlan)
  .delete(planController.deletePlan);

module.exports = router;
