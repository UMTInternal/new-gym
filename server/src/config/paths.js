const path = require("path");

const SERVER_ROOT = path.join(__dirname, "..", "..");

module.exports = {
  // uploaded pictures, served publicly under /Images
  IMAGES_DIR: path.join(SERVER_ROOT, "Images"),
  // member documents (ID proofs, medical certificates...): only downloadable through the API
  DOCUMENTS_DIR: path.join(SERVER_ROOT, "Documents"),
};
