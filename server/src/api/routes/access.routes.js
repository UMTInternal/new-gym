const express = require("express");
const controller = require("./../controllers/access.controller");

// Staff: manage access devices (mounted at /api/access/devices)
const devices = express.Router();
devices.route("/").get(controller.list).post(controller.create);
devices.route("/:id").patch(controller.update).delete(controller.remove);
devices.post("/:id/key", controller.newKey);

// Devices: sign in with their key (mounted at /api/access)
const device = express.Router();
device.use(controller.deviceAuth);
device.get("/ping", controller.ping);
device.post("/scan", controller.scan);

module.exports = { devices, device };
