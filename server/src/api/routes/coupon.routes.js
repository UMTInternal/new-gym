const express = require("express");
const controller = require("./../controllers/coupons.controller");
const { can } = require("./../middlewares/authJwt");

const router = express.Router();
// sales staff see and check codes; only plan managers create or change them
router.get("/", can("memberships.sell"), controller.list);
router.get("/check", can("memberships.sell"), controller.check);
router.post("/", can("plans.manage"), controller.create);
router.route("/:id").patch(can("plans.manage"), controller.update).delete(can("plans.manage"), controller.remove);
module.exports = router;
