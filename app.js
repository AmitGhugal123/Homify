if (process.env.NODE_ENV !== "production") {
    require("dotenv").config();
}

const express = require("express");
const app = express();
const path = require("path");
const methodOverride = require("method-override");
const ejsMate = require("ejs-mate");
const ExpressError = require("./utils/ExpressError.js");
const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const flash = require("connect-flash");
const passport = require("passport");
const LocalStrategy = require("passport-local");
const mongoose = require("mongoose");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const crypto = require("node:crypto");
const { getAppConfig } = require("./utils/appConfig.js");
const { assignCsrfToken, validateCsrf } = require("./middleware.js");
const { getOptimizedImageUrl } = require("./utils/imageUpload.js");

const User = require("./models/user.js");
const Listing = require("./models/listing.js");
const listingRouter = require("./routes/listing.js");
const reviewRouter = require("./routes/review.js");
const userRouter = require("./routes/user.js");
const wishlistRouter = require("./routes/wishlist.js");

const { dbUrl, isProduction, port, sessionSecret } = getAppConfig();

// App config
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.engine("ejs", ejsMate);

if (isProduction) {
    app.set("trust proxy", 1);
}

app.use((req, res, next) => {
    res.locals.cspNonce = crypto.randomBytes(16).toString("base64");
    next();
});

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", (_req, res) => `'nonce-${res.locals.cspNonce}'`, "cdn.jsdelivr.net"],
            styleSrc: ["'self'", "cdn.jsdelivr.net", "cdnjs.cloudflare.com", "fonts.googleapis.com"],
            fontSrc: ["'self'", "cdnjs.cloudflare.com", "fonts.gstatic.com"],
            imgSrc: ["'self'", "data:", "https:", "via.placeholder.com", "res.cloudinary.com"],
        },
    },
}));

app.use(express.static(path.join(__dirname, "public"), {
    maxAge: isProduction ? "1d" : 0,
    etag: true,
}));

app.get("/health", (req, res) => {
    const isDbConnected = mongoose.connection.readyState === 1;
    res.status(isDbConnected ? 200 : 503).json({
        status: isDbConnected ? "healthy" : "unhealthy",
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        database: isDbConnected ? "connected" : "disconnected",
    });
});

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: "Too many requests from this IP, please try again later.",
    standardHeaders: true,
    legacyHeaders: false,
});

app.use(limiter);
app.use(express.urlencoded({ extended: true, limit: "32kb" }));
app.use(express.json({ limit: "32kb" }));
app.use(methodOverride("_method"));

const store = MongoStore.create({
    mongoUrl: dbUrl,
    crypto: {
        secret: sessionSecret,
    },
    touchAfter: 24 * 60 * 60,
});

store.on("error", () => {
    console.error("Session store operation failed.");
});

const sessionConfig = {
    store,
    name: "homifySession",
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: isProduction,
        maxAge: 1000 * 60 * 60 * 24 * 7,
    },
};

app.use(session(sessionConfig));
app.use(flash());

app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy({ usernameField: "email" }, User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.use((req, res, next) => {
    res.locals.success = req.flash("success");
    res.locals.error = req.flash("error");
    res.locals.currUser = req.user;
    res.locals.getOptimizedImageUrl = getOptimizedImageUrl;
    const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    res.locals.isAdmin = Boolean(req.user && (
        req.user.isAdmin || (adminEmail && req.user.email?.toLowerCase() === adminEmail)
    ));
    next();
});
app.use(assignCsrfToken);
app.use(validateCsrf);

// Routes
app.get("/", async (req, res, next) => {
    try {
        const featuredListings = await Listing.find({})
            .select("title description image price location country")
            .sort({ _id: -1 })
            .limit(6)
            .lean();
        const locations = await Listing.aggregate([
            { $match: { location: { $type: "string", $ne: "" } } },
            { $group: { _id: "$location" } },
            { $sort: { _id: 1 } },
            { $limit: 12 },
        ]);
        res.render("home.ejs", { featuredListings, locations: locations.map(({ _id }) => _id) });
    } catch (error) {
        next(error);
    }
});
app.use("/listings", listingRouter);
app.use("/listings/:id/reviews", reviewRouter);
app.use("/wishlist", wishlistRouter);
app.use("/", userRouter);

//  404 handler
app.use((req, res, next) => {
    next(new ExpressError(404, "Page Not Found!"));
});

//  Global error handler
app.use((err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }
    let statusCode = Number(err.statusCode) || 500;
    if (err.name === "MulterError" && err.code === "LIMIT_FILE_SIZE") {
        statusCode = 413;
    } else if (err.name === "MulterError") {
        statusCode = 400;
    }
    if (statusCode < 400 || statusCode > 599) {
        statusCode = 500;
    }
    if (statusCode >= 500) {
        console.error("Request failed.", { statusCode, errorName: err.name || "Error" });
    }
    const message = statusCode >= 500 && isProduction
        ? "Something went wrong. Please try again later."
        : err.message || "Something went wrong!";
    res.status(statusCode).render("error.ejs", {
        err: { statusCode, message },
    });
});

async function startServer() {
    await mongoose.connect(dbUrl);
    console.info("MongoDB connection established.");
    return app.listen(port, () => {
        console.info(`Server is listening on port ${port}`);
    });
}

if (require.main === module) {
    let server;
    let isShuttingDown = false;
    const shutdown = (signal) => {
        if (isShuttingDown) return;
        isShuttingDown = true;
        console.info(`${signal} received; shutting down.`);
        const closeHttp = server
            ? new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
            : Promise.resolve();
        closeHttp
            .then(() => store.close())
            .then(() => mongoose.disconnect())
            .then(() => {
                console.info("Application shutdown complete.");
            })
            .catch((error) => {
                console.error("Application shutdown failed.", { errorName: error.name || "Error" });
                process.exitCode = 1;
            });
    };

    process.once("SIGTERM", () => shutdown("SIGTERM"));
    process.once("SIGINT", () => shutdown("SIGINT"));
    startServer()
        .then((startedServer) => {
            server = startedServer;
        })
        .catch((error) => {
            console.error("Application startup failed.", { errorName: error.name || "Error" });
            process.exitCode = 1;
        });
}

module.exports = { app, startServer, store };
