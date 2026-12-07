const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const multer = require("multer");

const memberController = require("./../controllers/members.controller");
const { can } = require("./../middlewares/authJwt");
const { DOCUMENTS_DIR } = require("./../../config/paths");

fs.mkdirSync(DOCUMENTS_DIR, { recursive: true });

const DOCUMENT_TYPES = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
};

const documentUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, DOCUMENTS_DIR),
    // random name: the original name is kept in the database, never used as a path
    filename: (req, file, cb) =>
      cb(null, `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${DOCUMENT_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = Boolean(DOCUMENT_TYPES[file.mimetype]);
    cb(ok ? null : new Error("Only PDF, image (PNG, JPEG, WebP) or Word documents are allowed"), ok);
  },
}).single("file");

const uploadDocument = (req, res, next) =>
  documentUpload(req, res, (err) => {
    if (!err) return next();
    const message = err.code === "LIMIT_FILE_SIZE" ? "Documents can be at most 10 MB" : err.message;
    return res.status(400).send({ message });
  });

const router = express.Router();

router.route("/").get(memberController.getAllMembers).post(memberController.addMember);

router
  .route("/:id")
  .get(memberController.getMember)
  .patch(memberController.updateMember)
  .delete(can("members.delete"), memberController.deleteMember);

router.route("/card/:id").get(memberController.generateCard);
router.get("/:id/qr", memberController.getQr);
router.post("/:id/card/reissue", memberController.reissueCard);

router.post("/:id/trainer", memberController.assignTrainer);
router.post("/:id/measurements", memberController.addMeasurement);
router.delete("/:id/measurements/:measurementId", memberController.deleteMeasurement);

router.post("/:id/notes", memberController.addNote);
router.route("/:id/notes/:noteId").patch(memberController.updateNote).delete(memberController.deleteNote);

router.post("/:id/consents", memberController.addConsent);

router.post("/:id/documents", uploadDocument, memberController.addDocument);
router
  .route("/:id/documents/:documentId")
  .get(memberController.downloadDocument)
  .delete(memberController.deleteDocument);

module.exports = router;
