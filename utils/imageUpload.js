const { cloudinary } = require("./cloudConfig");

function getOptimizedImageUrl(url, width = 1200) {
    if (typeof url !== "string") {
        return url;
    }

    try {
        const parsedUrl = new URL(url);
        if (parsedUrl.hostname !== "res.cloudinary.com") {
            return url;
        }
        const match = parsedUrl.pathname.match(/^\/[^/]+\/image\/upload\/(.*)$/);
        if (!match) {
            return url;
        }

        const pathParts = match[1].split("/");
        if (/^(?:[^/]*,)?(?:f_auto|q_auto|w_\d+|c_limit)(?:,|$)/.test(pathParts[0])) {
            pathParts.shift();
        }
        parsedUrl.pathname = parsedUrl.pathname.replace(
            /\/image\/upload\/.*$/,
            `/image/upload/f_auto,q_auto,w_${width},c_limit/${pathParts.join("/")}`
        );
        return parsedUrl.toString();
    } catch {
        return url;
    }
}

function isSupportedImage(buffer) {
    if (!Buffer.isBuffer(buffer)) {
        return false;
    }

    const isPng = buffer.length >= 8
        && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg = buffer.length >= 3
        && buffer[0] === 0xff
        && buffer[1] === 0xd8
        && buffer[2] === 0xff;

    return isPng || isJpeg;
}

function uploadListingImage(file) {
    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            { folder: "Homify", resource_type: "image" },
            (error, result) => {
                if (error) {
                    return reject(error);
                }
                if (!result || !result.secure_url || !result.public_id) {
                    return reject(new Error("Cloudinary returned an incomplete upload result"));
                }
                resolve({ url: result.secure_url, filename: result.public_id });
            }
        );
        stream.end(file.buffer);
    });
}

async function deleteListingImage(filename) {
    if (!filename) {
        return;
    }
    await cloudinary.uploader.destroy(filename);
}

async function cleanupListingImage(filename) {
    if (!filename) {
        return;
    }
    try {
        await deleteListingImage(filename);
    } catch (error) {
        console.error("Cloudinary image cleanup failed.", { errorName: error.name || "Error" });
    }
}

module.exports = {
    cleanupListingImage,
    deleteListingImage,
    getOptimizedImageUrl,
    isSupportedImage,
    uploadListingImage,
};
