const express = require("express");
const controller = require("../controllers/admin.controller");
const { can } = require("../middlewares/authJwt");

const router = express.Router();

router.get("/audit-logs", can("security.manage", "settings.manage"), controller.listAuditLogs);
router.get("/backup", can("security.manage", "settings.manage"), controller.downloadBackup);
router.post("/restore", can("security.manage", "settings.manage"), controller.restoreBackup);
router.get("/export-excel", can("reports.view", "security.manage", "members.view"), controller.exportExcel);
router.post("/retention/run", can("security.manage", "settings.manage"), controller.runRetention);

router.get("/webhooks", can("security.manage", "settings.manage"), controller.listWebhooks);
router.post("/webhooks", can("security.manage", "settings.manage"), controller.createWebhook);
router.patch("/webhooks/:id", can("security.manage", "settings.manage"), controller.updateWebhook);
router.delete("/webhooks/:id", can("security.manage", "settings.manage"), controller.deleteWebhook);
router.post("/webhooks/:id/test", can("security.manage", "settings.manage"), controller.testWebhook);

router.get("/support", can("members.view", "crm.view", "security.manage"), controller.listSupportTickets);
router.patch("/support/:id", can("members.edit", "crm.manage", "security.manage"), controller.updateSupportTicket);
router.post("/support/:id/reply", can("members.edit", "crm.manage", "security.manage"), controller.replySupportTicket);

module.exports = router;
