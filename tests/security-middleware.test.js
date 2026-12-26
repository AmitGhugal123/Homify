const test = require("node:test");
const assert = require("node:assert/strict");
const {
    assignCsrfToken,
    saveRedirectUrl,
    validateCsrf,
} = require("../middleware");
const { getAppConfig } = require("../utils/appConfig");

test("production configuration requires all service credentials and a strong session secret", () => {
    assert.throws(
        () => getAppConfig({ NODE_ENV: "production" }),
        /Missing required production configuration/
    );
    assert.throws(
        () => getAppConfig({
            NODE_ENV: "production",
            MONGO_URL: "mongodb://localhost/homify",
            SESSION_SECRET: "short",
            CLOUDINARY_CLOUD_NAME: "cloud",
            CLOUDINARY_KEY: "key",
            CLOUDINARY_SECRET: "secret",
        }),
        /SESSION_SECRET must be at least 32 characters/
    );
});

test("CSRF middleware issues a session token and rejects missing or invalid tokens", () => {
    const req = { session: {} };
    const res = { locals: {} };
    assignCsrfToken(req, res, (error) => assert.equal(error, undefined));
    assert.match(req.session.csrfToken, /^[a-f0-9]{64}$/);
    assert.equal(res.locals.csrfToken, req.session.csrfToken);

    const invalidRequest = {
        method: "POST",
        session: req.session,
        body: { _csrf: "invalid" },
        is: () => false,
        get: () => undefined,
    };
    let invalidError;
    validateCsrf(invalidRequest, {}, (error) => { invalidError = error; });
    assert.equal(invalidError.statusCode, 403);

    invalidRequest.body._csrf = req.session.csrfToken;
    validateCsrf(invalidRequest, {}, (error) => assert.equal(error, undefined));
});

test("login redirects are restricted to local paths", () => {
    const res = { locals: {} };
    saveRedirectUrl({ session: { redirectUrl: "//example.com" } }, res, () => {});
    assert.equal(res.locals.redirectUrl, "/listings");

    saveRedirectUrl({ session: { redirectUrl: "/listings?search=lake" } }, res, () => {});
    assert.equal(res.locals.redirectUrl, "/listings?search=lake");
});
