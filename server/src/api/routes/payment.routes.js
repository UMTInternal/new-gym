const express = require("express");
const paymentController = require("./../controllers/payment.controller");
const { can } = require("./../middlewares/authJwt");

const router = express.Router();

router.get("/reconciliation", can("payments.reconcile"), paymentController.reconciliation);
router.post("/reconcile-bulk", can("payments.reconcile"), paymentController.reconcileBulk);
router.patch("/:id/reconcile", can("payments.reconcile"), paymentController.reconcile);

router
  .route("/")
  .post(paymentController.addPayment)
  .get(paymentController.getPayments);

module.exports = router;
