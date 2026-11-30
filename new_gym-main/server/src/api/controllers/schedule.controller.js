const Schedule = require("./../models/schedule");
const sendError = require("./../utils/sendError");

exports.addSchedule = async (req, res) => {
  try {
    const event = await Schedule.create(req.body);
    res.status(201).send(event);
  } catch (err) {
    sendError(res, err);
  }
};

exports.getSchedules = async (req, res) => {
  try {
    const events = await Schedule.find().populate("trainer").populate("sportType");
    res.send(events);
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteSchedule = async (req, res) => {
  try {
    const event = await Schedule.findByIdAndDelete(req.params.id);
    if (!event) return res.status(404).send({ message: "Event not found" });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};
