const buffer = require("buffer");
if (!buffer.SlowBuffer) buffer.SlowBuffer = buffer.Buffer;

const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
const cors = require("cors");
const multer = require("multer");
require("dotenv").config();

const bodyParser = require("body-parser");
const cookieParser = require("cookie-parser");
const session = require("express-session"); // auth sessions

// Models & routes
const db = require("./src/api/models/auth");
const Role = db.role;

const Member = require("./src/api/models/members");
const memberRoutes = require("./src/api/routes/member.routes");

const Trainer = require("./src/api/models/trainers");
const trainerRoutes = require("./src/api/routes/trainer.routes");
const sessionRoutes = require("./src/api/routes/sessions.routes");
const payrollRoutes = require("./src/api/routes/payroll.routes");

const SportType = require("./src/api/models/sportTypes");
const sportTypeRoutes = require("./src/api/routes/sportType.routes");

const Product = require("./src/api/models/products");
const productsRoutes = require("./src/api/routes/product.routes");
const inventoryRoutes = require("./src/api/routes/inventory.routes");

const scheduleRoutes = require("./src/api/routes/schedule.routes");
const classesRoutes = require("./src/api/routes/classes.routes");
const nutritionRoutes = require("./src/api/routes/nutrition.routes");
const paymentRoutes = require("./src/api/routes/payment.routes");
const notificationRoutes = require("./src/api/routes/notification.routes");
const dashboardRoutes = require("./src/api/routes/dashboard.routes");
const corporateRoutes = require("./src/api/routes/corporate.routes");
const couponRoutes = require("./src/api/routes/coupon.routes");
const reminderRoutes = require("./src/api/routes/reminder.routes");
const attendanceRoutes = require("./src/api/routes/attendance.routes");
const planRoutes = require("./src/api/routes/plan.routes");
const subscriptionRoutes = require("./src/api/routes/subscription.routes");
const { backfillMembers } = require("./src/api/services/memberMaintenance");
const { ensureRoles } = require("./src/api/services/roleSetup");
const expenseRoutes = require("./src/api/routes/expense.routes");
const reportRoutes = require("./src/api/routes/report.routes");
const billingRoutes = require("./src/api/routes/billing.routes");
const settingsRoutes = require("./src/api/routes/settings.routes");
const portalRoutes = require("./src/api/routes/portal.routes");
const accessRoutes = require("./src/api/routes/access.routes");
const assistantRoutes = require("./src/api/routes/assistant.routes");
const crmRoutes = require("./src/api/routes/crm.routes");
const crmController = require("./src/api/controllers/crm.controller");
const hrRoutes = require("./src/api/routes/hr.routes");
const marketingRoutes = require("./src/api/routes/marketing.routes");
const branchesRoutes = require("./src/api/routes/branches.routes");
const adminRoutes = require("./src/api/routes/admin.routes");
const { auditMiddleware } = require("./src/api/services/audit");
const sendError = require("./src/api/utils/sendError");
const { authJwt } = require("./src/api/middlewares");

const { IMAGES_DIR } = require("./src/config/paths");

const app = express();

app.use(express.json());
app.use(cookieParser());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(auditMiddleware);

// Uploaded pictures only (the rest of the server folder must not be served)
app.use("/Images", express.static(IMAGES_DIR));

// Allowed frontend origins: comma-separated list in CLIENT_URL (e.g. "http://localhost:3000")
const allowedOrigins = (
  process.env.CLIENT_URL || "https://gym-management-system-eight.vercel.app"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    credentials: true,
  })
);

app.use(
  session({
    key: "userId",
    secret: "theateam",
    resave: false,
    saveUninitialized: false,
    cookie: {
      expires: 60 * 60 * 24,
    },
  })
);

// mongoose connection
mongoose
  .connect(process.env.MONGO_URI, { useNewUrlParser: true })
  .then(async () => {
    console.log(`connected to MongoDB database "${mongoose.connection.name}"`);
    // Signup looks roles up by name, so make sure the built-in roles exist (idempotent)
    await ensureRoles();
    await backfillMembers();
    // hourly: automatic renewals and expiry notifications
    require("./src/api/services/scheduler").start();
  })
  .catch((err) => console.log(err));

require("./src/api/routes/auth.routes")(app);
require("./src/api/routes/user.routes")(app);

// Everything below requires a logged-in user (token from /api/auth/signin) and, per route,
// the permissions of their role: guard(read, write) checks reads (GET) and writes separately.
const { verifyToken, loadUser, guard, can, staffOnly, memberOnly } = authJwt;
// staff pages: member app logins are turned away even where a route needs no permission
const auth = [verifyToken, loadUser, staffOnly];
app.use("/api/members", auth, guard("members.view", "members.edit"), memberRoutes);
// corporate accounts: anyone who may see members sees them; editing members edits them
app.use("/api/corporates", auth, guard("members.view", "members.edit"), corporateRoutes);
// coupons: permissions per route (sales staff check codes, plan managers edit them)
app.use("/api/coupons", auth, couponRoutes);
// reminders: anyone who sees members sees who to remind; recording a sent reminder needs members.edit
app.use("/api/reminders", auth, guard("members.view", "members.edit"), reminderRoutes);
// a trainer's own page: any staff login linked to a trainer profile
app.use("/api/me/trainer", auth, trainerRoutes.me);
app.use("/api/trainers", auth, guard(null, "trainers.manage"), trainerRoutes);
// training sessions: whoever sees members sees the bookings; booking and running them needs sessions.manage
app.use("/api/sessions", auth, guard("members.view", "sessions.manage"), sessionRoutes);
// trainer salaries, incentives and commissions
app.use("/api/payroll", auth, can("payroll.manage"), payrollRoutes);
app.use("/api/sportTypes", auth, guard(null, "sports.manage"), sportTypeRoutes);
app.use("/api/schedule", auth, guard(null, "classes.manage"), scheduleRoutes);
app.use("/api/classes", auth, classesRoutes);
app.use("/api/nutrition", auth, nutritionRoutes);
app.use("/api/payment", auth, guard("payments.view", "payments.record"), paymentRoutes);
app.use("/api/notifications", auth, notificationRoutes);
app.use("/api/dashboard", auth, can("dashboard.view"), dashboardRoutes);
app.use("/api/products", auth, guard(null, "products.manage"), productsRoutes);
app.use("/api/inventory", auth, inventoryRoutes);
app.use("/api/attendance", auth, can("attendance.manage"), attendanceRoutes);
// access devices: set up by staff who manage settings; turnstiles and readers call /api/access with their own key
app.use("/api/access/devices", auth, can("settings.manage"), accessRoutes.devices);
app.use("/api/access", accessRoutes.device);
app.use("/api/plans", auth, planRoutes);
app.use("/api/subscriptions", auth, subscriptionRoutes);
app.use("/api/expenses", auth, guard("expenses.view", "expenses.manage"), expenseRoutes);
app.use("/api/reports", auth, can("reports.view"), reportRoutes);
app.use("/api/billing", auth, can("payments.view"), billingRoutes);
app.use("/api/settings", auth, guard(null, "settings.manage"), settingsRoutes);
app.use("/api/member-logins", auth, guard("members.view", "members.logins"), portalRoutes.logins);
// the member app: a member sees only their own membership, payments and visits
app.use("/api/portal", verifyToken, loadUser, memberOnly, portalRoutes.portal);
// AI assistant (Gemini) for staff and members: what it is told depends on who is asking
app.use("/api/assistant", verifyToken, loadUser, assistantRoutes);
// Sales & CRM (public website/social webhook + staff CRM)
app.post("/api/crm/webhook", crmController.captureWebhook);
app.use("/api/crm", auth, crmRoutes);
app.use("/api/hr", auth, hrRoutes);
app.use("/api/marketing", auth, marketingRoutes);
app.use("/api/branches", auth, branchesRoutes);
app.use("/api/admin", auth, adminRoutes);

// ---------------------------------------------------------------------------
// Picture uploads: the client sends multipart form data with an "image" file
// plus "id" (the record's _id) or the legacy lookup field (cin / name / productName).

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, IMAGES_DIR),
    filename: (req, file, cb) =>
      cb(null, Date.now() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /^image\/(png|jpe?g|gif|webp)$/.test(file.mimetype);
    cb(ok ? null : new Error("Only PNG, JPEG, GIF or WebP images are allowed"), ok);
  },
});

// model: the mongoose model; lookup(body) -> filter; field: where the URL is stored
const pictureUpload = (model, lookup, field, permission) => [
  verifyToken,
  can(permission),
  (req, res, next) =>
    upload.single("image")(req, res, (err) =>
      err ? res.status(400).send({ message: err.message }) : next()
    ),
  async (req, res) => {
    if (!req.file) return res.status(400).send({ message: "No image uploaded" });
    try {
      const url = `${process.env.BASE_URL}/Images/${req.file.filename}`;
      const doc = await model.findOneAndUpdate(lookup(req.body), { [field]: url }, { new: true });
      if (!doc) return res.status(404).send({ message: "Record for this picture not found" });
      res.send({ url });
    } catch (err) {
      sendError(res, err);
    }
  },
];

app.post("/upload/member", pictureUpload(Member, (b) => (b.id ? { _id: b.id } : { cin: b.imageid }), "profilePic", "members.edit"));
app.post("/upload/trainer", pictureUpload(Trainer, (b) => (b.id ? { _id: b.id } : { cin: b.imageid }), "profilePic", "trainers.manage"));
app.post("/upload/sportType", pictureUpload(SportType, (b) => (b.id ? { _id: b.id } : { name: b.fileName }), "sportPic", "sports.manage"));
app.post("/upload/products", pictureUpload(Product, (b) => (b.id ? { _id: b.id } : { productName: b.productName }), "profilePic", "products.manage"));

// Last-resort error handler for anything thrown synchronously in a route
app.use((err, req, res, next) => sendError(res, err)); // eslint-disable-line no-unused-vars

// A stray rejected promise should be logged, not take the whole API down
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});

// server listening to lofi port 🎶
if (process.env.API_PORT) {
  app.listen(process.env.API_PORT, () => {
    console.log(`running server on port ${process.env.API_PORT}`);
  });
}

module.exports = app;
