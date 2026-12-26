const Listing = require("../models/listing");
const User = require("../models/user");
const Review = require("../models/review");
const ExpressError = require("../utils/ExpressError");
const {
    cleanupListingImage,
    getOptimizedImageUrl,
    uploadListingImage,
} = require("../utils/imageUpload");
const { escapeRegex } = require("../utils/search");


// Index route
module.exports.index = async (req, res) => {
    const rawSearch = req.query.search;
    if (rawSearch !== undefined && typeof rawSearch !== "string") {
        throw new ExpressError(400, "Search must be a single text value");
    }
    const search = (rawSearch || "").trim();
    if (search.length > 100) {
        throw new ExpressError(400, "Search must be 100 characters or fewer");
    }

    const parsePrice = (value, label) => {
        if (value === undefined || value === "") return undefined;
        if (typeof value !== "string" || !/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) {
            throw new ExpressError(400, `${label} must be a valid non-negative price`);
        }
        const price = Number(value);
        if (!Number.isFinite(price) || price > 100000000) {
            throw new ExpressError(400, `${label} is outside the supported range`);
        }
        return price;
    };
    const minPrice = parsePrice(req.query.minPrice, "Minimum price");
    const maxPrice = parsePrice(req.query.maxPrice, "Maximum price");
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
        throw new ExpressError(400, "Minimum price must not exceed maximum price");
    }

    const requestedPage = req.query.page === undefined ? 1 : Number(req.query.page);
    if (
        (req.query.page !== undefined
            && (typeof req.query.page !== "string" || !/^\d{1,6}$/.test(req.query.page)))
        || !Number.isSafeInteger(requestedPage)
        || requestedPage < 1
        || requestedPage > 100000
    ) {
        throw new ExpressError(400, "Invalid page number");
    }

    const query = {};

    if (search) {
        const searchRegex = new RegExp(escapeRegex(search), "i");
        query.$or = [
            { title: searchRegex },
            { location: searchRegex },
            { country: searchRegex },
            { description: searchRegex }
        ];
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
        query.price = {};

        if (minPrice !== undefined) {
            query.price.$gte = minPrice;
        }

        if (maxPrice !== undefined) {
            query.price.$lte = maxPrice;
        }
    }

    const pageSize = 12;
    const totalCount = await Listing.countDocuments(query);
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const page = Math.min(requestedPage, totalPages);
    const allListings = await Listing.find(query)
        .select("title description image price location country reviews")
        .sort({ _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean();

    const reviewIds = [...new Set(allListings.flatMap((listing) => listing.reviews.filter(Boolean).map(String)))];
    const reviewRows = reviewIds.length
        ? await Review.find({ _id: { $in: reviewIds } }).select("rating").lean()
        : [];
    const ratingsById = new Map(reviewRows.map((review) => [String(review._id), Number(review.rating)]));
    for (const listing of allListings) {
        const ratings = listing.reviews
            .map((reviewId) => ratingsById.get(String(reviewId)))
            .filter((rating) => Number.isFinite(rating) && rating >= 1 && rating <= 5);
        listing.reviewCount = ratings.length;
        listing.averageRating = ratings.length
            ? ratings.reduce((total, rating) => total + rating, 0) / ratings.length
            : null;
        delete listing.reviews;
    }

    const paginationParams = new URLSearchParams();
    if (search) paginationParams.set("search", search);
    if (minPrice !== undefined) paginationParams.set("minPrice", String(minPrice));
    if (maxPrice !== undefined) paginationParams.set("maxPrice", String(maxPrice));
    res.render("listings/index.ejs", {
        allListings,
        search: search || null,
        minPrice: minPrice === undefined ? "" : minPrice,
        maxPrice: maxPrice === undefined ? "" : maxPrice,
        page,
        totalPages,
        totalCount,
        paginationQuery: paginationParams.toString(),
    });
};

// New Route
module.exports.renderNewForm = async (req, res) => {
    res.render("listings/new.ejs");
};

// Show Route
module.exports.showListing = async (req, res) => {
    const { id } = req.params;
    const listing = await Listing.findById(id)
        .populate("owner")
        .populate({
            path: "reviews",
            populate: { path: "author" }
        });

    if (!listing) {
        req.flash("error", "Listing not found!");
        return res.redirect("/listings");
    }
    listing.reviews = listing.reviews.filter(Boolean);
    const ratings = listing.reviews
        .map((review) => Number(review.rating))
        .filter((rating) => Number.isFinite(rating) && rating >= 1 && rating <= 5);
    const averageRating = ratings.length
        ? ratings.reduce((total, rating) => total + rating, 0) / ratings.length
        : null;
    res.render("listings/show", { listing, averageRating, ratingCount: ratings.length });
};

// Create Route
module.exports.createListing = async (req, res) => {
    const image = req.file ? await uploadListingImage(req.file) : null;
    try {
        const listing = new Listing(req.body.listing);
        listing.owner = req.user._id;
        if (image) {
            listing.image = image;
        }
        await listing.save();
        req.flash("success", "New listing created!");
        return res.redirect(`/listings/${listing._id}`);
    } catch (error) {
        if (image) {
            await cleanupListingImage(image.filename);
        }
        throw error;
    }
};

// Edit Route
module.exports.editListing = async (req, res) => {
    let { id } = req.params;
    const listing = await Listing.findById(id).populate("owner");
    if (!listing) {
        req.flash("error", "Listing not found!");
        return res.redirect("/listings");
    }
    const originalImageUrl = getOptimizedImageUrl(
        listing.image?.url || "https://via.placeholder.com/800x600?text=No+Image",
        700
    );
    res.render("listings/edit", { listing, originalImageUrl });
};

// Update Route
module.exports.updateListing = async (req, res) => {
    const listing = req.listing || await Listing.findById(req.params.id);
    if (!listing) {
        throw new ExpressError(404, "Listing not found");
    }
    if (!req.body.listing) {
        throw new ExpressError(400, "Invalid form data submitted");
    }

    const previousImage = listing.image?.filename;
    const replacementImage = req.file ? await uploadListingImage(req.file) : null;
    try {
        listing.set(req.body.listing);
        if (replacementImage) {
            listing.image = replacementImage;
        }
        await listing.save();
    } catch (error) {
        if (replacementImage) {
            await cleanupListingImage(replacementImage.filename);
        }
        throw error;
    }

    if (replacementImage && previousImage && previousImage !== replacementImage.filename) {
        await cleanupListingImage(previousImage);
    }
    req.flash("success", "Listing updated successfully!");
    res.redirect(`/listings/${listing._id}`);
};


// Delete Route
module.exports.deleteListing = async (req, res) => {
    const listing = req.listing || await Listing.findById(req.params.id);
    if (!listing) {
        throw new ExpressError(404, "Listing not found");
    }
    const deletedListing = await Listing.findByIdAndDelete(listing._id);
    if (!deletedListing) {
        throw new ExpressError(404, "Listing not found");
    }
    await Promise.all([
        User.updateMany(
            { wishlist: deletedListing._id },
            { $pull: { wishlist: deletedListing._id } },
            { runValidators: true }
        ),
        cleanupListingImage(deletedListing.image?.filename),
    ]);
    req.flash("success", "Listing deleted successfully!");
    res.redirect("/listings");
};
