const db = require("../models/auth");

const User = db.user;
const Role = db.role;

const checkDuplicateUsernameOrEmail = async (req, res, next) => {
  try {
    if (await User.exists({ username: req.body.username })) {
      return res.status(400).send({ message: "Failed! Username is already in use!" });
    }
    if (await User.exists({ email: req.body.email })) {
      return res.status(400).send({ message: "Failed! Email is already in use!" });
    }
    return next();
  } catch (err) {
    return res.status(500).send({ message: "Internal server error" });
  }
};

const checkRolesExisted = async (req, res, next) => {
  try {
    const roles = req.body.roles || [];
    if (!Array.isArray(roles)) return res.status(400).send({ message: "Roles must be a list" });
    const found = await Role.find({ name: { $in: roles } }).select("name");
    const missing = roles.filter((r) => !found.some((f) => f.name === r));
    if (missing.length) return res.status(400).send({ message: `Failed! Role ${missing[0]} does not exist!` });
    return next();
  } catch (err) {
    return res.status(500).send({ message: "Internal server error" });
  }
};

module.exports = { checkDuplicateUsernameOrEmail, checkRolesExisted };
