const express = require("express");
const router = express.Router({ mergeParams: true });
const wrapAsync = require("../utils/wrapAsync.js");
const {
  validateReview,
  isLoggedIn,
  isReviewAuthor,
  validateObjectId,
} = require("../middleware.js");
const reviewController = require("../controllers/review.js")
const validateListingId = validateObjectId("id", "listing ID");

//Post Reviews Route
router.post("/",
  validateListingId,
  isLoggedIn,
  validateReview,
  wrapAsync(reviewController.createReview));

// Delete Review Route
router.delete(
  "/:reviewId",
  validateListingId,
  validateObjectId("reviewId", "review ID"),
  isLoggedIn,
  isReviewAuthor,
  wrapAsync(reviewController.deleteReview)
);

module.exports = router;