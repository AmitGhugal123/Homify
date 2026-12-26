const test = require("node:test");
const assert = require("node:assert/strict");
const Listing = require("../models/listing");
const Review = require("../models/review");
const User = require("../models/user");
const userController = require("../controllers/user");
const {
    isAdmin,
    isLoggedIn,
    isOwner,
    isReviewAuthor,
    validateObjectId,
} = require("../middleware");

test("duplicate signup reports a usable message without creating a session", async () => {
    const originalRegister = User.register;
    const messages = [];
    const redirects = [];
    let registeredCandidate;
    User.register = async (user) => {
        registeredCandidate = user;
        const error = new Error("Duplicate account");
        error.code = 11000;
        throw error;
    };

    try {
        await userController.signup({
            body: {
                username: "GuestUser",
                email: "guest@example.com",
                password: "password123",
                _csrf: "validated-token",
                isAdmin: true,
            },
            flash: (...args) => messages.push(args),
        }, {
            redirect: (path) => redirects.push(path),
        }, (error) => { throw error; });

        assert.deepEqual(redirects, ["/signup"]);
        assert.deepEqual(messages, [["error", "An account with that email already exists."]]);
        assert.equal(registeredCandidate.isAdmin, false);
    } finally {
        User.register = originalRegister;
    }
});

test("authentication middleware protects login-only and admin routes", async () => {
    const redirects = [];
    const session = {};
    const flashMessages = [];
    isLoggedIn({
        isAuthenticated: () => false,
        session,
        originalUrl: "/listings/new",
        flash: (...args) => flashMessages.push(args),
    }, { redirect: (path) => redirects.push(path) }, () => assert.fail("next should not run"));

    assert.deepEqual(redirects, ["/login"]);
    assert.equal(session.redirectUrl, "/listings/new");
    assert.equal(flashMessages[0][0], "error");

    const oldAdminEmail = process.env.ADMIN_EMAIL;
    delete process.env.ADMIN_EMAIL;
    try {
        const response = {
            statusCode: 200,
            status(code) { this.statusCode = code; return this; },
            render(view, locals) { this.view = view; this.locals = locals; },
        };
        await isAdmin({
            isAuthenticated: () => true,
            user: { isAdmin: false, email: "user@example.com" },
            flash: (...args) => flashMessages.push(args),
        }, response, () => assert.fail("next should not run"));
        assert.equal(response.statusCode, 403);
        assert.equal(response.view, "error.ejs");
    } finally {
        if (oldAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
        else process.env.ADMIN_EMAIL = oldAdminEmail;
    }
});

test("admin allowlist comparison normalizes configured email", async () => {
    const oldAdminEmail = process.env.ADMIN_EMAIL;
    process.env.ADMIN_EMAIL = "  ADMIN@example.com ";
    try {
        let continued = false;
        await isAdmin({
            isAuthenticated: () => true,
            user: { isAdmin: false, email: "admin@example.com" },
        }, {}, () => { continued = true; });
        assert.equal(continued, true);
    } finally {
        if (oldAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
        else process.env.ADMIN_EMAIL = oldAdminEmail;
    }
});

test("listing ownership rejects missing and foreign-owned listings", async () => {
    const originalFindById = Listing.findById;
    const listingId = "64b000000000000000000001";
    let error;
    let foundListing = {
        owner: { equals: (userId) => userId === "another-user" },
    };
    Listing.findById = async () => foundListing;

    try {
        await isOwner({
            params: { id: listingId },
            user: { _id: "current-user" },
        }, {}, (caught) => { error = caught; });
        assert.equal(error.statusCode, 403);

        error = undefined;
        foundListing = null;
        await isOwner({
            params: { id: listingId },
            user: { _id: "current-user" },
        }, {}, (caught) => { error = caught; });
        assert.equal(error.statusCode, 404);
    } finally {
        Listing.findById = originalFindById;
    }
});

test("review deletion authorization rejects reviews outside the requested listing", async () => {
    const originalListingFindById = Listing.findById;
    const originalReviewFindById = Review.findById;
    let error;
    Listing.findById = () => ({
        select: async () => ({
            reviews: [{ equals: () => false }],
        }),
    });
    Review.findById = async () => ({ _id: "review-id", author: { equals: () => true } });

    try {
        await isReviewAuthor({
            params: { id: "64b000000000000000000001", reviewId: "64b000000000000000000002" },
            user: { _id: "user-id" },
        }, {}, (caught) => { error = caught; });
        assert.equal(error.statusCode, 404);
    } finally {
        Listing.findById = originalListingFindById;
        Review.findById = originalReviewFindById;
    }
});

test("ObjectId middleware rejects malformed identifiers before database lookup", () => {
    let error;
    validateObjectId("id", "listing ID")({ params: { id: "not-an-object-id" } }, {}, (caught) => {
        error = caught;
    });
    assert.equal(error.statusCode, 400);
});
