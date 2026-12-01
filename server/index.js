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

const SportType = require("./src/api/models/sportTypes");
const sportTypeRoutes = require("./src/api/routes/sportType.routes");

const Product = require("./src/api/models/products");
const productsRoutes = require("./src/api/routes/product.routes");

const scheduleRoutes = require("./src/api/routes/schedule.routes");
const paymentRoutes = require("./src/api/routes/payment.routes");
const notificationRoutes = require("./src/api/routes/notification.routes");
const dashboardRoutes = require("./src/api/routes/dashboard.routes");
const attendanceRoutes = require("./src/api/routes/attendance.routes");
const sendError = require("./src/api/utils/sendError");
const { authJwt } = require("./src/api/middlewares");

const IMAGES_DIR = path.join(__dirname, "Images");

const app = express();

app.use(express.json());
app.use(cookieParser());
app.use(bodyParser.urlencoded({ extended: true }));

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
    // Signup looks roles up by name, so make sure they exist (idempotent)
    await Promise.all(
      db.ROLES.map((name) =>
        Role.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true })
      )
    );
  })
  .catch((err) => console.log(err));

require("./src/api/routes/auth.routes")(app);
require("./src/api/routes/user.routes")(app);

// Everything below requires a logged-in user (token from /api/auth/signin)
const { verifyToken } = authJwt;
app.use("/api/members", verifyToken, memberRoutes);
app.use("/api/trainers", verifyToken, trainerRoutes);
app.use("/api/sportTypes", verifyToken, sportTypeRoutes);
app.use("/api/schedule", verifyToken, scheduleRoutes);
app.use("/api/payment", verifyToken, paymentRoutes);
app.use("/api/notifications", verifyToken, notificationRoutes);
app.use("/api/dashboard", verifyToken, dashboardRoutes);
app.use("/api/products", verifyToken, productsRoutes);
app.use("/api/attendance", verifyToken, attendanceRoutes);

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
const pictureUpload = (model, lookup, field) => [
  verifyToken,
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

app.post("/upload/member", pictureUpload(Member, (b) => (b.id ? { _id: b.id } : { cin: b.imageid }), "profilePic"));
app.post("/upload/trainer", pictureUpload(Trainer, (b) => (b.id ? { _id: b.id } : { cin: b.imageid }), "profilePic"));
app.post("/upload/sportType", pictureUpload(SportType, (b) => (b.id ? { _id: b.id } : { name: b.fileName }), "sportPic"));
app.post("/upload/products", pictureUpload(Product, (b) => (b.id ? { _id: b.id } : { productName: b.productName }), "profilePic"));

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
