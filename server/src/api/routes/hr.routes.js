const express = require("express");
const controller = require("../controllers/hr.controller");
const { authJwt } = require("../middlewares");

const router = express.Router();
const view = authJwt.can("hr.view");
const manage = authJwt.can("hr.manage");

router.get("/employees", view, controller.listEmployees);
router.post("/employees", manage, controller.createEmployee);
router.patch("/employees/:id", manage, controller.updateEmployee);
router.delete("/employees/:id", manage, controller.deleteEmployee);
router.post("/employees/:id/documents", manage, controller.addDocument);

router.get("/holidays", view, controller.listHolidays);
router.post("/holidays", manage, controller.createHoliday);
router.delete("/holidays/:id", manage, controller.deleteHoliday);

router.get("/reviews", view, controller.listReviews);
router.post("/reviews", manage, controller.createReview);
router.delete("/reviews/:id", manage, controller.deleteReview);

router.get("/reports", view, controller.reports);

module.exports = router;
