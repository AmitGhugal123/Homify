const test = require("node:test");
const assert = require("node:assert/strict");
const Listing = require("../models/listing");
const { cloudinary } = require("../utils/cloudConfig");
const listingController = require("../controllers/listing");

const listingFields = {
    title: "Quiet mountain cabin",
    description: "A quiet place near the mountain trails.",
    location: "Aspen",
    country: "United States",
    price: 2500,
};

test("listing creation succeeds without an uploaded image", async () => {
    const originalSave = Listing.prototype.save;
    let savedListing;
    let redirect;
    Listing.prototype.save = async function () { savedListing = this; return this; };

    try {
        await listingController.createListing({
            body: { listing: listingFields },
            user: { _id: "64b000000000000000000001" },
            flash() {},
        }, { redirect: (path) => { redirect = path; } });

        assert.equal(savedListing.owner.toString(), "64b000000000000000000001");
        assert.equal(savedListing.image.url, undefined);
        assert.equal(savedListing.image.filename, undefined);
        assert.equal(redirect, `/listings/${savedListing._id}`);
    } finally {
        Listing.prototype.save = originalSave;
    }
});

test("listing edits preserve the image when no replacement is supplied", async () => {
    const originalSave = Listing.prototype.save;
    const originalDestroy = cloudinary.uploader.destroy;
    let deleteCalls = 0;
    let redirect;
    const listing = new Listing({
        ...listingFields,
        owner: "64b000000000000000000001",
        image: { url: "https://res.cloudinary.com/demo/image/upload/old.jpg", filename: "Homify/old" },
    });
    Listing.prototype.save = async function () { return this; };
    cloudinary.uploader.destroy = async () => { deleteCalls++; };

    try {
        await listingController.updateListing({
            listing,
            params: { id: listing._id },
            body: { listing: { ...listingFields, title: "Updated mountain cabin" } },
            flash() {},
        }, { redirect: (path) => { redirect = path; } });

        assert.equal(listing.image.filename, "Homify/old");
        assert.equal(deleteCalls, 0);
        assert.equal(redirect, `/listings/${listing._id}`);
    } finally {
        Listing.prototype.save = originalSave;
        cloudinary.uploader.destroy = originalDestroy;
    }
});

test("listing image replacement uploads before save and removes the old image after save", async () => {
    const originalSave = Listing.prototype.save;
    const originalUpload = cloudinary.uploader.upload_stream;
    const originalDestroy = cloudinary.uploader.destroy;
    const destroyed = [];
    const listing = new Listing({
        ...listingFields,
        owner: "64b000000000000000000001",
        image: { url: "https://res.cloudinary.com/demo/image/upload/old.jpg", filename: "Homify/old" },
    });
    Listing.prototype.save = async function () { return this; };
    cloudinary.uploader.upload_stream = (_options, callback) => ({
        end() {
            callback(null, {
                secure_url: "https://res.cloudinary.com/demo/image/upload/new.jpg",
                public_id: "Homify/new",
            });
        },
    });
    cloudinary.uploader.destroy = async (filename) => { destroyed.push(filename); };

    try {
        await listingController.updateListing({
            listing,
            params: { id: listing._id },
            body: { listing: listingFields },
            file: { buffer: Buffer.from("jpeg") },
            flash() {},
        }, { redirect() {} });

        assert.equal(listing.image.filename, "Homify/new");
        assert.deepEqual(destroyed, ["Homify/old"]);
    } finally {
        Listing.prototype.save = originalSave;
        cloudinary.uploader.upload_stream = originalUpload;
        cloudinary.uploader.destroy = originalDestroy;
    }
});

test("failed listing save cleans up the newly uploaded image", async () => {
    const originalSave = Listing.prototype.save;
    const originalUpload = cloudinary.uploader.upload_stream;
    const originalDestroy = cloudinary.uploader.destroy;
    const destroyed = [];
    const listing = new Listing({
        ...listingFields,
        owner: "64b000000000000000000001",
    });
    const saveError = new Error("Database write failed");
    Listing.prototype.save = async () => { throw saveError; };
    cloudinary.uploader.upload_stream = (_options, callback) => ({
        end() {
            callback(null, {
                secure_url: "https://res.cloudinary.com/demo/image/upload/new.jpg",
                public_id: "Homify/new",
            });
        },
    });
    cloudinary.uploader.destroy = async (filename) => { destroyed.push(filename); };

    try {
        await assert.rejects(
            listingController.updateListing({
                listing,
                params: { id: listing._id },
                body: { listing: listingFields },
                file: { buffer: Buffer.from("jpeg") },
                flash() {},
            }, { redirect() {} }),
            saveError
        );
        assert.deepEqual(destroyed, ["Homify/new"]);
    } finally {
        Listing.prototype.save = originalSave;
        cloudinary.uploader.upload_stream = originalUpload;
        cloudinary.uploader.destroy = originalDestroy;
    }
});
