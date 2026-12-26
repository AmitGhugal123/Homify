const Listing = require("./models/listing");
const Review = require("./models/review.js")
const ExpressError = require("./utils/ExpressError.js");
const { listingSchema,reviewSchema } = require("./schema.js");
const { isSupportedImage } = require("./utils/imageUpload.js");
const mongoose = require("mongoose");
const crypto = require("node:crypto");

module.exports.isLoggedIn = (req, res, next) => {
    if (!req.isAuthenticated()) {
        req.session.redirectUrl = req.originalUrl;
        req.flash("error", "You must be logged in to continue.");
        return res.redirect("/login");
    }
    next();
};

module.exports.isAdmin = async (req, res, next) => {
    if (!req.isAuthenticated()) {
        req.session.redirectUrl = req.originalUrl;
        req.flash("error", "You must be logged in as an admin to access that page.");
        return res.redirect("/login");
    }

    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const userEmail = req.user?.email?.toLowerCase();
    const userIsAdmin = Boolean(req.user && (req.user.isAdmin || (adminEmail && userEmail === adminEmail)));

    if (!userIsAdmin) {
        req.flash("error", "You do not have admin access.");
        return res.status(403).render("error.ejs", {
            err: new ExpressError(403, "Admin access required.")
        });
    }

    next();
};

//purpose : to newListing > first login > redirect: newlisting 
// reason : the passport delete the redirectUrl: undefine

module.exports.saveRedirectUrl = (req, res, next) => {
    if (!req.session) {
        throw new Error("Session is not initialized. Make sure express-session is used before this middleware.");
    }
    const redirectUrl = req.session.redirectUrl;
    res.locals.redirectUrl = typeof redirectUrl === "string"
        && redirectUrl.startsWith("/")
        && !redirectUrl.startsWith("//")
        ? redirectUrl
        : "/listings";
    next();
};

module.exports.assignCsrfToken = (req, res, next) => {
    if (!req.session) {
        return next(new Error("CSRF protection requires an initialized session"));
    }
    if (!req.session.csrfToken) {
        req.session.csrfToken = crypto.randomBytes(32).toString("hex");
    }
    res.locals.csrfToken = req.session.csrfToken;
    next();
};

module.exports.validateCsrf = (req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        return next();
    }
    if (req.is("multipart/form-data")) {
        return next();
    }

    const providedToken = req.body?._csrf || req.get("X-CSRF-Token");
    const expectedToken = req.session?.csrfToken;
    if (typeof providedToken !== "string" || typeof expectedToken !== "string") {
        return next(new ExpressError(403, "Your session has expired. Please refresh and try again."));
    }

    const provided = Buffer.from(providedToken);
    const expected = Buffer.from(expectedToken);
    if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
        return next(new ExpressError(403, "Your session has expired. Please refresh and try again."));
    }
    next();
};

module.exports.validateObjectId = (parameter, label = "ID") => (req, res, next) => {
    if (!mongoose.Types.ObjectId.isValid(req.params[parameter])) {
        return next(new ExpressError(400, `Invalid ${label}`));
    }
    next();
};

module.exports.isOwner = async (req, res, next) => {
    const listing = await Listing.findById(req.params.id);
    if (!listing) {
        return next(new ExpressError(404, "Listing not found"));
    }
    if (!req.user || !listing.owner || !listing.owner.equals(req.user._id)) {
        return next(new ExpressError(403, "You do not have permission to modify this listing"));
    }
    req.listing = listing;
    next();
};

// Schema validation for creating/updating listings
module.exports.validateListing = (req, res, next) => {
    const { error, value } = listingSchema.validate({
        listing: req.body?.listing,
    }, {
        abortEarly: false,
        convert: true,
    });
    if (error) {
        return next(new ExpressError(400, error.details.map((el) => el.message).join(", ")));
    }
    req.body = value;
    next();
};

// schema validation function for review listings (middleware)
module.exports.validateReview = (req, res, next) => {
    const { error, value } = reviewSchema.validate({
        review: req.body?.review,
    }, {
        abortEarly: false,
        convert: true,
    });
    if (error) {
        return next(new ExpressError(400, error.details.map((el) => el.message).join(", ")));
    }
    req.body = value;
    next();
};

module.exports.isReviewAuthor = async (req, res, next) => {
    const [listing, review] = await Promise.all([
        Listing.findById(req.params.id).select("reviews"),
        Review.findById(req.params.reviewId),
    ]);
    if (!listing || !review) {
        return next(new ExpressError(404, "Review not found"));
    }
    if (!listing.reviews.some((id) => id.equals(review._id))) {
        return next(new ExpressError(404, "Review not found for this listing"));
    }
    if (!req.user || !review.author || !review.author.equals(req.user._id)) {
        return next(new ExpressError(403, "You are not authorized to remove this review"));
    }
    req.review = review;
    req.listing = listing;
    next();
};

module.exports.validateListingImage = (req, res, next) => {
    if (req.file && !isSupportedImage(req.file.buffer)) {
        return next(new ExpressError(400, "Only valid JPEG and PNG images are accepted"));
    }
    next();
};