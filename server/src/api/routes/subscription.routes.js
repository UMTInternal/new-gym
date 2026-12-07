const express = require("express");
const controller = require("./../controllers/subscriptions.controller");
const { can } = require("./../middlewares/authJwt");

const router = express.Router();
const sell = can("memberships.sell");

router.route("/").get(can("members.view"), controller.list).post(sell, controller.create);
router.post("/auto-renew/run", sell, controller.autoRenewNow);
router
  .route("/:id")
  .get(can("members.view"), controller.get)
  .patch(sell, controller.update)
  .delete(can("memberships.delete"), controller.remove);

// session packages: front desk and trainers who check members in can log sessions
router.post("/:id/sessions", can("attendance.manage"), controller.useSession);
router.delete("/:id/sessions/:sessionId", can("attendance.manage"), controller.removeSession);

router.post("/:id/payments", can("payments.record"), controller.addPayment);
router.post("/:id/instalments", can("payments.record"), controller.setInstalments);
router.post("/:id/refund", can("payments.refund"), controller.refund);
router.post("/:id/renew", sell, controller.renew);
router.post("/:id/change-plan", sell, controller.changePlan);
router.post("/:id/extend", sell, controller.extend);
router.post("/:id/freeze", sell, controller.freeze);
router.post("/:id/unfreeze", sell, controller.unfreeze);
router.post("/:id/cancel", sell, controller.cancel);
router.post("/:id/transfer", sell, controller.transfer);

module.exports = router;
