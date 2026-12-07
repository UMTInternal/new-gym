const express = require("express");
const controller = require("./../controllers/corporates.controller");

const router = express.Router();
router.route("/").get(controller.list).post(controller.create);
router.route("/:id").get(controller.get).patch(controller.update).delete(controller.remove);
module.exports = router;
