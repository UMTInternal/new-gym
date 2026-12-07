const config = require("../../config/auth.config");
const { PERMISSIONS, GYM_PERMISSIONS, DEFAULT_ROLES, MEMBER_ROLE, rolePermissions, isFixedRole } = require("../../config/permissions");
const { permissionsOf, isMemberUser } = require("../middlewares/authJwt");
const db = require("../models/auth");
const Settings = require("../models/settings");
const { generateTotpSecret, verifyTotp, otpAuthUri } = require("../services/audit");
const sendError = require("../utils/sendError");

const User = db.user;
const Role = db.role;
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");

// What the client keeps about the logged-in user
const profileOf = (user) => ({
  id: user._id,
  username: user.username,
  email: user.email,
  roles: user.roles.map((role) => "ROLE_" + role.name.toUpperCase()),
  roleLabels: user.roles.map((role) => role.label || role.name),
  permissions: [...permissionsOf(user)],
  branch: user.branch || null,
  mfaEnabled: Boolean(user.mfaEnabled),
  // member app logins: the member they belong to
  member: isMemberUser(user) ? user.member || null : undefined,
});

const checkPasswordPolicy = async (password) => {
  const settings = await Settings.get();
  const policy = settings.security || {};
  const minLen = Number(policy.minPasswordLength) || 6;
  if (String(password || "").length < minLen) {
    return `Password must be at least ${minLen} characters`;
  }
  if (policy.requireUppercase && !/[A-Z]/.test(password)) {
    return "Password must include at least one uppercase letter";
  }
  if (policy.requireNumber && !/\d/.test(password)) {
    return "Password must include at least one number";
  }
  return null;
};

// ---------------------------------------------------------------------------
// Who may hand out what: nobody can give a role (or touch an account) with permissions they
// don't have themselves, so a manager can't make themselves owner and an owner can't touch a
// platform super admin. Member logins are made from the member's profile, not here.

const hasAll = (req, permissions) => permissions.every((p) => req.permissions.has(p));
const canGrant = (req, role) => role.name !== MEMBER_ROLE && hasAll(req, rolePermissions(role));
const canManageUser = (req, user) => (user.roles || []).every((r) => hasAll(req, rolePermissions(r)));
const TOO_HIGH = "You can only manage accounts and roles with permissions you have yourself";

// GET /api/auth/me  -> the current user's profile and permissions (refreshed on app start)
exports.me = async (req, res) => {
  try {
    const user = await User.findById(req.userId, "-password").populate("roles");
    if (!user) return res.status(401).send({ message: "Unauthorized!" });
    res.send(profileOf(user));
  } catch (err) {
    sendError(res, err);
  }
};

// POST /api/auth/signup { username, email, password, roles: [name] }
// The very first account bootstraps the database; after that a staff manager creates accounts.
exports.signup = async (req, res) => {
  try {
    const { username, email, password, roles } = req.body;
    if (!username || !email || !password) {
      return res.status(400).send({ message: "Username, email and password are required" });
    }
    const roleDocs = await Role.find({ name: { $in: roles || [] } });
    if (!roleDocs.length) return res.status(400).send({ message: "Choose a role" });
    if (roleDocs.some((r) => r.name === MEMBER_ROLE)) {
      return res.status(400).send({ message: "Member logins are created from the member's profile" });
    }
    // req.permissions is only missing for the very first account (see firstUserOrAdmin)
    if (req.permissions && !roleDocs.every((r) => canGrant(req, r))) return res.status(403).send({ message: TOO_HIGH });
    const policyErr = await checkPasswordPolicy(password);
    if (policyErr) return res.status(400).send({ message: policyErr });
    await User.create({
      username,
      email,
      password: bcrypt.hashSync(password, 8),
      roles: roleDocs.map((role) => role._id),
      branch: req.body.branch || undefined,
    });
    res.status(201).send({ message: "User was registered successfully!" });
  } catch (err) {
    sendError(res, err);
  }
};

exports.signin = async (req, res) => {
  try {
    const { username, password, mfaCode } = req.body;
    if (!username || !password) {
      return res.status(400).send({ message: "Username and password are required" });
    }
    const credential = String(username).trim();
    const user = await User.findOne({
      $or: [{ username: credential }, { email: credential }],
    })
      .select("+mfaSecret")
      .populate("roles", "-__v");
    if (!user) {
      return res.status(404).send({ message: "User Not found." });
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      return res.status(423).send({ message: "Account temporarily locked after failed attempts. Try again later." });
    }
    if (!bcrypt.compareSync(password, user.password)) {
      const settings = await Settings.get();
      const maxFailed = settings.security?.maxFailedLogins || 8;
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= maxFailed) {
        user.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      }
      await user.save();
      return res.status(401).send({ accessToken: null, message: "Invalid Password!" });
    }
    if (user.mfaEnabled) {
      if (!mfaCode) {
        return res.status(401).send({ accessToken: null, mfaRequired: true, message: "MFA verification code required" });
      }
      if (!verifyTotp(user.mfaSecret, mfaCode)) {
        return res.status(401).send({ accessToken: null, mfaRequired: true, message: "Invalid MFA verification code" });
      }
    }
    user.failedLoginAttempts = 0;
    user.lockedUntil = undefined;
    user.lastLoginAt = new Date();
    await user.save();

    const token = jwt.sign({ id: user.id }, config.secret, {
      expiresIn: 86400, // 24 hours
    });
    res.status(200).send({ ...profileOf(user), accessToken: token });
  } catch (err) {
    sendError(res, err);
  }
};

exports.setupMfa = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("+mfaSecret");
    if (!user) return res.status(404).send({ message: "User not found" });
    const secret = generateTotpSecret();
    user.mfaSecret = secret;
    await user.save();
    res.send({ secret, otpauthUrl: otpAuthUri(secret, user.username) });
  } catch (err) {
    sendError(res, err);
  }
};

exports.verifyMfa = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("+mfaSecret");
    if (!user || !user.mfaSecret) return res.status(400).send({ message: "Run MFA setup first" });
    if (!verifyTotp(user.mfaSecret, req.body?.code)) {
      return res.status(400).send({ message: "Invalid 6-digit authenticator code" });
    }
    user.mfaEnabled = true;
    await user.save();
    res.send({ mfaEnabled: true });
  } catch (err) {
    sendError(res, err);
  }
};

exports.disableMfa = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("+mfaSecret");
    if (!user) return res.status(404).send({ message: "User not found" });
    user.mfaEnabled = false;
    user.mfaSecret = undefined;
    await user.save();
    res.send({ mfaEnabled: false });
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
    const policyErr = await checkPasswordPolicy(passwords.password);
    if (policyErr) return res.status(400).send({ message: policyErr });
    user.password = bcrypt.hashSync(passwords.password, 8);
    await user.save();
    return res.status(200).send({ message: "Password Updated Successfully !" });
  } catch (err) {
    sendError(res, err);
  }
};

// GET /api/users  -> staff accounts (member logins are listed on each member's profile)
exports.getUsers = async (req, res) => {
  try {
    const memberRole = await Role.findOne({ name: MEMBER_ROLE }).select("_id");
    const filter = memberRole ? { roles: { $ne: memberRole._id } } : {};
    const users = await User.find(filter, "-password").populate("roles");
    res.status(200).send(users.map((u) => ({ ...u.toObject(), manageable: canManageUser(req, u) })));
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteUser = async (req, res) => {
  try {
    if (req.params.id === String(req.userId)) {
      return res.status(400).send({ message: "You cannot delete your own account" });
    }
    const user = await User.findById(req.params.id).populate("roles");
    if (!user) return res.status(404).send({ message: "User Not found." });
    if (!canManageUser(req, user)) return res.status(403).send({ message: TOO_HIGH });
    await User.deleteOne({ _id: user._id });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};

// PATCH /api/users/:id { role }  -> give a staff account another role
exports.updateUser = async (req, res) => {
  try {
    const role = await Role.findOne({ name: req.body.role });
    if (!role) return res.status(400).send({ message: "Choose an existing role" });
    if (role.name === MEMBER_ROLE) return res.status(400).send({ message: "Member logins are created from the member's profile" });
    if (req.params.id === String(req.userId)) {
      return res.status(400).send({ message: "You cannot change your own role" });
    }
    const user = await User.findById(req.params.id).populate("roles");
    if (!user) return res.status(404).send({ message: "User Not found." });
    if (!canManageUser(req, user) || !canGrant(req, role)) return res.status(403).send({ message: TOO_HIGH });
    user.roles = [role._id];
    await user.save();
    res.send(await User.findById(user._id, "-password").populate("roles"));
  } catch (err) {
    sendError(res, err);
  }
};

// ---------------------------------------------------------------------------
// Roles & permissions

// Only gym permissions can be given to roles (platform ones belong to the super admin)
exports.getPermissions = (req, res) => res.send(PERMISSIONS.filter((p) => !p.platform));

const ORDER = DEFAULT_ROLES.map((r) => r.name);
const DEFAULTS = new Map(DEFAULT_ROLES.map((r) => [r.name, r]));
const rank = (name) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);

exports.getRoles = async (req, res) => {
  try {
    const [roles, counts] = await Promise.all([
      Role.find().lean(),
      User.aggregate([{ $unwind: "$roles" }, { $group: { _id: "$roles", count: { $sum: 1 } } }]),
    ]);
    const byRole = new Map(counts.map((c) => [String(c._id), c.count]));
    const out = roles
      .sort((a, b) => rank(a.name) - rank(b.name) || String(a.label).localeCompare(String(b.label)))
      .map(({ knownPermissions, ...r }) => {
        const permissions = rolePermissions(r);
        const fixed = isFixedRole(r.name);
        return {
          ...r,
          permissions,
          description: DEFAULTS.get(r.name)?.description || "",
          fixed,
          portal: r.name === MEMBER_ROLE,
          // can the current user give this role to a staff account / change its permissions?
          assignable: canGrant(req, r),
          editable: !fixed && hasAll(req, permissions),
          users: byRole.get(String(r._id)) || 0,
        };
      });
    res.send(out);
  } catch (err) {
    sendError(res, err);
  }
};

const cleanPermissions = (list) => [...new Set((Array.isArray(list) ? list : []).filter((p) => GYM_PERMISSIONS.includes(p)))];

// POST /api/roles { label, permissions }  -> a custom role
exports.addRole = async (req, res) => {
  try {
    const label = String(req.body.label || "").trim();
    if (!label) return res.status(400).send({ message: "Give the role a name" });
    const name = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (!name) return res.status(400).send({ message: "Use letters or numbers in the role name" });
    const permissions = cleanPermissions(req.body.permissions);
    if (!hasAll(req, permissions)) return res.status(403).send({ message: TOO_HIGH });
    if (await Role.exists({ name })) return res.status(409).send({ message: "A role with this name already exists" });
    const role = await Role.create({ name, label, permissions, knownPermissions: GYM_PERMISSIONS });
    res.status(201).send(role);
  } catch (err) {
    sendError(res, err);
  }
};

// PATCH /api/roles/:id { label?, permissions? }
exports.updateRole = async (req, res) => {
  try {
    const role = await Role.findById(req.params.id);
    if (!role) return res.status(404).send({ message: "Role not found" });
    if (isFixedRole(role.name)) {
      return res.status(400).send({ message: `The ${role.label || role.name} role's permissions are fixed and cannot be changed` });
    }
    if (!hasAll(req, rolePermissions(role))) return res.status(403).send({ message: TOO_HIGH });
    if (req.body.label !== undefined) role.label = String(req.body.label).trim() || role.label;
    if (req.body.permissions !== undefined) {
      const permissions = cleanPermissions(req.body.permissions);
      if (!hasAll(req, permissions)) return res.status(403).send({ message: TOO_HIGH });
      role.permissions = permissions;
    }
    await role.save();
    res.send(role);
  } catch (err) {
    sendError(res, err);
  }
};

exports.deleteRole = async (req, res) => {
  try {
    const role = await Role.findById(req.params.id);
    if (!role) return res.status(404).send({ message: "Role not found" });
    if (role.system) return res.status(400).send({ message: "Built-in roles cannot be deleted" });
    if (!hasAll(req, rolePermissions(role))) return res.status(403).send({ message: TOO_HIGH });
    if (await User.exists({ roles: role._id })) {
      return res.status(409).send({ message: "Some staff accounts still have this role; give them another role first" });
    }
    await Role.deleteOne({ _id: role._id });
    res.send({ message: "deleted" });
  } catch (err) {
    sendError(res, err);
  }
};
