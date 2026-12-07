const express = require("express");
const c = require("../controllers/sessions.controller");

const router = express.Router();

router.route("/").get(c.list).post(c.create);
router.route("/:id").get(c.getOne).patch(c.update).delete(c.remove);
router.post("/:id/complete", c.complete);
router.post("/:id/cancel", c.cancel);
router.post("/:id/no-show", c.noShow);
router.post("/:id/reopen", c.reopen);
router.post("/:id/feedback", c.feedback);

module.exports = router;
