const test = require("node:test");
const assert = require("node:assert/strict");
const { listingSchema, reviewSchema } = require("../schema");
const { cloudinary } = require("../utils/cloudConfig");
const { isSupportedImage, uploadListingImage } = require("../utils/imageUpload");
const { validateListing, validateReview } = require("../middleware");

test("listing validation rejects incomplete and untrusted fields", () => {
    const invalid = listingSchema.validate({
        listing: {
            title: "Cabin",
            description: "Too short",
            location: "Aspen",
            country: "US",
            price: -1,
            owner: "attacker-controlled",
        },
    });

    assert.ok(invalid.error);
});

test("listing and review validation accepts bounded valid input", () => {
    const listing = listingSchema.validate({
        listing: {
            title: "Quiet mountain cabin",
            description: "A quiet place near the mountain trails.",
            location: "Aspen",
            country: "United States",
            price: "2500",
        },
    });
    const review = reviewSchema.validate({
        review: { rating: "5", comment: "A very comfortable and peaceful stay." },
    });

    assert.equal(listing.error, undefined);
    assert.equal(listing.value.listing.price, 2500);
    assert.equal(review.error, undefined);
    assert.equal(review.value.review.rating, 5);
});

test("CSRF and unauthorized fields are excluded before listing and review validation", () => {
    const listingRequest = {
        body: {
            listing: {
                title: "Quiet mountain cabin",
                description: "A quiet place near the mountain trails.",
                location: "Aspen",
                country: "United States",
                price: "2500",
            },
            _csrf: "validated-token",
        },
    };
    let listingError;
    validateListing(listingRequest, {}, (error) => { listingError = error; });
    assert.equal(listingError, undefined);
    assert.equal(listingRequest.body.owner, undefined);
    assert.equal(listingRequest.body.listing.owner, undefined);
    const maliciousListingRequest = {
        body: { listing: { ...listingRequest.body.listing, owner: "attacker-controlled" } },
    };
    validateListing(maliciousListingRequest, {}, (error) => { listingError = error; });
    assert.equal(listingError.statusCode, 400);

    const reviewRequest = {
        body: {
            review: { rating: "5", comment: "A comfortable and peaceful stay." },
            _csrf: "validated-token",
        },
    };
    let reviewError;
    validateReview(reviewRequest, {}, (error) => { reviewError = error; });
    assert.equal(reviewError, undefined);
    assert.equal(reviewRequest.body.review.author, undefined);
    const maliciousReviewRequest = {
        body: { review: { ...reviewRequest.body.review, author: "attacker-controlled" } },
    };
    validateReview(maliciousReviewRequest, {}, (error) => { reviewError = error; });
    assert.equal(reviewError.statusCode, 400);
});

test("image validation checks file signatures instead of trusting MIME metadata", () => {
    const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const jpegHeader = Buffer.from([0xff, 0xd8, 0xff]);

    assert.equal(isSupportedImage(pngHeader), true);
    assert.equal(isSupportedImage(jpegHeader), true);
    assert.equal(isSupportedImage(Buffer.from("not an image")), false);
    assert.equal(isSupportedImage(null), false);
});

test("Cloudinary upload stream returns the listing image shape expected by Mongoose", async () => {
    const originalUploadStream = cloudinary.uploader.upload_stream;
    cloudinary.uploader.upload_stream = (options, callback) => ({
        end(buffer) {
            assert.deepEqual(options, { folder: "Homify", resource_type: "image" });
            assert.ok(Buffer.isBuffer(buffer));
            callback(null, { secure_url: "https://res.cloudinary.com/demo/image/upload/example.jpg", public_id: "Homify/example" });
        },
    });

    try {
        const image = await uploadListingImage({ buffer: Buffer.from("image") });
        assert.deepEqual(image, {
            url: "https://res.cloudinary.com/demo/image/upload/example.jpg",
            filename: "Homify/example",
        });
    } finally {
        cloudinary.uploader.upload_stream = originalUploadStream;
    }
});
