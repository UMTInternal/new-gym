const mongoose = require("mongoose");
const { DEFAULT_ROLES } = require("../../config/permissions");

mongoose.Promise = global.Promise;
const db = {};
db.mongoose = mongoose;
db.user = require("./users");
db.role = require("./roles");
// built-in role names (custom roles can be added from the Staff page)
db.ROLES = DEFAULT_ROLES.map((r) => r.name);
module.exports = db;
