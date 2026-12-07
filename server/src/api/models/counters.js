const mongoose = require("mongoose");

// Named sequences, e.g. { _id: "member", seq: 42 } for member IDs
const Counter = mongoose.model(
  "counter",
  new mongoose.Schema({
    _id: String,
    seq: { type: Number, default: 0 },
  })
);

// Next value of a sequence (atomic, creates the sequence on first use)
Counter.next = async (name) => {
  const counter = await Counter.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return counter.seq;
};

module.exports = Counter;
