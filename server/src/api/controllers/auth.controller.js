const config = require("../../config/auth.config");
const db = require("../models/auth");
const sendError = require("../utils/sendError");

const User = db.user;
const Role = db.role;
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

exports.signup = async (req, res) => {
  try {
    const { username, email, password, roles } = req.body;
    if (!username || !email || !password) {
      return res.status(400).send({ message: "Username, email and password are required" });
    }
    const roleDocs = await Role.find({ name: { $in: roles || [] } });
    await User.create({
      username,
      email,
      password: bcrypt.hashSync(password, 8),
      roles: roleDocs.map((role) => role._id),
    });
    res.status(201).send({ message: "User was registered successfully!" });
  } catch (err) {
    sendError(res, err);
  }
};

exports.signin = async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).send({ message: "Username and password are required" });
    }
    const credential = username.trim();
    const user = await User.findOne({
      $or: [{ username: credential }, { email: credential }],
    }).populate("roles", "-__v");
    if (!user) {
      return res.status(404).send({ message: "User Not found." });
    }
    if (!bcrypt.compareSync(password, user.password)) {
      return res.status(401).send({ accessToken: null, message: "Invalid Password!" });
    }
    const token = jwt.sign({ id: user.id }, config.secret, {
      expiresIn: 86400, // 24 hours
    });
    res.status(200).send({
      id: user._id,
      username: user.username,
      email: user.email,
      roles: user.roles.map((role) => "ROLE_" + role.name.toUpperCase()),
      accessToken: token,
    });
  } catch (err) {
    sendError(res, err);
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { passwords } = req.body;
    if (!passwords?.curr_password || !passwords?.password) {
      return res.status(400).send({ message: "Current and new password are required" });
    }
    // always the logged-in user (set by verifyToken), never an email from the request body
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).send({ message: "User Not found." });
    }
    // 400, not 401: the client treats 401 as "login expired" and signs the user out
    if (!bcrypt.compareSync(passwords.curr_password, user.password)) {
      return res.status(400).send({ message: "Your current password is incorrect." });
    }
    user.password = bcrypt.hashSync(passwords.password, 8);
    await user.save();
    return res.status(200).send({ message: "Password Updated Successfully !" });
  } catch (err) {
    sendError(res, err);
  }
};

exports.getUsers = async (req, res) => {
  try {
    const users = await User.find({}, "-password").populate("roles");
    res.status(200).send(users);
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteUser = async (req, res) => {
  try {
    if (req.params.id === String(req.userId)) {
      return res.status(400).send({ message: "You cannot delete your own account" });
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).send({ message: "User Not found." });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};
