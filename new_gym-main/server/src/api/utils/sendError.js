// Map a thrown error to an HTTP response so requests never hang or crash the server.
module.exports = function sendError(res, err) {
  if (err && err.name === "ValidationError") {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).send({ message: messages.join(", "), errors: err.errors });
  }
  if (err && err.name === "CastError") {
    return res.status(400).send({ message: `Invalid ${err.path}: ${err.value}` });
  }
  if (err && err.status >= 400 && err.status < 500) {
    // e.g. malformed JSON body from express.json()
    return res.status(err.status).send({ message: err.message });
  }
  if (err && err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || "value";
    return res.status(409).send({ message: `A record with this ${field} already exists` });
  }
  console.error(err);
  return res.status(500).send({ message: "Internal server error" });
};
