const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema({
  amount: {
    type: Number,
  },
  credit: {
    type: Number,
  },
  months: {
    type: Number,
  },
  sportType: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "sportType",
  },
  member: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "member",
  },
  date: {
    type: Date,
  },
});

const Payment = mongoose.model("payment", paymentSchema);

module.exports = Payment;