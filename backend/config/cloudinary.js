const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

async function storeCropImage(localFilePath, filename) {
  const localUrl = `/uploads/${filename}`;

  if (!isCloudinaryConfigured()) {
    return {
      imageUrl: localUrl,
      storageProvider: "local",
      publicId: filename,
    };
  }

  try {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = "agrisentinel/crops";

    const signatureBase = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
    const signature = crypto.createHash("sha1").update(signatureBase).digest("hex");

    const fileBytes = await fs.promises.readFile(localFilePath);
    const ext = path.extname(filename).toLowerCase().replace(".", "") || "jpeg";
    const dataUri = `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${fileBytes.toString("base64")}`;

    const form = new URLSearchParams();
    form.set("file", dataUri);
    form.set("api_key", apiKey);
    form.set("timestamp", String(timestamp));
    form.set("folder", folder);
    form.set("signature", signature);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: "POST",
      body: form,
    });

    if (!response.ok) {
      throw new Error(`Cloudinary HTTP ${response.status}`);
    }

    const payload = await response.json();
    return {
      imageUrl: payload.secure_url || localUrl,
      storageProvider: "cloudinary",
      publicId: payload.public_id || filename,
    };
  } catch (err) {
    console.warn("[Cloudinary] Falling back to local storage:", err.message);
    return {
      imageUrl: localUrl,
      storageProvider: "local",
      publicId: filename,
    };
  }
}

module.exports = { storeCropImage, isCloudinaryConfigured };
