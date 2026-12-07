const mongoose = require("mongoose");

const Role = mongoose.model(
  "role",
  new mongoose.Schema({
    name: { type: String, required: true, unique: true, trim: true }, // machine name, e.g. "manager"
    label: { type: String, trim: true }, // shown in the app, e.g. "Branch Manager"
    permissions: [{ type: String }],
    // built-in roles can't be deleted (see config/permissions.js)
    system: { type: Boolean, default: false },
    // the permissions that existed when the role was last set up, so that permissions added to
    // the app later can be given to built-in roles without undoing an owner's changes
    knownPermissions: [{ type: String }],
  })
);
module.exports = Role;
