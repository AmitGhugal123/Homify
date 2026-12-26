const { randomBytes } = require("node:crypto");

function getAppConfig(env = process.env) {
    const isProduction = env.NODE_ENV === "production";
    const required = isProduction
        ? ["MONGO_URL", "SESSION_SECRET", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_KEY", "CLOUDINARY_SECRET"]
        : [];
    const missing = required.filter((key) => !env[key]);

    if (missing.length) {
        throw new Error(`Missing required production configuration: ${missing.join(", ")}`);
    }
    if (isProduction && env.SESSION_SECRET.length < 32) {
        throw new Error("SESSION_SECRET must be at least 32 characters in production");
    }

    return {
        dbUrl: env.MONGO_URL || "mongodb://127.0.0.1:27017/homify_dev",
        isProduction,
        port: env.PORT || 8080,
        sessionSecret: env.SESSION_SECRET || randomBytes(32).toString("hex"),
    };
}

module.exports = { getAppConfig };
