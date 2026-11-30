const Payment = require("./../models/payments");
const sendError = require("./../utils/sendError");

exports.addPayment = async (req, res) => {
  try {
    const payment = await Payment.create(req.body);
    res.status(201).send(payment);
  } catch (err) {
    sendError(res, err);
  }
};

exports.getPayments = async (req, res) => {
  try {
    const payments = await Payment.find()
      .sort({ date: -1 })
      .populate("member")
      .populate("sportType");
    res.send(payments);
  } catch (err) {
    sendError(res, err);
  }
};
