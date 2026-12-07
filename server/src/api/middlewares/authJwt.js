const jwt = require("jsonwebtoken");
const config = require("../../config/auth.config.js");
const db = require("../models/auth");
const { MEMBER_ROLE, rolePermissions } = require("../../config/permissions");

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

// The permissions a user's roles grant (super admin: everything; owner: every gym permission)
const permissionsOf = (user) => new Set((user?.roles || []).flatMap((r) => rolePermissions(r)));

// A member app login (only the member role): sees the member portal, never staff pages
const isMemberUser = (user) => {
  const roles = user?.roles || [];
  return roles.length > 0 && roles.every((r) => r.name === MEMBER_ROLE);
};

// After verifyToken: loads the user and their permissions (req.user, req.permissions, req.can(p))
const loadUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId, "-password").populate("roles");
    if (!user) return res.status(401).send({ message: "Unauthorized!" });
    req.user = user;
    req.permissions = permissionsOf(user);
    req.can = (permission) => req.permissions.has(permission);
    req.isMember = isMemberUser(user);
    return next();
  } catch (err) {
    return res.status(500).send({ message: "Internal server error" });
  }
};

const ensureLoaded = (req, res, next) => (req.permissions ? next() : loadUser(req, res, next));

// Staff pages: member logins are turned away
const staffOnly = [
  ensureLoaded,
  (req, res, next) => (req.isMember ? res.status(403).send({ message: "This page is for gym staff" }) : next()),
];

// The member portal: only member logins linked to a member
const memberOnly = [
  ensureLoaded,
  (req, res, next) =>
    req.isMember && req.user.member ? next() : res.status(403).send({ message: "This page is for gym members" }),
];

// Requires any of the given permissions
const can = (...permissions) => [
  ensureLoaded,
  (req, res, next) => {
    if (permissions.some((p) => req.permissions.has(p))) return next();
    return res.status(403).send({ message: "You don't have permission to do this" });
  },
];

// Reads need `read` (null = any logged-in user), anything else needs `write`
const guard = (read, write) => [
  ensureLoaded,
  (req, res, next) => {
    const needed = req.method === "GET" || req.method === "HEAD" ? read : write;
    if (!needed || req.permissions.has(needed)) return next();
    return res.status(403).send({ message: "You don't have permission to do this" });
  },
];

// Requires the logged-in user to be allowed to manage staff (formerly: the admin role)
const isAdmin = can("staff.manage");

// Anyone may create the very first account (bootstrapping a new database);
// after that, only someone who manages staff can create accounts.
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
  return verifyToken(req, res, () => loadUser(req, res, () => isAdmin[1](req, res, next)));
};

module.exports = {
  verifyToken,
  loadUser,
  can,
  guard,
  isAdmin,
  firstUserOrAdmin,
  permissionsOf,
  isMemberUser,
  staffOnly,
  memberOnly,
};
