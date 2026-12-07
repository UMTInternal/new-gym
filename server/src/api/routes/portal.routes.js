const express = require("express");
const controller = require("./../controllers/portal.controller");

// Staff: manage a member's login (mounted at /api/member-logins)
const logins = express.Router();
logins
  .route("/:memberId")
  .get(controller.getLogin)
  .post(controller.createLogin)
  .patch(controller.resetPassword)
  .delete(controller.removeLogin);

// Members: their own records (mounted at /api/portal)
const portal = express.Router();
portal.get("/", controller.overview);
portal.get("/invoices/:id/pdf", controller.invoicePdf);
portal.get("/receipts/:id/pdf", controller.receiptPdf);
portal.get("/card/qr", controller.cardQr);
portal.post("/check-in", controller.selfCheckIn);
portal.post("/check-out", controller.selfCheckOut);
portal.post("/sessions/:id/cancel", controller.cancelSession);
portal.post("/sessions/:id/feedback", controller.sessionFeedback);

portal.get("/classes", controller.classesTimetable);
portal.post("/classes/book", controller.bookClass);
portal.post("/classes/bookings/:id/cancel", controller.cancelClassBooking);

portal.get("/nutrition", controller.nutritionOverview);
portal.patch("/nutrition/preferences", controller.updateDietaryPreferences);
portal.post("/nutrition/logs", controller.saveNutritionLog);
portal.post("/nutrition/ai-suggest", controller.requestAiNutritionPlan);

portal.post("/pay", controller.onlinePayment);
portal.post("/renew", controller.renewMembership);
portal.get("/notifications", controller.getNotifications);
portal.get("/support", controller.listSupportTickets);
portal.post("/support", controller.createSupportTicket);
portal.post("/support/:id/reply", controller.replySupportTicket);
portal.post("/feedback", controller.submitFeedback);
portal.patch("/privacy", controller.updatePrivacyConsent);

module.exports = { logins, portal };
