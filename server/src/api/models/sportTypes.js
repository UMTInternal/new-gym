const mongoose = require('mongoose');
const Payment = require("./payments");

const SportTypeSchema = new mongoose.Schema({
    name: {
        type: String,
        trim: true
    },
    description: {
        type: String,
    },
    sportPic: {
        type: Object,
      },

});

// Runs for findByIdAndDelete: remove the sport's payments and classes, and unlink it from trainers.
// Trainer and Schedule are looked up lazily to avoid a circular require with trainers.js.
SportTypeSchema.post("findOneAndDelete", async function (doc) {
  if (!doc) return;
  await Payment.deleteMany({ sportType: doc._id });
  await mongoose.model("schedule").deleteMany({ sportType: doc._id });
  await mongoose.model("trainer").updateMany(
    { sportTypes: doc._id },
    { $pull: { sportTypes: doc._id } }
  );
});

const SportType = mongoose.model('sportType', SportTypeSchema);

module.exports = SportType;