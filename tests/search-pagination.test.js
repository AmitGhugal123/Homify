const test = require("node:test");
const assert = require("node:assert/strict");
const Listing = require("../models/listing");
const listingController = require("../controllers/listing");

test("listing search escapes regex input and applies validated pagination", async () => {
    const originalCountDocuments = Listing.countDocuments;
    const originalFind = Listing.find;
    let query;
    let skip;
    let limit;

    Listing.countDocuments = async (filter) => {
        query = filter;
        return 20;
    };
    Listing.find = (filter) => {
        query = filter;
        return {
            select() { return this; },
            sort() { return this; },
            skip(value) { skip = value; return this; },
            limit(value) { limit = value; return this; },
            async lean() { return []; },
        };
    };

    try {
        let rendered;
        const response = { render: (view, locals) => { rendered = { view, locals }; } };
        await listingController.index({
            query: { search: ".*[cabins]", minPrice: "100", maxPrice: "900", page: "2" },
        }, response);

        assert.equal(query.$or[0].title.source, "\\.\\*\\[cabins\\]");
        assert.deepEqual(query.price, { $gte: 100, $lte: 900 });
        assert.equal(skip, 12);
        assert.equal(limit, 12);
        assert.equal(rendered.locals.page, 2);
        assert.equal(rendered.locals.totalPages, 2);
        assert.equal(rendered.locals.totalCount, 20);
    } finally {
        Listing.countDocuments = originalCountDocuments;
        Listing.find = originalFind;
    }
});

test("listing search rejects malformed and out-of-range page parameters", async () => {
    await assert.rejects(
        listingController.index({ query: { search: { nested: "value" } } }, { render() {} }),
        { statusCode: 400 }
    );
    await assert.rejects(
        listingController.index({ query: { page: "1e6" } }, { render() {} }),
        { statusCode: 400 }
    );
});
