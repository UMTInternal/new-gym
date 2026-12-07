// Initialise a fresh database: creates the roles, a platform super admin and a first gym owner.
// Safe to run more than once: existing accounts are left unchanged. Usage: npm run seed
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const db = require("./src/api/models/auth");
const { ensureRoles } = require("./src/api/services/roleSetup");

const User = db.user;
const Role = db.role;

const accounts = [
  {
    role: "super_admin",
    username: process.env.SEED_SUPERADMIN_USERNAME || "superadmin",
    email: process.env.SEED_SUPERADMIN_EMAIL || "superadmin@gym.local",
    password: process.env.SEED_SUPERADMIN_PASSWORD || "superadmin123",
  },
  {
    role: "admin", // the gym owner
    username: process.env.SEED_ADMIN_USERNAME || "admin",
    email: process.env.SEED_ADMIN_EMAIL || "admin@gym.local",
    password: process.env.SEED_ADMIN_PASSWORD || "admin123",
  },
];

async function seed() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Connected to "${mongoose.connection.name}"`);

  await ensureRoles();
  const roles = await Role.find().select("name label");
  console.log(`Roles ready: ${roles.map((r) => r.label || r.name).join(", ")}`);

  for (const account of accounts) {
    const existing = await User.findOne({ $or: [{ username: account.username }, { email: account.email }] });
    const role = roles.find((r) => r.name === account.role);
    if (existing) {
      console.log(`${role.label} account "${existing.username}" already exists, left unchanged`);
    } else {
      await User.create({
        username: account.username,
        email: account.email,
        password: bcrypt.hashSync(account.password, 8),
        roles: [role._id],
      });
      console.log(`Created ${role.label} account "${account.username}" (${account.email})`);
    }
  }

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
