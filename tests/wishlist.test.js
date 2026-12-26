const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const Listing = require("../models/listing");
const User = require("../models/user");
const wishlistRouter = require("../routes/wishlist");

test("authenticated wishlist mutations use set and pull operations", async () => {
    const listingId = "64b000000000000000000001";
    const userId = "64b000000000000000000002";
    const updates = [];
    const originalFindById = Listing.findById;
    const originalUpdateOne = User.updateOne;

    Listing.findById = (id) => ({
        select: async () => id === listingId ? { _id: listingId } : null,
    });
    User.updateOne = async (filter, update) => {
        updates.push({ filter, update });
        return { modifiedCount: 1 };
    };

    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
        req.isAuthenticated = () => true;
        req.user = { _id: userId };
        next();
    });
    app.use("/wishlist", wishlistRouter);
    const server = app.listen(0);

    try {
        const baseUrl = `http://127.0.0.1:${server.address().port}`;
        const addResponse = await fetch(`${baseUrl}/wishlist/add/${listingId}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        });
        const removeResponse = await fetch(`${baseUrl}/wishlist/remove/${listingId}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        });

        assert.equal(addResponse.status, 200);
        assert.equal(removeResponse.status, 200);
        assert.deepEqual(updates[0].update, { $addToSet: { wishlist: listingId } });
        assert.deepEqual(updates[1].update, { $pull: { wishlist: listingId } });
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
        Listing.findById = originalFindById;
        User.updateOne = originalUpdateOne;
    }
});

test("wishlist membership is an array of Listing references", () => {
    const path = User.schema.path("wishlist");
    assert.equal(path.instance, "Array");
    assert.equal(path.options.type[0].ref, "Listing");
});

test("wishlist endpoints reject malformed listing IDs", async () => {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => {
        req.isAuthenticated = () => false;
        next();
    });
    app.use("/wishlist", wishlistRouter);
    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);
        res.status(error.statusCode || 500).json({ error: error.message });
    });
    const server = app.listen(0);

    try {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/wishlist/get-items`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ listingIds: ["not-an-object-id"] }),
        });
        assert.equal(response.status, 400);
        assert.equal((await response.json()).error, "Wishlist contains an invalid listing ID");
    } finally {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
});
