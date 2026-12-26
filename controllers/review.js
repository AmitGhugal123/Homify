const Review = require("../models/review.js")
const Listing = require("../models/listing.js");
const ExpressError = require("../utils/ExpressError.js");

//Post Reviews Route
module.exports.createReview = async (req, res) => {
    const listing = await Listing.findById(req.params.id);
    if (!listing) {
        throw new ExpressError(404, "Listing not found");
    }
    const newReview = new Review({ ...req.body.review, author: req.user._id });
    await newReview.save();
    try {
        listing.reviews.push(newReview._id);
        await listing.save();
    } catch (error) {
        await Review.findByIdAndDelete(newReview._id);
        throw error;
    }
    req.flash("success", "New review created!");
    res.redirect(`/listings/${listing._id}`);
};

// Delete Review Route
module.exports.deleteReview = async (req, res) => {
    const { id, reviewId } = req.params;
    const result = await Listing.updateOne(
        { _id: id, reviews: reviewId },
        { $pull: { reviews: reviewId } },
        { runValidators: true }
    );
    if (result.modifiedCount === 0) {
        throw new ExpressError(404, "Review not found for this listing");
    }
    await Review.findByIdAndDelete(reviewId);
    req.flash("success", "Review deleted!");
    res.redirect(`/listings/${id}`);
};