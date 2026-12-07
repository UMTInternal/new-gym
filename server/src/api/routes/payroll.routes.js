const express = require("express");
const c = require("../controllers/payroll.controller");

const router = express.Router();

router.get("/", c.month);
router.delete("/adjustments/:id", c.removeAdjustment);
router.get("/history/:trainerId", c.history);
router.get("/:trainerId", c.one);
router.post("/:trainerId/adjustments", c.addAdjustment);
router.route("/:trainerId/pay").post(c.pay).delete(c.unpay);

module.exports = router;
