const express = require("express");
const controller = require("./../controllers/expenses.controller");

const router = express.Router();
router.route("/").get(controller.list).post(controller.add);
router.route("/:id").patch(controller.update).delete(controller.remove);
module.exports = router;
