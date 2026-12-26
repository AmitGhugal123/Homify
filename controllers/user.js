const User = require("../models/user.js");
const { signupSchema } = require("../schema.js");

// GET Signup Page
module.exports.renderSignup = (req, res) => {
    res.render("users/signup.ejs");
};

// POST Signup Form
module.exports.signup = async (req, res, next) => {
    const { error, value } = signupSchema.validate({
        username: req.body?.username,
        email: req.body?.email,
        password: req.body?.password,
    }, {
        abortEarly: false,
        convert: true,
    });
    if (error) {
        req.flash("error", "Enter a valid username, email address, and password.");
        res.redirect("/signup");
        return;
    }

    const email = value.email.toLowerCase();
    const newUser = new User({ email, username: value.username });
    let registeredUser;
    try {
        registeredUser = await User.register(newUser, value.password);
    } catch (error) {
        if (error.code === 11000 || error.name === "UserExistsError") {
            req.flash("error", "An account with that email already exists.");
            res.redirect("/signup");
            return;
        }
        return next(error);
    }

    req.login(registeredUser, (error) => {
        if (error) return next(error);
        req.flash("success", "Welcome to Homify!");
        res.redirect("/listings");
    });
};

// GET Login Page
module.exports.renderLogin = (req, res) => {
    res.render("users/login.ejs");
};

// POST Login Form
module.exports.login = async (req, res) => {
    req.flash("success", "Logged in successfully!");
    const redirectUrl = res.locals.redirectUrl;
    delete req.session.redirectUrl;
    res.redirect(redirectUrl);
}

// LOGOUT Route
module.exports.logout = (req, res, next) => {
    req.logout(function (err) {
        if (err) return next(err);
        req.session.destroy((destroyError) => {
            if (destroyError) return next(destroyError);
            res.clearCookie("homifySession", {
                httpOnly: true,
                sameSite: "lax",
                secure: process.env.NODE_ENV === "production",
                path: "/",
            });
            res.redirect("/listings");
        });
    });
}

module.exports.renderAdminDashboard = async (req, res) => {
    const users = await User.find({})
        .select("username email isAdmin createdAt")
        .sort({ createdAt: -1, username: 1 })
        .lean();
    res.render("admin/index.ejs", { users });
};