const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const Review = require("./review.js");

const listingSchema = new Schema({
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
    },

    description: {
        type: String,
        trim: true,
        maxlength: 5000,
    },

    image: {
        url: String,
        filename: String
    },

    price: { type: Number, min: 0, max: 100000000 },
    location: { type: String, trim: true, maxlength: 120 },
    country: { type: String, trim: true, maxlength: 120 },

    reviews: [
        {
            type: Schema.Types.ObjectId,
            ref: "Review"
        },
    ],
    owner: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
});

listingSchema.post("findOneAndDelete", async (listing) => {
    if (listing) {
        await Review.deleteMany({ _id: { $in: listing.reviews } });
    }
});

listingSchema.index({ price: 1 });

const Listing = mongoose.model("Listing", listingSchema);
module.exports = Listing;
