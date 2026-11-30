const Notification = require("./../models/notifications");
const sendError = require("./../utils/sendError");
const { syncExpiredMemberships } = require("./../services/membershipNotifications");

exports.addNotification = async (req, res) => {
  try {
    const note = await Notification.create(req.body);
    res.status(201).send(note);
  } catch (err) {
    sendError(res, err);
  }
};

exports.getNotifications = async (req, res) => {
  try {
    await syncExpiredMemberships();
    const notes = await Notification.find().sort({ createdAt: -1 });
    res.send(notes);
  } catch (err) {
    sendError(res, err);
  }
};

exports.markAllRead = async (req, res) => {
  try {
    await Notification.updateMany({ isUnRead: true }, { isUnRead: false });
    res.send({ message: "updated" });
  } catch (err) {
    sendError(res, err);
  }
};
