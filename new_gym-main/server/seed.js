// Initialise a fresh database: creates the roles and a first admin account.
// Safe to run more than once. Usage: npm run seed
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const db = require("./src/api/models/auth");

const User = db.user;
const Role = db.role;

const admin = {
  username: process.env.SEED_ADMIN_USERNAME || "admin",
  email: process.env.SEED_ADMIN_EMAIL || "admin@gym.local",
  password: process.env.SEED_ADMIN_PASSWORD || "admin123",
};

async function seed() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Connected to "${mongoose.connection.name}"`);

  for (const name of db.ROLES) {
    await Role.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true });
  }
  console.log(`Roles ready: ${db.ROLES.join(", ")}`);

  const existing = await User.findOne({
    $or: [{ username: admin.username }, { email: admin.email }],
  });
  if (existing) {
    console.log(`Admin user "${existing.username}" already exists, left unchanged`);
  } else {
    const adminRole = await Role.findOne({ name: "admin" });
    await User.create({
      username: admin.username,
      email: admin.email,
      password: bcrypt.hashSync(admin.password, 8),
      roles: [adminRole._id],
    });
    console.log(`Created admin user "${admin.username}" (${admin.email})`);
  }

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
