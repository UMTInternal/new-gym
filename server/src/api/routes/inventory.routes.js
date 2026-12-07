const express = require("express");
const controller = require("../controllers/inventory.controller");

const router = express.Router();

const canView = (req, res, next) => {
  if (req.can("inventory.manage") || req.can("products.manage") || req.can("reports.view") || req.can("payments.view")) return next();
  return res.status(403).send({ message: "You don't have permission to view inventory" });
};

const canManage = (req, res, next) => {
  if (req.can("inventory.manage") || req.can("products.manage")) return next();
  return res.status(403).send({ message: "You don't have permission to manage inventory" });
};

router.get("/overview", canView, controller.overview);
router.get("/reports", canView, controller.reports);

router.get("/suppliers", canView, controller.listSuppliers);
router.post("/suppliers", canManage, controller.createSupplier);
router.patch("/suppliers/:id", canManage, controller.updateSupplier);
router.delete("/suppliers/:id", canManage, controller.deleteSupplier);

router.get("/movements", canView, controller.listMovements);
router.post("/adjust", canManage, controller.adjustStock);

router.get("/purchases", canView, controller.listPurchases);
router.post("/purchases", canManage, controller.createPurchase);
router.post("/purchases/:id/pay", canManage, controller.payPurchase);

router.get("/sales", canView, controller.listSales);
router.post("/sales", canManage, controller.createSale);
router.post("/sales/:id/return", canManage, controller.returnSale);
router.get("/sales/:id/pdf", canView, controller.salePdf);

module.exports = router;
