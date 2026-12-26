const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");

const testMongoUrl = process.env.TEST_MONGO_URL;

test("MongoDB-backed authentication, listing, review, wishlist, and search flows", {
    skip: !testMongoUrl ? "Set TEST_MONGO_URL to a local database ending in _test" : false,
}, async () => {
    const parsedUrl = new URL(testMongoUrl);
    const databaseName = decodeURIComponent(parsedUrl.pathname.replace(/^\/+/, ""));
    if (
        !["127.0.0.1", "localhost", "[::1]"].includes(parsedUrl.hostname)
        || !/_test$/i.test(databaseName)
    ) {
        throw new Error("TEST_MONGO_URL must target a local database whose name ends in _test");
    }

    process.env.NODE_ENV = "test";
    process.env.MONGO_URL = testMongoUrl;
    process.env.SESSION_SECRET = "homify-integration-test-session-secret-32-characters";
    const email = `homify-it-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
    process.env.ADMIN_EMAIL = email;
    process.env.CLOUDINARY_CLOUD_NAME = "integration-test";
    process.env.CLOUDINARY_KEY = "integration-test";
    process.env.CLOUDINARY_SECRET = "integration-test";

    const mongoose = require("mongoose");
    const { app, store } = require("../app");
    const User = require("../models/user");
    const Listing = require("../models/listing");
    const Review = require("../models/review");
    const { cloudinary } = require("../utils/cloudConfig");
    let server;
    const sessionIds = new Set();
    const listingIds = [];
    const reviewIds = [];
    let userId;
    let mongoConnected = false;
    let storeReady = false;

    function createClient() {
        const cookies = new Map();
        return async function request(route, options = {}) {
            const headers = new Headers(options.headers || {});
            if (cookies.size && !headers.has("cookie")) {
                headers.set("cookie", [...cookies].map(([name, value]) => `${name}=${value}`).join("; "));
            }
            const response = await fetch(`http://127.0.0.1:${server.address().port}${route}`, {
                ...options,
                headers,
                redirect: "manual",
            });
            for (const setCookie of response.headers.getSetCookie()) {
                const [pair] = setCookie.split(";");
                const separator = pair.indexOf("=");
                if (separator < 0) continue;
                const name = pair.slice(0, separator);
                const value = pair.slice(separator + 1);
                if (!value) {
                    cookies.delete(name);
                    continue;
                }
                cookies.set(name, value);
                if (name === "homifySession") {
                    const decoded = decodeURIComponent(value);
                    if (decoded.startsWith("s:")) sessionIds.add(decoded.slice(2).split(".")[0]);
                }
            }
            return response;
        };
    }

    const browser = createClient();
    const guestBrowser = createClient();
    const formRequest = (route, values, token, method = "POST") => browser(route, {
        method,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ...values, _csrf: token }),
    });
    const extractCsrf = (html) => {
        const match = html.match(/<meta name="csrf-token" content="([^"]+)"/);
        assert.ok(match, "rendered page should contain a CSRF token");
        return match[1];
    };
    const listingForm = (fields) => ({
        "listing[title]": fields.title,
        "listing[description]": fields.description,
        "listing[location]": fields.location,
        "listing[country]": fields.country,
        "listing[price]": String(fields.price),
    });
    const credentials = { username: "IntegrationAdmin", email, password: "StrongPassword123!" };
    let originalUploadStream;
    let originalDestroy;

    try {
        await mongoose.connect(testMongoUrl, { serverSelectionTimeoutMS: 5000 });
        mongoConnected = true;
        await new Promise((resolve, reject) => {
            store.get("homify-integration-readiness-probe", (error) => error ? reject(error) : resolve());
        });
        storeReady = true;
        server = app.listen(0);
        await once(server, "listening");

        const health = await fetch(`http://127.0.0.1:${server.address().port}/health`);
        assert.equal(health.status, 200);
        assert.equal((await health.json()).database, "connected");
        assert.equal(health.headers.getSetCookie().length, 0, "health checks should not create sessions");

        for (const route of ["/privacy", "/terms"]) {
            const legalPage = await browser(route);
            assert.equal(legalPage.status, 200);
            assert.match(await legalPage.text(), /Homify/);
        }

        const signupPage = await browser("/signup");
        assert.equal(signupPage.status, 200);
        const signupToken = extractCsrf(await signupPage.text());
        const signup = await formRequest("/signup", credentials, signupToken);
        const signupErrorMessage = signup.status === 302
            ? ""
            : (await signup.text()).match(/<h1[^>]*>(.*?)<\/h1>/s)?.[1];
        assert.equal(signup.status, 302, signupErrorMessage || "Signup did not redirect");
        assert.equal(signup.headers.get("location"), "/listings");
        userId = (await User.findOne({ email }))._id;

        const duplicatePage = await browser("/signup");
        const duplicate = await formRequest("/signup", credentials, extractCsrf(await duplicatePage.text()));
        assert.equal(duplicate.status, 302);
        assert.equal(duplicate.headers.get("location"), "/signup");
        assert.equal(await User.countDocuments({ email }), 1);

        const newListingPage = await browser("/listings/new");
        const listingToken = extractCsrf(await newListingPage.text());
        const createdListing = await formRequest("/listings", listingForm({
            title: "Integration Cabin",
            description: "A quiet place for a focused integration test.",
            location: "Test Valley",
            country: "Test Country",
            price: 2500,
        }), listingToken);
        assert.equal(createdListing.status, 302);
        const listingId = createdListing.headers.get("location").split("/").pop();
        listingIds.push(new mongoose.Types.ObjectId(listingId));

        const listingPage = await browser(`/listings/${listingId}`);
        assert.equal(listingPage.status, 200);
        assert.match(await listingPage.text(), /Integration Cabin/);

        const invalidId = await browser("/listings/not-an-object-id");
        assert.equal(invalidId.status, 400);
        const missingRecord = await browser(`/listings/${new mongoose.Types.ObjectId()}`);
        assert.equal(missingRecord.status, 302);
        assert.equal(missingRecord.headers.get("location"), "/listings");

        let storedListing = await Listing.findById(listingId);
        storedListing.image = {
            url: "https://res.cloudinary.com/test/image/upload/old-integration.jpg",
            filename: "Homify/old-integration",
        };
        await storedListing.save();

        const editPage = await browser(`/listings/${listingId}/edit`);
        const editToken = extractCsrf(await editPage.text());
        const updateWithoutImage = await formRequest(`/listings/${listingId}?_method=PUT`, listingForm({
            title: "Integration Cabin Updated",
            description: "A quiet place for a focused integration test update.",
            location: "Test Valley",
            country: "Test Country",
            price: 2600,
        }), editToken);
        assert.equal(updateWithoutImage.status, 302);
        storedListing = await Listing.findById(listingId);
        assert.equal(storedListing.image.filename, "Homify/old-integration");

        originalUploadStream = cloudinary.uploader.upload_stream;
        originalDestroy = cloudinary.uploader.destroy;
        const deletedImages = [];
        cloudinary.uploader.upload_stream = (_options, callback) => ({
            end(buffer) {
                assert.ok(buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])));
                callback(null, {
                    secure_url: "https://res.cloudinary.com/test/image/upload/new-integration.jpg",
                    public_id: "Homify/new-integration",
                });
            },
        });
        cloudinary.uploader.destroy = async (filename) => {
            deletedImages.push(filename);
            return { result: "ok" };
        };

        const replacementForm = new FormData();
        replacementForm.set("_csrf", editToken);
        for (const [name, value] of Object.entries(listingForm({
            title: "Integration Cabin Replaced",
            description: "A quiet place for a focused integration image replacement.",
            location: "Test Valley",
            country: "Test Country",
            price: 2700,
        }))) {
            replacementForm.set(name, value);
        }
        replacementForm.set("image", new Blob([Buffer.from([0xff, 0xd8, 0xff, 0x00])], { type: "image/jpeg" }), "replacement.jpg");
        const replacement = await browser(`/listings/${listingId}?_method=PUT`, {
            method: "POST",
            body: replacementForm,
        });
        assert.equal(replacement.status, 302);
        storedListing = await Listing.findById(listingId);
        assert.equal(storedListing.image.filename, "Homify/new-integration");
        assert.deepEqual(deletedImages, ["Homify/old-integration"]);

        const reviewPage = await browser(`/listings/${listingId}`);
        const reviewToken = extractCsrf(await reviewPage.text());
        const reviewResponse = await formRequest(`/listings/${listingId}/reviews`, {
            "review[rating]": "5",
            "review[comment]": "A helpful integration review.",
        }, reviewToken);
        assert.equal(reviewResponse.status, 302);
        const review = await Review.findOne({ author: userId });
        assert.ok(review);
        reviewIds.push(review._id);

        const secondListing = await formRequest("/listings", listingForm({
            title: "Second Integration Cabin",
            description: "A separate place for checking review ownership boundaries.",
            location: "Test Valley",
            country: "Test Country",
            price: 2800,
        }), reviewToken);
        assert.equal(secondListing.status, 302);
        const secondListingId = secondListing.headers.get("location").split("/").pop();
        listingIds.push(new mongoose.Types.ObjectId(secondListingId));

        const crossListingDelete = await formRequest(
            `/listings/${secondListingId}/reviews/${review._id}?_method=DELETE`,
            {},
            reviewToken
        );
        assert.equal(crossListingDelete.status, 404);
        assert.ok(await Review.findById(review._id));

        const admin = await browser("/admin");
        assert.equal(admin.status, 200);

        const paginationListings = await Listing.insertMany(Array.from({ length: 13 }, (_, index) => ({
            title: `Pagination Marker ${index + 1}`,
            description: "A listing created only for isolated pagination verification.",
            location: "Test Valley",
            country: "Test Country",
            price: 100 + index,
            owner: userId,
        })));
        listingIds.push(...paginationListings.map((listing) => listing._id));
        const firstPage = await browser("/listings?search=Pagination%20Marker&page=1");
        const firstPageHtml = await firstPage.text();
        assert.match(firstPageHtml, /13 matching listings/);
        assert.match(firstPageHtml, /Page 1 of 2/);
        const secondPage = await browser("/listings?search=Pagination%20Marker&page=2");
        assert.match(await secondPage.text(), /Page 2 of 2/);

        const wishlistPage = await browser("/wishlist");
        const wishlistToken = extractCsrf(await wishlistPage.text());
        const addWishlistItem = async () => browser(`/wishlist/add/${listingId}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": wishlistToken },
            body: "{}",
        });
        assert.equal((await addWishlistItem()).status, 200);
        assert.equal((await addWishlistItem()).status, 200);
        let storedUser = await User.findById(userId).select("wishlist").lean();
        assert.deepEqual(storedUser.wishlist.map(String), [listingId]);

        const guestPage = await guestBrowser("/listings");
        const guestToken = extractCsrf(await guestPage.text());
        const guestItems = await guestBrowser("/wishlist/get-items", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": guestToken },
            body: JSON.stringify({ listingIds: [listingId] }),
        });
        assert.equal(guestItems.status, 200);
        assert.equal((await guestItems.json()).length, 1);

        const logoutToken = extractCsrf(await (await browser("/listings")).text());
        const logout = await formRequest("/logout", {}, logoutToken);
        assert.equal(logout.status, 302);
        const loginPage = await browser("/login");
        const loginToken = extractCsrf(await loginPage.text());
        const login = await formRequest("/login", {
            email,
            password: credentials.password,
        }, loginToken);
        assert.equal(login.status, 302);
        const reloadedWishlist = await browser("/wishlist");
        const reloadedWishlistToken = extractCsrf(await reloadedWishlist.text());
        const persistedItems = await browser("/wishlist/get-items", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": reloadedWishlistToken },
            body: "{}",
        });
        const persistedListings = await persistedItems.json();
        assert.equal(persistedListings[0].title, "Integration Cabin Replaced");
        const removeToken = reloadedWishlistToken;
        const removeWishlistItem = await browser(`/wishlist/remove/${listingId}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": removeToken },
            body: "{}",
        });
        assert.equal(removeWishlistItem.status, 200);
        storedUser = await User.findById(userId).select("wishlist").lean();
        assert.equal(storedUser.wishlist.length, 0);

        const search = await browser("/listings?search=Pagination%20Marker");
        assert.equal(search.status, 200);
        assert.match(await search.text(), /13 matching listings/);
        const regexSearch = await browser("/listings?search=%2E%2A");
        assert.equal(regexSearch.status, 200);
        assert.match(await regexSearch.text(), /0 matching listings/);

        const invalidLoginPage = await browser("/login");
        const invalidLogin = await formRequest("/login", {
            email,
            password: "incorrect-password",
        }, extractCsrf(await invalidLoginPage.text()));
        assert.equal(invalidLogin.status, 302);
        assert.equal(invalidLogin.headers.get("location"), "/login");

        const missingCsrf = await browser("/logout", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: "",
        });
        assert.equal(missingCsrf.status, 403);
    } finally {
        if (server && server.listening) {
            await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        }
        if (originalUploadStream) cloudinary.uploader.upload_stream = originalUploadStream;
        if (originalDestroy) cloudinary.uploader.destroy = originalDestroy;
        if (userId && mongoConnected) {
            await Review.deleteMany({ _id: { $in: reviewIds } });
            await Listing.deleteMany({ _id: { $in: listingIds } });
            await User.deleteOne({ _id: userId });
        }
        if (storeReady) {
            for (const sessionId of sessionIds) {
                await new Promise((resolve, reject) => {
                    store.destroy(sessionId, (error) => error ? reject(error) : resolve());
                });
            }
        }
        if (storeReady) await store.close();
        if (mongoConnected) await mongoose.disconnect();
    }
});
