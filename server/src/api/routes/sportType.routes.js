const express = require("express");

const sportTypeController = require("./../controllers/sportTypes.controller");

const router = express.Router();

router
  .route("/")
  .post(sportTypeController.addSportType)
  .get(sportTypeController.getSportTypes);

router
  .route("/:id")
  .patch(sportTypeController.updateSportType)
  .delete(sportTypeController.deleteSportType);

module.exports = router;
