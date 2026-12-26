const test = require("node:test");
const assert = require("node:assert/strict");
const { seedEmptyDatabase } = require("../init");

test("seed utility refuses to run in production before connecting to MongoDB", async () => {
    const originalEnvironment = process.env.NODE_ENV;
    const originalMongoUrl = process.env.MONGO_URL;
    process.env.NODE_ENV = "production";
    delete process.env.MONGO_URL;

    try {
        await assert.rejects(seedEmptyDatabase(), /Seeding is disabled in production/);
    } finally {
        if (originalEnvironment === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalEnvironment;
        if (originalMongoUrl === undefined) delete process.env.MONGO_URL;
        else process.env.MONGO_URL = originalMongoUrl;
    }
});
