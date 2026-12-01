const SportType = require("./../models/sportTypes");
const Trainer = require("./../models/trainers");
const sendError = require("./../utils/sendError");

// body: { name, description, trainerid? }
exports.addSportType = async (req, res) => {
  try {
    const sportType = await SportType.create(req.body);
    if (req.body.trainerid) {
      await Trainer.findByIdAndUpdate(req.body.trainerid, {
        $addToSet: { sportTypes: sportType._id },
      });
    }
    res.status(201).send(sportType);
  } catch (err) {
    sendError(res, err);
  }
};

exports.getSportTypes = async (req, res) => {
  try {
    const sports = await SportType.find().sort({ name: 1 });
    res.send(sports);
  } catch (err) {
    sendError(res, err);
  }
};

exports.updateSportType = async (req, res) => {
  try {
    const sport = await SportType.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!sport) return res.status(404).send({ message: "Sport type not found" });
    res.send(sport);
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteSportType = async (req, res) => {
  try {
    // payments, schedule entries and trainer links are cleaned up by the model hook
    const sport = await SportType.findByIdAndDelete(req.params.id);
    if (!sport) return res.status(404).send({ message: "Sport type not found" });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};
