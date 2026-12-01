const jwt = require("jsonwebtoken");
const config = require("../../config/auth.config.js");
const db = require("../models/auth");

const User = db.user;

// Requires a valid login token in the "x-access-token" header; sets req.userId
const verifyToken = (req, res, next) => {
  const token = req.headers["x-access-token"];
  if (!token) {
    return res.status(401).send({ message: "No token provided!" });
  }
  jwt.verify(token, config.secret, (err, decoded) => {
    if (err) {
      return res.status(401).send({ message: "Unauthorized!" });
    }
    req.userId = decoded.id;
    next();
  });
};

// Requires the logged-in user (see verifyToken) to have the admin role
const isAdmin = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId).populate("roles");
    if (!user) return res.status(401).send({ message: "Unauthorized!" });
    if (user.roles.some((role) => role.name === "admin")) return next();
    return res.status(403).send({ message: "Require Admin Role!" });
  } catch (err) {
    return res.status(500).send({ message: "Internal server error" });
  }
};

// Anyone may create the very first account (bootstrapping a new database);
// after that, only an admin can create accounts.
const firstUserOrAdmin = async (req, res, next) => {
  try {
    if ((await User.estimatedDocumentCount()) === 0) return next();
  } catch (err) {
    return res.status(500).send({ message: "Internal server error" });
  }
  if (!req.headers["x-access-token"]) {
    return res.status(403).send({
      message: "New accounts are created by an administrator. Please ask your admin to add you.",
    });
  }
  return verifyToken(req, res, () => isAdmin(req, res, next));
};

module.exports = {
  verifyToken,
  isAdmin,
  firstUserOrAdmin,
};
