const express = require("express");
const controller = require("./../controllers/settings.controller");

const router = express.Router();
router.route("/").get(controller.get).patch(controller.update);
module.exports = router;
