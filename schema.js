const Joi = require("joi");

module.exports.listingSchema = Joi.object({
  listing: Joi.object({
    title: Joi.string().trim().min(3).max(120).required(),
    description: Joi.string().trim().min(10).max(5000).required(),
    location: Joi.string().trim().min(2).max(120).required(),
    country: Joi.string().trim().min(2).max(120).required(),
    price: Joi.number().required().min(0).max(100000000)
  }).required()
});

module.exports.reviewSchema = Joi.object({
review: Joi.object({
rating: Joi.number().required().min(1).max(5),
comment: Joi.string().trim().min(5).max(2000).required(),
}).required(),
});

module.exports.signupSchema = Joi.object({
  username: Joi.string().trim().min(3).max(50).pattern(/^\S+$/).required(),
  email: Joi.string().trim().email().max(254).required(),
  password: Joi.string().min(6).max(128).required(),
}).required();