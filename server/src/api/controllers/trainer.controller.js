const Trainer = require("./../models/trainers");
const sendError = require("./../utils/sendError");

exports.addTrainer = async (req, res) => {
  try {
    const trainer = await Trainer.create(req.body);
    res.status(201).send(trainer);
  } catch (err) {
    sendError(res, err);
  }
};

exports.getAllTrainers = async (req, res) => {
  try {
    const trainers = await Trainer.find().populate("sportTypes");
    res.send(trainers);
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteTrainer = async (req, res) => {
  try {
    // the trainer's schedule entries are removed by the model's findOneAndDelete hook
    const trainer = await Trainer.findByIdAndDelete(req.params.id);
    if (!trainer) return res.status(404).send({ message: "Trainer not found" });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};

exports.getTrainer = async (req, res) => {
  try {
    const trainer = await Trainer.findById(req.params.id).populate("sportTypes");
    if (!trainer) return res.status(404).send({ message: "Trainer not found" });
    res.send(trainer);
  } catch (err) {
    sendError(res, err);
  }
};

exports.updateTrainer = async (req, res) => {
  try {
    const trainer = await Trainer.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!trainer) return res.status(404).send({ message: "Trainer not found" });
    res.send(trainer);
  } catch (err) {
    sendError(res, err);
  }
};
