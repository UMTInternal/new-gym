const Role = require("../models/roles");
const { DEFAULT_ROLES, GYM_PERMISSIONS } = require("../../config/permissions");

// Permissions added after the roles were first created (before roles remembered what they had seen)
const ADDED_LATER = ["members.logins"];

// Make sure the built-in roles exist. An owner's changes to a role are kept: a role only gains
// the permissions that are new since it was last set up (`knownPermissions`). Labels are
// renamed only while they still carry an old default.
exports.ensureRoles = async () => {
  for (const def of DEFAULT_ROLES) {
    const defaults = def.fixed || def.permissions;
    // eslint-disable-next-line no-await-in-loop
    const role = await Role.findOne({ name: def.name });
    if (!role) {
      // eslint-disable-next-line no-await-in-loop
      await Role.create({ name: def.name, label: def.label, permissions: defaults, system: true, knownPermissions: GYM_PERMISSIONS });
      continue; // eslint-disable-line no-continue
    }
    role.system = true;
    if (!role.label || (def.oldLabels || []).includes(role.label)) role.label = def.label;
    if (def.fixed) {
      role.permissions = def.fixed;
    } else if (!role.permissions || role.permissions.length === 0) {
      role.permissions = defaults;
    } else {
      const known = role.knownPermissions?.length ? role.knownPermissions : GYM_PERMISSIONS.filter((p) => !ADDED_LATER.includes(p));
      const added = defaults.filter((p) => !known.includes(p) && !role.permissions.includes(p));
      if (added.length) role.permissions = [...role.permissions, ...added];
    }
    role.knownPermissions = GYM_PERMISSIONS;
    // eslint-disable-next-line no-await-in-loop
    await role.save();
  }
};
