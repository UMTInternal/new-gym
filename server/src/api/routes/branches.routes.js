const express = require("express");
const controller = require("../controllers/branches.controller");
const { can } = require("../middlewares/authJwt");

const router = express.Router();

router.get("/", can("dashboard.view", "branches.manage"), controller.listBranches);
router.get("/overview", can("dashboard.view", "branches.manage"), controller.overview);
router.get("/access-check", can("dashboard.view", "branches.manage"), controller.checkAccess);
router.post("/", can("branches.manage"), controller.createBranch);
router.patch("/:id", can("branches.manage"), controller.updateBranch);
router.delete("/:id", can("branches.manage"), controller.deleteBranch);
router.post("/transfer", can("branches.manage", "members.edit"), controller.transferMember);

module.exports = router;
