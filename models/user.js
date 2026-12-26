const mongoose = require("mongoose");
const { default: passportLocalMongoose } = require("passport-local-mongoose");

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, trim: true, maxlength: 50 },
  email: { type: String, required: true, unique: true, trim: true, lowercase: true },
  isAdmin: { type: Boolean, default: false },
  wishlist: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: "Listing",
  }],
});

// Tell passport-local-mongoose to use email as the username field
userSchema.plugin(passportLocalMongoose, { usernameField: "email" });
userSchema.index({ wishlist: 1 });

module.exports = mongoose.model("User", userSchema);
