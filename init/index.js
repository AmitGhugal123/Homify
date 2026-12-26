const mongoose = require("mongoose");
const initData = require("./data.js");
const Listing = require("../models/listing.js");
const User = require("../models/user.js");

async function seedEmptyDatabase() {
    if (process.env.NODE_ENV === "production") {
        throw new Error("Seeding is disabled in production");
    }
    if (process.env.SEED_EMPTY_DATABASE !== "true") {
        throw new Error("Set SEED_EMPTY_DATABASE=true to explicitly enable seeding");
    }
    if (!process.env.MONGO_URL) {
        throw new Error("MONGO_URL is required");
    }
    if (!mongoose.Types.ObjectId.isValid(process.env.SEED_OWNER_ID)) {
        throw new Error("A valid SEED_OWNER_ID is required");
    }

    await mongoose.connect(process.env.MONGO_URL);
    const ownerExists = await User.exists({ _id: process.env.SEED_OWNER_ID });
    if (!ownerExists) {
        throw new Error("SEED_OWNER_ID does not identify an existing user");
    }
    if (await Listing.estimatedDocumentCount() > 0) {
        throw new Error("Seeding is allowed only when the listings collection is empty");
    }

    await Listing.insertMany(initData.data.map((listing) => ({
        ...listing,
        owner: process.env.SEED_OWNER_ID,
    })));
}

async function runSeed() {
    try {
        await seedEmptyDatabase();
        console.info("Seed data inserted.");
    } catch (error) {
        console.error("Seed operation failed.", { errorName: error.name || "Error" });
        process.exitCode = 1;
    } finally {
        if (mongoose.connection.readyState !== 0) {
            try {
                await mongoose.disconnect();
            } catch (error) {
                console.error("Database disconnect failed.", { errorName: error.name || "Error" });
                process.exitCode = 1;
            }
        }
    }
}

if (require.main === module) {
    runSeed();
}

module.exports = { seedEmptyDatabase };
