const express = require("express");
const router = express.Router();
const wrapAsync = require("../utils/wrapAsync.js");
const {
  isLoggedIn,
  isOwner,
  validateListing,
  validateListingImage,
  validateObjectId,
  validateCsrf,
} = require("../middleware.js");
const listingController = require("../controllers/listing.js");
const multer = require("multer");
const ExpressError = require("../utils/ExpressError");
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    fieldSize: 32 * 1024,
    fieldNameSize: 100,
    fields: 10,
    files: 1,
    parts: 11,
  },
  fileFilter: (req, file, callback) => {
    if (!["image/jpeg", "image/png"].includes(file.mimetype)) {
      return callback(new ExpressError(400, "Only JPEG and PNG images are accepted"));
    }
    callback(null, true);
  },
});
const validateListingId = validateObjectId("id", "listing ID");

// Index + Create route
router.route("/")
  .get(wrapAsync(listingController.index))
  .post(
    isLoggedIn,
    upload.single("image"),
    validateCsrf,
    validateListing,
    validateListingImage,
    wrapAsync(listingController.createListing)
  );

// New Route
router.get("/new", isLoggedIn, listingController.renderNewForm);

// Show, Update, and Delete routess
router.route("/:id")
  .get(validateListingId, wrapAsync(listingController.showListing))
  .put(
    validateListingId,
    isLoggedIn,
    isOwner,
    upload.single("image"),
    validateCsrf,
    validateListing,
    validateListingImage,
    wrapAsync(listingController.updateListing)
  )
  .delete(
    validateListingId,
    isLoggedIn,
    isOwner,
    wrapAsync(listingController.deleteListing)
  );

// Edit Route
router.get(
  "/:id/edit",
  validateListingId,
  isLoggedIn,
  isOwner,
  wrapAsync(listingController.editListing)
);

module.exports = router;
