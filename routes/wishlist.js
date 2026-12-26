const express = require("express");
const mongoose = require("mongoose");
const Listing = require("../models/listing.js");
const User = require("../models/user.js");
const wrapAsync = require("../utils/wrapAsync.js");
const ExpressError = require("../utils/ExpressError.js");
const { getOptimizedImageUrl } = require("../utils/imageUpload.js");

const router = express.Router();
const listingFields = "title description image price location country";
const maxWishlistSize = 100;

function normalizeListingIds(value) {
    if (value == null) {
        return [];
    }
    if (!Array.isArray(value) || value.length > maxWishlistSize) {
        throw new ExpressError(400, `Wishlist can contain at most ${maxWishlistSize} listings`);
    }
    if (value.some((id) => typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id))) {
        throw new ExpressError(400, "Wishlist contains an invalid listing ID");
    }

    return [...new Set(value)].map((id) => new mongoose.Types.ObjectId(id));
}

function requireAuthenticatedApi(req, res, next) {
    if (!req.isAuthenticated()) {
        return res.status(401).json({ error: "Sign in to save listings to your account." });
    }
    next();
}

async function loadUserWishlist(userId) {
    const user = await User.findById(userId).select("wishlist").lean();
    if (!user) {
        return { listingIds: [], listings: [] };
    }

    const listings = await Listing.find({ _id: { $in: user.wishlist } })
        .select(listingFields)
        .lean();
    const listingById = new Map(listings.map((listing) => [String(listing._id), listing]));
    const listingIds = user.wishlist
        .map(String)
        .filter((id) => listingById.has(id));
    const staleIds = user.wishlist.filter((id) => !listingById.has(String(id)));

    if (staleIds.length) {
        await User.updateOne(
            { _id: userId },
            { $pull: { wishlist: { $in: staleIds } } },
            { runValidators: true }
        );
    }

    return {
        listingIds,
        listings: listingIds.map((id) => {
            const listing = listingById.get(id);
            return {
                ...listing,
                image: listing.image
                    ? { ...listing.image, url: getOptimizedImageUrl(listing.image.url, 800) }
                    : listing.image,
            };
        }),
    };
}

async function loadGuestListings(value) {
    const ids = normalizeListingIds(value);
    if (!ids.length) {
        return [];
    }
    const listings = await Listing.find({ _id: { $in: ids } })
        .select(listingFields)
        .lean();
    const listingById = new Map(listings.map((listing) => [String(listing._id), listing]));
    return ids.map((id) => listingById.get(String(id))).filter(Boolean).map((listing) => ({
        ...listing,
        image: listing.image
            ? { ...listing.image, url: getOptimizedImageUrl(listing.image.url, 800) }
            : listing.image,
    }));
}

router.get("/", wrapAsync(async (req, res) => {
    const listings = req.isAuthenticated()
        ? (await loadUserWishlist(req.user._id)).listings
        : [];
    res.render("wishlist/index.ejs", { initialWishlist: listings });
}));

router.post("/get-items", wrapAsync(async (req, res) => {
    const listings = req.isAuthenticated()
        ? (await loadUserWishlist(req.user._id)).listings
        : await loadGuestListings(req.body.listingIds);
    res.json(listings);
}));

router.post("/sync", requireAuthenticatedApi, wrapAsync(async (req, res) => {
    const requestedIds = normalizeListingIds(req.body.listingIds);
    if (requestedIds.length) {
        const existing = await Listing.find({ _id: { $in: requestedIds } })
            .select("_id")
            .lean();
        const existingIds = existing.map((listing) => listing._id);
        await User.updateOne(
            { _id: req.user._id },
            { $addToSet: { wishlist: { $each: existingIds } } },
            { runValidators: true }
        );
    }
    const wishlist = await loadUserWishlist(req.user._id);
    res.json(wishlist);
}));

router.post("/add/:id", requireAuthenticatedApi, wrapAsync(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new ExpressError(400, "Invalid listing ID");
    }
    const listing = await Listing.findById(req.params.id).select("_id");
    if (!listing) {
        throw new ExpressError(404, "Listing not found");
    }
    await User.updateOne(
        { _id: req.user._id },
        { $addToSet: { wishlist: listing._id } },
        { runValidators: true }
    );
    res.json({ success: true });
}));

router.post("/remove/:id", requireAuthenticatedApi, wrapAsync(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        throw new ExpressError(400, "Invalid listing ID");
    }
    await User.updateOne(
        { _id: req.user._id },
        { $pull: { wishlist: req.params.id } },
        { runValidators: true }
    );
    res.json({ success: true });
}));

module.exports = router;
