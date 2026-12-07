const express = require("express");
const controller = require("./../controllers/billing.controller");

const router = express.Router();
router.get("/invoices/:id/pdf", controller.invoicePdf);
router.get("/receipts/:id/pdf", controller.receiptPdf);
module.exports = router;
